import { AnalyticsEventSchema, type AnalyticsEvent } from "@avoria/contracts";
import {
  insertAnalyticsEvent,
  type Prisma,
  type PrismaClient,
} from "@avoria/database";

type Tx = Prisma.TransactionClient;
type PendingEvent = (db: PrismaClient) => void;
const pending = new WeakMap<Tx, PendingEvent[]>();

export function afterAnalyticsCommit(
  db: PrismaClient | Tx,
  write: PendingEvent,
) {
  const queue = pending.get(db);
  if (queue) queue.push(write);
  else if ("$transaction" in db) write(db);
}

export function recordEvent(
  db: PrismaClient | Tx,
  playerId: string,
  event: AnalyticsEvent,
  occurredAt = new Date(),
): void {
  const parsed = AnalyticsEventSchema.safeParse(event);
  if (!parsed.success) return;
  const { name: eventName, payload } = parsed.data;
  afterAnalyticsCommit(db, (client) => {
    if ("castId" in payload) {
      const { castId, ...details } = payload;
      // The partitioned event table has a fixed allowlist. A cast has one receipt per stage.
      void Promise.resolve()
        .then(() =>
          client.analyticsFishing.createMany({
            data: [
              { castId, playerId, eventName, occurredAt, payload: details },
            ],
            skipDuplicates: true,
          }),
        )
        .catch(() => undefined);
    } else {
      insertAnalyticsEvent(client, {
        playerId,
        eventName,
        payload,
        occurredAt,
      });
    }
  });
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
  for (const write of events) write(db);
  return result;
}
