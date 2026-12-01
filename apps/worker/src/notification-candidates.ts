import {
  BUILD_NOTIFICATION_MESSAGE,
  BUILD_NOTIFICATION_PREFIX,
  NOTIFICATION_KIND,
} from "@avoria/contracts";
import { Prisma, type PrismaClient } from "@avoria/database";
import { CROPS_CONFIG, DAY_MS } from "@avoria/game-config";

export const NOTIFICATION_BATCH_SIZE = 100;
const EVENT_WINDOW_MS = 15 * 60_000;
const ACTIVE_WINDOW_MS = 30 * DAY_MS;

type Kind = (typeof NOTIFICATION_KIND)[keyof typeof NOTIFICATION_KIND];

export interface NotificationCandidate {
  playerId: string;
  dedupeKey: string;
  kind: Kind;
  title: string;
  body: string;
}

const MESSAGES = {
  CROP_READY: {
    title: "Cây chín rồi!",
    body: "Vườn có cây sẵn sàng thu hoạch.",
  },
  BUILD_DONE: BUILD_NOTIFICATION_MESSAGE,
  EVENT_START: {
    title: "Sự kiện đã bắt đầu!",
    body: "Vào game để tham gia sự kiện.",
  },
  DOG_HUNGRY: { title: "Mực đói rồi!", body: "Ghé vườn cho Mực ăn nhé." },
} satisfies Record<Kind, { title: string; body: string }>;

export async function readNotificationCandidates(
  db: PrismaClient,
  now: Date,
  eventWindowAt?: Date,
) {
  // Prisma lưu DateTime dạng timestamp không múi giờ. So sánh với mốc UTC để DB không tự đổi theo TimeZone.
  const scanAt = now.toISOString();
  const eventCutoff = eventWindowAt ?? now;
  const queries = {
    CROP_READY: Prisma.sql`
      SELECT h.player_id, ready.crop_key,
        'crop:' || h.player_id || ':' || ready.latest_due AS dedupe_key
      FROM homes h
      LEFT JOIN notification_preferences p ON p.player_id = h.player_id
      CROSS JOIN LATERAL (
        SELECT fp.crop_key, to_char(MAX(fp.harvest_due_at) OVER (), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS latest_due
        FROM farm_plots fp
        WHERE fp.home_id = h.id AND fp.status = 'GROWING' AND fp.harvest_due_at <= ${scanAt}::timestamp
        ORDER BY (fp.harvest_due_at - fp.planted_at) DESC NULLS LAST, fp.id
        LIMIT 1
      ) ready
      WHERE COALESCE(p.crops_ready, true)
        AND NOT EXISTS (
          SELECT 1 FROM notification_logs n
          WHERE n.player_id = h.player_id AND n.kind = 'CROP_READY' AND n.channel = 'IN_APP'
            AND n.dedupe_key >= 'crop:' || h.player_id || ':' || ready.latest_due
        )
    `,
    BUILD_DONE: Prisma.sql`
      SELECT j.player_id, ${BUILD_NOTIFICATION_PREFIX} || j.id AS dedupe_key
      FROM build_jobs j
      LEFT JOIN notification_preferences p ON p.player_id = j.player_id
      WHERE j.completed_at IS NULL AND j.finish_at <= ${scanAt}::timestamp AND COALESCE(p.build_done, true)
    `,
    EVENT_START: Prisma.sql`
      SELECT a.id AS player_id, 'event:' || e.id || ':' || a.id AS dedupe_key
      FROM event_schedules e
      CROSS JOIN players a
      JOIN accounts ac ON ac.id = a.account_id AND ac.status = 'ACTIVE'
      LEFT JOIN notification_preferences p ON p.player_id = a.id
      WHERE e.status = 'LIVE' AND e.starts_at BETWEEN
        ${new Date(eventCutoff.getTime() - EVENT_WINDOW_MS).toISOString()}::timestamp AND ${eventCutoff.toISOString()}::timestamp
        AND COALESCE(p.event_start, true)
        AND (a.last_active_at >= ${new Date(now.getTime() - ACTIVE_WINDOW_MS).toISOString()}::timestamp OR EXISTS (
          SELECT 1 FROM push_subscriptions s WHERE s.player_id = a.id
        ))
    `,
    DOG_HUNGRY: Prisma.sql`
      SELECT d.owner_id AS player_id, 'dog:' || d.owner_id || ':' || to_char(d.fed_until, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS dedupe_key
      FROM pets d
      LEFT JOIN notification_preferences p ON p.player_id = d.owner_id
      WHERE d.role = 'guard' AND d.fed_until <= ${scanAt}::timestamp AND COALESCE(p.dog_hungry, true)
    `,
  } satisfies Record<Kind, Prisma.Sql>;

  const kinds = eventWindowAt
    ? [NOTIFICATION_KIND.EVENT_START]
    : Object.values(NOTIFICATION_KIND);
  const batches = await Promise.all(
    kinds.map(async (kind) => {
      const rows = await db.$queryRaw<
        Array<{ playerId: string; dedupeKey: string; cropKey?: string | null }>
      >(Prisma.sql`
        WITH candidates AS (${queries[kind]})
        SELECT c.player_id AS "playerId", c.dedupe_key AS "dedupeKey"
          ${kind === NOTIFICATION_KIND.CROP_READY ? Prisma.sql`, c.crop_key AS "cropKey"` : Prisma.empty}
        FROM candidates c
        WHERE NOT EXISTS (
          SELECT 1 FROM notification_logs n WHERE n.dedupe_key = c.dedupe_key
        )
        ORDER BY c.dedupe_key
        LIMIT ${NOTIFICATION_BATCH_SIZE}
      `);
      return rows.map(
        ({ playerId, dedupeKey, cropKey }): NotificationCandidate => {
          const crop = cropKey ? CROPS_CONFIG[cropKey] : undefined;
          return {
            playerId,
            dedupeKey,
            kind,
            ...MESSAGES[kind],
            ...(crop
              ? { body: `${crop.name} đã chín. Ghé vườn thu hoạch nhé!` }
              : {}),
          };
        },
      );
    }),
  );
  return batches.flat();
}
