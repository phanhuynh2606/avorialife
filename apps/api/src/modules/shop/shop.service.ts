import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ConflictException,
  Optional,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { PrismaClient, Prisma, applyLedger } from "@avoria/database";
import {
  ShopBuyRequest,
  ShopEatRequest,
  ShopSellRequest,
} from "@avoria/contracts";
import {
  CROPS_CONFIG,
  CropConfig,
  SHOP_MEALS,
  SHOP_MEALS_DAILY_LIMIT,
  calculateLazyEnergyRecovery,
  getGameDayStart,
  getShopMealsToday,
} from "@avoria/game-config";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { addInventoryItem } from "../../common/inventory";
import { IDEMPOTENCY_TTL_SECONDS } from "../../common/constants";

@Injectable()
export class ShopService {
  constructor(
    private readonly prisma: PrismaClient,
    @Optional() private readonly redisTokenService?: RedisTokenService,
  ) {}

  // Lấy danh mục vật phẩm trong cửa hàng thị trấn (hạt giống nông sản)
  public async getAvailableItems() {
    return Object.values(CROPS_CONFIG).map((crop: CropConfig) => ({
      code: crop.code,
      name: `Hạt giống ${crop.name}`,
      type: "SEED",
      priceXu: crop.seedCostXu,
      currency: "GOLD",
      unlockLevel: crop.unlockLevel,
      growSeconds: crop.growSeconds,
      harvestQuantity: crop.harvestQuantity,
    }));
  }

  // Mua hạt giống từ cửa hàng (kèm kiểm tra Idempotency Key chống trừ tiền 2 lần)
  public async buyItem(
    playerId: string,
    req: ShopBuyRequest,
    idempotencyKey?: string,
  ) {
    if (idempotencyKey && this.redisTokenService) {
      const cacheKey = `idempotency:shop:buy:${playerId}:${idempotencyKey}`;
      const cached = await this.redisTokenService.get(cacheKey);
      if (cached) {
        return JSON.parse(cached);
      }
    }

    const crop = CROPS_CONFIG[req.itemCode];
    if (!crop) {
      throw new NotFoundException(
        `Vật phẩm không bán trong cửa hàng: ${req.itemCode}`,
      );
    }

    const result = await this.prisma.$transaction(
      async (tx: Prisma.TransactionClient | any) => {
        const player = await tx.player.findUnique({
          where: { id: playerId },
          include: { wallet: true },
        });
        if (!player || !player.wallet) {
          throw new NotFoundException(
            "Không tìm thấy thông tin ví của người chơi",
          );
        }

        if (player.level < crop.unlockLevel) {
          throw new BadRequestException(
            `Cấp độ hiện tại (${player.level}) chưa đủ điều kiện mua (Yêu cầu Lv ${crop.unlockLevel})`,
          );
        }

        const totalCost = BigInt(crop.seedCostXu * req.quantity);

        const updatedWallet = await applyLedger(
          tx,
          playerId,
          [{ currency: "GOLD", delta: -totalCost }],
          "SHOP_BUY",
          { type: "item", id: crop.code },
          `shop-buy:${idempotencyKey ?? randomUUID()}`,
        );

        await addInventoryItem(
          tx,
          playerId,
          {
            code: crop.code,
            name: `Hạt giống ${crop.name}`,
            type: "SEED",
          },
          req.quantity,
        );

        return {
          itemCode: req.itemCode,
          quantity: req.quantity,
          totalCostXu: Number(totalCost),
          remainingGold: Number(updatedWallet.gold),
        };
      },
    );

    if (idempotencyKey && this.redisTokenService) {
      const cacheKey = `idempotency:shop:buy:${playerId}:${idempotencyKey}`;
      await this.redisTokenService.set(
        cacheKey,
        JSON.stringify(result),
        IDEMPOTENCY_TTL_SECONDS,
      );
    }

    return result;
  }

  // Bán nông sản hoặc vật phẩm trong túi đồ lấy Xu
  public async sellItem(playerId: string, req: ShopSellRequest) {
    return this.prisma.$transaction(
      async (tx: Prisma.TransactionClient | any) => {
        const invItem = await tx.inventoryItem.findFirst({
          where: {
            id: req.inventoryItemId,
            playerId,
            storageType: "INVENTORY",
          },
          include: { itemDefinition: true },
        });

        if (!invItem) {
          throw new NotFoundException("Vật phẩm không tồn tại trong túi đồ");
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

        // Trừ số lượng hoặc xóa khỏi túi nếu bán hết
        if (invItem.quantity > req.quantity) {
          await tx.inventoryItem.update({
            where: { id: invItem.id },
            data: { quantity: { decrement: req.quantity } },
          });
        } else {
          await tx.inventoryItem.delete({
            where: { id: invItem.id },
          });
        }

        const updatedWallet = await applyLedger(
          tx,
          playerId,
          [{ currency: "GOLD", delta: totalEarned }],
          "HARVEST_SELL",
          { type: "inventory_item", id: invItem.id },
          `shop-sell:${randomUUID()}`,
        );

        return {
          inventoryItemId: req.inventoryItemId,
          quantitySold: req.quantity,
          goldEarned: Number(totalEarned),
          newGoldBalance: Number(updatedWallet.gold),
        };
      },
    );
  }

  // Mua và ăn ngay tại Tiệm tiện lợi: tối đa SHOP_MEALS_DAILY_LIMIT bữa/ngày game, đầy Thể lực thì từ chối không trừ Xu
  public async eatMeal(
    playerId: string,
    req: ShopEatRequest,
    now = new Date(),
  ) {
    const meal = SHOP_MEALS[req.mealCode];
    if (!meal) {
      throw new NotFoundException(
        `Món ăn không bán ở Tiệm tiện lợi: ${req.mealCode}`,
      );
    }

    return this.prisma.$transaction(
      async (tx: Prisma.TransactionClient | any) => {
        const player = await tx.player.findUnique({ where: { id: playerId } });
        if (!player) {
          throw new NotFoundException("Không tìm thấy người chơi");
        }

        const mealsToday = getShopMealsToday(
          player.shopMealsToday,
          player.shopMealsResetAt,
          now,
        );
        if (mealsToday >= SHOP_MEALS_DAILY_LIMIT) {
          throw new BadRequestException(
            `Hôm nay đã mua đủ ${SHOP_MEALS_DAILY_LIMIT} bữa, quay lại sau 00:00`,
          );
        }

        const { newEnergy } = calculateLazyEnergyRecovery(
          player.energy,
          player.maxEnergy,
          player.updatedAt,
          now,
        );
        if (newEnergy >= player.maxEnergy) {
          throw new BadRequestException("Thể lực đã đầy, chưa cần ăn thêm");
        }

        // Khóa lạc quan trên bộ đếm: 2 request song song không vượt được giới hạn bữa
        const updated = await tx.player.updateMany({
          where: {
            id: playerId,
            shopMealsToday: player.shopMealsToday,
            shopMealsResetAt: player.shopMealsResetAt,
          },
          data: {
            energy: Math.min(player.maxEnergy, newEnergy + meal.energy),
            shopMealsToday: mealsToday + 1,
            shopMealsResetAt: getGameDayStart(now),
          },
        });
        if (updated.count === 0) {
          throw new ConflictException("Yêu cầu ăn đang được xử lý, thử lại");
        }

        const wallet = await applyLedger(
          tx,
          playerId,
          [{ currency: "GOLD", delta: -BigInt(meal.priceXu) }],
          "MEAL_BUY",
          { type: "meal", id: meal.code },
          `meal:${randomUUID()}`,
        );

        return {
          mealCode: meal.code,
          energy: Math.min(player.maxEnergy, newEnergy + meal.energy),
          mealsToday: mealsToday + 1,
          mealsLeft: SHOP_MEALS_DAILY_LIMIT - mealsToday - 1,
          remainingGold: Number(wallet.gold),
        };
      },
    );
  }
}
