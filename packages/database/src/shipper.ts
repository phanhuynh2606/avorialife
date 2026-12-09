import type { ShipperShift } from "@prisma/client";
import { Prisma, ShipperEndReason, ShipperOrderStatus } from "@prisma/client";
import { SHIPPER_CUSTOMER_REFUSAL, SHIPPER_DRIVING_FAULT, ShipperShiftSchema, type ShipperDrivingFaults, type ShipperOffer } from "@avoria/contracts";
import { SHIPPER_MISSION } from "@avoria/game-config";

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

export async function refuseLateShipperOrder(
  tx: Prisma.TransactionClient,
  order: { id: string; playerId: string; offer: unknown },
  offer: ShipperOffer,
  now: Date,
  key?: string,
) {
  const receipt = { orderId: order.id, endReason: SHIPPER_CUSTOMER_REFUSAL } as const;
  const returning = offer.goodsXu > 0;
  if (!returning) await removeShipperCargo(tx, order);
  await tx.shipperOrder.update({
    where: { id: order.id },
    data: {
      status: returning ? ShipperOrderStatus.RETURNING : ShipperOrderStatus.FAILED,
      endReason: receipt.endReason,
      deliveryKey: key,
      deliveryReceipt: receipt,
      incident: Prisma.DbNull,
      ...(returning ? { deadlineAt: new Date(+now + offer.durationSeconds * 1000) } : { completedAt: now }),
    },
  });
  await resetShipperMissionStreak(tx, order.playerId, order.offer);
  await tx.shipperProfile.update({ where: { playerId: order.playerId }, data: { boardExpiresAt: null } });
  return receipt;
}

export function shipperShiftReport(shift: ShipperShift) {
  const { completedOrders, fareXu, tipXu, bonusXu, compensationXu, platformFeeXu, fuelXu, distanceM, starsSum, ratedOrders } = shift;
  const saved = ShipperShiftSchema.pick({ drivingFaults: true }).safeParse(shift.report);
  return {
    completedOrders, fareXu, tipXu, bonusXu, compensationXu, platformFeeXu, fuelXu, distanceM,
    netXu: fareXu + tipXu + bonusXu + compensationXu - platformFeeXu - fuelXu,
    averageStars: ratedOrders ? starsSum / ratedOrders : null,
    recordedDeliveries: ratedOrders,
    ...(saved.success && saved.data.drivingFaults && { drivingFaults: saved.data.drivingFaults }),
  };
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
  await completeShipperMissionShift(tx, closed);
  return closed;
}

async function completeShipperMissionShift(tx: Prisma.TransactionClient, shift: ShipperShift) {
  if (!shift.completedOrders || shipperShiftReport(shift).netXu <= 0) return;
  const trainingDelivery = await tx.shipperOrder.findFirst({
    where: {
      shiftId: shift.id, playerId: shift.playerId, status: ShipperOrderStatus.COMPLETED,
      onboardingMission: { in: [SHIPPER_MISSION.M3, SHIPPER_MISSION.M4] },
    },
    select: { id: true },
  });
  if (trainingDelivery)
    await tx.shipperProfile.updateMany({
      where: { playerId: shift.playerId, missionStep: SHIPPER_MISSION.M4 },
      data: { missionStep: SHIPPER_MISSION.M5, boardExpiresAt: null },
    });
}

export async function resetShipperMissionStreak(tx: Prisma.TransactionClient, playerId: string, offer: unknown) {
  if (typeof offer === "object" && offer && "mission" in offer && offer.mission === SHIPPER_MISSION.M3)
    await tx.shipperProfile.updateMany({
      where: { playerId, missionStep: SHIPPER_MISSION.M3, missionStreak: { gt: 0 } },
      data: { missionStreak: 0 },
    });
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
  payout: {
    fareXu: number; tipXu: number; bonusXu: number; compensationXu?: number;
    platformFeeXu: number; fuelXu: number; distanceM: number; stars?: number;
    drivingFaults?: ShipperDrivingFaults;
  },
  nextOfferAt?: Date,
) {
  const shift = await tx.shipperShift.update({
    where: { id: shiftId },
    data: {
      completedOrders: { increment: payout.stars === undefined ? 0 : 1 },
      fareXu: { increment: payout.fareXu },
      tipXu: { increment: payout.tipXu },
      bonusXu: { increment: payout.bonusXu },
      compensationXu: { increment: payout.compensationXu ?? 0 },
      platformFeeXu: { increment: payout.platformFeeXu },
      fuelXu: { increment: payout.fuelXu },
      distanceM: { increment: payout.distanceM },
      starsSum: { increment: payout.stars ?? 0 },
      ratedOrders: { increment: payout.stars === undefined ? 0 : 1 },
      nextOfferAt,
    },
  });
  if (payout.drivingFaults || shift.endedAt) {
    const report = shipperShiftReport(shift);
    if (payout.drivingFaults) {
      const totals = report.drivingFaults ?? {};
      for (const fault of Object.values(SHIPPER_DRIVING_FAULT)) {
        const count = payout.drivingFaults[fault];
        if (count) totals[fault] = (totals[fault] ?? 0) + count;
      }
      report.drivingFaults = totals;
    }
    await tx.shipperShift.update({
      where: { id: shiftId },
      data: { report },
    });
    if (shift.endedAt) await completeShipperMissionShift(tx, shift);
  }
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
