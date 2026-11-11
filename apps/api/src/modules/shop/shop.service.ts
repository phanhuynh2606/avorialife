import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { PrismaClient, Prisma, applyLedger } from "@avoria/database";
import { ShopBuyRequest, ShopSellRequest } from "@avoria/contracts";
import { CROPS_CONFIG, CropConfig } from "@avoria/game-config";
import { RedisTokenService } from "../auth/services/redis-token.service";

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

        // Đảm bảo ItemDefinition tồn tại
        const itemDef = await tx.itemDefinition.upsert({
          where: { code: crop.code },
          create: {
            code: crop.code,
            name: `Hạt giống ${crop.name}`,
            type: "SEED",
            maxStack: 99,
            buyPriceGold: BigInt(crop.seedCostXu),
          },
          update: {},
        });

        // Thêm vào kho đồ: điền đầy stack cũ trước, phần dư chia nhỏ theo maxStack (99)
        const existingStack = await tx.inventoryItem.findFirst({
          where: {
            playerId,
            storageType: "INVENTORY",
            itemDefinitionId: itemDef.id,
            quantity: { lt: itemDef.maxStack },
          },
        });

        let remainingToAdd = req.quantity;
        if (existingStack) {
          const canAdd = Math.min(
            remainingToAdd,
            itemDef.maxStack - existingStack.quantity,
          );
          await tx.inventoryItem.update({
            where: { id: existingStack.id },
            data: { quantity: { increment: canAdd } },
          });
          remainingToAdd -= canAdd;
        }

        while (remainingToAdd > 0) {
          const occupied = await tx.inventoryItem.findMany({
            where: { playerId, storageType: "INVENTORY" },
            select: { slotIndex: true },
          });
          const occupiedSet = new Set(
            occupied.map((s: { slotIndex: number }) => s.slotIndex),
          );
          let freeSlot = -1;
          for (let i = 0; i < 50; i++) {
            if (!occupiedSet.has(i)) {
              freeSlot = i;
              break;
            }
          }
          if (freeSlot === -1) {
            throw new BadRequestException(
              "Túi đồ đã đầy, không còn đủ ô trống để nhận hạt giống",
            );
          }

          const chunk = Math.min(remainingToAdd, itemDef.maxStack);
          await tx.inventoryItem.create({
            data: {
              playerId,
              itemDefinitionId: itemDef.id,
              storageType: "INVENTORY",
              slotIndex: freeSlot,
              quantity: chunk,
            },
          });
          remainingToAdd -= chunk;
        }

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
      await this.redisTokenService.set(cacheKey, JSON.stringify(result), 60);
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
}
