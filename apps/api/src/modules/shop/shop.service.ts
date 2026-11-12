import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import { PrismaClient, Prisma, applyLedger } from "@avoria/database";
import {
  ShopBuyRequest,
  ShopEatRequest,
  ShopSellRequest,
} from "@avoria/contracts";
import {
  CropConfig,
  QuestEvent,
  QuestEvents,
  getGameDayStart,
  getShopMealsToday,
} from "@avoria/game-config";
import { GameConfigService } from "../game-config/game-config.service";
import { QuestService } from "../quest/quest.service";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { addInventoryItem } from "../../common/inventory";
import { withIdempotency } from "../../common/idempotency";
import {
  changeEnergy,
  getEffectiveEnergy,
  lockPlayer,
} from "../../common/player-state";

type Tx = Prisma.TransactionClient;

interface ShopProduct {
  code: string;
  name: string;
  type: "SEED" | "MATERIAL";
  priceXu: number;
  unlockLevel: number;
  growSeconds?: number;
  harvestQuantity?: number;
}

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

  /** Hàng Tiệm Hạt Giống: hạt giống (config crops) và phân bón (config care), giá theo bản Published. */
  private async catalog(): Promise<ShopProduct[]> {
    const [{ data: crops }, { data: care }] = await Promise.all([
      this.config.get("crops"),
      this.config.get("care"),
    ]);
    return [
      ...Object.values(crops).map((crop: CropConfig) => ({
        code: crop.code,
        name: `Hạt giống ${crop.name}`,
        type: "SEED" as const,
        priceXu: crop.seedCostXu,
        unlockLevel: crop.unlockLevel,
        growSeconds: crop.growSeconds,
        harvestQuantity: crop.harvestQuantity,
      })),
      ...Object.values(care.fertilizers).map((f) => ({
        code: f.code,
        name: f.name,
        type: "MATERIAL" as const,
        priceXu: f.priceXu,
        unlockLevel: f.unlockLevel,
      })),
    ];
  }

  public async getAvailableItems() {
    return (await this.catalog()).map((p) => ({ ...p, currency: "GOLD" }));
  }

  // Mua hạt giống từ cửa hàng
  public async buyItem(
    playerId: string,
    req: ShopBuyRequest,
    idempotencyKey: string,
  ) {
    const { data: inventory } = await this.config.get("inventory");
    const crop = (await this.catalog()).find((p) => p.code === req.itemCode);
    if (!crop) {
      throw new NotFoundException(
        `Vật phẩm không bán trong cửa hàng: ${req.itemCode}`,
      );
    }

    return withIdempotency(
      this.redisTokenService,
      "shop-buy",
      playerId,
      idempotencyKey,
      (ledgerKey) =>
        this.prisma.$transaction(async (tx: Tx) => {
          const player = await lockPlayer(tx, playerId);
          if (player.level < crop.unlockLevel) {
            throw new BadRequestException(
              `Cấp độ hiện tại (${player.level}) chưa đủ điều kiện mua (Yêu cầu Lv ${crop.unlockLevel})`,
            );
          }

          const totalCost = BigInt(crop.priceXu * req.quantity);
          const wallet = await applyLedger(
            tx,
            playerId,
            [{ currency: "GOLD", delta: -totalCost }],
            "SHOP_BUY",
            { type: "item", id: crop.code },
            ledgerKey,
          );
          await addInventoryItem(
            tx,
            playerId,
            // Đồ mua ở tiệm không bán lại được (giá bán 0) để không thành vòng lặp mua-bán
            { code: crop.code, name: crop.name, type: crop.type },
            req.quantity,
            inventory,
          );

          return {
            itemCode: req.itemCode,
            quantity: req.quantity,
            totalCostXu: Number(totalCost),
            remainingGold: Number(wallet.gold),
          };
        }),
    );
  }

  // Bán nông sản hoặc vật phẩm trong túi đồ lấy Xu
  public async sellItem(
    playerId: string,
    req: ShopSellRequest,
    idempotencyKey: string,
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
              },
              include: { itemDefinition: true },
            });
            if (!invItem) {
              throw new NotFoundException(
                "Vật phẩm không tồn tại trong túi đồ",
              );
            }
            if (invItem.quantity < req.quantity) {
              throw new BadRequestException(
                `Số lượng bán (${req.quantity}) vượt quá số lượng sở hữu (${invItem.quantity})`,
              );
            }

            const sellPriceGold = invItem.itemDefinition.sellPriceGold || 0n;
            // Chặn bán đồ có giá 0 Xu hoặc vật phẩm phi thương mại
            if (sellPriceGold <= 0n || !invItem.itemDefinition.isTradeable) {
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
              { type: "inventory_item", id: invItem.id },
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
    const { data: shop } = await this.config.get("shop");
    const { data: energyCfg } = await this.config.get("energy");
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
            if (
              getEffectiveEnergy(player, energyCfg, now).newEnergy >=
              player.maxEnergy
            ) {
              throw new BadRequestException("Thể lực đã đầy, chưa cần ăn thêm");
            }

            const energy = await changeEnergy(
              tx,
              playerId,
              meal.energy,
              energyCfg,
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
              energy,
              mealsToday: mealsToday + 1,
              mealsLeft: limit - mealsToday - 1,
              remainingGold: Number(wallet.gold),
            };
          }),
        ),
    );
  }
}
