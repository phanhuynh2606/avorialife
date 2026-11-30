import { AnalyticsEventSchema, type AnalyticsEvent } from "@avoria/contracts";
import {
  insertAnalyticsEvent,
  type Prisma,
  type PrismaClient,
} from "@avoria/database";

type Tx = Prisma.TransactionClient;
type PendingEvent = Parameters<typeof insertAnalyticsEvent>[1];
const pending = new WeakMap<Tx, PendingEvent[]>();

export function recordEvent(
  db: PrismaClient | Tx,
  playerId: string,
  event: AnalyticsEvent,
  occurredAt = new Date(),
): void {
  const parsed = AnalyticsEventSchema.safeParse(event);
  if (!parsed.success) return;
  const queued = pending.get(db);
  const data = {
    playerId,
    eventName: parsed.data.name,
    payload: parsed.data.payload,
    occurredAt,
  };
  if (queued) {
    queued.push(data);
  } else if ("$transaction" in db) {
    insertAnalyticsEvent(db, data);
  }
}

export async function withAnalyticsTransaction<T>(
  db: PrismaClient,
  run: (tx: Tx) => Promise<T>,
  options?: {
    maxWait?: number;
    timeout?: number;
    isolationLevel?: Prisma.TransactionIsolationLevel;
  },
): Promise<T> {
  const { result, events } = await db.$transaction(async (tx) => {
    const events: PendingEvent[] = [];
    pending.set(tx, events);
    try {
      return { result: await run(tx), events };
    } finally {
      pending.delete(tx);
    }
  }, options);
  for (const event of events) insertAnalyticsEvent(db, event);
  return result;
}
