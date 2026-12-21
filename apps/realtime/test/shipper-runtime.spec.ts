import type { PrismaClient } from "@avoria/database";
import { SHIPPER_RUNNING, SHIPPER_STATUS, type ShipperOffer } from "@avoria/contracts";
import { SHIPPER_INCIDENT_PHASE as IP, ShipperIncidentStateSchema, shipperStoppedAt } from "@avoria/domain";
import { DEFAULT_GAMEPLAY_CONFIG, SHIPPER_INCIDENT as I, SHIPPER_KIND, SHIPPER_MISSION, SHIPPER_ORANGE_BOX, SHIPPER_REGULAR_GREETING } from "@avoria/game-config";
import type Redis from "ioredis";
import { afterEach, expect, it, vi } from "vitest";
import { createShipperRuntime } from "../src/shipper/runtime";

afterEach(() => vi.useRealTimers());

it("phát đúng một lời mời, hết hạn theo lease và dọn mẫu khi đơn kết thúc", async () => {
  const { shipper, vehicles } = DEFAULT_GAMEPLAY_CONFIG;
  const now = new Date("2026-12-05T10:00:00Z");
  vi.useFakeTimers().setSystemTime(now);
  let level = shipper.unlockLevel - 1;
  const shift = {
    id: "shift",
    playerId: "player",
    cityVisit: "visit",
    endedAt: null,
    completedOrders: 0,
    fareXu: 0,
    tipXu: 0,
    nextOfferAt: null as Date | null,
  };
  const boardOffer = {
    id: "87af98d6-2444-4cb4-8b67-82bb53b3b733",
    kind: "AGRI",
    minVehicleTier: "bicycle",
    vip: false,
    pickupPoi: "pickup",
    dropoffPoi: "dropoff",
    distanceM: 100,
    durationSeconds: 90,
    item: null,
    rewardXu: 30,
    goodsXu: 7,
    xp: 10,
    reputation: 5,
  };
  interface TestOrder {
    id: string;
    shiftId: string;
    playerId: string;
    acceptedAt: Date;
    deadlineAt: Date;
    status: string;
    endReason?: string;
    offer: ShipperOffer;
    incident?: unknown;
    pickedUpAt?: Date;
    handoff?: object | null;
  }
  let order: TestOrder | null = null;
  let activeShift = true;
  let missionStep: number = SHIPPER_MISSION.M4;
  const db = {
    inventoryItem: { deleteMany: vi.fn() },
    $transaction: (run: (tx: unknown) => unknown) => run(db),
    $queryRaw: vi.fn(),
    shipperShift: {
      findMany: async () => activeShift ? [{ ...shift, player: { level, shipperProfile: { missionStep } } }] : [],
      findFirst: async () => shift,
      update: async ({ data }: { data: Partial<typeof shift> }) =>
        Object.assign(shift, data),
    },
    shipperProfile: {
      update: vi.fn(),
      updateMany: vi.fn(),
      findUnique: async () => ({
        registeredAt: now,
        gearIssuedAt: now,
        vehicleClass: "BIKE",
        missionStep,
        board: [boardOffer, { ...boardOffer, customer: { code: "regular-npc", name: "Khách quen" } }],
      }),
    },
    shipperRegular: { findMany: vi.fn(async () => [{ npcCode: "regular-npc" }]) },
    shipperOrder: {
      findMany: async () =>
        order && (order.status === SHIPPER_STATUS.OFFERED || SHIPPER_RUNNING.some((status) => status === order?.status)) ? [order] : [],
      findFirst: async () => (order?.status === "OFFERED" ? order : null),
      findUnique: async () => order,
      update: async ({ data }: { data: Partial<TestOrder> }) => Object.assign(order!, data),
      create: vi.fn(async ({ data }: { data: TestOrder }) => (order = data)),
      updateMany: async ({ data }: { data: Partial<TestOrder> }) => {
        if (!order) return { count: 0 };
        Object.assign(order, data);
        return { count: 1 };
      },
    },
  };
  const pipe = {
    length: 1,
    lpush: vi.fn(),
    ltrim: vi.fn(),
    pexpire: vi.fn(),
    pexpireat: vi.fn().mockReturnThis(),
    hincrby: vi.fn().mockReturnThis(),
    del: vi.fn(),
    exec: vi.fn(async () => []),
  };
  const redis = { pipeline: () => pipe, multi: () => pipe, set: vi.fn(), get: vi.fn() };
  const runtime = createShipperRuntime(
    db as unknown as PrismaClient,
    redis as unknown as Redis,
    { get: async () => shipper },
    { get: async () => vehicles },
  );
  const emit = vi.fn();
  const syncDuty = vi.fn();
  const shiftEnded = vi.fn();
  let connected = true;
  let canResume = false;
  let meters = 1;
  const tick = () =>
    runtime.tick(
      () => connected ? { cityVisit: "visit", x: 1, y: 2, meters, vehicle: "bicycle" } : null,
      emit,
      shiftEnded,
      undefined,
      syncDuty,
      undefined,
      undefined,
      (playerId, visit) => canResume && playerId === "player" && visit === "visit",
    );
  await tick();
  expect(syncDuty).toHaveBeenLastCalledWith(new Map([["player", { cityVisit: "visit", cargoBoxSkin: null, tier: 0 }]]));
  expect(emit).not.toHaveBeenCalled();
  expect(db.shipperOrder.create).not.toHaveBeenCalled();
  missionStep = SHIPPER_MISSION.M5;
  await tick();
  expect(db.shipperOrder.create).not.toHaveBeenCalled();
  level++;
  await tick();
  expect(syncDuty).toHaveBeenLastCalledWith(new Map([["player", { cityVisit: "visit", cargoBoxSkin: SHIPPER_ORANGE_BOX.code, tier: 0 }]]));
  await tick();
  expect(emit).toHaveBeenCalledTimes(1);
  expect(emit.mock.calls[0]?.[1].offer.id).not.toBe(boardOffer.id);
  expect(emit.mock.calls[0]?.[1].fareXu).toBe(23);
  expect(emit.mock.calls[0]?.[1].offer.customer).toMatchObject({ code: "regular-npc", greeting: SHIPPER_REGULAR_GREETING });
  vi.setSystemTime(now.getTime() + shipper.offerLeaseSeconds * 1000);
  await tick();
  expect(order).toMatchObject({
    status: "EXPIRED",
    endReason: "OFFER_TIMEOUT",
  });
  expect(db.shipperOrder.create).toHaveBeenCalledTimes(1);

  vi.setSystemTime(
    now.getTime() +
      (shipper.offerLeaseSeconds + shipper.skipBackoffSeconds) * 1000,
  );
  await tick();
  expect(db.shipperOrder.create).toHaveBeenCalledTimes(2);
  const next = db.shipperOrder.create.mock.calls[1]![0].data;
  next.status = "ACTIVE";
  await tick();
  expect(runtime.speedLimit("player")).toBeNull();
  const stopStarted = Date.now();
  for (let elapsed = 0; elapsed < shipper.arrivalHoldSeconds * 1000; elapsed += shipper.arrivalSampleMs) {
    vi.advanceTimersByTime(shipper.arrivalSampleMs);
    await tick();
  }
  const path = pipe.lpush.mock.calls.filter(([key]) => key === "shipper:path:" + next.id)
    .map(([, sample]) => JSON.parse(sample)).reverse();
  expect(shipperStoppedAt(path, { x: 1, y: 2 }, "visit", stopStarted, Date.now(), shipper)).toBe(true);
  const moving = { ...path[0], meters: meters + 10, at: Date.now() + 100 };
  await runtime.moved("player", moving);
  expect(shipperStoppedAt([moving, ...path], { x: 1, y: 2 }, "visit", stopStarted, moving.at, shipper)).toBe(false);
  next.status = "CARRYING";
  next.incident = ShipperIncidentStateSchema.parse({
    code: I.BULKY, phase: IP.DONE, lineIndex: 0, compensationPct: 0.5, noShowWaitSeconds: 20, accepted: true, speedMps: 4,
  });
  await tick();
  expect(runtime.speedLimit("player")).toBe(4);
  connected = false;
  canResume = true;
  await tick();
  expect(shift.endedAt).toBeNull();
  expect(next.status).toBe(SHIPPER_STATUS.CARRYING);
  expect(shiftEnded).not.toHaveBeenCalled();
  connected = true;
  canResume = false;
  await tick();
  expect(pipe.ltrim).toHaveBeenCalledWith(
    "shipper:path:" + next.id,
    0,
    shipper.arrivalBufferSize - 1,
  );
  const motion = { cityVisit: "visit", at: Date.now(), x: 2, y: 2, meters: 2 };
  await runtime.moved("player", motion);
  expect(redis.set).toHaveBeenCalledWith(
    "shipper:motion:" + next.id,
    JSON.stringify(motion),
    "PX",
    expect.any(Number),
  );
  const ratingKey = "shipper:rating:" + next.id;
  await runtime.collided("player", Date.now());
  await runtime.collided("player", Date.now());
  expect(pipe.hincrby).toHaveBeenCalledExactlyOnceWith(ratingKey, "crash", 1);
  expect(pipe.pexpireat).toHaveBeenCalledWith(ratingKey, expect.any(Number));
  vi.advanceTimersByTime(shipper.arrivalSampleMs);
  meters += shipper.ratingRules.speedLimitMps + 1;
  await tick();
  expect(pipe.hincrby).toHaveBeenCalledWith(ratingKey, "speeding", 1);

  const duty = { cityVisit: "visit", cargoBoxSkin: SHIPPER_ORANGE_BOX.code, tier: 0 };
  next.offer = { ...next.offer, kind: SHIPPER_KIND.PASSENGER };
  await tick();
  expect(syncDuty).toHaveBeenLastCalledWith(new Map([["player", duty]]));
  next.pickedUpAt = new Date();
  await tick();
  expect(syncDuty).toHaveBeenLastCalledWith(new Map([["player", { ...duty, passengerVisit: "visit" }]]));
  activeShift = false;
  await tick();
  expect(syncDuty).toHaveBeenLastCalledWith(new Map([["player", { passengerVisit: "visit" }]]));
  activeShift = true;
  next.status = SHIPPER_STATUS.AT_DROPOFF;
  next.handoff = {};
  await tick();
  expect(syncDuty).toHaveBeenLastCalledWith(new Map([["player", duty]]));
  next.handoff = null;
  await tick();
  expect(syncDuty).toHaveBeenLastCalledWith(new Map([["player", { ...duty, passengerVisit: "visit" }]]));
  next.status = SHIPPER_STATUS.RETURNING;
  await tick();
  expect(syncDuty).toHaveBeenLastCalledWith(new Map([["player", duty]]));
  next.status = SHIPPER_STATUS.CARRYING;
  vi.setSystemTime(next.deadlineAt);
  await tick();
  expect(next.status).toBe(SHIPPER_STATUS.CARRYING);
  expect(syncDuty.mock.lastCall?.[0].get("player")?.passengerVisit).toBe("visit");
  next.offer = { ...next.offer, goodsXu: 0 };
  vi.setSystemTime(new Date(+next.deadlineAt + (+next.deadlineAt - +next.acceptedAt)));
  await tick();
  expect(syncDuty.mock.lastCall?.[0].get("player")?.passengerVisit).toBeUndefined();
  expect(next).toMatchObject({
    status: "FAILED",
    endReason: "CUSTOMER_REFUSED",
  });
  expect(db.shipperProfile.update).toHaveBeenCalledWith({
    where: { playerId: "player" },
    data: { boardExpiresAt: null },
  });
  expect(db.inventoryItem.deleteMany).toHaveBeenCalledExactlyOnceWith({
    where: { playerId: "player", shipperOrderId: next.id },
  });
  expect(pipe.del).toHaveBeenCalledWith("shipper:path:" + next.id);
  expect(pipe.del).toHaveBeenCalledWith("shipper:motion:" + next.id);

  // Mô phỏng process mới vẫn đọc thấy Redis presence của process cũ.
  order = null;
  const restarted = createShipperRuntime(
    db as unknown as PrismaClient,
    redis as unknown as Redis,
    { get: async () => shipper },
    { get: async () => vehicles },
  );
  redis.get.mockResolvedValue(JSON.stringify({ cityVisit: "visit" }));
  await restarted.tick(() => null, emit, shiftEnded);
  expect(shiftEnded).not.toHaveBeenCalled();
  redis.get.mockResolvedValue("{incomplete");
  await restarted.tick(() => null, emit, shiftEnded);
  expect(shiftEnded).toHaveBeenCalledExactlyOnceWith("player");
  activeShift = false;
  await tick();
  expect(syncDuty).toHaveBeenLastCalledWith(new Map());
});
