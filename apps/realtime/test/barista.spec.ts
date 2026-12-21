import { EventEmitter } from "node:events";
import { RealtimeEvents } from "@avoria/contracts";
import { POIS } from "@avoria/game-config";
import { registerJobHandlers } from "../src/jobs/gateway";
import { expect, it, vi } from "vitest";
import { CareerIntentSchema, type Cup } from "@avoria/contracts";
import { JOBS_CONFIG } from "@avoria/game-config";
import { mix, reward } from "../src/jobs/barista";

const r = JOBS_CONFIG.career;
it("checks pour time and toppings before serving once", () => {
  const c: Cup = {
    version: 0,
    completed: 0,
    fixes: 0,
    base: 0,
    milk: 0,
    ice: false,
    sugar: false,
    topping: null,
    mixed: false,
    pouring: null,
    since: 0,
    message: "",
    quit: false,
    xp: 0,
    remainder: 0,
    target: {
      drink: "Trà sữa",
      base: 50,
      milk: 20,
      ice: false,
      sugar: false,
      topping: "pearls",
    },
  };
  mix(c, "base", 0, r, 0);
  mix(c, "stop", 2000, r, 0);
  mix(c, "milk", 2100, r, 0);
  mix(c, "stop", 2900, r, 0);
  mix(c, "pudding", 3100, r, 0);
  mix(c, "shake", 3400, r, 0);
  mix(c, "serve", 3700, r, 0);
  expect(c.completed).toBe(0);
  mix(c, "pearls", 4000, r, 0);
  mix(c, "shake", 4200, r, 0);
  mix(c, "serve", 4400, r, 0);
  mix(c, "serve", 4600, r, 0);
  expect(c.completed).toBe(1);
  expect(
    CareerIntentSchema.safeParse({ action: "serve", paid: 500 }).success,
  ).toBe(false);
});
it("carries fractional Xu across shifts and grants milestones once", () => {
  for (const rank of r.careerRanks) {
    let paid = 0,
      xp = 0,
      remainder = 0;
    for (let prior = 0; prior < 60; prior += 5) {
      const w = reward(r, rank.pay, prior, 5, remainder);
      paid += w.paid;
      xp += w.xp;
      remainder = w.remainder;
    }
    expect([paid, xp]).toEqual([rank.pay * 23, 1190]);
  }
});

it("rejects a remote start and limits intents before hitting storage", async ({
  onTestFinished,
}) => {
  const now = vi.spyOn(Date, "now").mockReturnValue(10000);
  onTestFinished(() => now.mockRestore());
  const raw = Object.assign(new EventEmitter(), {
    data: { playerId: "p", zoneId: "city", pos: { x: 0, y: 0 } },
  });
  const career = vi.fn().mockResolvedValue({});
  const fail = vi.fn();
  const handlers = registerJobHandlers(
    raw as unknown as Parameters<typeof registerJobHandlers>[0],
    {
      fail,
      store: { level: vi.fn(), pay: vi.fn(), today: vi.fn(), career },
    },
  );
  const start = () =>
    raw.emit(RealtimeEvents.CAREER_ACT, {
      action: "learn",
      request: crypto.randomUUID(),
    });
  start();
  expect(fail).toHaveBeenCalledWith(raw, "NOT_IN_RANGE", expect.any(String));
  raw.data.pos = POIS.find((p) => p.code === JOBS_CONFIG.pour.poi)!.at;
  for (let i = 0; i < 15; i++) {
    start();
    await new Promise((resolve) => setImmediate(resolve));
  }
  expect(career).toHaveBeenCalledTimes(7);
  handlers.dispose();
});
