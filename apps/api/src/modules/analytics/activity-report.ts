import {
  ANALYTICS_EVENT as EVENT,
  FISHING_RESULT as RESULT,
  SHIPPER_GOODS_SOURCE,
  type ActivityPeriod,
} from "@avoria/contracts";
import {
  BARISTA,
  DAY_MS,
  FISHING_SPECIES,
  RESTAURANT,
  RETAIL,
} from "@avoria/game-config";
import type { PrismaClient } from "@avoria/database";

const activities = [
  ["fishing", "Câu cá"],
  ["farm", "Trồng trọt"],
  ["shipper", "Shipper"],
  [BARISTA, "Pha chế"],
  [RETAIL, "Bán hàng"],
  [RESTAURANT, "Nhà hàng"],
] as const;

type Row = Pick<ActivityPeriod, "start" | "end" | "players" | "seconds"> &
  Omit<ActivityPeriod["fishing"], "perCast" | "perHook"> & {
    totals: Record<string, string> | null;
    pendingHook: number;
  };

export async function activityReport(
  db: Pick<PrismaClient, "$queryRaw">,
  now: Date,
): Promise<ActivityPeriod[]> {
  const from = new Date(+now - 7 * DAY_MS);
  const fishCodes = FISHING_SPECIES.map((f) => f.code);
  const rows = await db.$queryRaw<Row[]>`
    WITH changes AS (
      SELECT ${from}::timestamptz AS at
      UNION
      SELECT published_at AT TIME ZONE 'UTC' FROM config_versions
      WHERE domain IN ('crops','care','fishing','shipper','jobs','orders','market','shop','energy','vehicles','weather')
        AND published_at > ${from}::timestamptz AT TIME ZONE 'UTC'
        AND published_at < ${now}::timestamptz AT TIME ZONE 'UTC'
    ), periods AS (
      SELECT at, lead(at, 1, ${now}::timestamptz) OVER (ORDER BY at) AS until FROM changes
    ), graduated AS (
      SELECT player_id,min(occurred_at) AS cutoff FROM analytics_events
      WHERE event_name=${EVENT.LEVEL_UP} AND occurred_at >= ${from}
        AND (payload->>'level')::int > 10 GROUP BY player_id
    ), cohort AS (
      SELECT p.at, p.until, w.player_id, least(p.until,g.cutoff) AS stop_at, greatest(p.at,min(w.started_at)) AS since,
        range_agg(tstzrange(greatest(w.started_at,p.at),least(w.ended_at,p.until,g.cutoff),'[)')) AS spans
      FROM periods p JOIN analytics_play_windows w ON w.started_at < p.until AND w.ended_at > p.at
      LEFT JOIN graduated g ON g.player_id=w.player_id
      WHERE greatest(w.started_at,p.at) < least(p.until,g.cutoff) AND w.start_level BETWEEN 1 AND 10 AND w.ended_at > w.started_at
        AND NOT EXISTS (SELECT FROM analytics_exclusions x WHERE x.player_id=w.player_id)
      GROUP BY p.at,p.until,g.cutoff,w.player_id
    ), hours AS (
      SELECT at, until, count(DISTINCT player_id)::int AS players,
        sum(extract(epoch FROM upper(s)-lower(s)))::float8 AS seconds
      FROM cohort, unnest(spans) s GROUP BY at,until
    ), flow AS (
      SELECT c.at, t.reason_code AS reason, cs.career, i.type AS kind,
        t.item_code = ANY(${fishCodes}::text[]) AS fish,
        CASE e.direction WHEN 'CREDIT' THEN e.amount ELSE -e.amount END AS xu,
        CASE WHEN so.offer->>'goodsSource' = ${SHIPPER_GOODS_SOURCE.GARDEN}
          THEN coalesce((so.offer->>'goodsXu')::bigint,0) ELSE 0 END AS goods
      FROM cohort c
      JOIN ledger_transactions t ON t.player_id=c.player_id
        AND t.created_at >= c.since AT TIME ZONE 'UTC' AND t.created_at < c.stop_at AT TIME ZONE 'UTC'
      JOIN ledger_entries e ON e.transaction_id=t.id AND e.currency='GOLD'
      LEFT JOIN item_definitions i ON i.code=CASE WHEN t.reason_code='SHOP_BUY' THEN t.reference_id ELSE t.item_code END
      LEFT JOIN career_shifts cs ON t.reason_code='JOB_REWARD' AND t.reference_type='career'
        AND cs.id=t.reference_id AND cs.player_id=t.player_id
      LEFT JOIN shipper_orders so ON t.reason_code='SHIPPER_REWARD' AND so.id=t.reference_id AND so.player_id=t.player_id
      WHERE t.reason_code IN ('HARVEST_SELL','BAIT_BUY','SHOP_BUY','ORDER_REWARD','MARKET_SELL','MARKET_FEE',
        'SHIPPER_REWARD','SHIPPER_TIP','SHIPPER_BONUS','SHIPPER_COMPENSATION','SHIPPER_PLATFORM_FEE','JOB_REWARD')
    ), allocated AS (
      SELECT at, CASE
        WHEN reason='BAIT_BUY' THEN 'fishing'
        WHEN reason='ORDER_REWARD' OR (reason='SHOP_BUY' AND kind='SEED') THEN 'farm'
        WHEN reason IN ('HARVEST_SELL','MARKET_SELL','MARKET_FEE') THEN
          CASE WHEN fish THEN 'fishing' WHEN kind='CROP' THEN 'farm' END
        WHEN reason='JOB_REWARD' THEN career
        WHEN reason IN ('SHIPPER_REWARD','SHIPPER_TIP','SHIPPER_BONUS','SHIPPER_COMPENSATION','SHIPPER_PLATFORM_FEE') THEN 'shipper'
      END AS activity, xu-goods AS amount FROM flow
      UNION ALL SELECT at,'farm',goods FROM flow WHERE goods>0
    ), totals AS (
      SELECT at, jsonb_object_agg(activity, amount::text) AS totals FROM (
        SELECT at,activity,sum(amount) AS amount FROM allocated WHERE activity IS NOT NULL GROUP BY at,activity
      ) a GROUP BY at
    ), casts AS (
      SELECT c.at, h.payload->>'result' AS hook, r.payload->>'result' AS reel,
        h.cast_id IS NULL OR h.payload->>'result'=${RESULT.HOOKED} AS open_hook,
        (f.payload->>'deadlineMs')::bigint > ${+now}::bigint AS waiting
      FROM cohort c JOIN analytics_fishing f ON f.player_id=c.player_id
        AND f.event_name=${EVENT.FISHING_CAST} AND f.occurred_at >= c.since AND f.occurred_at < c.stop_at
      LEFT JOIN analytics_fishing h ON h.cast_id=f.cast_id AND h.player_id=f.player_id AND h.event_name=${EVENT.FISHING_HOOK} AND h.occurred_at <= ${now}
      LEFT JOIN analytics_fishing r ON r.cast_id=f.cast_id AND r.player_id=f.player_id AND r.event_name=${EVENT.FISHING_REEL} AND r.occurred_at <= ${now}
    )
    SELECT hours.at AS start, hours.until AS "end", players, seconds, totals.totals,
      count(c.at)::int AS casts, count(*) FILTER (WHERE hook=${RESULT.HOOKED} OR reel IS NOT NULL)::int AS hooked,
      count(reel)::int AS reels, count(*) FILTER (WHERE reel=${RESULT.CATCH})::int AS caught,
      count(*) FILTER (WHERE hook=${RESULT.EARLY})::int AS early, count(*) FILTER (WHERE hook=${RESULT.LATE})::int AS late,
      count(*) FILTER (WHERE reel=${RESULT.SNAPPED})::int AS snapped, count(*) FILTER (WHERE reel=${RESULT.ESCAPED})::int AS escaped,
      count(*) FILTER (WHERE reel=${RESULT.JUNK})::int AS junk,
      count(*) FILTER (WHERE open_hook AND reel IS NULL AND waiting)::int AS pending,
      count(*) FILTER (WHERE hook=${RESULT.HOOKED} AND reel IS NULL AND waiting)::int AS "pendingHook",
      count(*) FILTER (WHERE open_hook AND reel IS NULL AND NOT waiting)::int AS abandoned
    FROM hours LEFT JOIN totals USING (at) LEFT JOIN casts c USING (at)
    GROUP BY hours.at,hours.until,players,seconds,totals.totals ORDER BY hours.at DESC
  `;
  return rows.map(
    ({ start, end, players, seconds, totals, pendingHook, ...counts }) => {
      const closed = counts.casts - counts.pending;
      const hooked = counts.hooked - pendingHook;
      return {
        start,
        end,
        players,
        seconds,
        income: activities.map(([key, label]) => {
          const xu = totals?.[key] ?? "0";
          return {
            label,
            xu,
            perHour: seconds ? (Number(xu) * 3600) / seconds : null,
          };
        }),
        fishing: {
          ...counts,
          perCast: closed ? counts.caught / closed : null,
          perHook: hooked ? counts.caught / hooked : null,
        },
      };
    },
  );
}
