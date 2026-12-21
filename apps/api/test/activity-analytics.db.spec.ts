import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@avoria/database";
import { FISHING_SPECIES } from "@avoria/game-config";
import { it, expect } from "vitest";
import { activityReport } from "../src/modules/analytics/activity-report";
import { onlineSeconds, playPulse } from "../src/modules/analytics/playtime";

const url = process.env.ACTIVITY_TEST_DATABASE_URL;
it.skipIf(!url)(
  "merges overlapping tabs, clips at level 11 and reconciles net income and completed casts",
  async () => {
    const db = new PrismaClient({ datasourceUrl: url! });
    const rollback = new Error("rollback");
    try {
      await db.$transaction(
        async (tx) => {
          const migration = readFileSync(
            new URL(
              "../../../packages/database/prisma/migrations/20261221235500_activity_analytics/migration.sql",
              import.meta.url,
            ),
            "utf8",
          )
            .replaceAll("CREATE TABLE ", "CREATE TEMP TABLE ")
            .replace(
              "ALTER TABLE ledger_transactions",
              "ALTER TABLE pg_temp.ledger_transactions",
            );
          const schema = `
 CREATE TEMP TABLE players(id text PRIMARY KEY);
 CREATE TEMP TABLE config_versions(domain text,published_at timestamp);
 CREATE TEMP TABLE analytics_events(player_id text,event_name text,occurred_at timestamptz,payload jsonb);
 CREATE TEMP TABLE ledger_transactions(id text,player_id text,created_at timestamp,reason_code text,reference_id text,reference_type text);
 CREATE TEMP TABLE ledger_entries(transaction_id text,currency text,direction text,amount bigint);
 CREATE TEMP TABLE item_definitions(code text,type text);
 CREATE TEMP TABLE shipper_orders(id text,player_id text,offer jsonb);
 CREATE TEMP TABLE career_shifts(id text,player_id text,career text);
 ${migration}
 INSERT INTO players VALUES ('p'),('qa');
 INSERT INTO analytics_exclusions VALUES ('qa');
 INSERT INTO analytics_events VALUES ('p','level_up','2026-12-01 00:01+00','{"level":11}');
 INSERT INTO item_definitions VALUES ('seed','SEED');
 INSERT INTO shipper_orders VALUES ('s','p','{"goodsSource":"GARDEN","goodsXu":30}');
 INSERT INTO career_shifts VALUES ('j','p','barista');
 INSERT INTO analytics_fishing VALUES
 ('00000000-0000-4000-8000-000000000001','fishing_cast','p','2026-12-01 00:00:05+00','{"deadlineMs":1}'),
 ('00000000-0000-4000-8000-000000000001','fishing_hook','p','2026-12-01 00:00:06+00','{"result":"hooked"}'),
 ('00000000-0000-4000-8000-000000000001','fishing_reel','p','2026-12-01 00:00:08+00','{"result":"catch"}'),
 ('00000000-0000-4000-8000-000000000002','fishing_cast','p','2026-12-01 00:00:10+00','{"deadlineMs":1}'),
 ('00000000-0000-4000-8000-000000000003','fishing_cast','p','2026-12-01 00:00:50+00','{"deadlineMs":2000000000000}');
 `;
          for (const statement of schema.split(";"))
            if (statement.trim()) await tx.$executeRawUnsafe(statement);
          const at = (s: number) => new Date(Date.UTC(2026, 11, 1, 0, 0, s));
          for (const player of ["p", "p", "qa"]) {
            const id = randomUUID();
            for (const s of [0, 60, 70, 180])
              await playPulse(tx, player, 10, id, at(s));
          }
          expect(await onlineSeconds(tx, "p", at(75))).toBe(75);
          expect(await onlineSeconds(tx, "p", at(180))).toBe(75);
          for (const [reason, amount] of [
            ["HARVEST_SELL", 15],
            ["BAIT_BUY", -2],
            ["MARKET_FEE", -1],
            ["SHOP_BUY", -4],
            ["SHIPPER_REWARD", 40],
            ["JOB_REWARD", 8],
            ["ORDER_REWARD", 100],
          ] as const) {
            await tx.$executeRaw`INSERT INTO ledger_transactions VALUES (${reason},'p',${at(amount === 100 ? 65 : 30)} AT TIME ZONE 'UTC',${reason},${reason === "SHOP_BUY" ? "seed" : reason === "JOB_REWARD" ? "j" : "s"},'career',${FISHING_SPECIES[0]!.code})`;
            await tx.$executeRaw`INSERT INTO ledger_entries VALUES (${reason},'GOLD',${amount > 0 ? "CREDIT" : "DEBIT"},${Math.abs(amount)})`;
          }
          const rows = await activityReport(tx, at(180));
          expect(rows).toMatchObject([
            {
              players: 1,
              seconds: 60,
              fishing: {
                casts: 3,
                abandoned: 1,
                pending: 1,
                perCast: 0.5,
                perHook: 1,
              },
            },
          ]);
          expect(rows[0]!.income.map((i) => i.perHour)).toEqual([
            720, 1560, 600, 480, 0, 0,
          ]);
          await tx.$executeRaw`INSERT INTO config_versions VALUES ('fishing','2026-12-01 00:00:40')`;
          expect(
            (await activityReport(tx, at(180))).map((r) => r.fishing.perCast),
          ).toEqual([null, 0.5]);
          throw rollback;
        },
        { timeout: 60000 },
      );
    } catch (error) {
      if (error !== rollback) throw error;
    } finally {
      await db.$disconnect();
    }
  },
  70000,
);
