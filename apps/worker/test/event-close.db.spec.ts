import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import {
  EventScheduleStatus,
  LedgerReason,
  getDatabaseClient,
} from "@avoria/database";
import { EVENT_DEFINITIONS, OPENING_TITLE } from "@avoria/game-config";
import {
  closeEventSchedule,
  publishDueEvents,
} from "../src/event-close.worker";

describe.skipIf(!process.env["RUN_EVENT_WORKER_DB_TESTS"])(
  "event close on disposable PostgreSQL",
  () => {
    const db = getDatabaseClient();
    afterAll(() => db.$disconnect());

    it("publishes the catalog, settles up to 500 Xu once and sends reached rewards once", async () => {
      const tag = randomUUID();
      const opening = EVENT_DEFINITIONS.khai_truong;
      const account = await db.account.create({
        data: { email: `worker-${tag}@t.dev`, passwordHash: "x" },
      });
      const player = await db.player.create({
        data: {
          accountId: account.id,
          username: `worker-${tag}`,
          displayName: `worker-${tag}`,
        },
      });
      await db.wallet.create({ data: { playerId: player.id, gold: 10n } });
      const now = new Date();
      const schedule = await db.eventSchedule.create({
        data: {
          eventCode: "khai_truong",
          status: EventScheduleStatus.SCHEDULED,
          startsAt: new Date(now.getTime() - 60_000),
          endsAt: new Date(now.getTime() + 60_000),
          claimEndsAt: new Date(now.getTime() + 120_000),
          enabledComponents: {
            quests: true,
            shop: true,
            communityGoal: true,
            minigame: false,
            cityDecor: false,
            loginBonus: false,
          },
          communityGoalTargets: [50_000, 200_000, 500_000],
        },
      });

      await publishDueEvents(db, now);
      expect(
        (await db.eventSchedule.findUnique({ where: { id: schedule.id } }))
          ?.status,
      ).toBe(EventScheduleStatus.LIVE);
      expect(
        await db.shopOffer.count({
          where: {
            eventCode: schedule.eventCode,
            currency: opening.currency.code,
            isActive: true,
          },
        }),
      ).toBe(4);
      const balance = {
        playerId: player.id,
        currencyCode: opening.currency.code,
      };
      await db.playerCurrency.create({ data: { ...balance, balance: 400 } });
      await db.communityGoal.update({
        where: { scheduleId: schedule.id },
        data: { currentValue: 500_000n },
      });
      await db.communityGoalContribution.create({
        data: {
          scheduleId: schedule.id,
          playerId: player.id,
          totalContributed: 1,
          contributedToday: 1,
          contributionDay: now,
        },
      });
      const ineligible = await db.account.create({
        data: { email: `ineligible-${tag}@t.dev`, passwordHash: "x" },
      });
      const other = await db.player.create({
        data: {
          accountId: ineligible.id,
          username: `ineligible-${tag}`,
          displayName: `ineligible-${tag}`,
        },
      });
      await db.communityGoalContribution.create({
        data: {
          scheduleId: schedule.id,
          playerId: other.id,
          contributionDay: now,
        },
      });

      await closeEventSchedule(db, schedule.id, now);
      expect(
        await db.ledgerTransaction.count({
          where: { playerId: player.id, reason: LedgerReason.EVENT_CONVERT },
        }),
      ).toBe(0);
      const due = schedule.claimEndsAt;
      await publishDueEvents(db, due);
      await Promise.all([
        closeEventSchedule(db, schedule.id, due),
        closeEventSchedule(db, schedule.id, due),
      ]);
      await closeEventSchedule(db, schedule.id, due);
      const ledger = await db.ledgerTransaction.findMany({
        where: { playerId: player.id, reason: LedgerReason.EVENT_CONVERT },
        include: { entries: true },
      });
      expect(ledger).toHaveLength(1);
      expect(ledger[0]).toMatchObject({
        idempotencyKey: `event:${schedule.id}:convert:${player.id}`,
        entries: [{ currency: "GOLD", amount: 500n, balanceAfter: 510n }],
      });
      expect(
        (
          await db.playerCurrency.findUnique({
            where: { playerId_currencyCode: balance },
          })
        )?.balance,
      ).toBe(0);
      const goal = await db.communityGoal.findUnique({
        where: { scheduleId: schedule.id },
      });
      expect([
        goal?.milestone1SentAt,
        goal?.milestone2SentAt,
        goal?.milestone3SentAt,
      ]).toEqual([due, due, due]);
      const mails = await db.mail.findMany({
        where: { playerId: player.id, kind: "EVENT" },
      });
      expect(mails).toHaveLength(3);
      expect(mails.map((m) => m.attachments)).toContainEqual({
        titleCode: OPENING_TITLE.code,
      });
      expect(
        await db.mail.count({ where: { playerId: other.id, kind: "EVENT" } }),
      ).toBe(0);
      expect(
        (await db.eventSchedule.findUnique({ where: { id: schedule.id } }))
          ?.status,
      ).toBe(EventScheduleStatus.CLOSED);
    });
  },
);
