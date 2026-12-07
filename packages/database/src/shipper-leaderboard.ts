import { Prisma, ShipperOrderStatus, type PrismaClient } from "@prisma/client";
import { SHIPPER_QUALIFYING_STARS, SHIPPER_WEEKLY_PLACES, shipperWeekWindow } from "@avoria/game-config";

interface Leader {
  playerId: string;
  name: string;
  trips: number;
}

export function listShipperWeeklyLeaders(db: PrismaClient, start: Date, end: Date, minTrips: number) {
  // Prisma stores UTC wall time in TIMESTAMP, so the bounds must use the same representation.
  return db.$queryRaw<Leader[]>`
    SELECT o.player_id AS "playerId", p.display_name AS name, COUNT(*)::integer AS trips
    FROM shipper_orders o JOIN players p ON p.id = o.player_id
    WHERE o.status = ${ShipperOrderStatus.COMPLETED}::"ShipperOrderStatus"
      AND o.stars >= ${SHIPPER_QUALIFYING_STARS}
      AND o.completed_at >= ${start.toISOString().slice(0, -1)}::timestamp
      AND o.completed_at < ${end.toISOString().slice(0, -1)}::timestamp
    GROUP BY o.player_id, p.display_name
    HAVING COUNT(*) >= ${minTrips}
    ORDER BY trips DESC, o.player_id ASC
    LIMIT ${SHIPPER_WEEKLY_PLACES}
  `;
}

export async function awardShipperWeeklyBadges(db: PrismaClient, now: Date, minTrips: number) {
  const { start, previous } = shipperWeekWindow(now);
  if (await db.shipperWeeklyRanking.findUnique({ where: { weekStart: start }, select: { weekStart: true } })) return;
  const leaders = await listShipperWeeklyLeaders(db, previous, start, minTrips);
  try {
    await db.shipperWeeklyRanking.create({ data: { weekStart: start, winners: leaders.map(({ playerId }) => playerId) } });
  } catch (error) {
    // Nhiều worker chạy cùng tuần vẫn chỉ chốt một snapshot, kể cả tuần không có người đủ điều kiện.
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
  }
}

export async function readShipperWeeklyBadges(db: PrismaClient, weekStart: Date) {
  const row = await db.shipperWeeklyRanking.findUnique({ where: { weekStart }, select: { winners: true } });
  const winners = row?.winners;
  return new Map(Array.isArray(winners) ? winners.flatMap((id, index) => typeof id === "string" ? [[id, index + 1] as const] : []) : []);
}
