import {
  Prisma,
  ShipperOrderStatus,
  type PrismaClient,
  type ShipperParcel,
} from "@prisma/client";

type Tx = Prisma.TransactionClient;
const failed = [
  ShipperOrderStatus.CANCELLED,
  ShipperOrderStatus.EXPIRED,
  ShipperOrderStatus.FAILED,
];
const waiting = { cancelledAt: null, deliveredAt: null };

export async function lockShipperParcel(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM shipper_parcels WHERE id = ${id} FOR NO KEY UPDATE`;
  return tx.shipperParcel.findUnique({
    where: { id },
    include: { order: true },
  });
}

export async function mailShipperParcel(
  tx: Tx,
  parcel: ShipperParcel,
  way: "courier" | "bot" | "refund",
  now: Date,
) {
  const refund = way === "refund";
  const playerId = refund ? parcel.senderId : parcel.recipientId;
  const dedupeKey = `shipper-parcel:${parcel.id}`;
  await tx.mail.upsert({
    where: { dedupeKey },
    create: {
      playerId,
      dedupeKey,
      kind: "GIFT",
      title: refund
        ? "Crab trả lại quà"
        : way === "bot"
          ? "Shipper Crab đã giao"
          : "Bạn nhận được quà qua Crab",
      body: refund
        ? "Đơn đã hủy. Đây là món quà bạn đã gửi."
        : "Món quà của bạn bè đã tới. Hãy nhận trong Hộp thư nhé!",
      attachments: { items: [parcel.item] },
      expiresAt: new Date("9999-12-31T00:00:00Z"),
    },
    update: {},
  });
  await tx.shipperParcel.update({
    where: { id: parcel.id },
    data: refund ? { cancelledAt: now } : { deliveredAt: now },
  });
}

export async function sweepShipperParcels(db: PrismaClient, now = new Date()) {
  const rows = await db.shipperParcel.findMany({
    where: {
      ...waiting,
      OR: [
        { orderId: null, botDueAt: { lte: now } },
        { botStartedAt: null, order: { status: { in: failed } } },
        { botStartedAt: { not: null }, botDueAt: { lte: now } },
      ],
    },
    orderBy: { botDueAt: "asc" },
    take: 100,
    select: { id: true },
  });
  for (const { id } of rows) {
    await db.$transaction(async (tx) => {
      const parcel = await lockShipperParcel(tx, id);
      if (!parcel || parcel.cancelledAt || parcel.deliveredAt) return;
      if (parcel.order) {
        if (!failed.some((status) => status === parcel.order?.status)) return;
        if (!parcel.botStartedAt) {
          await tx.shipperParcel.update({
            where: { id },
            data: {
              botStartedAt: now,
              botDueAt: new Date(+now + parcel.botTravelMs),
            },
          });
          return;
        }
      }
      if (parcel.botDueAt <= now)
        await mailShipperParcel(tx, parcel, "bot", now);
    });
  }
}
