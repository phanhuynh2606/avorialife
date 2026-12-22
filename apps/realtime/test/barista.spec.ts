import { EventEmitter } from "node:events";
import { RealtimeEvents } from "@avoria/contracts";
import { POIS, SHOP_SITES } from "@avoria/game-config";
import { registerJobHandlers } from "../src/jobs/gateway";
import { expect, it, vi } from "vitest";
import { CareerIntentSchema, type Cup } from "@avoria/contracts";
import { JOBS_CONFIG } from "@avoria/game-config";
import { openDining, serveTable } from "../src/jobs/restaurant";
import { openRegister, sell } from "../src/jobs/retail";
import { mix, reward } from "../src/jobs/barista";

const r = JOBS_CONFIG.career;
it("checks pour time and toppings before serving once", () => {
  const c = sampleCup();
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
  now.mockReturnValue(15000);
  raw.emit(RealtimeEvents.CAREER_ACT, {
    id: crypto.randomUUID(),
    version: 0,
    action: "order",
    index: 0,
  });
  expect(fail).toHaveBeenCalledWith(raw, "STALE_SHIFT", expect.any(String));
  const shop = { slot: 1, leaseId: crypto.randomUUID() };
  const intent = { action: "start", shop, request: crypto.randomUUID() };
  raw.emit(RealtimeEvents.CAREER_ACT, intent);
  expect(fail).toHaveBeenLastCalledWith(
    raw,
    "NOT_IN_RANGE",
    expect.any(String),
  );
  raw.data.pos = SHOP_SITES[0]!.at;
  raw.emit(RealtimeEvents.CAREER_ACT, {
    action: "business",
    command: { op: "rent", week: 1, rent: 1, career: "fake" },
  });
  expect(fail).toHaveBeenLastCalledWith(
    raw,
    "NOT_IN_RANGE",
    expect.any(String),
  );
  raw.emit(RealtimeEvents.CAREER_ACT, intent);
  await new Promise((resolve) => setImmediate(resolve));
  expect(career).toHaveBeenCalledTimes(8);
  expect(
    CareerIntentSchema.safeParse({
      ...intent,
      shop: { ...shop, ownerId: "fake" },
    }).success,
  ).toBe(false);
  handlers.dispose();
});

function sampleCup() {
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
  return c;
}

it("checks shelves, duplicate scans, cash and returns by basket position", () => {
  const c = sampleCup();
  const s = openRegister(r, 0);
  c.register = s;
  const act = (
    action: "stock" | "scan" | "bag" | "void" | "return" | "note",
    index: number,
  ) => sell(c, { action, index, id: "x", version: 0 }, 100, r, 0);
  const step = (action: "counter" | "checkout" | "undo" | "shelf") =>
    sell(c, { action, id: "x", version: 0 }, 100, r, 0);
  step("counter");
  act("scan", 0);
  expect(s.scanned).toEqual([]);
  step("shelf");
  act("stock", 0);
  step("counter");
  for (let i = 0; i < 3; i++) {
    act("scan", i);
    act("bag", i);
  }
  act("scan", 1);
  act("note", 0);
  step("checkout");
  expect(c.completed).toBe(0);
  act("void", 3);
  expect(s.bag).toEqual([0, 1, 2]);
  act("note", 1);
  step("checkout");
  expect(c.completed).toBe(0);
  step("undo");
  step("checkout");
  expect(c.completed).toBe(1);
  expect(s.shelf).toEqual([0, 0, 1]);
  step("shelf");
  for (let i = 0; i < 3; i++) {
    act("stock", i);
    act("stock", i);
  }
  step("counter");
  act("scan", 0);
  act("bag", 0);
  act("scan", 1);
  expect(s.cancelled).toBe(0);
  act("return", 0);
  expect(s.returned).toBe(false);
  act("void", 0);
  act("return", 0);
  expect(s.returned).toBe(true);
  expect(s.scanned).toEqual([1]);
  expect(s.bag).toEqual([]);
  act("bag", 1);
  act("scan", 2);
  act("bag", 2);
  step("checkout");
  expect(c.completed).toBe(1);
  const verify = { action: "verify" as const, id: "x", version: 0 };
  sell(c, verify, 100, r, 0);
  expect(s.verified).toBe(false);
  sell(c, verify, 100 + r.transferSeconds * 1000, r, 0);
  expect(s.verified).toBe(true);
  step("checkout");
  expect(c.completed).toBe(2);
  expect(
    CareerIntentSchema.safeParse({
      action: "checkout",
      id: crypto.randomUUID(),
      version: 0,
      change: 20,
    }).success,
  ).toBe(false);
});

it("keeps both plates on a rejected delivery and credits each clean table once", () => {
  const c = sampleCup();
  c.dining = openDining();
  const act = (
    action: "order" | "collect" | "deliverA" | "deliverB" | "clear",
    index: number,
    now = 0,
  ) => serveTable(c, { action, index, id: "x", version: 0 }, now, r);
  for (const i of [0, 1]) {
    act("order", i);
    act("collect", i);
    expect(c.dining[i]?.state).toBe("cooking");
    act("collect", i, r.kitchenSeconds * 1000);
  }
  act("deliverB", 0);
  expect(c.dining.map((t) => t.state)).toEqual(["tray", "tray"]);
  expect(c.fixes).toBe(1);
  act("deliverB", 1);
  act("clear", 1);
  act("clear", 1);
  expect(c.completed).toBe(1);
  expect(c.dining.map((t) => t.state)).toEqual(["tray", "guest"]);
});

it("requires prep, correct onions and cooking before crediting a plate once", () => {
  const c = sampleCup();
  c.chef = true;
  c.dining = openDining();
  const act = (
    action: "order" | "cookPlain" | "cookOnions" | "plate",
    now: number,
  ) => serveTable(c, { action, index: 1, id: "x", version: 0 }, now, r);
  const prep = r.kitchenPrepSeconds * 1000;
  const ready = prep + r.kitchenSeconds * 1000;
  act("order", 0);
  act("cookPlain", prep - 1);
  act("cookOnions", prep);
  expect(c.fixes).toBe(1);
  expect(c.dining[1]?.state).toBe("preparing");
  act("cookPlain", prep);
  act("plate", ready - 1);
  expect(c.completed).toBe(0);
  act("plate", ready);
  act("plate", ready);
  expect(c.completed).toBe(1);
  expect(c.dining[1]?.state).toBe("guest");
});

it("changes a high-rank order only once and waits for the replacement", () => {
  const c = sampleCup();
  c.dining = openDining();
  const act = (action: "order" | "collect", now: number) =>
    serveTable(
      c,
      { action, index: 1, id: "x", version: 0 },
      now,
      r,
      r.changeOrderRank,
    );
  const cook = r.kitchenSeconds * 1000;
  act("order", 0);
  act("collect", cook);
  act("collect", cook * 2 - 1);
  expect(c.dining[1]).toMatchObject({
    state: "cooking",
    changed: true,
    noOnions: false,
  });
  act("collect", cook * 2);
  expect(c.dining[1]?.state).toBe("tray");
});

it("binds one invitation to the recipient, checks expiry and reserves both players once", async ({
  onTestFinished,
}) => {
  vi.useFakeTimers();
  onTestFinished(() => vi.useRealTimers());
  const a = crypto.randomUUID(),
    b = crypto.randomUUID();
  const pair = vi.fn().mockResolvedValue([{}, {}]);
  const friends = vi.fn(async (id: string) => [
    { id: id === a ? b : a, displayName: "Test" },
  ]);
  function connect(playerId: string) {
    const raw = Object.assign(new EventEmitter(), {
      data: {
        playerId,
        zoneId: "city",
        pos: POIS.find((p) => p.code === JOBS_CONFIG.stall.poi)!.at,
      },
    });
    const handler = registerJobHandlers(
      raw as unknown as Parameters<typeof registerJobHandlers>[0],
      {
        fail: vi.fn(),
        store: {
          level: vi.fn(),
          pay: vi.fn(),
          today: vi.fn().mockResolvedValue({ shifts: 0 }),
          career: vi.fn().mockResolvedValue({}),
          pair,
          friends,
        },
      },
    );
    onTestFinished(() => handler.dispose());
    let offer: string | undefined;
    raw.on(RealtimeEvents.JOB_STATE, (event) => {
      offer = event.career?.invitation?.id;
    });
    return {
      offer: () => offer,
      send: async (data: unknown) => {
        raw.emit(RealtimeEvents.CAREER_ACT, data);
        await vi.advanceTimersByTimeAsync(0);
      },
    };
  }
  const host = connect(a),
    guest = connect(b);
  const invite = { action: "invite", friend: b, chef: true };
  await host.send(invite);
  const id = guest.offer();
  expect(id).toBeTruthy();
  await guest.send({ ...invite, friend: a });
  await host.send({ action: "accept", invite: id });
  expect(pair).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(r.diningInviteSeconds * 1000);
  await guest.send({ action: "accept", invite: id });
  expect(pair).not.toHaveBeenCalled();
  await host.send(invite);
  const accept = { action: "accept", invite: guest.offer() };
  await guest.send(accept);
  await guest.send(accept);
  expect(pair).toHaveBeenCalledTimes(1);
  expect(pair).toHaveBeenCalledWith(a, b, true, r);
});
