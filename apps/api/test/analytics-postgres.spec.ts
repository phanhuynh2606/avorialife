import { randomUUID } from "node:crypto";
import {
  PrismaClient,
  type LedgerDirection,
  type LedgerReason,
} from "@avoria/database";
import { DAY_MS, getGameDayStart } from "@avoria/game-config";
import { afterAll, describe, expect, it } from "vitest";
import { AnalyticsService } from "../src/modules/analytics/analytics.service";

const url = process.env.ANALYTICS_TEST_DATABASE_URL;
const db = new PrismaClient({ datasourceUrl: url });
afterAll(() => db.$disconnect());

describe.skipIf(!url)("analytics on migrated PostgreSQL", () => {
  it("aggregates all five KPIs with unique players, mature cohorts and net Xu", async () => {
    const now = new Date("2026-11-30T12:00:00Z");
    const dayStart = getGameDayStart(now).getTime();
    const at = (daysAgo: number) =>
      new Date(dayStart - daysAgo * DAY_MS + 3_600_000);
    const prefix = randomUUID();
    const event = (
      player: string,
      eventName: string,
      daysAgo: number,
      payload = {},
    ) => ({
      playerId: `${prefix}/${player}`,
      eventName,
      occurredAt: at(daysAgo),
      payload,
    });
    const session = (player: string, daysAgo: number) =>
      event(player, "session_start", daysAgo);
    const step = (player: string, n: number) =>
      event(player, "tutorial_step", 2, { n });
    const level = (player: string, level: number, playtime: number) =>
      event(player, "level_up", 2, { level, playtime, clock: "online" });
    const claim = (player: string, count: number) =>
      event(player, "daily_claim", 2, { count });
    const rollback = new Error("rollback integration fixtures");

    await db
      .$transaction(async (tx) => {
        await tx.analyticsEvent.createMany({
          data: [
            ...["a", "b", "c", "d"].map((p) => session(p, 31)),
            ...["e", "f", "g", "h", "i"].map((p) => session(p, 10)),
            session("a", 30),
            session("a", 30),
            session("a", 24),
            session("a", 1),
            session("fresh", 1),
            session("fresh", 0),
            session("old", 70),
            session("old", 15),
            step("a", 1),
            step("a", 1),
            step("b", 1),
            step("c", 1),
            step("a", 5),
            step("outside", 5),
            level("a", 2, 100),
            level("b", 2, 200),
            level("a", 3, 400),
            level("b", 3, 680),
            level("d", 4, 900),
            claim("a", 3),
            claim("a", 4),
            claim("a", 4),
            claim("b", 3),
          ],
        });
        const account = await tx.account.create({
          data: {
            email: `${prefix}@example.test`,
            passwordHash: "test",
            player: { create: { username: prefix, displayName: prefix } },
          },
          include: { player: true },
        });
        const ledger = (
          reason: LedgerReason,
          direction: LedgerDirection,
          amount: number,
          daysAgo: number,
          referenceType?: string,
          referenceId?: string,
          currency: "GOLD" | "GEMS" = "GOLD",
        ) =>
          tx.ledgerTransaction.create({
            data: {
              playerId: account.player!.id,
              reason,
              idempotencyKey: randomUUID(),
              createdAt: at(daysAgo),
              referenceType,
              referenceId,
              entries: {
                create: { currency, direction, amount, balanceAfter: 0 },
              },
            },
          });
        const match = await tx.minigameMatch.create({
          data: {
            tableId: prefix,
            game: "test",
            venue: "test",
            economy: "xu_wager",
            stake: 50,
            status: "SETTLED",
            endedAt: at(4),
          },
        });
        await Promise.all([
          ledger("QUEST_REWARD", "CREDIT", 200, 1),
          ledger("SHOP_BUY", "DEBIT", 56, 2),
          ledger("MARKET_BUY", "DEBIT", 40, 1, "market"),
          ledger("MARKET_SELL", "CREDIT", 40, 1, "market"),
          ledger("MARKET_FEE", "DEBIT", 4, 1, "market"),
          ledger("MARKET_BUY", "DEBIT", 30, 1, "market_npc"),
          ledger("THIEF_FINE_IN", "CREDIT", 10, 1, "steal"),
          ledger("THIEF_FINE_IN", "DEBIT", 10, 1, "steal"),
          ledger("MINIGAME_STAKE", "DEBIT", 50, 8, "minigame_match", match.id),
          ledger("MINIGAME_WIN", "CREDIT", 40, 4, "minigame_match", match.id),
          ledger("QUEST_REWARD", "CREDIT", 1000, 9),
          ledger("SHOP_BUY", "DEBIT", 500, 1, undefined, undefined, "GEMS"),
        ]);

        const report = await new AnalyticsService(tx).overview(30, now);
        expect(report.ftue[0]).toMatchObject({
          count: 3,
          rate: 1,
          warning: false,
        });
        expect(report.ftue.at(-1)).toMatchObject({
          step: 5,
          count: 1,
          rate: 1 / 3,
          warning: true,
        });
        expect(report.retention).toEqual([
          { day: 1, eligible: 9, count: 1, rate: 1 / 9, warning: true },
          { day: 7, eligible: 9, count: 1, rate: 1 / 9, warning: true },
          { day: 30, eligible: 4, count: 1, rate: 1 / 4, warning: false },
        ]);
        expect(report.levels).toEqual([
          { level: 2, reached: 2, medianSeconds: 150, warning: false },
          { level: 3, reached: 2, medianSeconds: 390, warning: true },
          { level: 4, reached: 1, medianSeconds: null, warning: false },
        ]);
        expect(report.daily).toEqual({
          count: 1,
          activePlayerDays: 15,
          rate: 1 / 15,
          warning: true,
        });
        expect(report.economy).toMatchObject({
          faucet: "200",
          sink: "100",
          ratio: 2,
          warning: true,
        });
        expect(report.economy.reasons).toContainEqual({
          reason: "MINIGAME_STAKE",
          faucet: "0",
          sink: "10",
        });
        expect(report.economy.reasons).not.toContainEqual(
          expect.objectContaining({ reason: "MARKET_SELL" }),
        );
        throw rollback;
      })
      .catch((error: unknown) => {
        if (error !== rollback) throw error;
      });
  });

  it("routes monthly writes, recovers eligible DEFAULT rows and drops expired partitions", async () => {
    const rollback = new Error("rollback partition fixtures");
    await db
      .$transaction(async (tx) => {
        const partitions = await tx.$queryRaw<{ count: number }[]>`
        SELECT count(*)::int AS count FROM pg_partition_tree('analytics_events')
        WHERE isleaf AND relid::text <> 'analytics_events_default'
      `;
        expect(partitions[0]?.count).toBeGreaterThanOrEqual(4);

        await tx.$executeRaw`
        DO $test$
        DECLARE
          month_utc TIMESTAMP := date_trunc('month', now() AT TIME ZONE 'UTC');
          old_month TIMESTAMP := month_utc - INTERVAL '15 months';
          old_part TEXT := 'analytics_events_' || to_char(old_month, 'YYYYMM');
        BEGIN
          EXECUTE format('CREATE TABLE %I PARTITION OF analytics_events FOR VALUES FROM (%L) TO (%L)',
            old_part, old_month AT TIME ZONE 'UTC', (old_month + INTERVAL '1 month') AT TIME ZONE 'UTC');
          INSERT INTO analytics_events (event_name, player_id, payload, occurred_at) VALUES
            ('session_start', 'partition-current', '{}', now()),
            ('session_start', 'partition-recover', '{}', (month_utc - INTERVAL '2 months') AT TIME ZONE 'UTC'),
            ('session_start', 'partition-old', '{}', old_month AT TIME ZONE 'UTC'),
            ('session_start', 'partition-expired-default', '{}', (old_month - INTERVAL '1 month') AT TIME ZONE 'UTC');
        END
        $test$
      `;
        const after = () => tx.$queryRaw<
          { player_id: string; partition: string }[]
        >`
        SELECT player_id, tableoid::regclass::text AS partition
        FROM analytics_events WHERE player_id LIKE 'partition-%' ORDER BY player_id
      `;
        expect(await after()).toContainEqual({
          player_id: "partition-recover",
          partition: "analytics_events_default",
        });
        await tx.$executeRaw`SELECT ensure_analytics_partitions()`;
        await tx.$executeRaw`SELECT ensure_analytics_partitions()`;
        expect(await after()).toEqual([
          {
            player_id: "partition-current",
            partition: expect.stringMatching(/^analytics_events_\d{6}$/),
          },
          {
            player_id: "partition-recover",
            partition: expect.stringMatching(/^analytics_events_\d{6}$/),
          },
        ]);
        throw rollback;
      })
      .catch((error: unknown) => {
        if (error !== rollback) throw error;
      });
  });

  it("rejects unknown event names at the storage boundary", async () => {
    await expect(
      db.analyticsEvent.create({
        data: { eventName: "unknown", playerId: "invalid", payload: {} },
      }),
    ).rejects.toThrow(/analytics_events_name_check/);
  });
});
