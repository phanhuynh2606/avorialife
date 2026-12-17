import { randomInt } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaClient, Prisma, applyLedger } from "@avoria/database";
import {
  FACTORY_PAINT, paintPrice, readVehiclePaint,
  readVehicleUpgrades, upgradeGroupsFor, upgradePrice, upgradedVehicle, maxUpgradeLevel,
  type VehicleDef, type VehicleUpgradeLevels,
  FUEL_CONFIG,
  formatPlate,
  plateSeries,
  PLATE_CAPACITY,
  EXCLUSIVE_PLATE_ENDING,
  EXCLUSIVE_PLATE_NUMBERS,
  isExclusivePlate,
  FUEL_STATIONS,
  getGameDayKey,
  chargeSeconds,
  fastChargeCost,
  refuelCost,
  SHIPPER_CLASS,
  SHIPPER_CLASS_LICENSE,
  shipperClassForVehicle,
  type VehicleCode,
} from "@avoria/game-config";
import { DRIVING_EXAM_PHASE, SHIPPER_RUNNING, type PlayerVehicleView, type VehiclePaintRequest, type VehicleUpgradeRequest } from "@avoria/contracts";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { GameConfigService } from "../game-config/game-config.service";
import { withIdempotency } from "../../common/idempotency";
import { lockPlayer, lockPlayerRow } from "../../common/player-state";
import { assertNearPoi } from "../../common/poi-range";

type Tx = Prisma.TransactionClient;

/** Xe của người chơi: nhận/mua ở Cửa Hàng Xe, chọn xe đi, nạp xăng/sạc điện ở trạm. */
@Injectable()
export class VehicleService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly redis: RedisTokenService,
    private readonly config: GameConfigService,
  ) {}

  // Giá/cấp/tốc độ/quãng đường theo bản Admin đã publish
  private async table() {
    return (await this.config.get("vehicles")).data;
  }

  private async upgradeConfig() {
    return (await this.config.get("vehicleUpgrades")).data;
  }

  /** Bảng xe chỉ có mẫu `kind` đã áp nâng cấp: các hàm xăng/sạc dùng chung nhận bảng này là đủ. */
  private async upgradedTable(kind: VehicleCode, upgrades: unknown) {
    const def = (await this.table())[kind];
    if (!def) return {};
    return { [kind]: upgradedVehicle(def, readVehicleUpgrades(upgrades), await this.upgradeConfig()) };
  }

  public async list(playerId: string, db: Tx | PrismaClient = this.prisma) {
    const fleet = await this.table();
    const upgradeCfg = await this.upgradeConfig();
    const p = await db.player.findUniqueOrThrow({
      where: { id: playerId },
      select: { activeVehicle: true, vehicles: true },
    });
    const upgradeView = (def: VehicleDef | undefined, levels: VehicleUpgradeLevels) =>
      def && Object.fromEntries(upgradeGroupsFor(def).map((g) => [g, upgradePrice(def, g, (levels[g] ?? 0) + 1, upgradeCfg)]));
    return {
      active: p.activeVehicle ?? null,
      vehicles: p.vehicles.map(
        (v): PlayerVehicleView => ({
          kind: v.kind,
          customization: readVehiclePaint(v.customization),
          paintPrice: fleet[v.kind] ? paintPrice(fleet[v.kind]!) : undefined,
          upgrades: readVehicleUpgrades(v.upgrades),
          upgradePrices: upgradeView(fleet[v.kind], readVehicleUpgrades(v.upgrades)),
          plate: formatPlate(v.platePrefix, v.plateNumber),
          registeredAt: v.registeredAt?.toISOString(),
          fuelM: v.fuelM,
          chargeUntil: v.chargeUntil?.toISOString() ?? null,
        }),
      ),
    };
  }

  // Realtime đọc lại xe đang chọn để đổi tốc độ trần và mức nhiên liệu
  private notify(playerId: string) {
    return this.redis.publish("vehicle:changed", playerId).catch(() => 0);
  }

  /** Xe đạp miễn phí từ Lv 5, các xe khác trừ Xu hoặc Kim cương; xe mới giao đầy bình và tự chọn nếu đang chưa đi xe nào. */
  public async buy(playerId: string, kind: VehicleCode, key: string, currency: "GOLD" | "GEMS" = "GOLD") {
    const def = (await this.table())[kind];
    if (!def) throw new NotFoundException("Không có mẫu xe này");
    const price = currency === "GEMS" ? def.priceGems : def.priceXu;
    if (price == null) throw new BadRequestException(`${def.name} không bán bằng Kim cương`);
    // xe đạp/xe điện/xe máy ở tiệm Chú Bảy, ô tô ở Showroom Anh Khoa
    await assertNearPoi(this.redis, playerId, def.soldAt);
    const result = await withIdempotency(
      this.redis,
      "vehicle-buy",
      playerId,
      key,
      (ledgerKey) =>
        this.plateTransaction(async (tx: Tx) => {
          const player = await lockPlayer(tx, playerId);
          if (player.level < def.unlockLevel)
            throw new BadRequestException(
              `${def.name} mở ở Cấp ${def.unlockLevel}`,
            );
          const owned = await tx.playerVehicle.findUnique({
            where: { playerId_kind: { playerId, kind } },
          });
          if (owned) throw new ConflictException(`Bạn đã có ${def.name} rồi`);
          let remainingGold: number | null = null;
          let remainingGems: number | null = null;
          if (price > 0) {
            const wallet = await applyLedger(
              tx,
              playerId,
              [{ currency, delta: -BigInt(price) }],
              "SHOP_BUY",
              { type: "vehicle", id: kind },
              ledgerKey,
            );
            remainingGold = Number(wallet.gold);
            remainingGems = Number(wallet.gems);
          }
          const series = plateSeries(def);
          const plate = series.length ? await drawPlate(tx, series) : undefined;
          await tx.playerVehicle.create({
            data: {
              playerId, kind, fuelM: def.rangeM,
              ...plate,
              registeredAt: plate ? new Date() : null,
            },
          });
          if (!player.activeVehicle && !(await this.selectionBlock(tx, playerId)))
            await tx.player.update({
              where: { id: playerId },
              data: { activeVehicle: kind },
            });
          return { ...(await this.list(playerId, tx)), remainingGold, remainingGems };
        }),
    );
    await this.notify(playerId);
    return result;
  }

  public async paint(playerId: string, body: VehiclePaintRequest, key: string) {
    const { kind, currency } = body;
    const result = await withIdempotency(this.redis, "vehicle-paint", playerId, key, async (ledgerKey) => {
      const def = (await this.table())[kind];
      const next = readVehiclePaint(body.customization);
      if (!def || !next || (def.kind !== "car" && (next.finish || next.stripe || next.rimStyle)))
        throw new BadRequestException("Kiểu sơn không hợp lệ");
      const price = paintPrice(def)[currency];
      if (!price) throw new BadRequestException("Xe này chỉ nhận Xu");
      return this.prisma.$transaction(async (tx) => {
        await lockPlayerRow(tx, playerId);
        const where = { playerId_kind: { playerId, kind } };
        const owned = await tx.playerVehicle.findUnique({ where });
        if (!owned) throw new NotFoundException("Bạn chưa sở hữu xe này");
        await this.assertAtGarage(tx, playerId, def, "sơn xe");
        if (JSON.stringify(readVehiclePaint(owned.customization) ?? FACTORY_PAINT) === JSON.stringify(next))
          throw new ConflictException("Bạn chưa thay đổi sơn hoặc mâm");
        await applyLedger(tx, playerId, [{ currency, delta: -BigInt(price) }],
          "SHOP_BUY", { type: "vehicle-paint", id: kind }, ledgerKey);
        await tx.playerVehicle.update({ where, data: { customization: next } });
        return this.list(playerId, tx);
      });
    });
    await this.notify(playerId);
    return result;
  }

  /** Sửa xe ở Lán Xe trong vườn hoặc tại cửa hàng bán mẫu đó, và không giữa chuyến Crab. */
  private async assertAtGarage(tx: Tx, playerId: string, def: VehicleDef, action: string) {
    // Farm riêng chỉ lưu checkpoint ra/vào phố, không lưu tọa độ trong vườn.
    const checkpoint = await tx.characterLocationCheckpoint.findUnique({ where: { playerId } });
    const raw = await this.redis.get(`presence:${playerId}`);
    const inGarden = checkpoint?.inCity === false && (!raw || JSON.parse(raw)?.zoneId === null);
    if (!inGarden) await assertNearPoi(this.redis, playerId, def.soldAt);
    if (await tx.shipperOrder.findFirst({ where: { playerId, status: { in: [...SHIPPER_RUNNING] } } }))
      throw new ConflictException(`Hãy hoàn thành chuyến Crab trước khi ${action}`);
  }

  /** Lên 1 cấp của một nhóm: giá theo cấp kế tiếp, trừ ví và ghi cấp trong cùng giao dịch. */
  public async upgrade(playerId: string, body: VehicleUpgradeRequest, key: string) {
    const { kind, group, currency } = body;
    const result = await withIdempotency(this.redis, "vehicle-upgrade", playerId, key, async (ledgerKey) => {
      const def = (await this.table())[kind];
      if (!def) throw new NotFoundException("Không có mẫu xe này");
      const cfg = await this.upgradeConfig();
      return this.prisma.$transaction(async (tx) => {
        await lockPlayerRow(tx, playerId);
        const where = { playerId_kind: { playerId, kind } };
        const owned = await tx.playerVehicle.findUnique({ where });
        if (!owned) throw new NotFoundException("Bạn chưa sở hữu xe này");
        await this.assertAtGarage(tx, playerId, def, "nâng cấp xe");
        const levels = readVehicleUpgrades(owned.upgrades);
        const next = (levels[group] ?? 0) + 1;
        if (next > maxUpgradeLevel(cfg)) throw new ConflictException("Nhóm này đã nâng tối đa");
        const price = upgradePrice(def, group, next, cfg);
        if (!price) throw new BadRequestException("Xe này không nâng cấp được nhóm đó");
        const cost = price[currency];
        if (!cost) throw new BadRequestException("Xe này chỉ nhận Xu");
        await applyLedger(tx, playerId, [{ currency, delta: -BigInt(cost) }],
          "SHOP_BUY", { type: "vehicle-upgrade", id: `${kind}:${group}:${next}` }, ledgerKey);
        await tx.playerVehicle.update({ where, data: { upgrades: { ...levels, [group]: next } } });
        return this.list(playerId, tx);
      });
    });
    await this.notify(playerId);
    return result;
  }

  public async registerPlate(playerId: string, kind: VehicleCode) {
    const fleet = await this.table();
    const def = Object.hasOwn(fleet, kind) ? fleet[kind] : undefined;
    if (!def) throw new NotFoundException("Không có mẫu xe này");
    const series = plateSeries(def);
    if (!series.length) throw new BadRequestException("Xe đạp không cần biển số");
    await assertNearPoi(this.redis, playerId, def.soldAt);
    const state = await this.plateTransaction(async (tx) => {
      await lockPlayerRow(tx, playerId);
      const where = { playerId_kind: { playerId, kind } };
      const owned = await tx.playerVehicle.findUnique({ where });
      if (!owned) throw new NotFoundException("Bạn chưa sở hữu xe này");
      if (!owned.plateNumber) {
        const plate = await drawPlate(tx, series);
        await tx.playerVehicle.update({ where, data: { ...plate, registeredAt: new Date() } });
      }
      return this.list(playerId, tx);
    });
    await this.notify(playerId);
    return state;
  }

  private async plateTransaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    // A competing transaction can claim the same plate, even across series.
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        return await this.prisma.$transaction(work);
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"))
          throw error;
      }
    }
    throw new ConflictException("Biển vừa được cấp cho xe khác. Vui lòng bấm lại.");
  }

  private async selectionBlock(tx: Tx, playerId: string, nextVehicle?: VehicleCode | null) {
    const raw = await this.redis.get(`presence:${playerId}`);
    const presence: { riding?: boolean; vehicle?: string | null; exam?: { vehicle?: string | null } } | null =
      raw === null ? null : JSON.parse(raw);
    if (presence?.riding || presence?.vehicle || presence?.exam?.vehicle)
      return "Xuống xe trước khi đổi xe";
    const [order, exam] = await Promise.all([
      tx.shipperOrder.findFirst({
        where: { playerId, status: { in: [...SHIPPER_RUNNING] } },
        select: { id: true },
      }),
      tx.drivingExamAttempt.findFirst({
        where: { playerId, phase: { in: [DRIVING_EXAM_PHASE.THEORY, DRIVING_EXAM_PHASE.SAFETY, DRIVING_EXAM_PHASE.PRACTICE] } },
        select: { phase: true, license: true },
      }),
    ]);
    if (order) return "Hoàn thành hoặc hủy đơn Crab trước khi đổi xe";
    if (!exam) return null;
    if (presence?.exam || !nextVehicle ||
        (exam.phase !== DRIVING_EXAM_PHASE.THEORY && exam.phase !== DRIVING_EXAM_PHASE.SAFETY))
      return "Kết thúc lượt thi sát hạch trước khi đổi xe";

    // Lượt cũ có thể còn mở với xe sai hạng sau khi luật khóa đổi xe được cập nhật.
    const [{ activeVehicle }, fleet] = await Promise.all([
      tx.player.findUniqueOrThrow({ where: { id: playerId }, select: { activeVehicle: true } }),
      this.table(),
    ]);
    const currentClass = shipperClassForVehicle(activeVehicle ? fleet[activeVehicle] : undefined);
    if (currentClass !== SHIPPER_CLASS.BIKE && SHIPPER_CLASS_LICENSE[currentClass] === exam.license)
      return "Kết thúc lượt thi sát hạch trước khi đổi xe";

    const nextClass = shipperClassForVehicle(fleet[nextVehicle]);
    if (nextClass === SHIPPER_CLASS.BIKE || SHIPPER_CLASS_LICENSE[nextClass] !== exam.license)
      return `Hãy chọn xe đúng hạng để tiếp tục thi bằng ${exam.license}`;
    return null;
  }

  /** Đổi xe đang đi (chỉ xe đã sở hữu); null = cất xe. */
  public async setActive(playerId: string, kind: VehicleCode | null) {
    const result = await this.prisma.$transaction(async (tx) => {
      // Cùng khóa với thao tác nhận đơn Crab và đăng ký sát hạch.
      await lockPlayerRow(tx, playerId);
        const blocked = await this.selectionBlock(tx, playerId, kind);
      if (blocked) throw new ConflictException(blocked);
      if (kind) {
        const owned = await tx.playerVehicle.findUnique({
          where: { playerId_kind: { playerId, kind } },
        });
        if (!owned) throw new NotFoundException("Bạn chưa có xe này");
      }
      await tx.player.update({
        where: { id: playerId },
        data: { activeVehicle: kind },
      });
      return this.list(playerId, tx);
    });
    await this.notify(playerId);
    return result;
  }

  /** Nạp đầy xe đang chọn: đổ xăng xong ngay, sạc điện phải chờ chargeSeconds mới đi được. */
  public async refuel(
    playerId: string,
    stationCode: string,
    key: string,
    now = new Date(),
  ) {
    const fuel = FUEL_STATIONS[stationCode];
    if (!fuel) throw new NotFoundException("Không có trạm này");
    await assertNearPoi(this.redis, playerId, stationCode);
    const result = await withIdempotency(
      this.redis,
      "vehicle-refuel",
      playerId,
      key,
      (ledgerKey) =>
        this.prisma.$transaction(async (tx: Tx) => {
          const player = await lockPlayer(tx, playerId);
          const kind = player.activeVehicle;
          if (!kind) throw new BadRequestException("Bạn chưa chọn xe nào");
          const v = await tx.playerVehicle.findUniqueOrThrow({
            where: { playerId_kind: { playerId, kind } },
          });
          const table = await this.upgradedTable(kind, v.upgrades);
          const def = table[kind];
          if (!def) throw new BadRequestException("Mẫu xe không còn bán");
          if (def.energy !== fuel)
            throw new BadRequestException(
              fuel === "petrol"
                ? `${def.name} không đổ xăng, hãy tới trạm sạc`
                : `${def.name} không sạc điện, hãy tới cây xăng`,
            );
          if (v.chargeUntil && v.chargeUntil > now)
            throw new ConflictException("Xe đang sạc, chờ sạc xong nhé");
          const cost = refuelCost(kind, v.fuelM, table);
          if (cost <= 0) throw new BadRequestException("Xe đã đầy rồi");
          const wallet = await applyLedger(
            tx,
            playerId,
            [{ currency: "GOLD", delta: -BigInt(cost) }],
            "SHOP_BUY",
            { type: "refuel", id: stationCode },
            ledgerKey,
          );
          const wait = chargeSeconds(kind, v.fuelM, table);
          const chargeUntil = wait ? new Date(now.getTime() + wait * 1000) : null;
          await tx.playerVehicle.update({
            where: { playerId_kind: { playerId, kind } },
            data: { fuelM: def.rangeM, chargeUntil },
          });
          return {
            kind,
            fuelM: def.rangeM,
            chargeUntil: chargeUntil?.toISOString() ?? null,
            cost,
            remainingGold: Number(wallet.gold),
          };
        }),
    );
    await this.notify(playerId);
    return result;
  }

  /** Đang sạc thì trả Xu theo số giây còn lại để sạc xong ngay (đứng đâu cũng được, xe vẫn cắm ở trạm). */
  public async fastCharge(playerId: string, key: string, now = new Date()) {
    const result = await withIdempotency(
      this.redis,
      "vehicle-fast-charge",
      playerId,
      key,
      (ledgerKey) =>
        this.prisma.$transaction(async (tx: Tx) => {
          const player = await lockPlayer(tx, playerId);
          const kind = player.activeVehicle;
          const v = kind
            ? await tx.playerVehicle.findUnique({
                where: { playerId_kind: { playerId, kind } },
              })
            : null;
          const left = v?.chargeUntil
            ? Math.ceil((v.chargeUntil.getTime() - now.getTime()) / 1000)
            : 0;
          if (!kind || left <= 0)
            throw new BadRequestException("Xe không đang sạc");
          const cost = fastChargeCost(left);
          const wallet = await applyLedger(
            tx,
            playerId,
            [{ currency: "GOLD", delta: -BigInt(cost) }],
            "SHOP_BUY",
            { type: "fast_charge", id: kind },
            ledgerKey,
          );
          await tx.playerVehicle.update({
            where: { playerId_kind: { playerId, kind } },
            data: { chargeUntil: null },
          });
          return { kind, cost, remainingGold: Number(wallet.gold) };
        }),
    );
    await this.notify(playerId);
    return result;
  }

  /** Cạn xăng/pin giữa phố: nạp đủ chạy về trạm; mỗi ngày miễn phí freePerDay lần, sau đó trả Xu. */
  public async rescue(playerId: string, key: string, now = new Date()) {
    const { fuelM, freePerDay, priceXu } = FUEL_CONFIG.rescue;
    const usedKey = `vehicle-rescue:${playerId}:${getGameDayKey(now)}`;
    const result = await withIdempotency(this.redis, "vehicle-rescue", playerId, key, async (ledgerKey) => {
      return this.prisma.$transaction(async (tx: Tx) => {
        const player = await lockPlayer(tx, playerId);
        const kind = player.activeVehicle;
        const def = kind ? (await this.table())[kind] : undefined;
        if (!kind || !def || def.energy === "none")
          throw new BadRequestException("Xe này không cần cứu hộ");
        const v = await tx.playerVehicle.findUniqueOrThrow({
          where: { playerId_kind: { playerId, kind } },
        });
        // DB ghi chậm tối đa flushEveryM so với realtime nên coi dưới mức đó là đã cạn
        if (v.fuelM >= FUEL_CONFIG.flushEveryM) throw new BadRequestException("Xe vẫn còn xăng/pin");
        const used = Number((await this.redis.get(usedKey)) ?? 0);
        const cost = used < freePerDay ? 0 : priceXu;
        const wallet = cost
          ? await applyLedger(tx, playerId, [{ currency: "GOLD", delta: -BigInt(cost) }], "SHOP_BUY", { type: "vehicle_rescue", id: kind }, ledgerKey)
          : null;
        const next = Math.min(def.rangeM, fuelM);
        await tx.playerVehicle.update({
          where: { playerId_kind: { playerId, kind } },
          data: { fuelM: next, chargeUntil: null },
        });
        // Giữ khóa Player đến lúc ghi lượt miễn phí để lần cứu hộ song song đọc đúng quota.
        // shortcut: Redis giữ quota ngày, chuyển sang PostgreSQL nếu cần đồng bộ tuyệt đối với commit DB.
        if (!cost) await this.redis.incr(usedKey, 2 * 24 * 3600);
        return { kind, fuelM: next, cost, remainingGold: wallet ? Number(wallet.gold) : null,
          freeLeft: Math.max(0, freePerDay - used - 1) };
      });
    });
    await this.notify(playerId);
    return result;
  }
}

async function drawPlate(tx: Tx, series: readonly string[]) {
  // Prefixes are issued in ascending order. The composite index already tracks the latest one.
  const latest = await tx.playerVehicle.findFirst({
    where: { platePrefix: { in: [...series] } },
    orderBy: { platePrefix: "desc" },
    select: { platePrefix: true },
  });
  const start = latest?.platePrefix ? series.indexOf(latest.platePrefix) : 0;
  for (const platePrefix of series.slice(start)) {
    const candidates = Array.from({ length: 64 }, () => String(randomInt(PLATE_CAPACITY)).padStart(5, "0"));
    const exclusive = candidates.filter(isExclusivePlate);
    const taken = await tx.playerVehicle.findMany({
      where: {
        OR: [
          { platePrefix, plateNumber: { in: candidates } },
          ...(exclusive.length ? [{ plateNumber: { in: exclusive } }] : []),
        ],
      },
      select: { plateNumber: true },
    });
    const used = new Set(taken.map((row) => row.plateNumber));
    const free = candidates.find((n) => !used.has(n));
    if (free) return { platePrefix, plateNumber: free };

    // EXCEPT avoids repeated probes for the last few numbers in an almost-full series.
    const [slot] = await tx.$queryRaw<{ n: string }[]>`
      SELECT n FROM (
        SELECT lpad(i::text, 5, '0') AS n FROM generate_series(0, ${PLATE_CAPACITY}::int - 1) i
        EXCEPT
        SELECT plate_number FROM player_vehicles
        WHERE plate_prefix = ${platePrefix} OR plate_number ~ ${EXCLUSIVE_PLATE_ENDING.source}
          OR plate_number IN (${Prisma.join(EXCLUSIVE_PLATE_NUMBERS)})
      ) pool ORDER BY random() LIMIT 1`;
    if (slot) return { platePrefix, plateNumber: slot.n };
  }
  throw new ConflictException("Đã hết biển số cho loại xe này");
}
