import { randomUUID } from "node:crypto";
import { BadRequestException } from "@nestjs/common";
import { applyLedger, type ItemType, type Prisma } from "@avoria/database";
import { ATTENDANCE_FUN_TICKET_CODE, type InventoryConfig } from "@avoria/game-config";
import { lockPlayerRow } from "./player-state";

type Tx = Prisma.TransactionClient;

export interface ItemDefInput {
  code: string;
  name: string;
  type: ItemType;
  sellPriceGold?: number;
  isTradeable?: boolean;
}

// Tên hạt giống dùng chung cho shop và quà (một item_definitions cho mọi đường nhận)
export const seedItemName = (cropName: string) => `Hạt giống ${cropName}`;

/** Thêm vật phẩm vào túi: lấp stack cũ trước, phần dư sang ô trống; túi đầy thì từ chối (rollback cả giao dịch). */
export async function addInventoryItem(
  tx: Tx,
  playerId: string,
  def: ItemDefInput,
  quantity: number,
  inv: InventoryConfig,
  shipperOrderId: string | null = null,
) {
  // Khóa người chơi để 2 request song song không chọn trùng 1 ô trống
  await lockPlayerRow(tx, playerId);
  const itemDef = await tx.itemDefinition.upsert({
    where: { code: def.code },
    create: {
      code: def.code,
      name: def.name,
      type: def.type,
      maxStack: inv.MAX_STACK,
      sellPriceGold: BigInt(def.sellPriceGold ?? 0),
      isTradeable: def.isTradeable ?? true,
    },
    // Chỉ nguồn có giá mới được cập nhật giá bán của định nghĩa dùng chung.
    update: {
      maxStack: inv.MAX_STACK,
      ...(def.sellPriceGold === undefined || shipperOrderId
        ? {}
        : { sellPriceGold: BigInt(def.sellPriceGold) }),
    },
  });

  let remaining = quantity;
  // Hàng đang chở cần stack riêng để giao hoặc thu hồi đúng hàng quán cấp.
  const stacks = shipperOrderId
    ? []
    : await tx.inventoryItem.findMany({
        where: {
          playerId,
          storageType: "INVENTORY",
          shipperOrderId: null,
          itemDefinitionId: itemDef.id,
          quantity: { lt: itemDef.maxStack },
        },
      });
  for (const stack of stacks) {
    if (remaining <= 0) break;
    const add = Math.min(remaining, itemDef.maxStack - stack.quantity);
    await tx.inventoryItem.update({
      where: { id: stack.id },
      data: { quantity: { increment: add } },
    });
    remaining -= add;
  }

  if (remaining > 0) {
    // Sức chứa riêng từng người (đã nâng túi hay chưa)
    const { inventoryCapacity } = await tx.player.findUniqueOrThrow({
      where: { id: playerId },
      select: { inventoryCapacity: true },
    });
    const occupied = new Set(
      (
        await tx.inventoryItem.findMany({
          where: { playerId, storageType: "INVENTORY" },
          select: { slotIndex: true },
        })
      ).map((s: { slotIndex: number }) => s.slotIndex),
    );
    for (let slot = 0; slot < inventoryCapacity && remaining > 0; slot++) {
      if (occupied.has(slot)) continue;
      const chunk = Math.min(remaining, itemDef.maxStack);
      await tx.inventoryItem.create({
        data: {
          playerId,
          itemDefinitionId: itemDef.id,
          storageType: "INVENTORY",
          slotIndex: slot,
          quantity: chunk,
          shipperOrderId,
        },
      });
      remaining -= chunk;
    }
  }
  if (remaining > 0) {
    throw new BadRequestException({
      message: "Túi đồ đã đầy, hãy bán hoặc cất bớt đồ vào rương",
      code: "INVENTORY_FULL",
    });
  }
}

/** Định nghĩa vật phẩm lưu sẵn (thư, giftcode) mang giá lúc tạo: vật phẩm đã có thì dùng giá hiện hành. */
export async function withCurrentPrice(
  tx: Tx,
  def: ItemDefInput,
): Promise<ItemDefInput> {
  const current = await tx.itemDefinition.findUnique({
    where: { code: def.code },
    select: { sellPriceGold: true },
  });
  return current
    ? { ...def, sellPriceGold: Number(current.sellPriceGold) }
    : def;
}

/** Số đơn vị `code` còn nhét vừa túi: chỗ trống trong stack cùng loại + ô trống × maxStack. */
export async function inventoryRoom(
  tx: Tx,
  playerId: string,
  code: string,
  inv: InventoryConfig,
): Promise<number> {
  return (await inventoryRoomByCode(tx, playerId, inv))(code);
}

export async function inventoryRoomByCode(tx: Tx, playerId: string, inv: InventoryConfig) {
  const [{ inventoryCapacity }, items] = await Promise.all([
    tx.player.findUniqueOrThrow({
      where: { id: playerId },
      select: { inventoryCapacity: true },
    }),
    tx.inventoryItem.findMany({
      where: { playerId, storageType: "INVENTORY" },
      select: {
        quantity: true,
        shipperOrderId: true,
        itemDefinition: { select: { code: true } },
      },
    }),
  ]);
  const free = Math.max(0, inventoryCapacity - items.length) * inv.MAX_STACK;
  const room = new Map<string, number>();
  for (const item of items) {
    if (item.shipperOrderId) continue;
    const code = item.itemDefinition.code;
    room.set(code, (room.get(code) ?? free) + Math.max(0, inv.MAX_STACK - item.quantity));
  }
  return (code: string) => room.get(code) ?? free;
}

export async function countInventoryItem(
  tx: Tx,
  playerId: string,
  code: string,
  includeChest = false,
): Promise<number> {
  const agg = await tx.inventoryItem.aggregate({
    where: {
      playerId,
      shipperOrderId: null,
      ...(includeChest ? {} : { storageType: "INVENTORY" }),
      itemDefinition: { code },
    },
    _sum: { quantity: true },
  });
  return agg._sum.quantity ?? 0;
}

/** Lấy bớt vật phẩm trong túi (gọi sau khi đã kiểm đủ số lượng). */
export async function removeInventoryItem(
  tx: Tx,
  playerId: string,
  code: string,
  quantity: number,
) {
  await lockPlayerRow(tx, playerId);
  let remaining = quantity;
  const stacks = await tx.inventoryItem.findMany({
    where: {
      playerId,
      storageType: "INVENTORY",
      shipperOrderId: null,
      itemDefinition: { code },
    },
    orderBy: { quantity: "asc" },
  });
  for (const stack of stacks) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, stack.quantity);
    if (take === stack.quantity) {
      await tx.inventoryItem.delete({ where: { id: stack.id } });
    } else {
      await tx.inventoryItem.update({
        where: { id: stack.id },
        data: { quantity: { decrement: take } },
      });
    }
    remaining -= take;
  }
  if (remaining > 0) {
    throw new BadRequestException(`Không đủ ${code} trong túi đồ`);
  }
}

/**
 * Đổi Phiếu Giải Trí cũ (vật phẩm fun_ticket từ Chuyên Cần trước 05/12, không chi được)
 * trong túi/rương sang Phiếu trong ví 1:1. Xoá vật phẩm và cộng ví cùng giao dịch nên chạy lại không cộng hai lần.
 */
export async function convertLegacyFunTickets(tx: Tx, playerId: string) {
  const where = { playerId, itemDefinition: { code: ATTENDANCE_FUN_TICKET_CODE } };
  const count = async () =>
    (await tx.inventoryItem.aggregate({ where, _sum: { quantity: true } }))._sum.quantity ?? 0;
  // Đếm trước khi khoá: lượt tải thường không có phiếu nên chỉ tốn 1 truy vấn
  if ((await count()) <= 0) return 0;
  // Khoá rồi đếm lại: 2 phiên cùng tải thì phiên sau thấy 0, không cộng hai lần
  await lockPlayerRow(tx, playerId);
  const quantity = await count();
  if (quantity <= 0) return 0;
  await tx.inventoryItem.deleteMany({ where });
  await applyLedger(
    tx,
    playerId,
    [{ currency: "TICKET", delta: BigInt(quantity) }],
    // Cùng lý do với lúc nhận mốc Chuyên Cần; không tính vào trần 30 phiếu/ngày
    "QUEST_REWARD",
    { type: "quest", id: "legacy_fun_ticket" },
    `fun-ticket:convert:${randomUUID()}`,
  );
  return quantity;
}
