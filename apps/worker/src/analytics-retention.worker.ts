import { Queue, Worker, type ConnectionOptions } from "bullmq";
import { OPS_WORKER_QUEUE } from "@avoria/contracts";
import type { PrismaClient } from "@avoria/database";

const QUEUE = OPS_WORKER_QUEUE.ANALYTICS_RETENTION;

export async function startAnalyticsRetention(
  connection: ConnectionOptions,
  db: PrismaClient,
) {
  const queue = new Queue(QUEUE, { connection });
  const worker = new Worker(
    QUEUE,
    async () => {
      await db.$executeRaw`SELECT ensure_analytics_partitions()`;
      await db.$executeRaw`DELETE FROM analytics_fishing WHERE occurred_at < now() - interval '13 months'`;
    },
    { connection, concurrency: 1 },
  );
  worker.on("failed", (job, error) => {
    console.error(
      `[AnalyticsRetention] job=${job?.id} attempt=${job?.attemptsMade} failed:`,
      error.message,
    );
  });
  worker.on("error", (error) =>
    console.error("[AnalyticsRetention] Worker error:", error.message),
  );
  await queue.upsertJobScheduler(
    "analytics-retention-daily",
    { pattern: "15 3 * * *", tz: "Asia/Ho_Chi_Minh" },
    {
      name: "ensure-partitions",
      data: {},
      opts: {
        attempts: 3,
        backoff: { type: "exponential", delay: 60_000 },
        removeOnComplete: 10,
        removeOnFail: 100,
      },
    },
  );
}
