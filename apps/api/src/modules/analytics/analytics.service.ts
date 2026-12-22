import { activityReport } from "./activity-report";
import { Inject, Injectable } from "@nestjs/common";
import {
  ANALYTICS_EVENT,
  type AdminAnalyticsOverview,
} from "@avoria/contracts";
import { PrismaClient } from "@avoria/database";
import { DAY_MS, getGameDayStart, TUTORIAL_QUESTS } from "@avoria/game-config";

type AnalyticsReader = Pick<PrismaClient, "$queryRaw">;
const ZONE = "Asia/Ho_Chi_Minh";
const RETENTION_DAYS = [1, 7, 30] as const;
const DAILY_QUEST_TARGET = 4;

const fraction = (count: number, total: number) =>
  total ? count / total : null;

@Injectable()
export class AnalyticsService {
  constructor(@Inject(PrismaClient) private readonly db: AnalyticsReader) {}

  async overview(
    days: number,
    now = new Date(),
  ): Promise<AdminAnalyticsOverview> {
    const end = getGameDayStart(now);
    const start = new Date(end.getTime() - days * DAY_MS);
    const [ftue, retention, levels, daily, economy, activity] = await Promise.all([
      this.ftue(start, end),
      this.retention(days, end),
      this.levels(start, end),
      this.daily(start, end),
      this.economy(now),
      activityReport(this.db, now),
    ]);
    return { days, ftue, retention, levels, daily, economy, activity };
  }

  private async ftue(
    start: Date,
    end: Date,
  ): Promise<AdminAnalyticsOverview["ftue"]> {
    const rows = await this.db.$queryRaw<{ step: number; count: number }[]>`
      WITH completions AS MATERIALIZED (
        SELECT DISTINCT player_id, (payload->>'n')::int AS step
        FROM analytics_events
        WHERE event_name = ${ANALYTICS_EVENT.TUTORIAL_STEP}
          AND occurred_at >= ${start} AND occurred_at < ${end}
      )
      SELECT c.step, count(*)::int AS count
      FROM completions c JOIN completions first ON first.player_id = c.player_id AND first.step = 1
      GROUP BY c.step
    `;
    const counts = new Map(rows.map(({ step, count }) => [step, count]));
    return TUTORIAL_QUESTS.map(({ name: label }, index, steps) => {
      const step = index + 1;
      const count = counts.get(step) ?? 0;
      const rate = fraction(count, counts.get(1) ?? 0);
      return {
        step,
        label,
        count,
        rate,
        warning: step === steps.length && rate !== null && rate < 0.7,
      };
    });
  }

  private async retention(
    days: number,
    end: Date,
  ): Promise<AdminAnalyticsOverview["retention"]> {
    const start = new Date(end.getTime() - (days + RETENTION_DAYS[2]) * DAY_MS);
    const rows = await this.db.$queryRaw<
      { day: number; eligible: number; count: number }[]
    >`
      WITH sessions AS MATERIALIZED (
        SELECT DISTINCT player_id, (occurred_at AT TIME ZONE ${ZONE})::date AS session_day
        FROM analytics_events
        WHERE event_name = ${ANALYTICS_EVENT.SESSION_START}
          AND occurred_at >= ${start} AND occurred_at < ${end}
      ), cohorts AS (
        SELECT s.player_id, min(s.session_day) AS first_day
        FROM sessions s
        WHERE NOT EXISTS (
          SELECT 1 FROM analytics_events older
          WHERE older.player_id = s.player_id AND older.event_name = ${ANALYTICS_EVENT.SESSION_START}
            AND older.occurred_at < ${start}
        )
        GROUP BY s.player_id
      )
      SELECT n.day, count(c.player_id)::int AS eligible, count(returned.player_id)::int AS count
      FROM unnest(${[...RETENTION_DAYS]}::int[]) AS n(day)
      LEFT JOIN cohorts c
        ON c.first_day + n.day >= (${end}::timestamptz AT TIME ZONE ${ZONE})::date - ${days}::int
       AND c.first_day + n.day < (${end}::timestamptz AT TIME ZONE ${ZONE})::date
      LEFT JOIN sessions returned ON returned.player_id = c.player_id AND returned.session_day = c.first_day + n.day
      GROUP BY n.day ORDER BY n.day
    `;
    return rows.map(({ day, eligible, count }) => {
      const rate = fraction(count, eligible);
      const warning =
        rate !== null &&
        ((day === 1 && rate < 0.35) || (day === 7 && rate < 0.12));
      return { day, eligible, count, rate, warning };
    });
  }

  private async levels(
    start: Date,
    end: Date,
  ): Promise<AdminAnalyticsOverview["levels"]> {
    const rows = await this.db.$queryRaw<
      Omit<AdminAnalyticsOverview["levels"][number], "warning">[]
    >`
      WITH reached AS (
        SELECT player_id, (payload->>'level')::int AS level,
               min((payload->>'playtime')::bigint) FILTER (WHERE payload->>'clock' = 'online') AS playtime, min(occurred_at) AS reached_at
        FROM analytics_events
        WHERE event_name = ${ANALYTICS_EVENT.LEVEL_UP}
          AND occurred_at >= ${start} AND occurred_at < ${end}
        GROUP BY 1, 2
      )
      SELECT r.level, count(*)::int AS reached,
        percentile_cont(0.5) WITHIN GROUP (ORDER BY CASE
          WHEN r.level = 2 THEN r.playtime
          WHEN r.playtime >= previous.playtime THEN r.playtime - previous.playtime
        END) AS "medianSeconds"
      FROM reached r
      LEFT JOIN LATERAL (
        SELECT (e.payload->>'playtime')::bigint AS playtime
        FROM analytics_events e
        WHERE e.player_id = r.player_id AND e.event_name = ${ANALYTICS_EVENT.LEVEL_UP}
          AND e.payload->>'clock' = 'online' AND (e.payload->>'level')::int = r.level - 1 AND e.occurred_at <= r.reached_at
        ORDER BY e.occurred_at LIMIT 1
      ) previous ON r.level > 2
      GROUP BY r.level ORDER BY r.level
    `;
    const medians = new Map(
      rows.map(({ level, medianSeconds }) => [level, medianSeconds]),
    );
    return rows.map((row) => {
      const previous = medians.get(row.level - 1);
      return {
        ...row,
        warning:
          previous != null &&
          row.medianSeconds !== null &&
          row.medianSeconds > 2 * previous,
      };
    });
  }

  private async daily(
    start: Date,
    end: Date,
  ): Promise<AdminAnalyticsOverview["daily"]> {
    const [row] = await this.db.$queryRaw<{ active: number; count: number }[]>`
      WITH activity AS (
        SELECT player_id, (occurred_at AT TIME ZONE ${ZONE})::date AS activity_day,
          max((payload->>'count')::int) FILTER (WHERE event_name = ${ANALYTICS_EVENT.DAILY_CLAIM}) AS claimed
        FROM analytics_events
        WHERE occurred_at >= ${start} AND occurred_at < ${end}
        GROUP BY 1, 2
      )
      SELECT count(*)::int AS active,
        count(*) FILTER (WHERE claimed >= ${DAILY_QUEST_TARGET})::int AS count
      FROM activity
    `;
    const { active, count } = row!;
    const rate = fraction(count, active);
    return {
      count,
      rate,
      activePlayerDays: active,
      warning: rate !== null && rate < 0.4,
    };
  }

  private async economy(end: Date): Promise<AdminAnalyticsOverview["economy"]> {
    const start = new Date(end.getTime() - 7 * DAY_MS);
    const reasons = await this.db.$queryRaw<
      AdminAnalyticsOverview["economy"]["reasons"]
    >`
      WITH bounds AS (
        SELECT ${start}::timestamptz AT TIME ZONE 'UTC' AS start_at,
               ${end}::timestamptz AT TIME ZONE 'UTC' AS end_at
      ), flow AS (
        SELECT t.reason_code::text AS reason, e.direction, e.amount
        FROM bounds b
        JOIN ledger_transactions t ON t.created_at >= b.start_at AND t.created_at < b.end_at
        JOIN ledger_entries e ON e.transaction_id = t.id AND e.currency = 'GOLD'
        WHERE t.reason_code NOT IN ('MARKET_SELL', 'THIEF_FINE_IN', 'MINIGAME_STAKE', 'MINIGAME_WIN', 'MINIGAME_REFUND')
          AND NOT (t.reason_code = 'MARKET_BUY' AND t.reference_type IS NOT DISTINCT FROM 'market')
      ), wagers AS (
        -- Net settled Xu stakes at settlement time. Transfers and refunded stakes do not create or destroy Xu.
        SELECT m.id, sum(CASE e.direction WHEN 'DEBIT' THEN e.amount ELSE -e.amount END) AS burned
        FROM bounds b
        JOIN minigame_matches m ON m.ended_at >= b.start_at AND m.ended_at < b.end_at
        JOIN ledger_transactions t ON t.reference_id = m.id AND t.reference_type = 'minigame_match'
          AND t.reason_code IN ('MINIGAME_STAKE', 'MINIGAME_WIN', 'MINIGAME_REFUND')
        JOIN ledger_entries e ON e.transaction_id = t.id AND e.currency = 'GOLD'
        GROUP BY m.id
      ), grouped AS (
        SELECT reason, coalesce(sum(amount) FILTER (WHERE direction = 'CREDIT'), 0) AS faucet,
                       coalesce(sum(amount) FILTER (WHERE direction = 'DEBIT'), 0) AS sink
        FROM flow GROUP BY reason
        UNION ALL
        SELECT 'MINIGAME_STAKE', sum(greatest(-burned, 0)), sum(greatest(burned, 0))
        FROM wagers HAVING sum(abs(burned)) > 0
      )
      SELECT reason, faucet::text, sink::text FROM grouped ORDER BY reason
    `;
    let faucet = 0n;
    let sink = 0n;
    for (const row of reasons) {
      faucet += BigInt(row.faucet);
      sink += BigInt(row.sink);
    }
    return {
      faucet: faucet.toString(),
      sink: sink.toString(),
      ratio: sink > 0n ? Number(faucet) / Number(sink) : null,
      warning: faucet * 10n > sink * 13n,
      reasons,
    };
  }
}
