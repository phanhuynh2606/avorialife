import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import { PrismaClient, Prisma, ItemType, applyLedger } from "@avoria/database";
import {
  ShopBuyRequest,
  ShopEatRequest,
  ShopSellRequest,
} from "@avoria/contracts";
import {
  DECOR_OFFERS,
  isFishingCatch,
  CropConfig,
  type SeasonCode,
  QuestEvent,
  QuestEvents,
  getGameDayStart,
  getShopMealsToday,
} from "@avoria/game-config";
import { isCropInSeason } from "@avoria/domain";
import { GameConfigService } from "../game-config/game-config.service";
import { QuestService } from "../quest/quest.service";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { addInventoryItem, seedItemName } from "../../common/inventory";
import { withIdempotency } from "../../common/idempotency";
import { lockPlayer } from "../../common/player-state";
import { eatFood } from "../../common/food";
import { assertNearPoi } from "../../common/poi-range";

type Tx = Prisma.TransactionClient;

export interface ShopOffer {
  /** Hạt/phân bán Xu: id = mã vật phẩm; suất trong config shop.offers: id riêng. */
  id: string;
  code: string;
  name: string;
  type: ItemType;
  currency: "GOLD" | "GEMS";
  price: number;
  unlockLevel: number;
  growSeconds?: number;
  harvestQuantity?: number;
  eventCode?: string;
  startsAt?: string;
  endsAt?: string;
  perPlayerLimit?: number;
  isActive: boolean;
  season?: SeasonCode;
}

// Suất bán đang mở: bật và nằm trong khung thời gian (offer sự kiện)
const isOpen = (o: ShopOffer, now: Date) =>
  o.isActive &&
  (!o.startsAt || now >= new Date(o.startsAt)) &&
  (!o.endsAt || now < new Date(o.endsAt));

@Injectable()
export class ShopService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    @Optional() private readonly redisTokenService?: RedisTokenService,
    @Optional() private readonly quest?: QuestService,
  ) {}

  // Ghi tiến độ nhiệm vụ trong callback của withIdempotency: retry trả kết quả cache thì không tính lại
  private async trackAfter<T>(
    playerId: string,
    event: QuestEvent,
    amount: number,
    work: Promise<T>,
  ): Promise<T> {
    const result = await work;
    await this.quest?.track(playerId, event, amount);
    return result;
  }

  /** Mọi suất bán theo bản Published: hạt (crops) và phân (care) giá Xu, cộng các suất trong shop.offers. */
  private async catalog(): Promise<ShopOffer[]> {
    const [{ data: crops }, { data: care }, { data: shop }] = await Promise.all(
      [
        this.config.get("crops"),
        this.config.get("care"),
        this.config.get("shop"),
      ],
    );
    return [
      ...Object.values(crops).map((crop: CropConfig) => ({
        id: crop.code,
        code: crop.code,
        name: seedItemName(crop.name),
        type: "SEED" as const,
        currency: "GOLD" as const,
        price: crop.seedCostXu,
        unlockLevel: crop.unlockLevel,
        growSeconds: crop.growSeconds,
        harvestQuantity: crop.harvestQuantity,
        season: crop.season,
        isActive: true,
      })),
      ...Object.values(care.fertilizers).map((f) => ({
        id: f.code,
        code: f.code,
        name: f.name,
        type: "MATERIAL" as const,
        currency: "GOLD" as const,
        price: f.priceXu,
        unlockLevel: f.unlockLevel,
        isActive: true,
      })),
      ...Object.values(shop.offers).map(({ itemCode, itemType, ...o }) => ({
        ...o,
        code: itemCode,
        type: itemType,
        season: itemType === "SEED" ? crops[itemCode]?.season : undefined,
      })),
    ];
  }

  /** Suất đang mở; suất có giới hạn kèm số lượt người chơi đã mua để màn tiệm hiện "còn x/y". */
  public async getAvailableItems(playerId?: string, now = new Date()) {
    const [catalog, { data: weather }] = await Promise.all([
      this.catalog(),
      this.config.get("weather"),
    ]);
    const open = catalog.filter((o) => isOpen(o, now) && isCropInSeason(o.season, now, weather));
    const limited = open.filter((o) => o.perPlayerLimit).map((o) => o.id);
    if (!playerId || !limited.length) return open;
    const rows = await this.prisma.shopOfferPurchase.findMany({
      where: { playerId, offerId: { in: limited } },
    });
    const bought = new Map(rows.map((r) => [r.offerId, r.quantity]));
    return open.map((o) =>
      o.perPlayerLimit ? { ...o, bought: bought.get(o.id) ?? 0 } : o,
    );
  }

  public async getFarmNpcItems(playerId: string) {
    const { data: care } = await this.config.get("care");
    const fertilizers = new Set(Object.keys(care.fertilizers));
    return (await this.getAvailableItems(playerId)).filter(
      (item) => item.type === "SEED" || fertilizers.has(item.code) || Object.hasOwn(DECOR_OFFERS, item.code),
    );
  }

  // Mua theo suất bán: trừ đúng loại tiền của suất, chặn suất hết hạn/tắt/vượt lượt
  public async buyItem(
    playerId: string,
    req: ShopBuyRequest,
    idempotencyKey: string,
    now = new Date(),
  ) {
    const { data: inventory } = await this.config.get("inventory");
    const offer = (await this.catalog()).find((o) => o.id === req.offerId);
    if (!offer) {
      throw new NotFoundException(`Không có suất bán: ${req.offerId}`);
    }
    if (!isOpen(offer, now)) {
      throw new BadRequestException({
        message: "Suất bán này đã đóng hoặc chưa mở",
        code: "OFFER_CLOSED",
      });
    }

    return withIdempotency(
      this.redisTokenService,
      "shop-buy",
      playerId,
      idempotencyKey,
      async (ledgerKey) => {
        if (
          offer.season &&
          !isCropInSeason(offer.season, now, (await this.config.get("weather")).data)
        ) {
          throw new BadRequestException({
            message: "Hạt giống này chỉ bán đúng mùa",
            code: "CROP_OFF_SEASON",
          });
        }
        return this.prisma.$transaction(async (tx: Tx) => {
          const player = await lockPlayer(tx, playerId);
          if (player.level < offer.unlockLevel) {
            throw new BadRequestException(
              `Cấp độ hiện tại (${player.level}) chưa đủ điều kiện mua (Yêu cầu Lv ${offer.unlockLevel})`,
            );
          }
          if (offer.perPlayerLimit) {
            // Đã khóa dòng người chơi ở trên nên đọc-rồi-ghi lượt mua không bị 2 request chen nhau
            const key = { playerId, offerId: offer.id };
            const bought =
              (
                await tx.shopOfferPurchase.findUnique({
                  where: { playerId_offerId: key },
                })
              )?.quantity ?? 0;
            if (bought + req.quantity > offer.perPlayerLimit) {
              throw new BadRequestException({
                message: `Suất này mỗi người mua tối đa ${offer.perPlayerLimit} (đã mua ${bought})`,
                code: "OFFER_LIMIT_REACHED",
              });
            }
            await tx.shopOfferPurchase.upsert({
              where: { playerId_offerId: key },
              create: { ...key, quantity: req.quantity },
              update: { quantity: { increment: req.quantity } },
            });
          }

          const totalCost = BigInt(offer.price * req.quantity);
          const wallet = await applyLedger(
            tx,
            playerId,
            [{ currency: offer.currency, delta: -totalCost }],
            "SHOP_BUY",
            { type: "item", id: offer.code },
            ledgerKey,
          );
          await addInventoryItem(
            tx,
            playerId,
            // Đồ mua ở tiệm không bán lại được (giá bán 0) để không thành vòng lặp mua-bán
            { code: offer.code, name: offer.name, type: offer.type, isTradeable: !Object.hasOwn(DECOR_OFFERS, offer.code) },
            req.quantity,
            inventory,
          );

          return {
            offerId: offer.id,
            itemCode: offer.code,
            quantity: req.quantity,
            currency: offer.currency,
            totalCost: Number(totalCost),
            remainingGold: Number(wallet.gold),
            remainingGems: Number(wallet.gems),
          };
        });
      },
    );
  }

  // Bán nông sản hoặc vật phẩm trong túi đồ lấy Xu
  public async sellItem(
    playerId: string,
    req: ShopSellRequest,
    idempotencyKey: string,
    farmNpc = false,
  ) {
    return withIdempotency(
      this.redisTokenService,
      "shop-sell",
      playerId,
      idempotencyKey,
      (ledgerKey) =>
        this.trackAfter(
          playerId,
          QuestEvents.SELL,
          req.quantity,
          this.prisma.$transaction(async (tx: Tx) => {
            await lockPlayer(tx, playerId);
            const invItem = await tx.inventoryItem.findFirst({
              where: {
                id: req.inventoryItemId,
                playerId,
                storageType: "INVENTORY",
                shipperOrderId: null,
              },
              include: { itemDefinition: true },
            });
            if (!invItem) {
              throw new NotFoundException(
                "Vật phẩm không tồn tại trong túi đồ",
              );
            }
            const fish = isFishingCatch(invItem.itemDefinition.code);
            if (farmNpc && invItem.itemDefinition.type !== "CROP" && !fish) {
              throw new BadRequestException("NPC chỉ thu mua nông sản và cá");
            }
            if (invItem.quantity < req.quantity) {
              throw new BadRequestException(
                `Số lượng bán (${req.quantity}) vượt quá số lượng sở hữu (${invItem.quantity})`,
              );
            }

            const sellPriceGold = invItem.itemDefinition.sellPriceGold || 0n;
            // Cá hiếm bán được cho NPC dù không được đăng ở Chợ Trời.
            if (sellPriceGold <= 0n || (!fish && !invItem.itemDefinition.isTradeable)) {
              throw new BadRequestException(
                "Vật phẩm này không thể bán cho cửa hàng",
              );
            }
            const totalEarned = sellPriceGold * BigInt(req.quantity);

            if (invItem.quantity > req.quantity) {
              await tx.inventoryItem.update({
                where: { id: invItem.id },
                data: { quantity: { decrement: req.quantity } },
              });
            } else {
              await tx.inventoryItem.delete({ where: { id: invItem.id } });
            }

            const wallet = await applyLedger(
              tx,
              playerId,
              [{ currency: "GOLD", delta: totalEarned }],
              "HARVEST_SELL",
              { type: "inventory_item", id: invItem.id, itemCode: invItem.itemDefinition.code },
              ledgerKey,
            );

            return {
              inventoryItemId: req.inventoryItemId,
              quantitySold: req.quantity,
              goldEarned: Number(totalEarned),
              newGoldBalance: Number(wallet.gold),
            };
          }),
        ),
    );
  }

  // Mua và ăn ngay tại Tiệm tiện lợi: tối đa shop.mealsDailyLimit bữa/ngày game, đầy Thể lực thì từ chối không trừ Xu
  public async eatMeal(
    playerId: string,
    req: ShopEatRequest,
    idempotencyKey: string,
    now = new Date(),
  ) {
    await assertNearPoi(this.redisTokenService, playerId, "tiem_tien_loi");
    const { data: shop } = await this.config.get("shop");
    const { data: energyCfg } = await this.config.get("energy");
    const { data: food } = await this.config.get("food");
    const limit = shop.mealsDailyLimit;
    const meal = shop.meals[req.mealCode];
    if (!meal) {
      throw new NotFoundException(
        `Món ăn không bán ở Tiệm tiện lợi: ${req.mealCode}`,
      );
    }

    return withIdempotency(
      this.redisTokenService,
      "meal",
      playerId,
      idempotencyKey,
      (ledgerKey) =>
        this.trackAfter(
          playerId,
          QuestEvents.EAT,
          1,
          this.prisma.$transaction(async (tx: Tx) => {
            // Khóa dòng người chơi: 2 request song song không vượt được giới hạn bữa
            const player = await lockPlayer(tx, playerId);
            const mealsToday = getShopMealsToday(
              player.shopMealsToday,
              player.shopMealsResetAt,
              now,
            );
            if (mealsToday >= limit) {
              throw new BadRequestException(
                `Hôm nay đã mua đủ ${limit} bữa, quay lại sau 00:00`,
              );
            }
            // Chung trần ăn 200/ngày và tiêu hóa với mọi nguồn ăn; bị từ chối thì chưa trừ Xu
            const eaten = await eatFood(
              tx,
              playerId,
              meal.energy,
              { energy: energyCfg, food },
              now,
            );
            await tx.player.update({
              where: { id: playerId },
              data: {
                shopMealsToday: mealsToday + 1,
                shopMealsResetAt: getGameDayStart(now),
              },
            });
            const wallet = await applyLedger(
              tx,
              playerId,
              [{ currency: "GOLD", delta: -BigInt(meal.priceXu) }],
              "MEAL_BUY",
              { type: "meal", id: meal.code },
              ledgerKey,
            );

            return {
              mealCode: meal.code,
              ...eaten,
              mealsToday: mealsToday + 1,
              mealsLeft: limit - mealsToday - 1,
              remainingGold: Number(wallet.gold),
            };
          }),
        ),
    );
  }
}
