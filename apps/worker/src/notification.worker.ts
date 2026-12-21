import { Queue, Worker, type ConnectionOptions } from "bullmq";
import {
  NOTIFICATION_KIND,
  OPS_WORKER_QUEUE,
  pushEndpoint,
} from "@avoria/contracts";
import { type PrismaClient, type PushSubscription } from "@avoria/database";
import { DAY_MS, getGameDayStart, HOUR_MS } from "@avoria/game-config";
import { sendNotification, setVapidDetails } from "web-push";
import {
  NOTIFICATION_BATCH_SIZE,
  readNotificationCandidates,
  type NotificationCandidate,
} from "./notification-candidates";

const QUEUE = OPS_WORKER_QUEUE.NOTIFICATION;
const CROP_PUSH_DAY_CAP = 3;
const DELIVERY_BATCH_SIZE = 20;

type PushSender = (
  subscription: PushSubscription,
  notification: Pick<NotificationCandidate, "title" | "body" | "dedupeKey">,
) => Promise<unknown>;

export function isQuietHour(now: Date): boolean {
  const hour = Math.floor(
    (now.getTime() - getGameDayStart(now).getTime()) / HOUR_MS,
  );
  return hour >= 22 || hour < 7;
}

function createPushSender(): PushSender | undefined {
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT)
    return undefined;

  try {
    setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  } catch {
    console.error("[Worker][Notifications] Cấu hình VAPID không hợp lệ.");
    return undefined;
  }

  return (subscription, { title, body, dedupeKey }) =>
    sendNotification(
      {
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth },
      },
      JSON.stringify({ title, body, tag: dedupeKey }),
      { TTL: 300, timeout: 3000 },
    );
}

export async function claimNotification(
  db: PrismaClient,
  candidate: NotificationCandidate,
  now: Date,
  pushConfigured: boolean,
): Promise<PushSubscription[]> {
  const { playerId, kind, dedupeKey } = candidate;
  const log = { ...candidate, sentAt: now };
  const preferenceKey = {
    CROP_READY: "cropsReady",
    BUILD_DONE: "buildDone",
    EVENT_START: "eventStart",
    DOG_HUNGRY: "dogHungry",
  } as const;
  return db.$transaction(async (tx) => {
    const prefs = await tx.notificationPreference.findUnique({
      where: { playerId },
    });
    if (prefs?.[preferenceKey[kind]] === false) return [];

    // Chỉ một lượt xử lý được cả batch, kể cả khi BullMQ giao lại job.
    const claim = await tx.notificationLog.createMany({
      data: { ...log, channel: "IN_APP" },
      skipDuplicates: true,
    });
    if (
      (!claim.count && kind !== NOTIFICATION_KIND.BUILD_DONE) ||
      !pushConfigured ||
      ((prefs?.quietHoursEnabled ?? true) && isQuietHour(now))
    )
      return [];

    const subscriptions = (
      await tx.pushSubscription.findMany({ where: { playerId } })
    ).filter(
      (subscription) => pushEndpoint.safeParse(subscription.endpoint).success,
    );
    if (!subscriptions.length) return [];

    if (kind === NOTIFICATION_KIND.CROP_READY) {
      // Khóa theo người chơi để hai batch đồng thời không cùng chiếm suất cuối trong ngày.
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${"crop-push:" + playerId}, 0))`;
      const start = getGameDayStart(now);
      const used = await tx.notificationLog.count({
        where: {
          playerId,
          kind,
          channel: "WEB_PUSH",
          sentAt: { gte: start, lt: new Date(start.getTime() + DAY_MS) },
        },
      });
      if (used >= CROP_PUSH_DAY_CAP) return [];
    }

    // shortcut: ghi lượt thử trước khi gửi để tránh phát lặp; cần outbox theo thiết bị nếu phải retry HTTP.
    const push = await tx.notificationLog.createMany({
      data: { ...log, channel: "WEB_PUSH", dedupeKey: `push:${dedupeKey}` },
      skipDuplicates: true,
    });
    return push.count ? subscriptions : [];
  }).catch((error: unknown) => {
    // The player was deleted after the scan read it; skip instead of failing the whole batch.
    if ((error as { code?: string }).code === "P2003") return [];
    throw error;
  });
}

export async function runNotificationScan(
  db: PrismaClient,
  send?: PushSender,
  now?: Date,
  eventWindowAt?: Date,
) {
  const candidates = await readNotificationCandidates(
    db,
    now ?? new Date(),
    eventWindowAt,
  );
  let failures = 0;
  for (let i = 0; i < candidates.length; i += DELIVERY_BATCH_SIZE) {
    const results = await Promise.allSettled(
      candidates.slice(i, i + DELIVERY_BATCH_SIZE).map(async (candidate) => {
        const subscriptions = await claimNotification(
          db,
          candidate,
          now ?? new Date(),
          send !== undefined,
        );
        if (send) {
          const attempts = await Promise.allSettled(
            subscriptions.map((sub) => send(sub, candidate)),
          );
          failures += attempts.filter(
            (result) => result.status === "rejected",
          ).length;
        }
      }),
    );
    const rejected = results.find((result) => result.status === "rejected");
    if (rejected) throw rejected.reason;
  }
  if (failures)
    console.warn(`[Worker][Notifications] Web Push thất bại: ${failures}`);
  return {
    candidates: candidates.length,
    failures,
    eventBatchFull:
      candidates.filter(({ kind }) => kind === NOTIFICATION_KIND.EVENT_START)
        .length === NOTIFICATION_BATCH_SIZE,
  };
}

export async function startNotifications(
  connection: ConnectionOptions,
  db: PrismaClient,
) {
  const retry = {
    attempts: 3,
    backoff: { type: "exponential", delay: 5000 },
    removeOnComplete: 30,
    removeOnFail: 100,
  };
  const queue = new Queue<{ eventWindowAt?: string }>(QUEUE, {
    connection,
    defaultJobOptions: retry,
  });
  const send = createPushSender();
  const worker = new Worker<{ eventWindowAt?: string }>(
    QUEUE,
    async (job) => {
      const eventWindowAt = job.data.eventWindowAt
        ? new Date(job.data.eventWindowAt)
        : undefined;
      const startedAt = new Date();
      const result = await runNotificationScan(
        db,
        send,
        undefined,
        eventWindowAt,
      );
      if (result.eventBatchFull) {
        await queue.add("scan-event-notifications", {
          eventWindowAt: (eventWindowAt ?? startedAt).toISOString(),
        });
      }
      return result;
    },
    { connection },
  );
  worker.on("failed", (job, error) => {
    console.error(
      `[Worker][Notifications] job=${job?.id} attempt=${job?.attemptsMade} failed:`,
      error.message,
    );
  });
  await queue.upsertJobScheduler(
    "notification-every-minute",
    { pattern: "* * * * *" },
    {
      name: "scan-notifications",
      data: {},
      opts: retry,
    },
  );
}
