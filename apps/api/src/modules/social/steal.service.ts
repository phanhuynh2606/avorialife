import { ANALYTICS_EVENT } from "@avoria/contracts";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import { resolvePlotStatus, resolveStoredPlotWeather } from "@avoria/domain";
import { PrismaClient, Prisma, applyLedger } from "@avoria/database";
import {
  GameplayConfig,
  getGameDayStart,
  hashUnit,
  stealCap,
  HOUR_MS,
} from "@avoria/game-config";
import { recordEvent, withAnalyticsTransaction } from "../analytics/record-event";
import { GameConfigService } from "../game-config/game-config.service";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { withIdempotency } from "../../common/idempotency";
import {
  changeEnergy,
  grantXp,
  lockPlayer,
  lockPlayerRow,
} from "../../common/player-state";
import { addInventoryItem } from "../../common/inventory";
import { assertNearPoi } from "../../common/poi-range";
import { QuestService } from "../quest/quest.service";

type Tx = Prisma.TransactionClient;
type StealTarget = { plotIndex: number } | { treeCode: string };

@Injectable()
export class StealService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    @Optional() private readonly redis?: RedisTokenService,
    @Optional() private readonly quest?: QuestService,
  ) {}

  private steal() {
    return this.config.get("steal").then((c) => c.data);
  }

  /**
   * Vặt trộm 1 đơn vị từ ô đã chín hoặc cây có quả của vườn khác (PD-05). Chó canh quyết định bằng hash nên thử lại
   * không đổi kết quả; bị bắt thì nộp phạt (nửa cho chủ vườn, nửa đốt), không lấy được đồ.
   */
  public async stealFrom(meId: string, username: string, target: StealTarget) {
    const cfg = await this.steal();
    const [{ data: energyCfg }, { data: inv }] = await Promise.all([
      this.config.get("energy"),
      this.config.get("inventory"),
    ]);
    const owner = await this.prisma.player.findUnique({ where: { username } });
    if (!owner || owner.id === meId)
      throw new NotFoundException("Không tìm thấy vườn");
    const now = new Date();
    const since = getGameDayStart(now);

    const result = await withAnalyticsTransaction(this.prisma, async (tx) => {
      // Khóa theo thứ tự id: kẻ trộm (Thể lực, Xu) và chủ vườn (ô đất, Xu phạt) không deadlock
      for (const id of [meId, owner.id].sort()) await lockPlayerRow(tx, id);
      const me = await lockPlayer(tx, meId);
      if (me.spouseId === owner.id)
        throw new BadRequestException("Không thể vặt trộm tài sản của bạn đời");
      // Bảo vệ tân thủ: cả hai cùng phải đủ cấp
      if (me.level < cfg.unlockLevel || owner.level < cfg.unlockLevel)
        throw new BadRequestException({
          message: `Vặt trộm chỉ giữa người chơi từ Cấp ${cfg.unlockLevel}`,
          code: "LEVEL_TOO_LOW",
        });
      const block = await tx.playerBlock.findFirst({
        where: {
          OR: [
            { blockerId: meId, blockedId: owner.id },
            { blockerId: owner.id, blockedId: meId },
          ],
        },
      });
      if (block)
        throw new ForbiddenException({
          message: "Không thể tương tác với người này",
          code: "BLOCKED",
        });

      const mine = (kind: string[], where: Prisma.FarmInteractionWhereInput) =>
        tx.farmInteraction.count({
          where: { ...where, kind: { in: kind }, createdAt: { gte: since } },
        });
      if (
        (await mine(["STEAL_CAUGHT"], { actorId: meId })) >=
        cfg.caughtLockPerDay
      )
        throw new BadRequestException({
          message: "Bị bắt quá nhiều lần, hôm nay không vặt trộm được nữa",
          code: "STEAL_LOCKED",
        });
      const tries = ["STEAL", "STEAL_CAUGHT"];
      if ((await mine(tries, { actorId: meId })) >= cfg.perDay)
        throw this.limit(`vặt trộm hôm nay (${cfg.perDay})`);
      if (
        (await mine(tries, { actorId: meId, ownerId: owner.id })) >=
        cfg.perFarmPerDay
      )
        throw this.limit(`vặt trộm vườn này hôm nay (${cfg.perFarmPerDay})`);
      if (
        (await mine(["STEAL"], { ownerId: owner.id })) >=
        cfg.maxLossPerFarmPerDay
      )
        throw this.limit("vườn này bị mất hôm nay");

      const t = await this.target(tx, owner.id, target, now);
      if (t.stolenCount >= stealCap(t.baseYield, cfg))
        throw new BadRequestException("Không còn gì để vặt");
      // Mỗi kẻ trộm chỉ 1 lần/ô (cây)/vụ, kể cả lần bị bắt
      const again = await tx.farmInteraction.findFirst({
        where: {
          actorId: meId,
          ownerId: owner.id,
          kind: { in: tries },
          AND: [
            { detail: { path: ["spot"], equals: t.spot } },
            { detail: { path: ["cycle"], equals: t.cycle } },
          ],
        },
        select: { id: true },
      });
      if (again) throw new ConflictException("Đã vặt chỗ này vụ này rồi");

      await changeEnergy(tx, meId, -cfg.energyCost, energyCfg, now);

      const dog = await tx.guardDog.findUnique({
        where: { playerId: owner.id },
      });
      const tier = dog?.fedUntil && dog.fedUntil > now ? dog.tier : 0;
      const chance = tier ? (cfg.dog.tiers[tier - 1]?.catchChance ?? 0) : 0;
      const caught =
        hashUnit(`${meId}:${owner.id}:${t.spot}:${t.cycle}`) < chance;
      if (caught) return this.caught(tx, me, owner.id, t.spot, t.cycle, cfg);

      // Ghi có điều kiện: 2 kẻ trộm song song không vượt trần bị trộm
      if (!(await t.take()))
        throw new ConflictException("Vừa thay đổi, thử lại");
      await addInventoryItem(tx, meId, t.product, 1, inv);
      await tx.farmInteraction.create({
        data: {
          ownerId: owner.id,
          actorId: meId,
          kind: "STEAL",
          detail: {
            spot: t.spot,
            cycle: t.cycle,
            itemCode: t.product.code,
            quantity: 1,
          },
        },
      });
      return { caught: false, itemCode: t.product.code, quantity: 1 };
    });
    recordEvent(this.prisma, meId, { name: ANALYTICS_EVENT.STEAL, payload: {} }, now);
    return result;
  }

  // Chỗ bị trộm: ô đất đã chín (chưa héo) hoặc cây ăn quả đang có quả; cycle định danh vụ/lứa hiện tại
  private async target(
    tx: Tx,
    ownerId: string,
    target: StealTarget,
    now: Date,
  ) {
    if ("treeCode" in target) {
      const { data } = await this.config.get("trees");
      const tree = data.trees.find((x) => x.code === target.treeCode);
      const slot = await tx.treeSlot.findUnique({
        where: {
          playerId_treeCode: { playerId: ownerId, treeCode: target.treeCode },
        },
      });
      if (!tree || !slot || slot.readyAt > now)
        throw new BadRequestException("Cây này chưa có quả");
      if (!tree.stealable)
        throw new BadRequestException(`${tree.name} không vặt được`);
      return {
        spot: `tree:${tree.code}`,
        cycle: slot.readyAt.toISOString(),
        baseYield: tree.yield,
        stolenCount: slot.stolenCount,
        product: {
          code: tree.productCode,
          name: tree.productName,
          type: "CROP" as const,
          sellPriceGold: tree.sellXuPerUnit,
          isTradeable: tree.tradeable,
        },
        take: async () =>
          (
            await tx.treeSlot.updateMany({
              where: {
                id: slot.id,
                readyAt: slot.readyAt,
                stolenCount: slot.stolenCount,
              },
              data: { stolenCount: { increment: 1 } },
            })
          ).count > 0,
      };
    }
    const { data: care } = await this.config.get("care");
    const plot = await tx.farmPlot.findFirst({
      where: { home: { playerId: ownerId }, plotIndex: target.plotIndex },
    });
    if (
      !plot?.cropKey ||
      !plot.plantedAt ||
      !plot.harvestDueAt ||
      plot.status !== "GROWING"
    )
      throw new BadRequestException("Ô này chưa có nông sản chín");
    const resolved = await resolveStoredPlotWeather(this.config, plot, now, care);
    if (resolvePlotStatus(resolved.plot, now, care) !== "READY")
      throw new BadRequestException("Ô này chưa có nông sản chín");
    const [{ data: crops }, { data: market }] = await Promise.all([
      this.config.get("crops", plot.configVersion),
      this.config.get("crops"),
    ]);
    const crop = crops[plot.cropKey];
    if (!crop) throw new BadRequestException("Cây không xác định");
    const price = market[plot.cropKey] ?? crop;
    return {
      spot: `plot:${plot.plotIndex}`,
      cycle: plot.plantedAt.toISOString(),
      baseYield: crop.harvestQuantity,
      stolenCount: plot.stolenCount,
      product: {
        code: crop.productCode,
        name: price.name,
        type: "CROP" as const,
        sellPriceGold: price.sellXuPerUnit,
      },
      take: async () =>
        (
          await tx.farmPlot.updateMany({
            where: {
              id: plot.id,
              plantedAt: plot.plantedAt,
              harvestDueAt: plot.harvestDueAt,
              stolenCount: plot.stolenCount,
            },
            data: { stolenCount: { increment: 1 } },
          })
        ).count > 0,
    };
  }

  private limit(what: string) {
    return new BadRequestException({
      message: `Đã đạt giới hạn ${what}`,
      code: "DAILY_LIMIT_REACHED",
    });
  }

  // Bị chó bắt: phạt min(base + perLevel × cấp, trần, Xu hiện có); chủ vườn nhận phần chia + XP (có trần/ngày)
  private async caught(
    tx: Tx,
    me: { id: string; level: number },
    ownerId: string,
    spot: string,
    cycle: string,
    cfg: GameplayConfig["steal"],
  ) {
    const wallet = await tx.wallet.findUniqueOrThrow({
      where: { playerId: me.id },
    });
    const fine = BigInt(
      Math.min(cfg.fineBase + cfg.finePerLevel * me.level, cfg.fineMax),
    );
    const total = fine < wallet.gold ? fine : wallet.gold;
    const toOwner =
      (total * BigInt(Math.round(cfg.fineToOwnerRatio * 100))) / 100n;
    const burn = total - toOwner;
    const caughtToday = await tx.farmInteraction.count({
      where: {
        ownerId,
        kind: "STEAL_CAUGHT",
        createdAt: { gte: getGameDayStart(new Date()) },
      },
    });
    const row = await tx.farmInteraction.create({
      data: {
        ownerId,
        actorId: me.id,
        kind: "STEAL_CAUGHT",
        detail: { spot, cycle, fine: Number(total) },
      },
    });
    const ref = { type: "steal", id: row.id };
    if (toOwner > 0n) {
      await applyLedger(
        tx,
        me.id,
        [{ currency: "GOLD", delta: -toOwner }],
        "THIEF_FINE_IN",
        ref,
        `steal:${row.id}:in`,
      );
      await applyLedger(
        tx,
        ownerId,
        [{ currency: "GOLD", delta: toOwner }],
        "THIEF_FINE_IN",
        ref,
        `steal:${row.id}:in`,
      );
    }
    if (burn > 0n)
      await applyLedger(
        tx,
        me.id,
        [{ currency: "GOLD", delta: -burn }],
        "THIEF_FINE_BURN",
        ref,
        `steal:${row.id}:burn`,
      );
    if (caughtToday < cfg.ownerXpCatchesPerDay)
      await grantXp(tx, ownerId, cfg.ownerXpPerCatch);
    return { caught: true, fine: Number(total) };
  }

  /** Nhật ký vườn: ai thăm/giúp/thả tim/tặng/trộm/bị bắt, mới nhất trước. */
  public async log(meId: string) {
    // Mở nhật ký vườn là mục tiêu nhiệm vụ S11 "Ai hái trộm khế?"
    await this.quest?.track(meId, "journal_open");
    const rows = await this.prisma.farmInteraction.findMany({
      where: { ownerId: meId },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        actor: { select: { id: true, username: true, displayName: true } },
      },
    });
    return rows.map((r) => ({
      kind: r.kind,
      actor: r.actor,
      detail: r.detail as Record<string, unknown> | null,
      at: r.createdAt,
    }));
  }

  // ---------------- Chó canh ----------------

  public async dog(meId: string) {
    const [cfg, dog] = await Promise.all([
      this.steal(),
      this.prisma.guardDog.findUnique({ where: { playerId: meId } }),
    ]);
    const now = new Date();
    return {
      owned: !!dog,
      tier: dog?.tier ?? 0,
      fedUntil: dog?.fedUntil ?? null,
      guarding: !!dog?.fedUntil && dog.fedUntil > now,
      catchChance: dog ? (cfg.dog.tiers[dog.tier - 1]?.catchChance ?? 0) : 0,
      config: cfg.dog,
    };
  }

  // Mua chó (1 lần), cho ăn (+giờ canh, cộng dồn có trần), nâng bậc: đều trừ Xu qua ledger
  public async dogAction(
    meId: string,
    action: "buy" | "feed" | "upgrade",
    key: string,
  ) {
    if (action === "buy" || action === "upgrade") {
      await assertNearPoi(this.redis, meId, "thu_y");
    }
    return withIdempotency(
      this.redis,
      `dog-${action}`,
      meId,
      key,
      (ledgerKey) =>
        this.prisma.$transaction(async (tx: Tx) => {
          const cfg = await this.steal();
          const me = await lockPlayer(tx, meId);
          const dog = await tx.guardDog.findUnique({
            where: { playerId: meId },
          });
          const now = new Date();
          const pay = (xu: number, reason: "DOG_BUY" | "DOG_FOOD") =>
            applyLedger(
              tx,
              meId,
              [{ currency: "GOLD", delta: -BigInt(xu) }],
              reason,
              { type: "dog", id: action },
              ledgerKey,
            );

          if (action === "buy") {
            if (dog) throw new ConflictException("Đã có chó canh");
            if (me.level < cfg.dog.unlockLevel)
              throw new BadRequestException(
                `Cần đạt Cấp ${cfg.dog.unlockLevel}`,
              );
            await pay(cfg.dog.priceXu, "DOG_BUY");
            // Sự kiện cho nhiệm vụ S09 và nguồn Tâm trạng
            await this.quest?.track(meId, "dog_adopt", 1, undefined, tx, now);
            return tx.guardDog.create({ data: { playerId: meId } });
          }
          if (!dog) throw new NotFoundException("Chưa có chó canh");

          if (action === "feed") {
            const from =
              dog.fedUntil && dog.fedUntil > now ? dog.fedUntil : now;
            const fedUntil = new Date(
              from.getTime() + cfg.dog.foodHours * HOUR_MS,
            );
            if (
              fedUntil.getTime() >
              now.getTime() + cfg.dog.maxFedDays * 24 * HOUR_MS
            )
              throw new BadRequestException(
                `Chó chỉ ăn trước tối đa ${cfg.dog.maxFedDays} ngày`,
              );
            await pay(cfg.dog.foodPriceXu, "DOG_FOOD");
            await this.quest?.track(meId, "dog_feed", 1, undefined, tx, now);
            return tx.guardDog.update({
              where: { playerId: meId },
              data: { fedUntil },
            });
          }

          const next = cfg.dog.tiers[dog.tier];
          if (!next) throw new BadRequestException("Chó đã ở bậc cao nhất");
          if (me.level < next.unlockLevel)
            throw new BadRequestException(`Cần đạt Cấp ${next.unlockLevel}`);
          await pay(next.upgradeXu, "DOG_BUY");
          return tx.guardDog.update({
            where: { playerId: meId },
            data: { tier: dog.tier + 1 },
          });
        }),
    );
  }
}
