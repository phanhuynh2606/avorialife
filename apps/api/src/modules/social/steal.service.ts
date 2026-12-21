import { ANALYTICS_EVENT, STEAL_RESPONSE, type FarmStealResponse } from "@avoria/contracts";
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
  DAY_MS,
  GameplayConfig,
  getGameDayStart,
  hashUnit,
  stealCap,
  PET_ROLE,
} from "@avoria/game-config";
import { recordEvent, withAnalyticsTransaction } from "../analytics/record-event";
import { GameConfigService } from "../game-config/game-config.service";
import { withIdempotency } from "../../common/idempotency";
import {
  changeEnergy,
  grantXp,
  lockPlayer,
  lockPlayerRow,
} from "../../common/player-state";
import { addInventoryItem } from "../../common/inventory";
import { QuestService } from "../quest/quest.service";
import { sendMail } from "../mail/mail.service";
import type { RedisTokenService } from "../auth/services/redis-token.service";

type Tx = Prisma.TransactionClient;
type StealTarget = { plotIndex: number } | { treeCode: string };

@Injectable()
export class StealService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    @Optional() private readonly quest?: QuestService,
    @Optional() private readonly redis?: RedisTokenService,
  ) {}

  private steal() {
    return this.config.get("steal").then((c) => c.data);
  }

  /**
   * Vặt trộm 1 đơn vị từ ô đã chín hoặc cây có quả của vườn khác (PD-05). Chó canh quyết định bằng hash nên thử lại
   * không đổi kết quả; bị bắt thì nộp phạt (nửa cho chủ vườn, nửa đốt), không lấy được đồ.
   */
  public async stealFrom(meId: string, username: string, target: StealTarget, cycle?: string) {
    const cfg = await this.steal();
    const [{ data: energyCfg }, { data: inv }] = await Promise.all([
      this.config.get("energy"),
      this.config.get("inventory"),
    ]);
    const owner = await this.prisma.player.findUnique({ where: { username } });
    if (!owner || owner.id === meId)
      throw new NotFoundException("Không tìm thấy vườn");
    const result = await withAnalyticsTransaction(this.prisma, async (tx) => {
      // Khóa theo thứ tự id: kẻ trộm (Thể lực, Xu) và chủ vườn (ô đất, Xu phạt) không deadlock
      for (const id of [meId, owner.id].sort()) await lockPlayerRow(tx, id);
      const me = await lockPlayer(tx, meId);
      // Chốt ngày sau khi lấy khóa, vì request có thể phải chờ qua nửa đêm.
      const now = new Date();
      const since = getGameDayStart(now);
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
      if (cycle && Date.parse(cycle) !== Date.parse(t.cycle))
        throw new ConflictException("Lứa thu hoạch đã thay đổi, hãy tải lại vườn");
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

      const dog = await tx.pet.findFirst({
        where: { ownerId: owner.id, role: PET_ROLE.GUARD },
      });
      const tier = dog?.fedUntil && dog.fedUntil > now ? dog.tier : 0;
      const chance = tier ? (cfg.dog.tiers[tier - 1]?.catchChance ?? 0) : 0;
      const caught =
        hashUnit(`${meId}:${owner.id}:${t.spot}:${t.cycle}`) < chance;
      if (caught) return this.caught(tx, me, owner.id, t.spot, t.cycle, cfg, now);

      // Ghi có điều kiện: 2 kẻ trộm song song không vượt trần bị trộm
      if (!(await t.take()))
        throw new ConflictException("Vừa thay đổi, thử lại");
      await addInventoryItem(tx, meId, t.product, 1, inv);
      await tx.farmInteraction.create({
        data: {
          ownerId: owner.id,
          actorId: meId,
          kind: "STEAL",
          createdAt: now,
          detail: {
            spot: t.spot,
            cycle: t.cycle,
            itemCode: t.product.code,
            quantity: 1,
          },
        },
      });
      // Trộm thành công thì lên Tai tiếng (UPG-06)
      await tx.player.update({
        where: { id: meId },
        data: { notoriety: { increment: cfg.notorietyPerSteal } },
      });
      return { caught: false, itemCode: t.product.code, quantity: 1 };
    });
    recordEvent(this.prisma, meId, { name: ANALYTICS_EVENT.STEAL, payload: {} });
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
      if (!tree || !slot || slot.wilted || slot.readyAt > now)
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
                wilted: false,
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

  // Bị chó bắt: phạt min(base + perLevel × cấp, trần, Xu hiện có); chủ vườn nhận phần chia + XP (có trần/ngày).
  // Chủ vườn đang Trả đũa thì phạt × hệ số, chỉ với đúng người trộm này (UPG-06).
  private async caught(
    tx: Tx,
    me: { id: string; level: number },
    ownerId: string,
    spot: string,
    cycle: string,
    cfg: GameplayConfig["steal"],
    now: Date,
  ) {
    const wallet = await tx.wallet.findUniqueOrThrow({
      where: { playerId: me.id },
    });
    const retaliated = await tx.farmInteraction.findFirst({
      where: {
        ownerId,
        actorId: me.id,
        kind: "STEAL",
        response: STEAL_RESPONSE.RETALIATE,
        respondedAt: { gt: new Date(now.getTime() - cfg.responseDays * DAY_MS) },
      },
      select: { id: true },
    });
    const multiplier = retaliated ? cfg.retaliateFineMultiplier : 1;
    const fine =
      BigInt(Math.min(cfg.fineBase + cfg.finePerLevel * me.level, cfg.fineMax)) *
      BigInt(multiplier);
    const total = fine < wallet.gold ? fine : wallet.gold;
    // Giữ tỉ lệ Published, chỉ làm tròn xuống khi đã tính phần Xu của chủ vườn.
    const toOwner = BigInt(new Prisma.Decimal(cfg.fineToOwnerRatio)
      .times(total.toString()).floor().toFixed(0));
    const burn = total - toOwner;
    const caughtToday = await tx.farmInteraction.count({
      where: {
        ownerId,
        kind: "STEAL_CAUGHT",
        createdAt: { gte: getGameDayStart(now) },
      },
    });
    const row = await tx.farmInteraction.create({
      data: {
        ownerId,
        actorId: me.id,
        kind: "STEAL_CAUGHT",
        createdAt: now,
        detail: {
          spot,
          cycle,
          fine: Number(total),
          ...(multiplier > 1 && { retaliated: multiplier }),
        },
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

  /**
   * Chủ vườn chọn Tha thứ (mình +XP, kẻ trộm nhận thư) hoặc Trả đũa (kẻ đó bị chó bắt trong responseDays thì phạt × hệ số)
   * cho 1 dòng trộm, đúng 1 lần và trong responseDays kể từ vụ trộm (UPG-06).
   */
  public async respond(
    meId: string,
    logId: string,
    response: FarmStealResponse["response"],
    key: string,
    now = new Date(),
  ) {
    const [{ data: cfg }, { data: mail }] = await Promise.all([
      this.config.get("steal"),
      this.config.get("mail"),
    ]);
    return withIdempotency(this.redis, "steal-respond", meId, key, () =>
      this.prisma.$transaction(async (tx) => {
        const row = await tx.farmInteraction.findUnique({ where: { id: logId } });
        // Không phải chủ vườn (hoặc không phải dòng trộm) thì coi như không có, khỏi lộ nhật ký người khác
        if (!row || row.ownerId !== meId || row.kind !== "STEAL")
          throw new NotFoundException("Không tìm thấy vụ trộm");
        if (row.response) throw new ConflictException("Bạn đã chọn rồi");
        const since = new Date(now.getTime() - cfg.responseDays * DAY_MS);
        if (row.createdAt <= since)
          throw new ConflictException({
            message: `Đã quá ${cfg.responseDays} ngày để chọn Tha thứ hoặc Trả đũa`,
            code: "STEAL_RESPONSE_EXPIRED",
          });
        // Ghi có điều kiện: 2 lần bấm (hoặc 2 request song song) chỉ 1 lần được tính
        const chosen = await tx.farmInteraction.updateMany({
          where: { id: logId, ownerId: meId, kind: "STEAL", response: null, createdAt: { gt: since } },
          data: { response, respondedAt: now },
        });
        if (!chosen.count) throw new ConflictException("Bạn đã chọn rồi");
        if (response === STEAL_RESPONSE.RETALIATE)
          return {
            response,
            respondedAt: now.toISOString(),
            // Trả đũa giữ hiệu lực responseDays kể từ lúc chọn
            retaliateUntil: new Date(now.getTime() + cfg.responseDays * DAY_MS).toISOString(),
          };
        const me = await lockPlayer(tx, meId);
        // Nguồn XP ghi lại ngay trên dòng trộm để đối soát được
        await tx.farmInteraction.update({
          where: { id: logId },
          data: { detail: { ...((row.detail ?? {}) as Prisma.JsonObject), forgiveXp: cfg.forgiveXp } },
        });
        const { xp } = await grantXp(tx, meId, cfg.forgiveXp);
        await sendMail(
          tx,
          row.actorId,
          {
            kind: "SYSTEM",
            title: `${me.displayName} đã tha thứ cho bạn`,
            body: `Bạn từng vặt trộm vườn ${me.displayName}. Lần này ${me.displayName} đã tha thứ cho bạn.`,
            dedupeKey: `steal-forgive:${logId}`,
          },
          mail,
          now,
        );
        return { response, respondedAt: now.toISOString(), xpGained: xp };
      }),
    );
  }

  /** Nhật ký vườn: ai thăm/giúp/thả tim/tặng/trộm/bị bắt, mới nhất trước; dòng trộm còn hạn kèm mốc chọn Tha thứ/Trả đũa. */
  public async log(meId: string, now = new Date()) {
    // Mở nhật ký vườn là mục tiêu nhiệm vụ S11 "Ai hái trộm khế?"
    await this.quest?.track(meId, "journal_open");
    const { data: cfg } = await this.config.get("steal");
    const rows = await this.prisma.farmInteraction.findMany({
      where: { ownerId: meId },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        actor: { select: { id: true, username: true, displayName: true } },
      },
    });
    return rows.map((r) => {
      const until = r.createdAt.getTime() + cfg.responseDays * DAY_MS;
      return {
        kind: r.kind,
        actor: r.actor,
        detail: r.detail as Record<string, unknown> | null,
        at: r.createdAt,
        id: r.id,
        response: r.response,
        respondedAt: r.respondedAt,
        respond:
          r.kind === "STEAL" && !r.response && until > now.getTime()
            ? {
                until: new Date(until).toISOString(),
                forgiveXp: cfg.forgiveXp,
                retaliateFineMultiplier: cfg.retaliateFineMultiplier,
              }
            : null,
      };
    });
  }

}
