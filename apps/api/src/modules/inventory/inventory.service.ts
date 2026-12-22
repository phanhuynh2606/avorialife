import { BadRequestException, ConflictException, Injectable, Optional } from "@nestjs/common";
import { PrismaClient, Prisma, applyLedger } from "@avoria/database";
import { MoveItemRequest } from "@avoria/contracts";
import {
  GameplayConfig,
  QuestEvents,
  getChestSlots,
} from "@avoria/game-config";
import { lockPlayer } from "../../common/player-state";
import { settleBuildJobs } from "../../common/build-jobs";
import {
  convertLegacyFunTickets,
  countInventoryItem,
  removeInventoryItem,
} from "../../common/inventory";
import { eatFood } from "../../common/food";
import { withIdempotency } from "../../common/idempotency";
import { QuestService } from "../quest/quest.service";
import { GameConfigService } from "../game-config/game-config.service";
import { RedisTokenService } from "../auth/services/redis-token.service";

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    @Optional() private readonly redis?: RedisTokenService,
    @Optional() private readonly quest?: QuestService,
  ) {}

  // Ăn sống 1 nông sản trong túi (Cà Rốt, Dâu Tây…): chung trần ăn và tiêu hóa, bị từ chối thì không mất đồ
  public async eatItem(
    playerId: string,
    itemCode: string,
    idempotencyKey: string,
    now = new Date(),
  ) {
    const [{ data: energy }, { data: food }, { data: cooking }] =
      await Promise.all([
        this.config.get("energy"),
        this.config.get("food"),
        this.config.get("cooking"),
      ]);
    // Món nấu chín cũng qua eatFood: chung trần ăn/ngày và thời gian tiêu hóa
    const gain = food.raw[itemCode] ?? cooking.recipes[itemCode]?.energy;
    if (!gain) {
      throw new BadRequestException(
        `Vật phẩm này không ăn sống được: ${itemCode}`,
      );
    }
    return withIdempotency(
      this.redis,
      "eat-item",
      playerId,
      idempotencyKey,
      () =>
        this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
          if ((await countInventoryItem(tx, playerId, itemCode)) < 1) {
            throw new BadRequestException(`Không có ${itemCode} trong túi đồ`);
          }
          const eaten = await eatFood(
            tx,
            playerId,
            gain,
            { energy, food },
            now,
          );
          await removeInventoryItem(tx, playerId, itemCode, 1);
          await this.quest?.track(
            playerId,
            cooking.recipes[itemCode]
              ? QuestEvents.EAT_HOME
              : QuestEvents.EAT_RAW,
            1,
            itemCode,
            tx,
          );
          return { itemCode, ...eaten };
        }),
    );
  }

  /** Túi và rương kèm sức chứa; nhà vừa xây xong thì rương mở luôn. */
  public async list(playerId: string, now = new Date()) {
    const { data: home } = await this.config.get("home");
    return this.prisma.$transaction(async (tx: Tx) => {
      // /play tải túi lúc vào game và mỗi 30 giây: đây là chỗ chắc chắn đổi Phiếu Giải Trí cũ sang ví
      await convertLegacyFunTickets(tx, playerId);
      await settleBuildJobs(tx, playerId, now);
      const cap = await this.capacities(tx, playerId, home);
      const items = await tx.inventoryItem.findMany({
        where: { playerId },
        include: { itemDefinition: true },
        orderBy: { slotIndex: "asc" },
      });
      const view = (storage: Storage, delivery = false) =>
        items
          .filter((i) => i.storageType === storage && Boolean(i.shipperOrderId) === delivery)
          .map((i) => ({
            id: i.id,
            slot: i.slotIndex,
            code: i.itemDefinition.code,
            name: i.itemDefinition.name,
            type: i.itemDefinition.type,
            quantity: i.quantity,
            // Giá được đọc từ cùng định nghĩa mà giao dịch bán sử dụng.
            sellPriceGold: i.itemDefinition.sellPriceGold.toString(),
            isTradeable: !delivery && i.itemDefinition.isTradeable,
          }));
      return {
        bag: { capacity: cap.INVENTORY, items: view("INVENTORY"), deliveryItems: view("INVENTORY", true) },
        chest: { capacity: cap.CHEST, items: view("CHEST") },
      };
    });
  }

  // Nâng túi lên mốc kế tiếp: trừ Xu, sức chứa đặt bằng số của mốc (không cộng dồn) nên retry không nâng 2 lần
  public async upgradeBag(playerId: string, idempotencyKey: string) {
    const { data: inv } = await this.config.get("inventory");
    return withIdempotency(
      this.redis,
      "bag-upgrade",
      playerId,
      idempotencyKey,
      (ledgerKey) =>
        this.prisma.$transaction(async (tx: Tx) => {
          const player = await lockPlayer(tx, playerId);
          const next = inv.bagUpgrades.find(
            (u) => u.slots > player.inventoryCapacity,
          );
          if (!next) throw new BadRequestException("Túi đã đạt cỡ tối đa");
          if (player.level < next.unlockLevel) {
            throw new BadRequestException(
              `Cần đạt Cấp ${next.unlockLevel} (hiện tại Cấp ${player.level})`,
            );
          }
          const wallet = await applyLedger(
            tx,
            playerId,
            [{ currency: "GOLD", delta: -BigInt(next.costXu) }],
            "BAG_UPGRADE",
            { type: "bag", id: playerId },
            ledgerKey,
          );
          await tx.player.update({
            where: { id: playerId },
            data: { inventoryCapacity: next.slots },
          });
          return { capacity: next.slots, remainingGold: Number(wallet.gold) };
        }),
    );
  }

  /**
   * Chuyển đồ giữa túi và rương: ô đích trống thì chuyển, cùng loại thì gộp tới maxStack
   * (phần dư ở lại ô nguồn), khác loại thì đổi chỗ. Ô đích phải nằm trong sức chứa.
   */
  public async moveItem(
    playerId: string,
    req: MoveItemRequest,
    idempotencyKey: string,
    now = new Date(),
  ) {
    const { data: home } = await this.config.get("home");
    return withIdempotency(
      this.redis,
      "item-move",
      playerId,
      idempotencyKey,
      () =>
        this.prisma.$transaction(async (tx: Tx) => {
          await lockPlayer(tx, playerId);
          await settleBuildJobs(tx, playerId, now);
          const cap = await this.capacities(tx, playerId, home);
          if (req.targetSlot >= cap[req.targetStorage]) {
            throw new BadRequestException(
              cap[req.targetStorage] === 0
                ? "Chưa có Nhà kho: nâng nhà lên cấp 2 để mở"
                : `Ô đích vượt sức chứa (${cap[req.targetStorage]} ô)`,
            );
          }
          const at = (storageType: Storage, slotIndex: number) =>
            tx.inventoryItem.findUnique({
              where: {
                playerId_storageType_slotIndex: {
                  playerId,
                  storageType,
                  slotIndex,
                },
              },
              include: { itemDefinition: true },
            });
          const src = await at(req.sourceStorage, req.sourceSlot);
          const dst = await at(req.targetStorage, req.targetSlot);
          if (!src) throw new BadRequestException("Ô nguồn không có đồ");
          if (src.shipperOrderId || dst?.shipperOrderId)
            throw new BadRequestException("Hàng đang giao không thể chuyển trong túi hoặc cất vào Nhà kho");
          // id tuỳ chọn cho tab bản cũ; client mới gửi để không cất/lấy nhầm chồng đã đổi chỗ
          if (
            (req.sourceItemId && src.id !== req.sourceItemId) ||
            (req.targetItemId !== undefined && (dst?.id ?? null) !== req.targetItemId)
          )
            throw new ConflictException("Vật phẩm đã đổi vị trí, hãy tải lại túi đồ");
          if (dst?.id === src.id) return { moved: 0 };

          const place = {
            storageType: req.targetStorage,
            slotIndex: req.targetSlot,
          };
          if (!dst) {
            await tx.inventoryItem.update({
              where: { id: src.id },
              data: place,
            });
            return { moved: src.quantity };
          }
          if (dst.itemDefinitionId === src.itemDefinitionId) {
            const moved = Math.min(
              src.quantity,
              Math.max(0, dst.itemDefinition.maxStack - dst.quantity),
            );
            if (moved === 0) return { moved };
            await tx.inventoryItem.update({
              where: { id: dst.id },
              data: { quantity: { increment: moved } },
            });
            if (moved === src.quantity)
              await tx.inventoryItem.delete({ where: { id: src.id } });
            else
              await tx.inventoryItem.update({
                where: { id: src.id },
                data: { quantity: { decrement: moved } },
              });
            return { moved };
          }
          // Đổi chỗ: UNIQUE(player, kho, ô) nên đưa ô nguồn ra ô tạm -1 trước
          await tx.inventoryItem.update({
            where: { id: src.id },
            data: { slotIndex: -1 },
          });
          await tx.inventoryItem.update({
            where: { id: dst.id },
            data: { storageType: req.sourceStorage, slotIndex: req.sourceSlot },
          });
          await tx.inventoryItem.update({ where: { id: src.id }, data: place });
          return { moved: src.quantity, swapped: true };
        }),
    );
  }

  private async capacities(
    tx: Tx,
    playerId: string,
    home: GameplayConfig["home"],
  ): Promise<Record<Storage, number>> {
    const player = await tx.player.findUniqueOrThrow({
      where: { id: playerId },
      include: { home: true },
    });
    return {
      INVENTORY: player.inventoryCapacity,
      CHEST: getChestSlots(home, player.home?.houseLevel ?? 1),
    };
  }
}

type Tx = Prisma.TransactionClient;
type Storage = "INVENTORY" | "CHEST";
