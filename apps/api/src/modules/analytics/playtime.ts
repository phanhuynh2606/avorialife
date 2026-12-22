import { PLAY_PULSE_LIMIT_MS } from "@avoria/contracts";
import type { PrismaClient } from "@avoria/database";

type Reader = Pick<PrismaClient, "$queryRaw">;

// The browser sends only a random window ID. Both endpoints of a span are server timestamps.
export async function playPulse(
  db: Pick<PrismaClient, "$executeRaw">,
  playerId: string,
  level: number,
  windowId: string,
  at = new Date(),
) {
  await db.$executeRaw`
    INSERT INTO analytics_play_windows (player_id, window_id, start_level, started_at, ended_at)
    VALUES (${playerId}, ${windowId}::uuid, ${level}, ${at}, ${at})
    ON CONFLICT (player_id, window_id) DO UPDATE SET
      -- Retire a stale key after a missed server write so the next pulse can start fresh.
      window_id = CASE WHEN excluded.ended_at - analytics_play_windows.ended_at > ${PLAY_PULSE_LIMIT_MS} * interval '1 millisecond'
        THEN gen_random_uuid() ELSE excluded.window_id END,
      ended_at = CASE WHEN excluded.ended_at - analytics_play_windows.ended_at > ${PLAY_PULSE_LIMIT_MS} * interval '1 millisecond'
        THEN analytics_play_windows.ended_at ELSE excluded.ended_at END
    WHERE excluded.ended_at > analytics_play_windows.ended_at
  `;
}

export async function onlineSeconds(db: Reader, playerId: string, at: Date) {
  const [row] = await db.$queryRaw<{ seconds: number | null }[]>`
    WITH confirmed AS (
      -- Persist the last partial minute so cumulative playtime never goes backwards.
      UPDATE analytics_play_windows SET ended_at = ${at}
      WHERE player_id = ${playerId} AND ended_at < ${at}
        AND ${at}::timestamptz - ended_at <= ${PLAY_PULSE_LIMIT_MS} * interval '1 millisecond'
        AND ended_at = (SELECT max(ended_at) FROM analytics_play_windows WHERE player_id = ${playerId} AND started_at < ${at})
      RETURNING window_id, ended_at
    ), spans AS (
      SELECT range_agg(tstzrange(w.started_at, least(coalesce(c.ended_at,w.ended_at), ${at}), '[)')) AS periods
      FROM analytics_play_windows w LEFT JOIN confirmed c USING (window_id)
      WHERE w.player_id = ${playerId} AND w.started_at < ${at}
    )
    SELECT floor(sum(extract(epoch FROM upper(period) - lower(period))))::int AS seconds
    FROM spans, unnest(periods) AS period
  `;
  return row?.seconds ?? null;
}
