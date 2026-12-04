import { Job, Queue, Worker, type ConnectionOptions } from "bullmq";
import { OPS_WORKER_QUEUE } from "@avoria/contracts";
import type { PrismaClient } from "@avoria/database";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  parseConfigPayload,
} from "@avoria/game-config";

export const CHAT_RETENTION_QUEUE = OPS_WORKER_QUEUE.CHAT_RETENTION;
export const CHAT_RETENTION_SCHEDULER_ID = "chat-retention-daily";
export const DEFAULT_BATCH_SIZE = 500;
export const DEFAULT_MAX_BATCHES = 20;

export interface CleanupResult {
  deletedLogs: number;
  deletedReports: number;
  truncatedLogs: boolean;
  truncatedReports: boolean;
}

async function readRetentionDays(db: PrismaClient) {
  const row = await db.configVersion.findFirst({
    where: { domain: "chat", status: "PUBLISHED" },
    orderBy: { version: "desc" },
    select: { payload: true },
  });
  const cfg = row
    ? parseConfigPayload("chat", row.payload)
    : DEFAULT_GAMEPLAY_CONFIG.chat;
  return {
    logRetentionDays: cfg.logRetentionDays,
    reportRetentionDays: cfg.reportRetentionDays,
  };
}

/**
 * Xóa theo lô (idempotent, có trần số lô mỗi lượt để tránh lock bảng dài, R5).
 * Lưu ý FK: chat_reports.chat_log_id -> SET NULL; moderation_actions.report_id -> SET NULL.
 */
export async function cleanupExpiredChatData(
  db: PrismaClient,
  opts: {
    now?: Date;
    batchSize?: number;
    maxBatches?: number;
  } = {},
): Promise<CleanupResult> {
  const now = opts.now ?? new Date();
  const batchSize = opts.batchSize ?? DEFAULT_BATCH_SIZE;
  const maxBatches = opts.maxBatches ?? DEFAULT_MAX_BATCHES;
  const { logRetentionDays, reportRetentionDays } = await readRetentionDays(db);

  const logCutoff = new Date(now.getTime() - logRetentionDays * 86_400_000);
  const reportCutoff = new Date(
    now.getTime() - reportRetentionDays * 86_400_000,
  );

  let deletedLogs = 0;
  let truncatedLogs = false;
  for (let i = 0; i < maxBatches; i++) {
    const batch = await db.chatLog.findMany({
      where: { createdAt: { lt: logCutoff } },
      select: { id: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: batchSize,
    });
    if (batch.length === 0) break;
    const res = await db.chatLog.deleteMany({
      where: { id: { in: batch.map((b) => b.id) } },
    });
    deletedLogs += res.count;
    if (batch.length < batchSize) break;
    if (i === maxBatches - 1) truncatedLogs = true;
  }

  let deletedReports = 0;
  let truncatedReports = false;
  for (let i = 0; i < maxBatches; i++) {
    const batch = await db.chatReport.findMany({
      where: { createdAt: { lt: reportCutoff } },
      select: { id: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: batchSize,
    });
    if (batch.length === 0) break;
    const res = await db.chatReport.deleteMany({
      where: { id: { in: batch.map((b) => b.id) } },
    });
    deletedReports += res.count;
    if (batch.length < batchSize) break;
    if (i === maxBatches - 1) truncatedReports = true;
  }

  return {
    deletedLogs,
    deletedReports,
    truncatedLogs,
    truncatedReports,
  };
}

export async function registerChatRetentionScheduler(queue: Queue) {
  // upsertJobScheduler bảo đảm restart worker nhiều lần vẫn chỉ có 1 lịch duy nhất (R5)
  await queue.upsertJobScheduler(
    CHAT_RETENTION_SCHEDULER_ID,
    {
      pattern: "0 3 * * *",
      tz: "Asia/Ho_Chi_Minh",
    },
    {
      name: "cleanup-expired-chat",
      data: {},
      opts: {
        attempts: 3,
        backoff: { type: "exponential", delay: 60_000 },
        removeOnComplete: 50,
        removeOnFail: 100,
      },
    },
  );
}

export async function runChatRetentionJob(
  db: PrismaClient,
  queue: Pick<Queue, "add">,
  jobId: string | undefined,
  opts: {
    now?: Date;
    batchSize?: number;
    maxBatches?: number;
  } = {},
): Promise<CleanupResult> {
  const res = await cleanupExpiredChatData(db, opts);
  console.log(
    `[Worker][ChatRetention] job=${jobId ?? "unknown"} deletedLogs=${res.deletedLogs} deletedReports=${res.deletedReports} truncatedLogs=${res.truncatedLogs} truncatedReports=${res.truncatedReports}`,
  );
  // Còn backlog sau maxBatches -> xếp tiếp lượt kế cận để xử lý hết, vẫn giữ trần mỗi job (P2)
  if (res.truncatedLogs || res.truncatedReports) {
    await queue.add(
      "cleanup-expired-chat-continue",
      {},
      {
        jobId: `chat-retention-continue-${jobId ?? Date.now()}`,
        delay: 1_000,
        attempts: 3,
        backoff: { type: "exponential", delay: 60_000 },
        removeOnComplete: true,
        removeOnFail: 100,
      },
    );
  }
  return res;
}

export function createChatRetentionWorker(
  connection: ConnectionOptions,
  db: PrismaClient,
) {
  const queue = new Queue(CHAT_RETENTION_QUEUE, { connection });
  const worker = new Worker(
    CHAT_RETENTION_QUEUE,
    async (job: Job) => runChatRetentionJob(db, queue, job.id),
    { connection, concurrency: 1 },
  );

  worker.on("failed", (job: Job | undefined, err: Error) => {
    const attempts = job?.opts?.attempts ?? 1;
    const terminal = job ? job.attemptsMade >= attempts : true;
    console.error(
      `[Worker][ChatRetention]${terminal ? "[TERMINAL]" : ""} job=${job?.id} attempt=${job?.attemptsMade ?? 0}/${attempts} failed: ${err.message}`,
    );
  });

  return { queue, worker };
}
