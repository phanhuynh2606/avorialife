import { Queue, Worker, type ConnectionOptions } from "bullmq";
import {
  EventScheduleIdSchema,
  fitsBroadcastItemStacks,
  OPS_BROADCAST_STATUS,
  OPS_WORKER_QUEUE,
  OpsBroadcastWriteSchema,
} from "@avoria/contracts";
import {
  DAY_MS,
  DEFAULT_GAMEPLAY_CONFIG,
  parseConfigPayload,
} from "@avoria/game-config";
import { type Prisma, type PrismaClient } from "@avoria/database";

const QUEUE = OPS_WORKER_QUEUE.MAIL_BROADCAST;
const SWEEP = "mail-broadcast-sweep";
const BATCH_SIZE = 100;
const BATCHES_PER_JOB = 20;
const { PENDING, PROCESSING, COMPLETED, FAILED } = OPS_BROADCAST_STATUS;
const unfinished = [PENDING, PROCESSING];

// Mỗi batch ghi thư và bộ đếm cùng transaction. Worker khác hoặc lần retry không gửi trùng.
export function deliverBroadcastBatch(
  db: PrismaClient,
  id: string,
  now = new Date(),
) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM mail_broadcasts WHERE id = ${id} FOR NO KEY UPDATE`;
    const broadcast = await tx.mailBroadcast.findUnique({ where: { id } });
    if (!broadcast || !unfinished.some((status) => status === broadcast.status))
      return false;

    const { title, body, targetFilter, rewardXu, rewardItems, reason } =
      broadcast;
    const valid = OpsBroadcastWriteSchema.safeParse({
      title,
      body,
      targetFilter,
      rewardXu,
      rewardItems,
      reason,
    });
    const items = valid.success ? valid.data.rewardItems : [];
    const definitions = items.length
      ? await tx.itemDefinition.findMany({
          where: { code: { in: items.map(({ code }) => code) } },
          select: { code: true, name: true, type: true, isTradeable: true },
        })
      : [];
    const inventory = items.length
      ? await tx.configVersion.findFirst({
          where: { domain: "inventory", status: "PUBLISHED" },
          orderBy: { version: "desc" },
          select: { payload: true },
        })
      : null;
    const maxPerStack = (
      inventory
        ? parseConfigPayload("inventory", inventory.payload)
        : DEFAULT_GAMEPLAY_CONFIG.inventory
    ).MAX_STACK;
    if (
      !valid.success ||
      definitions.length !== items.length ||
      !fitsBroadcastItemStacks(items, maxPerStack)
    ) {
      await tx.mailBroadcast.update({
        where: { id },
        data: { status: FAILED, completedAt: now },
      });
      console.error(
        `[MailBroadcast] Dữ liệu hoặc vật phẩm không hợp lệ cho ${id}`,
      );
      return false;
    }

    const { minLevel, maxLevel, activeSinceDays } = valid.data.targetFilter;
    const prefix = `broadcast:${id}:player:`;
    const where: Prisma.PlayerWhereInput = {
      createdAt: { lte: broadcast.createdAt },
      level: { gte: minLevel, lte: maxLevel },
      ...(activeSinceDays === undefined
        ? {}
        : {
            lastActiveAt: {
              gte: new Date(
                broadcast.createdAt.getTime() - activeSinceDays * DAY_MS,
              ),
            },
          }),
      mails: { none: { dedupeKey: { startsWith: prefix } } },
    };
    const players = await tx.player.findMany({
      where,
      orderBy: { id: "asc" },
      take: BATCH_SIZE,
      select: { id: true },
    });
    const total =
      broadcast.status === PENDING
        ? await tx.player.count({ where })
        : broadcast.totalRecipients;
    let sentCount = broadcast.sentCount;
    if (players.length) {
      const config = await tx.configVersion.findFirst({
        where: { domain: "mail", status: "PUBLISHED" },
        orderBy: { version: "desc" },
        select: { payload: true },
      });
      const mailConfig = config
        ? parseConfigPayload("mail", config.payload)
        : DEFAULT_GAMEPLAY_CONFIG.mail;
      const expiresAt = new Date(
        now.getTime() + mailConfig.adminExpireDays * DAY_MS,
      );
      const attachments = {
        xu: rewardXu,
        items: definitions.map((item) => ({
          ...item,
          quantity: items.find(({ code }) => code === item.code)!.quantity,
        })),
      };
      const result = await tx.mail.createMany({
        data: players.map(({ id: playerId }) => ({
          playerId,
          dedupeKey: prefix + playerId,
          kind: "ADMIN",
          title,
          body,
          attachments,
          expiresAt,
        })),
        skipDuplicates: true,
      });
      sentCount += result.count;
    }
    const more = players.length === BATCH_SIZE;
    await tx.mailBroadcast.update({
      where: { id },
      data: {
        status: more ? PROCESSING : COMPLETED,
        totalRecipients: more ? Math.max(total, sentCount) : sentCount,
        sentCount,
        completedAt: more ? null : now,
      },
    });
    return more;
  });
}

export async function startMailBroadcastWorker(
  connection: ConnectionOptions,
  db: PrismaClient,
) {
  const queue = new Queue(QUEUE, { connection });
  const worker = new Worker(
    QUEUE,
    async (job) => {
      if (job.name === SWEEP) {
        const pending = await db.mailBroadcast.findMany({
          where: { status: { in: unfinished } },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          take: BATCH_SIZE,
          select: { id: true },
        });
        await queue.addBulk(
          pending.map(({ id }) => ({
            name: "deliver",
            data: { id },
            opts: {
              jobId: `broadcast-${id}`,
              attempts: 5,
              backoff: { type: "exponential", delay: 5000 },
              removeOnComplete: true,
              removeOnFail: true,
            },
          })),
        );
        return;
      }
      const id = EventScheduleIdSchema.parse(job.data?.id);
      try {
        for (let batch = 0; batch < BATCHES_PER_JOB; batch++) {
          if (!(await deliverBroadcastBatch(db, id))) return;
        }
      } catch (error) {
        if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) {
          await db.mailBroadcast.updateMany({
            where: { id, status: { in: unfinished } },
            data: { status: FAILED, completedAt: new Date() },
          });
        }
        throw error;
      }
    },
    { connection, concurrency: 2 },
  );
  worker.on("failed", (job, error) =>
    console.error(`[MailBroadcast] Job ${job?.id} thất bại`, error),
  );
  worker.on("error", (error) =>
    console.error("[MailBroadcast] Lỗi worker", error),
  );
  await queue.upsertJobScheduler(SWEEP, { every: 30_000 }, { name: SWEEP });
}
