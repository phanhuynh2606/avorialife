import type { Prisma, ShipperShift } from "@prisma/client";
import { ShipperEndReason, ShipperOrderStatus } from "@prisma/client";

export async function averageShipperRating(
  db: Pick<Prisma.TransactionClient, "shipperOrder">,
  playerId: string,
  take: number,
) {
  const orders = await db.shipperOrder.findMany({
    where: { playerId, status: ShipperOrderStatus.COMPLETED, stars: { not: null } },
    orderBy: [{ completedAt: "desc" }, { id: "desc" }],
    select: { stars: true },
    take,
  });
  if (!orders.length) return null;
  return orders.reduce((total, order) => total + (order.stars ?? 0), 0) / orders.length;
}

export function lockShipperPlayer(
  tx: Prisma.TransactionClient,
  playerId: string,
) {
  return tx.$queryRaw`SELECT id FROM players WHERE id = ${playerId} FOR UPDATE`;
}

export function removeShipperCargo(
  tx: Prisma.TransactionClient,
  order: { id: string; playerId: string },
) {
  return tx.inventoryItem.deleteMany({
    where: { playerId: order.playerId, shipperOrderId: order.id },
  });
}

export function shipperShiftReport(shift: ShipperShift) {
  const { completedOrders, fareXu, tipXu } = shift;
  return { completedOrders, fareXu, tipXu };
}

export async function closeShipperShift(
  tx: Prisma.TransactionClient,
  shift: ShipperShift,
  now: Date,
  disconnected = false,
) {
  const closed = await tx.shipperShift.update({
    where: { id: shift.id },
    data: { endedAt: now, report: shipperShiftReport(shift) },
  });
  await withdrawShipperOffers(tx, shift.id, now, disconnected);
  return closed;
}

export async function withdrawShipperOffers(
  tx: Prisma.TransactionClient,
  shiftId: string,
  now: Date,
  disconnected = false,
) {
  const where = { shiftId, status: ShipperOrderStatus.OFFERED };
  await tx.shipperOrder.updateMany({
    where: { ...where, deadlineAt: { lte: now } },
    data: {
      status: ShipperOrderStatus.EXPIRED,
      endReason: ShipperEndReason.OFFER_TIMEOUT,
    },
  });
  await tx.shipperOrder.updateMany({
    where,
    data: {
      status: ShipperOrderStatus.EXPIRED,
      endReason: disconnected ? ShipperEndReason.DISCONNECTED : null,
    },
  });
}

export async function addShipperShiftDelivery(
  tx: Prisma.TransactionClient,
  shiftId: string,
  fareXu: number,
  tipXu: number,
) {
  const shift = await tx.shipperShift.update({
    where: { id: shiftId },
    data: {
      completedOrders: { increment: 1 },
      fareXu: { increment: fareXu },
      tipXu: { increment: tipXu },
    },
  });
  // Đơn đã nhận vẫn cộng vào báo cáo ca cũ nếu hoàn thành sau khi kết ca.
  if (shift.endedAt)
    await tx.shipperShift.update({
      where: { id: shiftId },
      data: { report: shipperShiftReport(shift) },
    });
}

export async function expireShipperOffer(
  tx: Prisma.TransactionClient,
  order: { id: string; shiftId: string | null; deadlineAt: Date },
  backoffSeconds: number,
) {
  const { count } = await tx.shipperOrder.updateMany({
    where: { id: order.id, status: ShipperOrderStatus.OFFERED },
    data: {
      status: ShipperOrderStatus.EXPIRED,
      endReason: ShipperEndReason.OFFER_TIMEOUT,
    },
  });
  if (count && order.shiftId)
    await tx.shipperShift.update({
      where: { id: order.shiftId },
      data: {
        nextOfferAt: new Date(
          order.deadlineAt.getTime() + backoffSeconds * 1000,
        ),
      },
    });
}
