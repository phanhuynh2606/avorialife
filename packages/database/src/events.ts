import {
  EventProgressState,
  EventScheduleStatus,
  type EventSchedule,
  type Prisma,
} from "@prisma/client";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  EVENT_PERIOD,
  EVENT_QUEST_METRIC,
  EventComponentsSchema,
  EventOverrideSchema,
  EventTargetsSchema,
  getGameDayKey,
  parseConfigPayload,
  type EventDefinition,
  type EventQuestDefinition,
} from "@avoria/game-config";

function liveEventWhere(now: Date): Prisma.EventScheduleWhereInput {
  return {
    status: EventScheduleStatus.LIVE,
    startsAt: { lte: now },
    endsAt: { gt: now },
  };
}

export function eventQuestPeriod(quest: EventQuestDefinition, now: Date) {
  return quest.period === EVENT_PERIOD.DAILY
    ? getGameDayKey(now)
    : EVENT_PERIOD.ONCE;
}

export async function readEventCatalog(
  db: Pick<Prisma.TransactionClient, "configVersion">,
  startsAt: Date,
) {
  const row = await db.configVersion.findFirst({
    where: {
      domain: "events",
      status: { in: ["PUBLISHED", "ARCHIVED"] },
      publishedAt: { lte: startsAt },
    },
    orderBy: { version: "desc" },
    select: { payload: true },
  });
  return row
    ? parseConfigPayload("events", row.payload)
    : DEFAULT_GAMEPLAY_CONFIG.events;
}

export async function readEventDefinition(
  db: Pick<Prisma.TransactionClient, "configVersion">,
  schedule: Pick<EventSchedule, "eventCode" | "startsAt" | "configOverride">,
): Promise<EventDefinition | undefined> {
  const catalog = await readEventCatalog(db, schedule.startsAt);
  const definition = Object.hasOwn(catalog, schedule.eventCode)
    ? catalog[schedule.eventCode]
    : undefined;
  if (!definition) return undefined;
  return {
    ...definition,
    ...EventOverrideSchema.parse(schedule.configOverride ?? {}),
  };
}

export function eventScheduleSettings(schedule: EventSchedule) {
  return {
    components: EventComponentsSchema.parse(schedule.enabledComponents),
    targets: EventTargetsSchema.parse(schedule.communityGoalTargets),
  };
}

/** Chỉ ghi tín hiệu từ giao dịch thu hoạch hoặc vị trí đã được realtime xác thực. */
export async function recordEventQuest(
  tx: Prisma.TransactionClient,
  playerId: string,
  signal:
    | { metric: typeof EVENT_QUEST_METRIC.HARVEST }
    | { metric: typeof EVENT_QUEST_METRIC.VISIT; detail: string },
  now: Date,
  amount = 1,
) {
  const schedules = await tx.eventSchedule.findMany({
    where: liveEventWhere(now),
  });
  for (const schedule of schedules) {
    if (!eventScheduleSettings(schedule).components.quests) continue;
    const definition = await readEventDefinition(tx, schedule);
    for (const quest of definition?.quests ?? []) {
      if (
        quest.metric !== signal.metric ||
        (quest.detail &&
          (!("detail" in signal) || quest.detail !== signal.detail))
      )
        continue;
      const key = {
        playerId,
        scheduleId: schedule.id,
        questCode: quest.code,
        periodKey: eventQuestPeriod(quest, now),
      };
      await tx.eventProgress.createMany({ data: [key], skipDuplicates: true });
      const where = {
        ...key,
        state: EventProgressState.ACTIVE,
        progress: { lt: quest.target },
      };
      if (amount > 1) {
        await tx.$executeRaw`
          UPDATE event_progress
          SET progress = LEAST(progress + ${amount}, ${quest.target})
          WHERE player_id = ${key.playerId} AND schedule_id = ${key.scheduleId}
            AND quest_code = ${key.questCode} AND period_key = ${key.periodKey}
            AND state = 'ACTIVE' AND progress < ${quest.target}
        `;
        continue;
      }
      await tx.eventProgress.updateMany({
        where,
        data: { progress: { increment: 1 } },
      });
    }
  }
}
