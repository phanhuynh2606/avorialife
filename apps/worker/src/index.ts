import { Worker, Job } from "bullmq";

const REDIS_HOST = process.env["REDIS_HOST"] || "localhost";
const REDIS_PORT = Number(process.env["REDIS_PORT"] || 6379);

const connection = {
  host: REDIS_HOST,
  port: REDIS_PORT,
  maxRetriesPerRequest: null,
};

export const SMOKE_TEST_QUEUE = "smoke-test-queue";

export function createSmokeTestWorker() {
  const worker = new Worker(
    SMOKE_TEST_QUEUE,
    async (job: Job) => {
      console.log(`[Worker] Processing smoke test job ${job.id} (${job.name})`);
      // Sample idempotent processing
      return { status: "completed", jobId: job.id, processedAt: Date.now() };
    },
    {
      connection,
      concurrency: 5,
    },
  );

  worker.on("completed", (job: Job) => {
    console.log(`[Worker] Job ${job.id} completed successfully`);
  });

  worker.on("failed", (job: Job | undefined, err: Error) => {
    console.error(`[Worker] Job ${job?.id} failed:`, err.message);
  });

  return worker;
}

if (process.env["NODE_ENV"] !== "test") {
  console.log(
    `[Avoria Worker] Starting worker connected to Redis at ${REDIS_HOST}:${REDIS_PORT}...`,
  );
  createSmokeTestWorker();
}
