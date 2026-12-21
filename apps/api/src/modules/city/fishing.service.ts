import { BadRequestException, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { PrismaClient, Prisma, applyLedger } from "@avoria/database";
import { FISHING_CONFIG as F, FISHING_SPECIES, FISHING_FIGHT, fishTrophy, rollCast, simulateFishingFight, type CastResult } from "@avoria/game-config";
import { ANALYTICS_EVENT, FISHING_RESULT as RESULT, type FishingCastResponse, type FishingHookResponse, type FishingLogResponse, type FishingReelRequest, type FishingReelResponse } from "@avoria/contracts";
import { recordEvent, withAnalyticsTransaction } from "../analytics/record-event";
import { GameConfigService } from "../game-config/game-config.service";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { QuestService } from "../quest/quest.service";
import { withIdempotency } from "../../common/idempotency";
import { changeEnergy, grantXp, lockPlayer } from "../../common/player-state";
import { addInventoryItem, countInventoryItem, removeInventoryItem } from "../../common/inventory";
import { assertNearPoi } from "../../common/poi-range";
import { gainServiceAffinity } from "../../common/affinity";
import { recordCollection } from "../retention/retention.service";

type Tx = Prisma.TransactionClient;
interface Cast {
  castId: string;
  biteAt: number;
  fish: (NonNullable<CastResult["fish"]> & { trophy: string }) | null;
}
const key = (playerId: string) => `fishing:${playerId}`;
const hookKey = (playerId: string, castId: string) => `fishing-hook:${playerId}:${castId}`;
const FISHING_POIS = [F.poi, F.eastPoi] as const;
const hourVN = (now: Date) => (now.getUTCHours() + 7) % 24;

@Injectable()
export class FishingService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    private readonly redis: RedisTokenService,
    private readonly quest: QuestService,
  ) {}

  /** Mua 1 gói mồi (packSize mồi) tại khu câu. */
  public async buyBait(playerId: string, idempotencyKey: string) {
    await assertNearPoi(this.redis, playerId, FISHING_POIS, { outdoorsOnly: true });
    const inv = (await this.config.get("inventory")).data;
    return withIdempotency(this.redis, "fishing-bait", playerId, idempotencyKey, (ledgerKey) =>
      this.prisma.$transaction(async (tx: Tx) => {
        await this.requireLevel(tx, playerId);
        const wallet = await applyLedger(tx, playerId, [{ currency: "GOLD", delta: -BigInt(F.bait.packPriceXu) }], "BAIT_BUY", { type: "fishing", id: F.bait.code }, ledgerKey);
        await addInventoryItem(tx, playerId, { code: F.bait.code, name: F.bait.name, type: "MATERIAL", isTradeable: false }, F.bait.packSize, inv);
        return { bait: await countInventoryItem(tx, playerId, F.bait.code), remainingGold: Number(wallet.gold) };
      }),
    );
  }

  /** Quăng câu: trừ Thể lực + 1 mồi, trả giờ cắn. Lượt cũ chưa kéo thì bị thay. */
  public async cast(playerId: string, idempotencyKey: string, now = new Date()): Promise<FishingCastResponse> {
    return withIdempotency(this.redis, "fishing-cast", playerId, idempotencyKey, () =>
      this.startCast(playerId, now),
    );
  }

  private async startCast(playerId: string, now: Date): Promise<FishingCastResponse> {
    await assertNearPoi(this.redis, playerId, FISHING_POIS, { outdoorsOnly: true });
    const [{ data: energy }, { data: fishing }] = await Promise.all([
      this.config.get("energy"),
      this.config.get("fishing"),
    ]);
    const castId = randomUUID();
    const { bait, level } = await this.prisma.$transaction(async (tx: Tx) => {
      const { level, inventoryCapacity } = await this.requireLevel(tx, playerId);
      const occupied = await tx.inventoryItem.count({ where: { playerId, storageType: "INVENTORY" } });
      if (occupied >= inventoryCapacity)
        throw new BadRequestException({ code: "INVENTORY_FULL", message: "Hãy để trống một ô túi đồ trước khi câu cá" });
      if ((await countInventoryItem(tx, playerId, F.bait.code)) < 1)
        throw new BadRequestException({ code: "NO_BAIT", message: "Hết mồi rồi, mua thêm mồi giun nhé" });
      await removeInventoryItem(tx, playerId, F.bait.code, 1);
      await changeEnergy(tx, playerId, -F.energyCost, energy, now);
      return { bait: await countInventoryItem(tx, playerId, F.bait.code), level };
    });
    // Giờ chờ chỉ bắt đầu sau khi đã trừ mồi và Thể lực thành công.
    const castAt = new Date();
    // Mã gửi cho client không dùng làm seed rút cá.
    const { biteMs, fish } = rollCast(randomUUID(), hourVN(castAt), F, level);
    const cast: Cast = { castId, biteAt: +castAt + biteMs, fish: fish && { ...fish, trophy: fishTrophy(fish, fishing).name } };
    const ttl = Math.ceil((biteMs + F.reelWindowMs + F.fight.durationMs + 2 * F.networkGraceMs) / 1000) + 5;
    recordEvent(this.prisma, playerId, {
      name: ANALYTICS_EVENT.FISHING_CAST,
      payload: { castId, deadlineMs: cast.biteAt + F.reelWindowMs + F.fight.durationMs + 2 * F.networkGraceMs },
    }, castAt);
    await this.redis.set(key(playerId), JSON.stringify(cast), ttl);
    const replyAt = Date.now();
    return {
      castId,
      biteInMs: Math.max(0, cast.biteAt - replyAt),
      reelWindowMs: Math.max(0, cast.biteAt + F.reelWindowMs - Math.max(cast.biteAt, replyAt)),
      bait,
    };
  }

  public async hook(playerId: string, castId: string, now = new Date()): Promise<FishingHookResponse> {
    await assertNearPoi(this.redis, playerId, FISHING_POIS, { outdoorsOnly: true });
    return withIdempotency(this.redis, "fishing-hook", playerId, castId, async (): Promise<FishingHookResponse> => {
      const { cast, raw } = await this.requireCast(playerId, castId);
      if (+now >= cast.biteAt && +now <= cast.biteAt + F.reelWindowMs + F.networkGraceMs) {
        const ttl = Math.ceil((F.fight.durationMs + F.networkGraceMs) / 1000) + 5;
        await this.redis.set(hookKey(playerId, castId), String(+now), ttl);
        recordEvent(this.prisma, playerId, {
          name: ANALYTICS_EVENT.FISHING_HOOK, payload: { castId, result: RESULT.HOOKED },
        }, now);
        return { result: RESULT.HOOKED };
      }
      await this.redis.replaceCacheValue(key(playerId), raw, "null", 1).catch(() => undefined);
      const result = +now < cast.biteAt ? RESULT.EARLY : RESULT.LATE;
      recordEvent(this.prisma, playerId, {
        name: ANALYTICS_EVENT.FISHING_HOOK, payload: { castId, result },
      }, now);
      return { result };
    });
  }

  public async reel(playerId: string, body: FishingReelRequest, now = new Date()): Promise<FishingReelResponse> {
    await assertNearPoi(this.redis, playerId, FISHING_POIS, { outdoorsOnly: true });
    return withIdempotency(this.redis, "fishing-reel", playerId, body.castId, async (): Promise<FishingReelResponse> => {
      const { cast, raw } = await this.requireCast(playerId, body.castId);
      const hookedAt = await this.redis.get(hookKey(playerId, body.castId));
      if (!hookedAt) throw new BadRequestException("Chưa giật cần khi cá cắn");

      const realElapsed = +now - Number(hookedAt);
      const { elapsedMs, switchesMs } = body;
      const report = (result: FishingReelResponse["result"]) => {
        const caught = result === RESULT.CATCH ? cast.fish : null;
        recordEvent(this.prisma, playerId, {
          name: ANALYTICS_EVENT.FISHING_REEL,
          payload: { castId: cast.castId, result, fish: caught?.code ?? null, valueXu: caught?.sellXu ?? 0 },
        }, now);
      };
      if (realElapsed > F.fight.durationMs + F.networkGraceMs) {
        report(RESULT.ESCAPED);
        return { result: RESULT.ESCAPED };
      }
      if (elapsedMs > F.fight.durationMs || realElapsed < elapsedMs - F.latencyGraceMs)
        throw new BadRequestException("Thời gian giằng co không hợp lệ");

      const { status } = simulateFishingFight(elapsedMs, switchesMs);
      if (status === FISHING_FIGHT.ACTIVE) throw new BadRequestException("Lượt giằng co chưa kết thúc");
      const result: FishingReelResponse = status === FISHING_FIGHT.LANDED
        ? await this.rewardCatch(playerId, cast.fish, now)
        : { result: status === FISHING_FIGHT.SNAPPED ? RESULT.SNAPPED : RESULT.ESCAPED };
      report(result.result);
      // Chỉ kết thúc lượt đã kéo. Nếu Redis lỗi sau commit, để key tự hết hạn và giữ biên nhận.
      await this.redis.replaceCacheValue(key(playerId), raw, "null", 1).catch(() => undefined);
      return result;
    });
  }

  public async log(playerId: string): Promise<FishingLogResponse> {
    const rows = await this.prisma.collectionEntry.findMany({
      where: { playerId, itemCode: { in: FISHING_SPECIES.map(({ code }) => code) } },
      select: { itemCode: true, bestFishWeightGrams: true },
    });
    const records = new Map(rows.map((row) => [row.itemCode, row]));
    return FISHING_SPECIES.flatMap(({ code, name }) => {
      const row = records.get(code);
      return row ? [{ code, name, bestWeightKg: row.bestFishWeightGrams === null ? null : row.bestFishWeightGrams / 1000 }] : [];
    });
  }

  private async requireCast(playerId: string, castId: string) {
    const raw = await this.redis.get(key(playerId));
    const cast = raw ? (JSON.parse(raw) as Cast | null) : null;
    if (!raw || !cast || cast.castId !== castId || cast.fish === undefined)
      throw new BadRequestException({ code: "NO_CAST", message: "Chưa quăng câu hoặc lượt đã hết" });
    return { cast, raw };
  }

  private async rewardCatch(playerId: string, fish: Cast["fish"], now: Date): Promise<FishingReelResponse> {
    if (!fish) return { result: RESULT.JUNK };
    const [inv, energy] = await Promise.all([this.config.get("inventory"), this.config.get("energy")]);
    return withAnalyticsTransaction(this.prisma, async (tx: Tx) => {
      await this.requireLevel(tx, playerId);
      await addInventoryItem(tx, playerId, { code: fish.code, name: fish.name, type: "MATERIAL", sellPriceGold: fish.sellXu, isTradeable: !fish.rare }, 1, inv.data);
      const { player, xp } = await grantXp(tx, playerId, fish.xp, energy.data.needs);
      await this.quest.track(playerId, "fish_catch", 1, fish.code, tx, now);
      await recordCollection(tx, playerId, fish.code, 1);
      const grams = Math.round(fish.weightKg * 1000);
      const best = await tx.collectionEntry.updateMany({
        where: { playerId, itemCode: fish.code, OR: [{ bestFishWeightGrams: null }, { bestFishWeightGrams: { lt: grams } }] },
        data: { bestFishWeightGrams: grams },
      });
      await gainServiceAffinity(tx, playerId, "npc_ong_nam", now);
      return { result: RESULT.CATCH, fish: { code: fish.code, name: fish.name, weightKg: fish.weightKg, rare: fish.rare, trophy: fish.trophy }, xpGained: xp, newLevel: player.level, personalBest: best.count === 1 };
    });
  }

  private async requireLevel(tx: Tx, playerId: string) {
    const p = await lockPlayer(tx, playerId);
    if (p.level < F.unlockLevel) throw new BadRequestException(`Câu cá mở ở Cấp ${F.unlockLevel}`);
    return p;
  }
}
