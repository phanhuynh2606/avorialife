import { Injectable, BadRequestException, NotFoundException } from "@nestjs/common";
import { PrismaClient, Prisma } from "@avoria/database";
import { ShopBuyRequest, ShopSellRequest } from "@avoria/contracts";
import { CROPS_CONFIG, CropConfig } from "@avoria/game-config";

@Injectable()
export class ShopService {
  constructor(private readonly prisma: PrismaClient) {}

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

  // Mua hạt giống hoặc vật phẩm từ cửa hàng (giao dịch nguyên tử trừ tiền & thêm vào túi đồ)
  public async buyItem(playerId: string, req: ShopBuyRequest) {
    const crop = CROPS_CONFIG[req.itemCode];
    if (!crop) {
      throw new NotFoundException(`Vật phẩm không bán trong cửa hàng: ${req.itemCode}`);
    }

    return this.prisma.$transaction(async (tx: Prisma.TransactionClient | any) => {
      const player = await tx.player.findUnique({
        where: { id: playerId },
        include: { wallet: true },
      });
      if (!player || !player.wallet) {
        throw new NotFoundException("Không tìm thấy thông tin ví của người chơi");
      }

      if (player.level < crop.unlockLevel) {
        throw new BadRequestException(
          `Cấp độ hiện tại (${player.level}) chưa đủ điều kiện mua (Yêu cầu Lv ${crop.unlockLevel})`,
        );
      }

      const totalCost = BigInt(crop.seedCostXu * req.quantity);
      if (player.wallet.gold < totalCost) {
        throw new BadRequestException("Số dư Xu không đủ để thanh toán");
      }

      // Trừ tiền trong ví
      const updatedWallet = await tx.wallet.update({
        where: { playerId },
        data: { gold: { decrement: totalCost } },
      });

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

      // Thêm vào kho đồ: tìm stack cùng loại còn chỗ trống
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
        const canAdd = Math.min(remainingToAdd, itemDef.maxStack - existingStack.quantity);
        await tx.inventoryItem.update({
          where: { id: existingStack.id },
          data: { quantity: { increment: canAdd } },
        });
        remainingToAdd -= canAdd;
      }

      if (remainingToAdd > 0) {
        // Tìm ô slot trống đầu tiên (0..49)
        const occupied = await tx.inventoryItem.findMany({
          where: { playerId, storageType: "INVENTORY" },
          select: { slotIndex: true },
        });
        const occupiedSet = new Set(occupied.map((s: { slotIndex: number }) => s.slotIndex));
        let freeSlot = -1;
        for (let i = 0; i < 50; i++) {
          if (!occupiedSet.has(i)) {
            freeSlot = i;
            break;
          }
        }
        if (freeSlot === -1) {
          throw new BadRequestException("Túi đồ đã đầy, không còn ô trống để nhận hạt giống");
        }

        await tx.inventoryItem.create({
          data: {
            playerId,
            itemDefinitionId: itemDef.id,
            storageType: "INVENTORY",
            slotIndex: freeSlot,
            quantity: remainingToAdd,
          },
        });
      }

      return {
        itemCode: req.itemCode,
        quantity: req.quantity,
        totalCostXu: Number(totalCost),
        remainingGold: Number(updatedWallet.gold),
      };
    });
  }

  // Bán nông sản hoặc vật phẩm trong túi đồ lấy Xu
  public async sellItem(playerId: string, req: ShopSellRequest) {
    return this.prisma.$transaction(async (tx: Prisma.TransactionClient | any) => {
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

      // Cộng tiền vào ví
      const updatedWallet = await tx.wallet.update({
        where: { playerId },
        data: { gold: { increment: totalEarned } },
      });

      return {
        inventoryItemId: req.inventoryItemId,
        quantitySold: req.quantity,
        goldEarned: Number(totalEarned),
        newGoldBalance: Number(updatedWallet.gold),
      };
    });
  }
}
