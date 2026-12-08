import "./sentry";
import { Worker, Job } from "bullmq";
import { getDatabaseClient } from "@avoria/database";
import { createEventCloseWorker, registerEventScheduler } from "./event-close.worker";
import { startAnalyticsRetention } from "./analytics-retention.worker";
import { startNotifications } from "./notification.worker";
import { startMailBroadcastWorker } from "./mail-broadcast.worker";
import { startShipperLeaderboardWorker } from "./shipper-leaderboard.worker";
import { startShipperParcelWorker } from "./shipper-parcel.worker";
import {
  createChatRetentionWorker,
  registerChatRetentionScheduler,
} from "./chat-retention.worker";

const REDIS_HOST = process.env["REDIS_HOST"] || "localhost";
const REDIS_PORT = Number(process.env["REDIS_PORT"] || 6379);
const REDIS_PASSWORD = process.env["REDIS_PASSWORD"] || undefined;
const REDIS_USERNAME = process.env["REDIS_USERNAME"] || undefined;

const connection = {
  host: REDIS_HOST,
  port: REDIS_PORT,
  ...(REDIS_PASSWORD ? { password: REDIS_PASSWORD } : {}),
  ...(REDIS_USERNAME ? { username: REDIS_USERNAME } : {}),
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
  const db = getDatabaseClient();
  void startShipperParcelWorker(connection, db).catch((error) => {
    console.error("[Worker][Crab Parcels] Không đăng ký được lịch giao quà:", error);
  });
  void startShipperLeaderboardWorker(connection, db).catch((error) => {
    console.error("[Worker][Shipper] Không đăng ký được lịch chốt tuần:", error);
  });
  void startNotifications(connection, db).catch((err) => {
    console.error("[Worker][Notifications] Không đăng ký được lịch mỗi phút:", err);
  });
  void startMailBroadcastWorker(connection, db).catch((error) => {
    console.error(
      "[Worker][MailBroadcast] Không đăng ký được lịch gửi thư",
      error,
    );
  });
  const events = createEventCloseWorker(connection, db);
  void registerEventScheduler(events.queue).catch((err) => {
    console.error("[Worker][Events] Không đăng ký được lịch kiểm tra sự kiện:", err);
  });
  void startAnalyticsRetention(connection, db).catch((err) => {
    console.error("[AnalyticsRetention] Không đăng ký được lịch hằng ngày:", err);
  });
  const retention = createChatRetentionWorker(connection, db);
  void registerChatRetentionScheduler(retention.queue).catch((err) => {
    console.error(
      "[Worker][ChatRetention] Failed to register daily scheduler:",
      err,
    );
  });
}
