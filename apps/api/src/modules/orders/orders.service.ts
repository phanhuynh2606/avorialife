import {
  BadRequestException,
  ConflictException,
  Injectable,
  Optional,
} from "@nestjs/common";
import { PrismaClient, Prisma, applyLedger } from "@avoria/database";
import {
  calculateXpGain,
  generateOrder,
  getGameDayStart,
  orderGoods,
  type Order,
} from "@avoria/game-config";
import { GameConfigService } from "../game-config/game-config.service";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { withIdempotency } from "../../common/idempotency";
import { lockPlayer } from "../../common/player-state";
import {
  countInventoryItem,
  removeInventoryItem,
} from "../../common/inventory";

type Tx = Prisma.TransactionClient;
type Items = Order["items"];

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    @Optional() private readonly redis?: RedisTokenService,
  ) {}

  /** Bảng đơn hôm nay; lần xem đầu trong ngày sinh và chốt đơn theo cấp lúc đó. */
  public async getBoard(playerId: string, now = new Date()) {
    const { data: cfg } = await this.config.get("orders");
    return this.prisma.$transaction(async (tx: Tx) => {
      const rows = await this.ensureBoard(tx, playerId, now);
      const used = rows.reduce((s, r) => s + r.rerolls, 0);
      return {
        unlocked: rows.length > 0,
        rerollsLeft: Math.max(0, cfg.rerollsPerDay - used),
        orders: rows.map((r) => ({
          slot: r.slot,
          vip: r.vip,
          items: r.items as unknown as Items,
          rewardXu: r.rewardXu,
          xp: r.xp,
          delivered: r.deliveredAt !== null,
        })),
      };
    });
  }

  // Giao đơn: đủ hàng thì trừ hàng + cộng Xu (ledger ORDER_REWARD) + XP trong 1 transaction
  public async deliver(
    playerId: string,
    slot: number,
    idempotencyKey: string,
    now = new Date(),
  ) {
    return this.inTx(playerId, "order-deliver", idempotencyKey, async (tx) => {
      const player = await lockPlayer(tx, playerId);
      const row = await this.openOrder(tx, playerId, slot, now);
      const items = row.items as unknown as Items;
      for (const it of items)
        if ((await countInventoryItem(tx, playerId, it.code)) < it.quantity)
          throw new BadRequestException({
            message: `Chưa đủ ${it.quantity} ${it.name}`,
            code: "MISSING_GOODS",
          });
      for (const it of items)
        await removeInventoryItem(tx, playerId, it.code, it.quantity);

      await tx.dailyOrder.update({
        where: { id: row.id },
        data: { deliveredAt: now },
      });
      const wallet = await applyLedger(
        tx,
        playerId,
        [{ currency: "GOLD", delta: BigInt(row.rewardXu) }],
        "ORDER_REWARD",
        { type: "order", id: row.id },
        `order:${row.id}`,
      );
      const xp = calculateXpGain(player.level, player.currentXp, row.xp);
      await tx.player.update({
        where: { id: playerId },
        data: {
          level: xp.newLevel,
          currentXp: xp.newXp,
          reputation: { increment: xp.reputationGained },
        },
      });
      return {
        slot,
        rewardXu: row.rewardXu,
        xpGained: row.xp,
        level: xp.newLevel,
        remainingGold: Number(wallet.gold),
      };
    });
  }

  // Đổi đơn chưa giao, tối đa rerollsPerDay lần/ngày (tính chung mọi ô)
  public async reroll(
    playerId: string,
    slot: number,
    idempotencyKey: string,
    now = new Date(),
  ) {
    const { data: cfg } = await this.config.get("orders");
    return this.inTx(playerId, "order-reroll", idempotencyKey, async (tx) => {
      const player = await lockPlayer(tx, playerId);
      const row = await this.openOrder(tx, playerId, slot, now);
      const used = await tx.dailyOrder.aggregate({
        where: { playerId, day: row.day },
        _sum: { rerolls: true },
      });
      if ((used._sum.rerolls ?? 0) >= cfg.rerollsPerDay)
        throw new BadRequestException({
          message: "Hết lượt đổi đơn hôm nay",
          code: "REROLL_LIMIT",
        });
      const order = await this.makeOrder(
        playerId,
        row.day,
        slot,
        row.rerolls + 1,
        player.level,
        row.vip,
      );
      if (!order) throw new BadRequestException("Không có đơn khác để đổi");
      await tx.dailyOrder.update({
        where: { id: row.id },
        data: {
          items: order.items as unknown as Prisma.InputJsonValue,
          rewardXu: order.rewardXu,
          xp: order.xp,
          rerolls: { increment: 1 },
        },
      });
      return { slot, ...order };
    });
  }

  // Tạo các đơn còn thiếu của hôm nay; createMany bỏ qua trùng nên 2 request song song không sinh đơn đôi
  private async ensureBoard(tx: Tx, playerId: string, now: Date) {
    const { data: cfg } = await this.config.get("orders");
    const day = getGameDayStart(now);
    const player = await tx.player.findUniqueOrThrow({
      where: { id: playerId },
    });
    if (player.level < cfg.unlockLevel) return [];
    const have = new Set(
      (
        await tx.dailyOrder.findMany({
          where: { playerId, day },
          select: { slot: true },
        })
      ).map((r) => r.slot),
    );
    const vipSlots = player.level >= cfg.vip.unlockLevel ? cfg.vip.perDay : 0;
    const data: Prisma.DailyOrderCreateManyInput[] = [];
    for (let slot = 0; slot < cfg.perDay + vipSlots; slot++) {
      if (have.has(slot)) continue;
      const vip = slot >= cfg.perDay;
      const order = await this.makeOrder(playerId, day, slot, 0, player.level, vip);
      if (order)
        data.push({
          playerId,
          day,
          slot,
          vip,
          items: order.items as unknown as Prisma.InputJsonValue,
          rewardXu: order.rewardXu,
          xp: order.xp,
        });
    }
    if (data.length)
      await tx.dailyOrder.createMany({ data, skipDuplicates: true });
    return tx.dailyOrder.findMany({
      where: { playerId, day },
      orderBy: { slot: "asc" },
    });
  }

  private async makeOrder(
    playerId: string,
    day: Date,
    slot: number,
    rerolls: number,
    level: number,
    vip: boolean,
  ) {
    const [{ data: cfg }, { data: crops }, { data: livestock }, { data: cooking }] =
      await Promise.all([
        this.config.get("orders"),
        this.config.get("crops"),
        this.config.get("livestock"),
        this.config.get("cooking"),
      ]);
    const goods = orderGoods(level, crops, livestock, cooking);
    return generateOrder(
      `${playerId}:${day.toISOString()}:${slot}:${rerolls}`,
      level,
      vip,
      vip ? goods.vip : goods.normal,
      cfg,
    );
  }

  private async openOrder(tx: Tx, playerId: string, slot: number, now: Date) {
    await this.ensureBoard(tx, playerId, now);
    const row = await tx.dailyOrder.findUnique({
      where: {
        playerId_day_slot: { playerId, day: getGameDayStart(now), slot },
      },
    });
    if (!row) throw new BadRequestException("Không có đơn ở ô này");
    if (row.deliveredAt) throw new ConflictException("Đơn này đã giao");
    return row;
  }

  private inTx<T>(
    playerId: string,
    scope: string,
    idempotencyKey: string,
    run: (tx: Tx) => Promise<T>,
  ): Promise<T> {
    return withIdempotency(this.redis, scope, playerId, idempotencyKey, () =>
      this.prisma.$transaction((tx: Tx) => run(tx)),
    );
  }
}
