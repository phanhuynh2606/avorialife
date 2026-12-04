import { Job, Queue, Worker, type ConnectionOptions } from "bullmq";
import {
  EventScheduleStatus,
  LedgerReason,
  Currency,
  applyLedger,
  eventScheduleSettings,
  readEventDefinition,
  type EventSchedule,
  type Prisma,
  type PrismaClient,
} from "@avoria/database";
import {
  DAY_MS,
  DEFAULT_GAMEPLAY_CONFIG,
  EVENT_REWARD_KIND,
  parseConfigPayload,
  type EventDefinition,
} from "@avoria/game-config";
import { EventScheduleIdSchema, OPS_WORKER_QUEUE } from "@avoria/contracts";

const QUEUE = OPS_WORKER_QUEUE.EVENT_CLOSE;
const SWEEP = "event-schedule-sweep";
const BATCH_SIZE = 100;
const milestoneFields = [
  "milestone1SentAt",
  "milestone2SentAt",
  "milestone3SentAt",
] as const;
const activeStatuses = [EventScheduleStatus.LIVE, EventScheduleStatus.ENDED];

type Tx = Prisma.TransactionClient;

async function lockSchedule(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM event_schedules WHERE id = ${id} FOR NO KEY UPDATE`;
  return tx.eventSchedule.findUnique({ where: { id } });
}

function canClose(
  schedule: EventSchedule | null,
  now: Date,
): schedule is EventSchedule {
  return (
    !!schedule &&
    (schedule.status === EventScheduleStatus.ENDED ||
      schedule.status === EventScheduleStatus.LIVE) &&
    schedule.claimEndsAt <= now
  );
}

export async function publishDueEvents(db: PrismaClient, now: Date) {
  await db.eventSchedule.updateMany({
    where: { status: EventScheduleStatus.LIVE, endsAt: { lte: now } },
    data: { status: EventScheduleStatus.ENDED },
  });
  const due = await db.eventSchedule.findMany({
    where: { status: EventScheduleStatus.SCHEDULED, startsAt: { lte: now } },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    take: BATCH_SIZE,
  });

  for (const { id } of due) {
    try {
      await db.$transaction(async (tx) => {
        const schedule = await lockSchedule(tx, id);
        if (
          !schedule ||
          schedule.status !== EventScheduleStatus.SCHEDULED ||
          schedule.startsAt > now
        )
          return;
        const other = await tx.eventSchedule.findFirst({
          where: {
            eventCode: schedule.eventCode,
            status: { in: activeStatuses },
          },
          select: { id: true },
        });
        if (other) return;
        const definition = await readEventDefinition(tx, schedule);
        if (!definition)
          throw new Error(
            `Không tìm thấy Event Definition ${schedule.eventCode}`,
          );
        const { components } = eventScheduleSettings(schedule);
        await tx.eventSchedule.update({
          where: { id },
          data: {
            status:
              schedule.endsAt > now
                ? EventScheduleStatus.LIVE
                : EventScheduleStatus.ENDED,
          },
        });
        await publishEventCatalog(tx, schedule.eventCode, definition);
        if (components.communityGoal)
          await tx.communityGoal.upsert({
            where: { scheduleId: id },
            create: {
              scheduleId: id,
              metricCode: definition.communityGoal.metricCode,
            },
            update: {},
          });
      });
    } catch (error) {
      console.error(`[Worker][Events] Không mở được lịch ${id}:`, error);
    }
  }
}

async function publishEventCatalog(
  tx: Tx,
  eventCode: string,
  definition: EventDefinition,
) {
  const { code, name, convertRateXu, convertCapXu } = definition.currency;
  const rates = { name, convertRateXu, convertCapXu };
  await tx.currencyDefinition.upsert({
    where: { code },
    create: { code, eventCode, ...rates },
    update: rates,
  });
  // Cùng currency/eventCode giữa các đợt: chỉ cập nhật catalog sau khi đợt cũ đã CLOSED.
  const ids = definition.shop.map((offer) => `${eventCode}:${offer.code}`);
  await tx.shopOffer.updateMany({
    where: {
      shopCode: eventCode,
      eventCode,
      id: { notIn: ids, startsWith: `${eventCode}:` },
    },
    data: { isActive: false },
  });
  for (const [
    index,
    { item, price, perPlayerLimit },
  ] of definition.shop.entries()) {
    const { quantity, ...itemDef } = item;
    const stored = await tx.itemDefinition.upsert({
      where: { code: item.code },
      create: itemDef,
      update: {},
    });
    const data = {
      shopCode: eventCode,
      eventCode,
      currency: code,
      itemDefinitionId: stored.id,
      price,
      quantity,
      perPlayerLimit: perPlayerLimit ?? null,
      isActive: true,
    };
    await tx.shopOffer.upsert({
      where: { id: ids[index]! },
      create: { id: ids[index]!, ...data },
      update: data,
    });
  }
}

async function convertBatch(
  db: PrismaClient,
  schedule: EventSchedule,
  currency: EventDefinition["currency"],
  now: Date,
) {
  const players = await db.playerCurrency.findMany({
    where: { currencyCode: currency.code, balance: { gt: 0 } },
    orderBy: { playerId: "asc" },
    take: BATCH_SIZE,
    select: { playerId: true },
  });
  for (const { playerId } of players) {
    await db.$transaction(async (tx) => {
      if (!canClose(await lockSchedule(tx, schedule.id), now)) return;
      const where = {
        playerId_currencyCode: { playerId, currencyCode: currency.code },
      };
      const row = await tx.playerCurrency.findUnique({ where });
      if (!row?.balance) return;
      const amount = BigInt(row.balance) * BigInt(currency.convertRateXu);
      const cap = BigInt(currency.convertCapXu);
      await applyLedger(
        tx,
        playerId,
        [{ currency: Currency.GOLD, delta: amount < cap ? amount : cap }],
        LedgerReason.EVENT_CONVERT,
        { type: "event_schedule", id: schedule.id },
        `event:${schedule.id}:convert:${playerId}`,
      );
      await tx.playerCurrency.update({ where, data: { balance: 0 } });
    });
  }
  return players.length;
}

async function sendMilestones(
  db: PrismaClient,
  schedule: EventSchedule,
  definition: EventDefinition,
  now: Date,
) {
  const { targets } = eventScheduleSettings(schedule);
  const [goal, mailConfig] = await Promise.all([
    db.communityGoal.findUnique({ where: { scheduleId: schedule.id } }),
    db.configVersion.findFirst({
      where: { domain: "mail", status: "PUBLISHED" },
      select: { payload: true },
      orderBy: { version: "desc" },
    }),
  ]);
  if (!goal) return;
  const { expireDays } = mailConfig
    ? parseConfigPayload("mail", mailConfig.payload)
    : DEFAULT_GAMEPLAY_CONFIG.mail;
  const expiry = new Date(now.getTime() + expireDays * DAY_MS);
  for (const [index, field] of milestoneFields.entries()) {
    if (goal[field] || goal.currentValue < BigInt(targets[index]!)) continue;
    const { reward } = definition.communityGoal.milestones[index]!;
    const attachments =
      reward.kind === EVENT_REWARD_KIND.ITEM
        ? { items: [reward.item] }
        : { titleCode: reward.code };
    let cursor: string | undefined;
    for (;;) {
      const batch = await db.$transaction(async (tx) => {
        if (!canClose(await lockSchedule(tx, schedule.id), now)) return [];
        const contributions = await tx.communityGoalContribution.findMany({
          where: {
            scheduleId: schedule.id,
            totalContributed: { gte: definition.communityGoal.minContribution },
            ...(cursor && { playerId: { gt: cursor } }),
          },
          select: { playerId: true },
          orderBy: { playerId: "asc" },
          take: BATCH_SIZE,
        });
        if (contributions.length)
          await tx.mail.createMany({
            data: contributions.map(({ playerId }) => ({
              playerId,
              dedupeKey: `event:${schedule.id}:milestone:${index + 1}:${playerId}`,
              kind: "EVENT",
              title: `${definition.communityGoal.name} — Mốc ${index + 1}`,
              body: `Cảm ơn bạn đã đóng góp cho ${definition.name}! Quà của bạn: ${reward.kind === EVENT_REWARD_KIND.ITEM ? reward.item.name : reward.name}.`,
              attachments,
              expiresAt: expiry,
            })),
            skipDuplicates: true,
          });
        if (contributions.length < BATCH_SIZE)
          await tx.communityGoal.updateMany({
            where: { scheduleId: schedule.id, [field]: null },
            data: { [field]: now },
          });
        return contributions;
      });
      if (batch.length < BATCH_SIZE) break;
      cursor = batch.at(-1)?.playerId;
    }
  }
}

export async function closeEventSchedule(
  db: PrismaClient,
  scheduleId: string,
  now = new Date(),
) {
  const schedule = await db.eventSchedule.findUnique({
    where: { id: scheduleId },
  });
  if (!canClose(schedule, now)) return;
  const definition = await readEventDefinition(db, schedule);
  if (!definition)
    throw new Error(`Không tìm thấy Event Definition ${schedule.eventCode}`);
  const currency = await db.currencyDefinition.findUniqueOrThrow({
    where: { eventCode: schedule.eventCode },
    select: { code: true, name: true, convertRateXu: true, convertCapXu: true },
  });
  for (;;) {
    if ((await convertBatch(db, schedule, currency, now)) < BATCH_SIZE) break;
    if (
      !canClose(
        await db.eventSchedule.findUnique({ where: { id: scheduleId } }),
        now,
      )
    )
      return;
  }
  // Đóng góp đã ghi nhận vẫn được xét nếu Admin tắt nhận đóng góp giữa đợt.
  await sendMilestones(db, schedule, definition, now);
  await db.$transaction(async (tx) => {
    if (!canClose(await lockSchedule(tx, scheduleId), now)) return;
    await tx.eventSchedule.update({
      where: { id: scheduleId },
      data: { status: EventScheduleStatus.CLOSED },
    });
  });
}

export async function registerEventScheduler(queue: Queue) {
  await queue.upsertJobScheduler(
    SWEEP,
    { every: 15_000 },
    {
      name: SWEEP,
      data: {},
      opts: {
        attempts: 3,
        backoff: { type: "exponential", delay: 5_000 },
        removeOnComplete: 25,
        removeOnFail: 50,
      },
    },
  );
}

export function createEventCloseWorker(
  connection: ConnectionOptions,
  db: PrismaClient,
) {
  const queue = new Queue(QUEUE, { connection });
  const worker = new Worker(
    QUEUE,
    async (job: Job) => {
      if (job.name !== SWEEP) {
        const scheduleId = EventScheduleIdSchema.parse(job.data?.scheduleId);
        if (job.name !== `event:${scheduleId}:close`)
          throw new Error(`Job sự kiện không hợp lệ: ${job.name}`);
        return closeEventSchedule(db, scheduleId);
      }
      const now = new Date();
      await publishDueEvents(db, now);
      const schedules = await db.eventSchedule.findMany({
        where: { status: EventScheduleStatus.ENDED, claimEndsAt: { lte: now } },
        select: { id: true },
      });
      await queue.addBulk(
        schedules.map(({ id }) => ({
          name: `event:${id}:close`,
          data: { scheduleId: id },
          opts: {
            // BullMQ dành dấu ':' cho job ID nội bộ.
            jobId: `event-${id}-close`,
            attempts: 5,
            backoff: { type: "exponential", delay: 5_000 },
            removeOnComplete: true,
          },
        })),
      );
    },
    { connection, concurrency: 2 },
  );
  worker.on("failed", (job: Job | undefined, error: Error) => {
    console.error(
      `[Worker][Events] Job ${job?.id} thất bại (${job?.attemptsMade ?? 0}/${job?.opts.attempts ?? 1}):`,
      error,
    );
  });
  return { queue, worker };
}
