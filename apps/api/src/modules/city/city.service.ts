import {
  BadRequestException,
  ConflictException,
  Injectable,
} from "@nestjs/common";
import { PrismaClient, Prisma, applyLedger } from "@avoria/database";
import type { TempleBlessingClaim, TempleBlessingStatus } from "@avoria/contracts";
import {
  RAINBOW, RAINBOW_CARD, RAINBOW_TITLE, LAKE_RAINBOW_SPOT,
  NGOC_SON_TEMPLE, NGOC_SON_TEMPLE_AT,
  NPCS,
  npcShiftAt,
  REST_CONFIG,
  TEA_MENU,
  type TeaMenuCode,
  affinityTier,
  getGameDayKey,
  getGameDayStart,
} from "@avoria/game-config";
import { rainbowWindowAt, templeBlessingFor } from "@avoria/domain";
import { addInventoryItem, countInventoryItem } from "../../common/inventory";
import { GameConfigService } from "../game-config/game-config.service";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { withIdempotency } from "../../common/idempotency";
import { changeEnergy, getEffectiveEnergy, lockPlayer } from "../../common/player-state";
import { assertNearPoi, isPresentNearPoi } from "../../common/poi-range";
import { gainServiceAffinity } from "../../common/affinity";

type Tx = Prisma.TransactionClient;

import { QuestService } from "../quest/quest.service";
@Injectable()
export class CityService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    private readonly redis: RedisTokenService,
    private readonly quest: QuestService,
  ) {}

  async claimRainbow(playerId: string, key: string, now = new Date()) {
    const window = rainbowWindowAt(now, (await this.config.get("weather")).data);
    if (!window) throw new BadRequestException("Hiện không có cầu vồng.");
    await assertNearPoi(this.redis, playerId, { at: LAKE_RAINBOW_SPOT, radius: RAINBOW.radius }, true);
    const inventory = (await this.config.get("inventory")).data;
    return withIdempotency(this.redis, "city-rainbow", playerId, key, () =>
      this.prisma.$transaction(async (tx) => {
        const claimed = await tx.player.updateMany({
          where: { id: playerId, OR: [{ lastRainbowStart: null }, { lastRainbowStart: { lt: window.start } }] },
          data: { lastRainbowStart: window.start },
        });
        if (!claimed.count) throw new ConflictException("Bạn đã nhận bưu thiếp lần này.");
        await addInventoryItem(tx, playerId, RAINBOW_CARD, 1, inventory);
        const cards = await countInventoryItem(tx, playerId, RAINBOW_CARD.code, true);
        const unlocked = cards >= RAINBOW.titleCount && (await tx.playerTitle.createMany({
          data: [{ playerId, titleCode: RAINBOW_TITLE.code }], skipDuplicates: true,
        })).count > 0;
        return { cards, unlocked };
      }),
    );
  }

  /** Lời chúc Đền Ngọc Sơn hôm nay; đã nhận thì trả lại đúng câu (tái tạo từ playerId + ngày game). */
  async templeBlessing(playerId: string, now = new Date()): Promise<TempleBlessingStatus> {
    const dayKey = getGameDayKey(now);
    const row = await this.prisma.player.findUnique({
      where: { id: playerId },
      select: { lastTempleBlessingDay: true },
    });
    // Cột DATE đọc về là 00:00 UTC nên lấy khóa ngày trực tiếp từ chuỗi ISO
    const claimedToday = row?.lastTempleBlessingDay?.toISOString().slice(0, 10) === dayKey;
    return { claimedToday, dayKey, blessing: claimedToday ? templeBlessingFor(playerId, dayKey) : null };
  }

  /** Xin lời chúc ở sân Đền Ngọc Sơn: 1 lần/ngày game (giờ VN), cộng Thể lực không vượt trần; không động đến Xu hay Phiếu. */
  async claimTempleBlessing(playerId: string, key: string, now = new Date()): Promise<TempleBlessingClaim> {
    await assertNearPoi(this.redis, playerId, { at: NGOC_SON_TEMPLE_AT, radius: NGOC_SON_TEMPLE.radius }, true);
    const dayKey = getGameDayKey(now);
    const today = new Date(`${dayKey}T00:00:00.000Z`);
    const { data: energyCfg } = await this.config.get("energy");
    return withIdempotency(this.redis, "city-temple-blessing", playerId, key, () =>
      this.prisma.$transaction(async (tx) => {
        const claimed = await tx.player.updateMany({
          where: { id: playerId, OR: [{ lastTempleBlessingDay: null }, { lastTempleBlessingDay: { lt: today } }] },
          data: { lastTempleBlessingDay: today },
        });
        if (!claimed.count) throw new ConflictException("Bạn đã nhận lời chúc hôm nay.");
        const energy = await changeEnergy(tx, playerId, NGOC_SON_TEMPLE.blessingEnergy, energyCfg, now);
        return { blessing: templeBlessingFor(playerId, dayKey), energy, dayKey };
      }),
    );
  }

  /** Nói chuyện với NPC đang đứng ở POI (theo lịch giờ VN): ghi npc_talk với mã NPC bỏ tiền tố "npc_". */
  public async talkNpc(playerId: string, poiCode: string, now = new Date()) {
    await assertNearPoi(this.redis, playerId, poiCode);
    const hour = (now.getUTCHours() + 7) % 24;
    const here = NPCS.filter((n) => npcShiftAt(n, hour)?.poi === poiCode);
    if (here.length) await this.prisma.$transaction(async (tx) => {
      // Tiến độ và Độ thân của lượt nói chuyện cùng ghi hoặc cùng hủy.
      for (const n of here) {
        await this.quest.track(playerId, "npc_talk", 1, n.code.replace(/^npc_/, ""), tx, now);
        await gainServiceAffinity(tx, playerId, n.code, now);
      }
    });
    return { npcs: here.map((n) => n.code) };
  }

  /** Độ thân với từng NPC đã quen: điểm, mốc hiện tại, mốc kế tiếp. */
  public async affinity(playerId: string) {
    const rows = await this.prisma.npcAffinity.findMany({ where: { playerId }, orderBy: { points: "desc" } });
    return rows.map((r) => ({ npc: r.npcCode, points: r.points, ...affinityTier(r.points) }));
  }

  /** Gội đầu ở Tiệm Gội Đầu Chị Ngân (Lv 7): trả Xu, Sạch sẽ về đầy, cộng Tâm trạng qua sự kiện hair_wash. */
  public async salonWash(playerId: string, idempotencyKey: string, now = new Date()) {
    await assertNearPoi(this.redis, playerId, "tiem_goi_dau");
    const { needs } = (await this.config.get("energy")).data;
    return withIdempotency(this.redis, "city-salon", playerId, idempotencyKey, (ledgerKey) =>
      this.prisma.$transaction(async (tx: Tx) => {
        const player = await lockPlayer(tx, playerId);
        if (player.level < needs.clean.unlockLevel)
          throw new BadRequestException(`Tiệm gội mở ở Cấp ${needs.clean.unlockLevel}`);
        const wallet = await applyLedger(
          tx,
          playerId,
          [{ currency: "GOLD", delta: -BigInt(needs.clean.salonPriceXu) }],
          "SALON_WASH",
          { type: "salon", id: "tiem_goi_dau" },
          ledgerKey,
        );
        await tx.player.update({ where: { id: playerId }, data: { clean: needs.max } });
        await this.quest.track(playerId, "hair_wash", 1, undefined, tx, now);
        await gainServiceAffinity(tx, playerId, "chi_ngan", now);
        return { clean: needs.max, remainingGold: Number(wallet.gold) };
      }),
    );
  }

  /**
   * Bắt đầu 1 khối nghỉ 10 phút hồi Thể lực ×2 tại Trà Đá Bà Tư (trả giá món trong TEA_MENU) hoặc Công Viên Bến Sen (Lv 13, miễn phí).
   * Thể lực thưởng của món và bonus ngồi cùng bạn cộng ngay sau khi đã chốt lượt nghỉ, trong cùng transaction.
   */
  public async startRest(
    playerId: string,
    poiCode: "tra_da_ba_tu" | "cong_vien",
    idempotencyKey: string,
    now = new Date(),
    item: TeaMenuCode = "tra_da",
  ) {
    if (poiCode !== "tra_da_ba_tu" && item !== "tra_da") {
      throw new BadRequestException("Chỉ gọi món được ở quán Trà Đá Bà Tư");
    }
    const dish = TEA_MENU[item];
    await assertNearPoi(this.redis, playerId, poiCode);
    const { data: energyCfg } = await this.config.get("energy");
    return withIdempotency(
      this.redis,
      `city-rest-${poiCode}`,
      playerId,
      idempotencyKey,
      (ledgerKey) =>
        this.prisma.$transaction(async (tx: Tx) => {
          const player = await lockPlayer(tx, playerId);
          if (poiCode === "cong_vien" && player.level < REST_CONFIG.parkUnlockLevel) {
            throw new BadRequestException(
              `Ghế đá Công Viên mở ở Cấp ${REST_CONFIG.parkUnlockLevel}`,
            );
          }
          if (player.restUntil && player.restUntil > now) {
            throw new BadRequestException("Đang trong lượt nghỉ, chờ hết lượt rồi bấm lại");
          }
          const dayStart = getGameDayStart(now);
          const used =
            player.restDay?.getTime() === dayStart.getTime()
              ? player.restMinutesToday
              : 0;
          if (used + REST_CONFIG.blockMinutes > REST_CONFIG.maxMinutesPerDay) {
            throw new BadRequestException(
              `Hôm nay đã nghỉ đủ ${REST_CONFIG.maxMinutesPerDay} phút`,
            );
          }

          // Chốt phần hồi trước đó và kiểm Thể lực trước khi trừ Xu / tính phút nghỉ
          const eff = await getEffectiveEnergy(tx, player, energyCfg, now);
          if (eff.newEnergy >= player.maxEnergy) {
            throw new BadRequestException("Thể lực đang đầy, chưa cần nghỉ ngơi");
          }

          let remainingGold: number | undefined;
          let companion: { name: string } | null = null;
          if (poiCode === "tra_da_ba_tu") {
            const wallet = await applyLedger(
              tx,
              playerId,
              [{ currency: "GOLD", delta: -BigInt(dish.priceXu) }],
              "REST_BUY",
              { type: "rest", id: poiCode },
              ledgerKey,
            );
            remainingGold = Number(wallet.gold);
            // Uống trà quán Bà Tư là khách quen của bà
            await gainServiceAffinity(tx, playerId, "npc_ba_tu", now);
            companion = await this.seatedCompanion(tx, playerId, poiCode, now);
          }

          const restUntil = new Date(
            now.getTime() + REST_CONFIG.blockMinutes * 60_000,
          );
          const restMinutesToday = used + REST_CONFIG.blockMinutes;
          await tx.player.update({
            where: { id: playerId },
            data: {
              energy: eff.newEnergy,
              energyUpdatedAt: eff.anchor,
              restUntil,
              restMinutesToday,
              restDay: dayStart,
            },
          });
          // Cộng sau lượt chốt ở trên để changeEnergy không ghi đè energy/energyUpdatedAt của lượt nghỉ
          const bonus = dish.energy + (companion ? REST_CONFIG.companionEnergy : 0);
          if (bonus > 0) await changeEnergy(tx, playerId, bonus, energyCfg, now);
          // Ngồi nghỉ là sự kiện seat_sit: tính nhiệm vụ (S13) và cộng Tâm trạng
          await this.quest.track(playerId, "seat_sit", 1, poiCode, tx, now);
          return {
            poiCode,
            restUntil,
            restMinutesToday,
            maxMinutesPerDay: REST_CONFIG.maxMinutesPerDay,
            remainingGold,
            companion,
          };
        }),
    );
  }

  /** Bạn bè (đã chấp nhận) hoặc vợ/chồng đang trong lượt nghỉ và đứng trong vùng quán; chỉ đọc, không ghi vào người kia. */
  private async seatedCompanion(tx: Tx, playerId: string, poiCode: string, now: Date) {
    const pair = { OR: [{ playerAId: playerId }, { playerBId: playerId }] };
    const [friends, marriage] = await Promise.all([
      tx.friendship.findMany({ where: { ...pair, state: "ACCEPTED" }, select: { playerAId: true, playerBId: true } }),
      tx.marriage.findFirst({ where: { ...pair, divorcedAt: null }, select: { playerAId: true, playerBId: true } }),
    ]);
    const other = ({ playerAId, playerBId }: { playerAId: string; playerBId: string }) =>
      playerAId === playerId ? playerBId : playerAId;
    const ids = [...new Set([...friends.map(other), ...(marriage ? [other(marriage)] : [])])];
    if (!ids.length) return null;
    const resting = await tx.player.findMany({
      where: { id: { in: ids }, restUntil: { gt: now } },
      select: { id: true, displayName: true },
      orderBy: { id: "asc" },
    });
    for (const p of resting) {
      if (await isPresentNearPoi(this.redis, p.id, poiCode)) return { name: p.displayName };
    }
    return null;
  }
}
