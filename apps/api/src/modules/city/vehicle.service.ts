import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaClient, Prisma, applyLedger } from "@avoria/database";
import {
  FUEL_CONFIG,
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
import { DRIVING_EXAM_PHASE, SHIPPER_RUNNING, type PlayerVehicleView } from "@avoria/contracts";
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

  public async list(playerId: string, db: Tx | PrismaClient = this.prisma) {
    const p = await db.player.findUniqueOrThrow({
      where: { id: playerId },
      select: { activeVehicle: true, vehicles: true },
    });
    return {
      active: p.activeVehicle ?? null,
      vehicles: p.vehicles.map(
        (v): PlayerVehicleView => ({
          kind: v.kind,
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
        this.prisma.$transaction(async (tx: Tx) => {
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
          await tx.playerVehicle.create({
            data: { playerId, kind, fuelM: def.rangeM },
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
          const table = await this.table();
          const def = table[kind];
          if (!def) throw new BadRequestException("Mẫu xe không còn bán");
          if (def.energy !== fuel)
            throw new BadRequestException(
              fuel === "petrol"
                ? `${def.name} không đổ xăng, hãy tới trạm sạc`
                : `${def.name} không sạc điện, hãy tới cây xăng`,
            );
          const v = await tx.playerVehicle.findUniqueOrThrow({
            where: { playerId_kind: { playerId, kind } },
          });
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
