import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  EventScheduleStatus,
  getDatabaseClient,
  recordEventQuest,
} from "@avoria/database";
import { ActiveEventsResponseSchema } from "@avoria/contracts";
import {
  EVENT_DEFINITIONS,
  EVENT_QUEST_METRIC,
  getGameDayStart,
} from "@avoria/game-config";
import { EventsService } from "../src/modules/events/events.service";
import { GameConfigService } from "../src/modules/game-config/game-config.service";

const RUN = !!process.env["RUN_DB_TESTS"];
const eventCode = "khai_truong";
const { currency } = EVENT_DEFINITIONS.khai_truong;

describe.skipIf(!RUN)("event API on PostgreSQL", () => {
  const db = getDatabaseClient();
  const service = new EventsService(db, new GameConfigService(db));
  const tag = randomUUID().slice(0, 12);
  const itemCode = `event_test_crop_${tag.replaceAll("-", "_")}`;
  const offerId = `event_test:${tag}`;
  let accountId: string;
  let playerId: string;
  let scheduleId: string;
  let itemId: string;

  beforeAll(async () => {
    await new GameConfigService(db).seedDefaults();
    accountId = (
      await db.account.create({
        data: { email: `event-${tag}@t.dev`, passwordHash: "x" },
      })
    ).id;
    playerId = (
      await db.player.create({
        data: {
          accountId,
          username: `event-${tag}`,
          displayName: `event-${tag}`,
          level: 5,
        },
      })
    ).id;
    const now = Date.now();
    scheduleId = (
      await db.eventSchedule.create({
        data: {
          eventCode,
          status: EventScheduleStatus.LIVE,
          startsAt: new Date(now - 60_000),
          endsAt: new Date(now + 60_000),
          claimEndsAt: new Date(now + 120_000),
          enabledComponents: {
            quests: false,
            shop: true,
            communityGoal: true,
            minigame: false,
            cityDecor: false,
            loginBonus: false,
          },
          communityGoalTargets: [50_000, 200_000, 500_000],
        },
      })
    ).id;
    await db.currencyDefinition.upsert({
      where: { code: currency.code },
      create: { ...currency, eventCode },
      update: {},
    });
    await db.playerCurrency.create({
      data: { playerId, currencyCode: currency.code, balance: 100 },
    });
    itemId = (
      await db.itemDefinition.create({
        data: { code: itemCode, name: "Nông sản test", type: "CROP" },
      })
    ).id;
    await db.inventoryItem.createMany({
      data: [0, 1, 2].map((slotIndex) => ({
        playerId,
        itemDefinitionId: itemId,
        quantity: 99,
        slotIndex,
      })),
    });
    await db.shopOffer.create({
      data: {
        id: offerId,
        shopCode: eventCode,
        eventCode: "another_event",
        itemDefinitionId: itemId,
        quantity: 5,
        currency: currency.code,
        price: 30,
        perPlayerLimit: 1,
      },
    });
  });

  afterAll(async () => {
    if (accountId) await db.account.delete({ where: { id: accountId } });
    if (scheduleId) {
      await db.communityGoal.deleteMany({ where: { scheduleId } });
      await db.eventSchedule.delete({ where: { id: scheduleId } });
    }
    await db.shopOffer.deleteMany({ where: { id: offerId } });
    if (itemId) await db.itemDefinition.delete({ where: { id: itemId } });
    await db.$disconnect();
  });

  it("returns EVENT_CLOSED for a disabled component", async () => {
    await expect(
      service.claim(playerId, scheduleId, { questCode: "level_5" }, "disabled"),
    ).rejects.toMatchObject({ response: { code: "EVENT_CLOSED" } });
    expect(
      await db.eventProgress.count({ where: { scheduleId, playerId } }),
    ).toBe(0);
  });

  it("enforces the cap per game day, including concurrent requests and replay", async () => {
    const responses = await Promise.allSettled([
      service.contribute(
        playerId,
        scheduleId,
        { itemCode, quantity: 199 },
        "almost-cap",
      ),
      service.contribute(
        playerId,
        scheduleId,
        { itemCode, quantity: 199 },
        "parallel",
      ),
    ]);
    expect(responses.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const winner =
      responses[0]?.status === "fulfilled" ? "almost-cap" : "parallel";
    await expect(
      service.contribute(
        playerId,
        scheduleId,
        { itemCode, quantity: 199 },
        winner,
      ),
    ).resolves.toMatchObject({ contributedToday: 199, currentValue: "199" });
    await expect(
      service.contribute(
        playerId,
        scheduleId,
        { itemCode, quantity: 1 },
        winner,
      ),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      service.contribute(
        playerId,
        scheduleId,
        { itemCode, quantity: 1 },
        "cap",
      ),
    ).resolves.toMatchObject({ contributedToday: 200, currentValue: "200" });
    await expect(
      service.contribute(
        playerId,
        scheduleId,
        { itemCode, quantity: 1 },
        "over-cap",
      ),
    ).rejects.toMatchObject({ response: { code: "EVENT_CONTRIBUTION_CAP" } });
    await db.communityGoalContribution.update({
      where: { scheduleId_playerId: { scheduleId, playerId } },
      data: {
        contributionDay: new Date(getGameDayStart().getTime() - 86_400_000),
      },
    });
    await expect(
      service.contribute(
        playerId,
        scheduleId,
        { itemCode, quantity: 1 },
        "day-reset",
      ),
    ).resolves.toMatchObject({
      contributedToday: 1,
      totalContributed: 201,
      currentValue: "201",
    });
    const inventory = await db.inventoryItem.aggregate({
      where: { playerId, itemDefinitionId: itemId },
      _sum: { quantity: true },
    });
    expect(inventory._sum.quantity).toBe(96);
  });

  it("redeems only a shop offer with the matching event_code, with durable replay and limits", async () => {
    const inventoryBefore = await db.inventoryItem.aggregate({
      where: { playerId, itemDefinitionId: itemId },
      _sum: { quantity: true },
    });
    await expect(
      service.redeem(playerId, scheduleId, { offerId }, "wrong-event"),
    ).rejects.toMatchObject({ status: 404 });
    await db.shopOffer.update({ where: { id: offerId }, data: { eventCode } });
    const active = ActiveEventsResponseSchema.parse(
      await service.active(playerId),
    );
    expect(active.schedules[0]?.offers).toContainEqual(
      expect.objectContaining({ id: offerId, price: 30 }),
    );
    const first = await service.redeem(
      playerId,
      scheduleId,
      { offerId },
      "redeem",
    );
    expect(first).toMatchObject({ quantity: 5, price: 30, balance: 70 });
    await expect(
      service.redeem(playerId, scheduleId, { offerId }, "redeem"),
    ).resolves.toEqual(first);
    await expect(
      service.redeem(playerId, scheduleId, { offerId }, "another"),
    ).rejects.toMatchObject({ response: { code: "EVENT_OFFER_LIMIT" } });
    const inventory = await db.inventoryItem.aggregate({
      where: { playerId, itemDefinitionId: itemId },
      _sum: { quantity: true },
    });
    expect(inventory._sum.quantity).toBe(
      (inventoryBefore._sum.quantity ?? 0) + 5,
    );
  });

  it("records a trusted visit, claims once, and leaves only redemption open after the event", async () => {
    const before = await db.playerCurrency.findUniqueOrThrow({
      where: {
        playerId_currencyCode: { playerId, currencyCode: currency.code },
      },
    });
    await db.eventSchedule.update({
      where: { id: scheduleId },
      data: {
        enabledComponents: {
          quests: true,
          shop: true,
          communityGoal: true,
          minigame: false,
          cityDecor: false,
          loginBonus: false,
        },
      },
    });
    const questCode = "visit_square";
    const detail = EVENT_DEFINITIONS.khai_truong.quests.find(
      (quest) => quest.code === questCode,
    )?.detail;
    if (!detail) throw new Error("Missing POI for the event quest");
    const visit = { metric: EVENT_QUEST_METRIC.VISIT, detail } as const;
    await db.$transaction((tx) =>
      recordEventQuest(tx, playerId, visit, new Date()),
    );
    await db.$transaction((tx) =>
      recordEventQuest(tx, playerId, visit, new Date()),
    );
    const claim = await service.claim(
      playerId,
      scheduleId,
      { questCode },
      "visit",
    );
    expect(claim).toMatchObject({ tickets: 5, balance: before.balance + 5 });
    await expect(
      service.claim(playerId, scheduleId, { questCode }, "visit"),
    ).resolves.toEqual(claim);
    await expect(
      service.claim(playerId, scheduleId, { questCode }, "visit-again"),
    ).rejects.toMatchObject({ response: { code: "EVENT_QUEST_CLAIMED" } });
    await db.eventSchedule.update({
      where: { id: scheduleId },
      data: { status: EventScheduleStatus.ENDED, endsAt: new Date() },
    });
    await expect(
      service.claim(playerId, scheduleId, { questCode: "level_5" }, "ended"),
    ).rejects.toMatchObject({ response: { code: "EVENT_CLOSED" } });
    await expect(
      service.contribute(
        playerId,
        scheduleId,
        { itemCode, quantity: 1 },
        "ended",
      ),
    ).rejects.toMatchObject({ response: { code: "EVENT_CLOSED" } });
    await db.shopOffer.update({
      where: { id: offerId },
      data: { eventCode, perPlayerLimit: null },
    });
    await expect(
      service.redeem(playerId, scheduleId, { offerId }, "claim-window"),
    ).resolves.toMatchObject({ balance: before.balance + 5 - 30 });
  });
});
