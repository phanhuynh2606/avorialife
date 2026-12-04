import {
  BadRequestException,
  ConflictException,
  Injectable,
  Optional,
} from "@nestjs/common";
import { PrismaClient, Prisma, applyLedger } from "@avoria/database";
import {
  QuestEvents,
  generateOrder,
  getGameDayStart,
  orderGoods,
  type Order,
} from "@avoria/game-config";
import { QuestService } from "../quest/quest.service";
import { withAnalyticsTransaction } from "../analytics/record-event";
import { GameConfigService } from "../game-config/game-config.service";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { withIdempotency } from "../../common/idempotency";
import { grantXp, lockPlayer } from "../../common/player-state";
import {
  countInventoryItem,
  removeInventoryItem,
} from "../../common/inventory";

type Tx = Prisma.TransactionClient;
type Items = Order["items"];

// Đơn mới mỗi ngày có id mới, đổi đơn tăng rerolls: 2 số này đủ nhận ra bảng client đã cũ
const orderVersion = (r: { id: string; rerolls: number }) => `${r.id}:${r.rerolls}`;

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    @Optional() private readonly redis?: RedisTokenService,
    @Optional() private readonly quest?: QuestService,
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
          version: orderVersion(r),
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
    version?: string,
  ) {
    return this.inTx(playerId, "order-deliver", idempotencyKey, async (tx) => {
      await lockPlayer(tx, playerId);
      const row = await this.openOrder(tx, playerId, slot, now, version);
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
      const { player: leveled } = await grantXp(tx, playerId, row.xp, (await this.config.get("energy")).data.needs);
      await this.quest?.track(
        playerId,
        QuestEvents.ORDER_DONE,
        1,
        row.vip ? "VIP" : "NORMAL",
        tx,
      );
      return {
        slot,
        rewardXu: row.rewardXu,
        xpGained: row.xp,
        level: leveled.level,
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
    version?: string,
  ) {
    const { data: cfg } = await this.config.get("orders");
    return this.inTx(playerId, "order-reroll", idempotencyKey, async (tx) => {
      const player = await lockPlayer(tx, playerId);
      const row = await this.openOrder(tx, playerId, slot, now, version);
      const used = await tx.dailyOrder.aggregate({
        where: { playerId, day: row.day },
        _sum: { rerolls: true },
      });
      if ((used._sum.rerolls ?? 0) >= cfg.rerollsPerDay)
        throw new BadRequestException({
          message: "Hết lượt đổi đơn hôm nay",
          code: "REROLL_LIMIT",
        });
      const make = await this.orderMaker(player.level);
      const order = make(
        `${playerId}:${row.day.toISOString()}:${slot}:${row.rerolls + 1}`,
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
    // Đơn ngày cũ không còn giao được: xóa khi mở bảng ngày mới để bảng không phình mãi
    await tx.dailyOrder.deleteMany({ where: { playerId, day: { lt: day } } });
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
    const make = await this.orderMaker(player.level);
    for (let slot = 0; slot < cfg.perDay + vipSlots; slot++) {
      if (have.has(slot)) continue;
      const vip = slot >= cfg.perDay;
      const order = make(`${playerId}:${day.toISOString()}:${slot}:0`, vip);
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

  // Lấy config + danh sách hàng 1 lần, trả hàm sinh đơn theo seed (người:ngày:ô:lần đổi)
  private async orderMaker(level: number) {
    const [
      { data: cfg },
      { data: crops },
      { data: livestock },
      { data: cooking },
    ] = await Promise.all([
      this.config.get("orders"),
      this.config.get("crops"),
      this.config.get("livestock"),
      this.config.get("cooking"),
    ]);
    const goods = orderGoods(level, crops, livestock, cooking);
    return (seed: string, vip: boolean) =>
      generateOrder(seed, level, vip, vip ? goods.vip : goods.normal, cfg);
  }

  private async openOrder(tx: Tx, playerId: string, slot: number, now: Date, version?: string) {
    await this.ensureBoard(tx, playerId, now);
    const row = await tx.dailyOrder.findUnique({
      where: {
        playerId_day_slot: { playerId, day: getGameDayStart(now), slot },
      },
    });
    if (!row) throw new BadRequestException("Không có đơn ở ô này");
    if (row.deliveredAt) throw new ConflictException("Đơn này đã giao");
    if (version && version !== orderVersion(row))
      throw new ConflictException({ message: "Đơn ở ô này vừa đổi, bảng đã tải lại", code: "ORDER_CHANGED" });
    return row;
  }

  private inTx<T>(
    playerId: string,
    scope: string,
    idempotencyKey: string,
    run: (tx: Tx) => Promise<T>,
  ): Promise<T> {
    return withIdempotency(this.redis, scope, playerId, idempotencyKey, () =>
      withAnalyticsTransaction(this.prisma, (tx: Tx) => run(tx)),
    );
  }
}
