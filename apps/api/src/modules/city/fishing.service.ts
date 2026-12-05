import { BadRequestException, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { PrismaClient, Prisma, applyLedger } from "@avoria/database";
import { FISHING_CONFIG as F, rollCast } from "@avoria/game-config";
import { withAnalyticsTransaction } from "../analytics/record-event";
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
interface Cast { castId: string; biteAt: number; hour: number }
const key = (playerId: string) => `fishing:${playerId}`;
const FISHING_POIS = [F.poi, F.eastPoi] as const;
const hourVN = (now: Date) => (now.getUTCHours() + 7) % 24;

/**
 * Câu cá (PD-12): quăng trừ Thể lực + 1 mồi, server giữ giờ cắn trong Redis; kéo đúng cửa sổ thì cá vào túi.
 * ponytail: REST thay cho fishing:* qua realtime — server vẫn tự giữ giờ cắn, chuyển sang socket khi cần chống bot kéo tự động.
 */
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
  public async cast(playerId: string, now = new Date()) {
    await assertNearPoi(this.redis, playerId, FISHING_POIS, { outdoorsOnly: true });
    const energy = (await this.config.get("energy")).data;
    const castId = randomUUID();
    const left = await this.prisma.$transaction(async (tx: Tx) => {
      await this.requireLevel(tx, playerId);
      if ((await countInventoryItem(tx, playerId, F.bait.code)) < 1)
        throw new BadRequestException({ code: "NO_BAIT", message: "Hết mồi rồi, mua thêm mồi giun nhé" });
      await removeInventoryItem(tx, playerId, F.bait.code, 1);
      await changeEnergy(tx, playerId, -F.energyCost, energy, now);
      return countInventoryItem(tx, playerId, F.bait.code);
    });
    // Giờ chờ chỉ bắt đầu sau khi đã trừ mồi và Thể lực thành công.
    const castAt = new Date();
    const hour = hourVN(castAt);
    const { biteMs } = rollCast(castId, hour, F, F.unlockLevel);
    const cast: Cast = { castId, biteAt: +castAt + biteMs, hour };
    const ttl = Math.ceil((biteMs + F.reelWindowMs + F.latencyGraceMs) / 1000) + 5;
    await this.redis.set(key(playerId), JSON.stringify(cast), ttl);
    const replyAt = Date.now();
    return {
      castId,
      biteInMs: Math.max(0, cast.biteAt - replyAt),
      reelWindowMs: Math.max(0, cast.biteAt + F.reelWindowMs - Math.max(cast.biteAt, replyAt)),
      bait: left,
    };
  }

  /** Kéo cần: trong [biteAt, biteAt + cửa sổ + bù trễ] thì nhận cá; sớm/muộn thì mất lượt. */
  public async reel(playerId: string, castId: string, now = new Date()) {
    // rời chỗ câu thì lượt này mất (cast hết hạn theo TTL)
    await assertNearPoi(this.redis, playerId, FISHING_POIS, { outdoorsOnly: true });
    return withIdempotency(this.redis, "fishing-reel", playerId, castId, async () => {
      const raw = await this.redis.get(key(playerId));
      const cast = raw ? (JSON.parse(raw) as Cast | null) : null;
      if (!raw || !cast || cast.castId !== castId)
        throw new BadRequestException({ code: "NO_CAST", message: "Chưa quăng câu hoặc lượt đã hết" });
      const result = await this.resolveReel(playerId, cast, now);
      // Chỉ kết thúc lượt đã kéo. Nếu Redis lỗi sau commit, để key tự hết hạn và giữ biên nhận.
      await this.redis.replaceCacheValue(key(playerId), raw, "null", 1).catch(() => undefined);
      return result;
    });
  }

  private async resolveReel(playerId: string, cast: Cast, now: Date) {
    const t = now.getTime();
    if (t < cast.biteAt) return { result: "early" as const };
    if (t > cast.biteAt + F.reelWindowMs + F.latencyGraceMs) return { result: "late" as const };

    const [inv, energy] = await Promise.all([this.config.get("inventory"), this.config.get("energy")]);
    return withAnalyticsTransaction(this.prisma, async (tx: Tx) => {
      const { level } = await this.requireLevel(tx, playerId);
      const { fish } = rollCast(cast.castId, cast.hour, F, level);
      if (!fish) return { result: "junk" as const };
      await addInventoryItem(tx, playerId, { code: fish.code, name: fish.name, type: "MATERIAL", sellPriceGold: fish.sellXu, isTradeable: !fish.rare }, 1, inv.data);
      const { player, xp } = await grantXp(tx, playerId, fish.xp, energy.data.needs);
      await this.quest.track(playerId, "fish_catch", 1, fish.code, tx, now);
      await recordCollection(tx, playerId, fish.code, 1);
      await gainServiceAffinity(tx, playerId, "npc_ong_nam", now);
      return { result: "catch" as const, fish: { code: fish.code, name: fish.name, weightKg: fish.weightKg, rare: fish.rare }, xpGained: xp, newLevel: player.level };
    });
  }

  private async requireLevel(tx: Tx, playerId: string) {
    const p = await lockPlayer(tx, playerId);
    if (p.level < F.unlockLevel) throw new BadRequestException(`Câu cá mở ở Cấp ${F.unlockLevel}`);
    return p;
  }
}
