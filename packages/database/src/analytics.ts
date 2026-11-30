import type { Prisma, PrismaClient } from "@prisma/client";

interface AnalyticsInsert {
  playerId: string;
  eventName: string;
  payload: Prisma.InputJsonObject;
  occurredAt: Date;
}

export function insertAnalyticsEvent(
  db: PrismaClient,
  data: AnalyticsInsert,
): void {
  // Use the root client after commit so a missing table or a failed insert cannot roll back gameplay.
  void Promise.resolve()
    .then(() => db.analyticsEvent.create({ data, select: { id: true } }))
    .catch(() => undefined);
}
