import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import {
  PrismaClient,
  Prisma,
  applyLedger,
  type MarketListing,
  type Player,
} from "@avoria/database";
import {
  GameplayConfig,
  HOUR_MS,
  getGameDayKey,
  getGameDayStart,
  hashUnit,
} from "@avoria/game-config";
import { guildMarketFee } from "@avoria/domain";
import { GameConfigService } from "../game-config/game-config.service";
import { QuestService } from "../quest/quest.service";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { sendMail } from "../mail/mail.service";
import { withIdempotency } from "../../common/idempotency";
import { lockPlayer, lockPlayerRow } from "../../common/player-state";
import {
  addInventoryItem,
  countInventoryItem,
  removeInventoryItem,
} from "../../common/inventory";

import { assertNearPoi } from "../../common/poi-range";
import { guildBenefits } from "../guild/guild-benefits";

type Tx = Prisma.TransactionClient;
type MarketCfg = GameplayConfig["market"];

// Giá theo bội số giá NPC, làm tròn lên để sàn không thấp hơn giá NPC
const priceAt = (npc: bigint, ratio: number) =>
  BigInt(Math.ceil(Number(npc) * ratio));

@Injectable()
export class MarketService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    private readonly quest: QuestService,
    @Optional() private readonly redis?: RedisTokenService,
  ) {}

  private market() {
    return this.config.get("market").then((c) => c.data);
  }

  private assertLevel(level: number, cfg: MarketCfg) {
    if (level < cfg.unlockLevel)
      throw new BadRequestException({
        message: `Chợ Trời mở ở Cấp ${cfg.unlockLevel}`,
        code: "LEVEL_TOO_LOW",
      });
  }

  // Quầy hết hạn: đánh dấu EXPIRED và trả đồ còn lại qua Hộp thư (gọi lười khi người bán xem/treo)
  private async expire(tx: Tx, sellerId: string, now: Date) {
    await lockPlayerRow(tx, sellerId);
    const due = await tx.marketListing.findMany({
      where: { sellerId, status: "ACTIVE", expiresAt: { lte: now } },
    });
    if (!due.length) return;
    const { data: mailCfg } = await this.config.get("mail");
    for (const l of due) await this.close(tx, l, "EXPIRED", mailCfg, now);
  }

  private async close(
    tx: Tx,
    l: MarketListing,
    status: "EXPIRED" | "CANCELLED",
    mailCfg: GameplayConfig["mail"],
    now: Date,
  ) {
    // Chỉ quầy còn ACTIVE mới đóng được: 2 lần hủy song song không trả đồ 2 lần
    const { count } = await tx.marketListing.updateMany({
      where: { id: l.id, status: "ACTIVE" },
      data: { status, quantity: 0 },
    });
    if (count === 0 || l.quantity === 0) return count > 0;
    await sendMail(
      tx,
      l.sellerId,
      {
        kind: "MARKET",
        title:
          status === "EXPIRED"
            ? `Quầy ${l.itemName} hết hạn`
            : `Đã hủy quầy ${l.itemName}`,
        attachments: {
          items: [
            {
              code: l.itemCode,
              name: l.itemName,
              type: l.itemType,
              sellPriceGold: Number(l.npcPrice),
              quantity: l.quantity,
            },
          ],
        },
      },
      mailCfg,
      now,
    );
    return true;
  }

  /** Tìm hàng: quầy đang bán của người khác, giá tăng dần. */
  public async browse(meId: string, itemCode?: string, now = new Date()) {
    const rows = await this.prisma.marketListing.findMany({
      where: {
        status: "ACTIVE",
        expiresAt: { gt: now },
        sellerId: { not: meId },
        ...(itemCode ? { itemCode } : {}),
      },
      orderBy: [{ unitPrice: "asc" }, { createdAt: "asc" }],
      take: 50,
      include: { seller: { select: { username: true, displayName: true } } },
    });
    return rows.map((r) => this.view(r));
  }

  private view(
    r: MarketListing & { seller?: Pick<Player, "username" | "displayName"> },
  ) {
    return {
      id: r.id,
      itemCode: r.itemCode,
      itemName: r.itemName,
      itemType: r.itemType,
      unitPrice: Number(r.unitPrice),
      npcPrice: Number(r.npcPrice),
      quantity: r.quantity,
      status: r.status,
      expiresAt: r.expiresAt,
      seller: r.seller,
    };
  }

  /** Quầy của tôi (cả số quầy tối đa theo cấp); quầy hết hạn được trả đồ ngay khi xem. */
  public async mine(meId: string, now = new Date()) {
    const cfg = await this.market();
    const me = await this.prisma.player.findUniqueOrThrow({
      where: { id: meId },
    });
    await this.prisma.$transaction((tx: Tx) => this.expire(tx, meId, now));
    const rows = await this.prisma.marketListing.findMany({
      where: { sellerId: meId, status: "ACTIVE" },
      orderBy: { createdAt: "asc" },
    });
    const benefits = await guildBenefits(this.prisma, meId, this.config);
    return {
      level: me.level,
      unlockLevel: cfg.unlockLevel,
      itemTypes: cfg.itemTypes,
      maxQuantity: cfg.maxQuantity,
      floorRatio: cfg.floorRatio,
      ceilRatio: cfg.ceilRatio,
      feeRatio: cfg.feeRatio,
      discountBps: benefits?.marketDiscountBps ?? 0,
      stalls: this.stalls(me.level, cfg),
      listings: rows.map((r) => this.view(r)),
    };
  }

  private stalls(level: number, cfg: MarketCfg) {
    return cfg.stalls.filter((s) => level >= s.level).at(-1)?.count ?? 0;
  }

  /** Treo bán: đồ rời túi ngay, giá trong khung sàn/trần theo giá NPC, giữ tối đa listingHours. */
  public async list(
    meId: string,
    input: { itemCode: string; quantity: number; unitPrice: number },
    key: string,
  ) {
    await assertNearPoi(this.redis, meId, "cho_troi");
    const cfg = await this.market();
    if (input.quantity > cfg.maxQuantity)
      throw new BadRequestException(`Mỗi quầy tối đa ${cfg.maxQuantity} cái`);
    return withIdempotency(this.redis, "market-list", meId, key, () =>
      this.prisma.$transaction(async (tx: Tx) => {
        const now = new Date();
        const me = await lockPlayer(tx, meId);
        this.assertLevel(me.level, cfg);
        await this.expire(tx, meId, now);
        const active = await tx.marketListing.count({
          where: { sellerId: meId, status: "ACTIVE" },
        });
        if (active >= this.stalls(me.level, cfg))
          throw new BadRequestException("Đã hết quầy trống");
        const def = await tx.itemDefinition.findUnique({
          where: { code: input.itemCode },
        });
        if (
          !def ||
          !def.isTradeable ||
          def.sellPriceGold <= 0n ||
          !(cfg.itemTypes as string[]).includes(def.type)
        )
          throw new BadRequestException("Món này không bán ở chợ được");
        const floor = priceAt(def.sellPriceGold, cfg.floorRatio);
        const ceil = priceAt(def.sellPriceGold, cfg.ceilRatio);
        const price = BigInt(input.unitPrice);
        if (price < floor || price > ceil)
          throw new BadRequestException({
            message: `Giá phải từ ${floor} đến ${ceil} Xu`,
            code: "PRICE_OUT_OF_RANGE",
          });
        if ((await countInventoryItem(tx, meId, def.code)) < input.quantity)
          throw new BadRequestException("Không đủ đồ trong túi");
        await removeInventoryItem(tx, meId, def.code, input.quantity);
        const listing = await tx.marketListing.create({
          data: {
            sellerId: meId,
            itemCode: def.code,
            itemName: def.name,
            itemType: def.type,
            npcPrice: def.sellPriceGold,
            unitPrice: price,
            quantity: input.quantity,
            initialQuantity: input.quantity,
            expiresAt: new Date(now.getTime() + cfg.listingHours * HOUR_MS),
          },
        });
        // Trong transaction: retry cùng Idempotency-Key trả kết quả cache, không đếm nhiệm vụ lần 2
        await this.quest.track(meId, "market_list", 1, def.code, tx);
        return this.view(listing);
      }),
    );
  }

  public async cancel(meId: string, listingId: string) {
    const { data: mailCfg } = await this.config.get("mail");
    return this.prisma.$transaction(async (tx: Tx) => {
      // Đọc số còn lại dưới cùng khóa mà lượt mua dùng cho người bán.
      await lockPlayerRow(tx, meId);
      const l = await tx.marketListing.findUnique({ where: { id: listingId } });
      if (!l || l.sellerId !== meId || l.status !== "ACTIVE")
        throw new NotFoundException("Không có quầy này");
      if (!(await this.close(tx, l, "CANCELLED", mailCfg, new Date())))
        throw new ConflictException("Quầy vừa thay đổi");
      return { ok: true };
    });
  }

  // Giới hạn mua/ngày chung cho chợ người chơi và Quầy Bác Ba
  private async assertBuyLimit(
    tx: Tx,
    meId: string,
    cfg: MarketCfg,
    now: Date,
  ) {
    const n = await tx.marketTrade.count({
      where: { buyerId: meId, createdAt: { gte: getGameDayStart(now) } },
    });
    if (n >= cfg.buysPerDay)
      throw new BadRequestException({
        message: `Đã đạt giới hạn mua ${cfg.buysPerDay} lần hôm nay`,
        code: "DAILY_LIMIT_REACHED",
      });
  }

  /**
   * Mua một phần hoặc cả quầy: người mua trả đủ, người bán nhận trừ phí (phí bị đốt), cùng 1 transaction.
   * Giao dịch giá trần giữa cùng cặp người quá ngưỡng/ngày thì gắn cờ cho admin (không tự cấm).
   */
  public async buy(
    meId: string,
    listingId: string,
    quantity: number,
    key: string,
  ) {
    await assertNearPoi(this.redis, meId, "cho_troi");
    const [cfg, { data: inv }] = await Promise.all([
      this.market(),
      this.config.get("inventory"),
    ]);
    const pre = await this.prisma.marketListing.findUnique({
      where: { id: listingId },
    });
    if (!pre) throw new NotFoundException("Không có quầy này");
    if (pre.sellerId === meId)
      throw new ForbiddenException("Không mua hàng của chính mình");
    return withIdempotency(this.redis, "market-buy", meId, key, (ledgerKey) =>
      this.prisma.$transaction(async (tx: Tx) => {
        const now = new Date();
        for (const id of [meId, pre.sellerId].sort())
          await lockPlayerRow(tx, id);
        const me = await lockPlayer(tx, meId);
        this.assertLevel(me.level, cfg);
        await this.assertBuyLimit(tx, meId, cfg, now);
        // Trừ số lượng có điều kiện: 2 người mua song song không vượt số còn lại
        const { count } = await tx.marketListing.updateMany({
          where: {
            id: listingId,
            status: "ACTIVE",
            expiresAt: { gt: now },
            quantity: { gte: quantity },
          },
          data: { quantity: { decrement: quantity } },
        });
        if (count === 0)
          throw new ConflictException("Quầy không còn đủ hàng hoặc đã đóng");
        const l = await tx.marketListing.findUniqueOrThrow({
          where: { id: listingId },
        });
        if (l.quantity === 0)
          await tx.marketListing.update({
            where: { id: listingId },
            data: { status: "SOLD" },
          });

        const total = l.unitPrice * BigInt(quantity);
        const benefits = await guildBenefits(tx, l.sellerId, this.config);
        const fee = benefits?.marketDiscountBps
          ? guildMarketFee(total, cfg.feeRatio, benefits.marketDiscountBps)
          : BigInt(Math.ceil(Number(total) * cfg.feeRatio));
        const ref = { type: "market", id: listingId, itemCode: l.itemCode };
        await applyLedger(
          tx,
          meId,
          [{ currency: "GOLD", delta: -total }],
          "MARKET_BUY",
          ref,
          ledgerKey,
        );
        await applyLedger(
          tx,
          l.sellerId,
          [{ currency: "GOLD", delta: total }],
          "MARKET_SELL",
          ref,
          `${ledgerKey}:sell`,
        );
        if (fee > 0n)
          await applyLedger(
            tx,
            l.sellerId,
            [{ currency: "GOLD", delta: -fee }],
            "MARKET_FEE",
            ref,
            `${ledgerKey}:fee`,
          );
        await addInventoryItem(
          tx,
          meId,
          {
            code: l.itemCode,
            name: l.itemName,
            type: l.itemType,
          },
          quantity,
          inv,
        );

        const atCeil = l.unitPrice >= priceAt(l.npcPrice, cfg.ceilRatio);
        const pairCeil = atCeil
          ? await tx.marketTrade.count({
              where: {
                buyerId: meId,
                sellerId: l.sellerId,
                unitPrice: l.unitPrice,
                createdAt: { gte: getGameDayStart(now) },
              },
            })
          : 0;
        await tx.marketTrade.create({
          data: {
            listingId,
            buyerId: meId,
            sellerId: l.sellerId,
            itemCode: l.itemCode,
            quantity,
            unitPrice: l.unitPrice,
            fee,
            flagged: atCeil && pairCeil >= cfg.flagCeilTradesPerPair,
          },
        });
        await sendMail(tx, l.sellerId, {
          kind: "MARKET",
          title: `Đã bán ${quantity} × ${l.itemName}`,
          body: `Bạn đã nhận ${total - fee} Xu vào ví sau khi trừ ${fee} Xu phí chợ.`,
        }, (await this.config.get("mail")).data, now);
        await this.quest.track(meId, "market_buy", 1, l.itemCode, tx);
        await this.quest.track(l.sellerId, "market_sold", 1, l.itemCode, tx);
        return { itemCode: l.itemCode, quantity, paid: Number(total) };
      }),
    );
  }

  // ---------------- Quầy Bác Ba (NPC) ----------------

  // 5 món/ngày chọn theo hash ngày game: cả server thấy cùng một quầy, đổi lúc 00:00 VN
  private async npcItems(now: Date) {
    const [cfg, { data: crops }] = await Promise.all([
      this.market(),
      this.config.get("crops"),
    ]);
    const day = getGameDayKey(now);
    return Object.values(crops)
      .map((c) => ({
        code: c.productCode,
        name: c.name,
        npcPrice: c.sellXuPerUnit,
        price: Number(priceAt(BigInt(c.sellXuPerUnit), Math.max(1, cfg.npc.priceRatio))),
        rank: hashUnit(`${day}:${c.productCode}`),
      }))
      .sort((a, b) => a.rank - b.rank)
      .slice(0, cfg.npc.itemsPerDay)
      .sort((a, b) => a.price - b.price)
      .map(({ rank: _rank, ...item }) => ({
        ...item,
        perPlayer: cfg.npc.perPlayerPerItem,
      }));
  }

  public async npcStall(meId: string, now = new Date()) {
    const items = await this.npcItems(now);
    const bought = await this.prisma.marketTrade.groupBy({
      by: ["itemCode"],
      where: {
        buyerId: meId,
        sellerId: null,
        createdAt: { gte: getGameDayStart(now) },
      },
      _sum: { quantity: true },
    });
    return items.map((i) => ({
      ...i,
      bought: bought.find((b) => b.itemCode === i.code)?._sum.quantity ?? 0,
    }));
  }

  public async npcBuy(
    meId: string,
    itemCode: string,
    quantity: number,
    key: string,
  ) {
    await assertNearPoi(this.redis, meId, "cho_troi");
    const [cfg, { data: inv }] = await Promise.all([
      this.market(),
      this.config.get("inventory"),
    ]);
    return withIdempotency(this.redis, "market-npc", meId, key, (ledgerKey) =>
      this.prisma.$transaction(async (tx: Tx) => {
        const now = new Date();
        const item = (await this.npcItems(now)).find(
          (i) => i.code === itemCode,
        );
        if (!item)
          throw new NotFoundException("Hôm nay Bác Ba không bán món này");
        const me = await lockPlayer(tx, meId);
        this.assertLevel(me.level, cfg);
        await this.assertBuyLimit(tx, meId, cfg, now);
        const got = await tx.marketTrade.aggregate({
          where: {
            buyerId: meId,
            sellerId: null,
            itemCode,
            createdAt: { gte: getGameDayStart(now) },
          },
          _sum: { quantity: true },
        });
        if ((got._sum.quantity ?? 0) + quantity > cfg.npc.perPlayerPerItem)
          throw new BadRequestException(
            `Mỗi người mua tối đa ${cfg.npc.perPlayerPerItem} ${item.name}/ngày`,
          );
        const total = BigInt(item.price * quantity);
        await applyLedger(
          tx,
          meId,
          [{ currency: "GOLD", delta: -total }],
          "MARKET_BUY",
          { type: "market_npc", id: itemCode },
          ledgerKey,
        );
        await addInventoryItem(
          tx,
          meId,
          {
            code: item.code,
            name: item.name,
            type: "CROP",
            sellPriceGold: item.npcPrice,
          },
          quantity,
          inv,
        );
        await tx.marketTrade.create({
          data: {
            buyerId: meId,
            itemCode,
            quantity,
            unitPrice: BigInt(item.price),
          },
        });
        return { itemCode, quantity, paid: Number(total) };
      }),
    );
  }
}
