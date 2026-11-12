import { describe, it, expect, vi } from "vitest";
import { QuestService } from "../src/modules/quest/quest.service";
import {
  getGameDayKey,
  pickDailyQuests,
  DEFAULT_GAMEPLAY_CONFIG,
  testConfigReader,
} from "@avoria/game-config";

const now = new Date("2026-11-12T03:00:00Z");
const day = getGameDayKey(now);

function setup(rows: any[], opts: { plotCount?: number; level?: number } = {}) {
  const tx = {
    questProgress: {
      upsert: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    ledgerTransaction: {
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: "t1" }),
    },
    wallet: {
      findUniqueOrThrow: vi.fn().mockResolvedValue({ gold: 100n, gems: 0 }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    ledgerEntry: { create: vi.fn() },
  };
  const prisma = {
    player: {
      findUnique: vi
        .fn()
        .mockResolvedValue({ id: "p_1", level: opts.level ?? 5 }),
    },
    questProgress: {
      findMany: vi.fn().mockResolvedValue(rows),
      upsert: vi.fn(),
    },
    farmPlot: { count: vi.fn().mockResolvedValue(opts.plotCount ?? 6) },
    $transaction: vi.fn((cb) => cb(tx)),
  };
  return {
    tx,
    prisma,
    service: new QuestService(
      prisma as any,
      testConfigReader(DEFAULT_GAMEPLAY_CONFIG) as any,
    ),
  };
}

describe("API: QuestService", () => {
  it("rejects claiming an unfinished tutorial quest", async () => {
    const { service } = setup([]);
    await expect(service.claim("p_1", "tut_plant", now)).rejects.toThrow(
      /Chưa hoàn thành/,
    );
  });

  it("claims a finished tutorial quest through the ledger", async () => {
    const { service, tx } = setup([
      {
        questCode: "tut_plant",
        periodKey: "once",
        progress: 1,
        claimedAt: null,
      },
    ]);
    const res = await service.claim("p_1", "tut_plant", now);
    expect(res.rewardXu).toBe(20);
    expect(tx.ledgerTransaction.create.mock.calls[0][0].data).toMatchObject({
      reason: "QUEST_REWARD",
      idempotencyKey: "quest:tut_plant:once",
    });
  });

  it("rejects a second claim", async () => {
    const { service } = setup([
      {
        questCode: "tut_plant",
        periodKey: "once",
        progress: 1,
        claimedAt: now,
      },
    ]);
    await expect(service.claim("p_1", "tut_plant", now)).rejects.toThrow(
      /Đã nhận/,
    );
  });

  it("daily bonus needs all 4 daily quests and pays 50 + 10 x level", async () => {
    const quests = pickDailyQuests("p_1", day);
    const partial = quests.slice(0, 3).map((q) => ({
      questCode: q.code,
      periodKey: day,
      progress: q.target,
      claimedAt: null,
    }));
    await expect(
      setup(partial).service.claim("p_1", "daily_bonus", now),
    ).rejects.toThrow(/Chưa hoàn thành/);
    const full = quests.map((q) => ({
      questCode: q.code,
      periodKey: day,
      progress: q.target,
      claimedAt: null,
    }));
    const res = await setup(full, { level: 5 }).service.claim(
      "p_1",
      "daily_bonus",
      now,
    );
    expect(res.rewardXu).toBe(100);
  });

  it("plot milestone is claimable once the plot count reaches it", async () => {
    await expect(
      setup([], { plotCount: 9 }).service.claim(
        "p_1",
        "plot_milestone_10",
        now,
      ),
    ).rejects.toThrow(/Chưa hoàn thành/);
    const res = await setup([], { plotCount: 10 }).service.claim(
      "p_1",
      "plot_milestone_10",
      now,
    );
    expect(res.rewardXu).toBe(40);
  });

  it("track increments tutorial and today's matching daily quests only", async () => {
    const { service, prisma } = setup([]);
    await service.track("p_1", "harvest", 1, now);
    const codes = prisma.questProgress.upsert.mock.calls.map(
      (c: any) => c[0].create.questCode,
    );
    expect(codes).toContain("tut_harvest");
    const dailyHarvest = pickDailyQuests("p_1", day).some(
      (q) => q.code === "daily_harvest",
    );
    expect(codes.includes("daily_harvest")).toBe(dailyHarvest);
  });
});
