import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { RealtimeEvents, type JobStateEvent } from "@avoria/contracts";
import { JOBS_CONFIG as J, MINIGAME_CONFIG, POIS, STALL_RECIPES, isWalkable } from "@avoria/game-config";
import { registerJobHandlers } from "../src/jobs/gateway";
import { actStallSession, sessionComplete, sessionXu, startSession, stepSession, type JobSession } from "../src/jobs/session";
import { createPrismaJobStore, type JobStore } from "../src/jobs/store";

// rng cố định để tuyến/túi rác tái lập được
const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const at = (code: string) => POIS.find((p) => p.code === code)!.at;

describe("Làm thêm ngoài phố", () => {
  it("Dọn rác: phải đứng ở khu, túi rác đủ số, đều ở chỗ đi được", () => {
    const area = J.cleanup.areas[0];
    expect(startSession("cleanup", area, { x: 0, y: 0 }, 0, seeded())).toBeTypeOf("string");
    expect(startSession("cleanup", "khong_co", at(area), 0, seeded())).toBeTypeOf("string");
    for (const a of J.cleanup.areas) {
      const s = startSession("cleanup", a, at(a), 0, seeded()) as JobSession;
      expect(s.points.length, a).toBe(J.cleanup.bags);
      expect(s.points.every(isWalkable)).toBe(true);
    }
  });

  it("Dọn rác: đi ngang qua túi là nhặt, nhặt hết là xong, Xu cố định", () => {
    const area = J.cleanup.areas[0];
    const s = startSession("cleanup", area, at(area), 0, seeded()) as JobSession;
    expect(stepSession(s, { x: -999, y: -999 })).toBe(false);
    for (const p of s.points) expect(stepSession(s, p)).toBe(true);
    expect(sessionComplete(s)).toBe(true);
    expect(sessionXu(s, 1)).toBe(J.cleanup.xu);
  });

  it("Phát báo: nhận ở Nhà Văn Hóa, giao đúng thứ tự, nhanh nhiều Xu hơn chậm", () => {
    expect(startSession("paper", undefined, { x: 0, y: 0 }, 0, seeded())).toBeTypeOf("string");
    const s = startSession("paper", undefined, at(J.paper.poi), 0, seeded()) as JobSession;
    expect(s.points).toHaveLength(J.paper.stops);
    expect(stepSession(s, s.points[1]!)).toBe(false); // nhảy cóc không tính
    s.points.forEach((p) => expect(stepSession(s, p)).toBe(true));
    expect(sessionComplete(s)).toBe(true);
    expect(sessionXu(s, s.parMs)).toBe(J.paper.xuMax);
    expect(sessionXu(s, s.endsAt)).toBe(J.paper.xuMin);
    expect(sessionXu(s, s.parMs * 1.5)).toBeGreaterThan(J.paper.xuMin);
    expect(sessionXu(s, s.parMs * 1.5)).toBeLessThan(J.paper.xuMax);
  });

  it("Phụ quán: nhận ở Quán Ăn Vặt, bấm đúng thứ tự tăng đơn, bấm sai reset bước, Xu 40–80 theo số đơn", () => {
    expect(startSession("stall", undefined, { x: 0, y: 0 }, 0, seeded())).toBeTypeOf("string");
    const rng = seeded(7);
    const s = startSession("stall", undefined, at(J.stall.poi), 0, rng) as JobSession;
    expect(s.stall).toBeDefined();
    expect(sessionXu(s, 1000)).toBe(0); // chưa xong đơn nào
    // Bấm sai nguyên liệu đầu tiên → reset bước, tăng mistakes
    const firstRecipe = STALL_RECIPES[s.stall!.orderIdx]!;
    expect(actStallSession(s, "khong_dung", rng)).toBe(true);
    expect(s.stall!.step).toBe(0);
    expect(s.stall!.mistakes).toBe(1);
    // Hoàn thành đúng 1 đơn → đạt xuMin (40)
    for (const ing of firstRecipe.steps) expect(actStallSession(s, ing, rng)).toBe(true);
    expect(s.stall!.completed).toBe(1);
    expect(sessionXu(s, 5000)).toBe(J.stall.xuMin);
    // Hoàn thành đủ targetOrders → đạt xuMax (80)
    while (s.stall!.completed < J.stall.targetOrders) {
      const r = STALL_RECIPES[s.stall!.orderIdx]!;
      for (const ing of r.steps) actStallSession(s, ing, rng);
    }
    expect(sessionXu(s, 5000)).toBe(J.stall.xuMax);
  });

  it("Phụ quán: giữ tiến độ khi rời quầy, chốt đúng hạn và thử lại thưởng với cùng mã", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.parse("2026-12-06T16:59:59.900Z") - J.stall.timeLimitSec * 1000);
    const counter = POIS.find((p) => p.code === J.stall.poi)!;
    const raw = Object.assign(new EventEmitter(), {
      data: { playerId: "player", pos: counter.at, zoneId: counter.zoneId },
    });
    const socket = raw as unknown as Parameters<typeof registerJobHandlers>[0];
    const states: JobStateEvent[] = [];
    raw.on(RealtimeEvents.JOB_STATE, (state: JobStateEvent) => states.push(state));
    const fail = vi.fn();
    const pay = vi.fn<JobStore["pay"]>()
      .mockRejectedValueOnce(new Error("temporary DB failure"))
      .mockResolvedValueOnce({
        paid: J.stall.xuMin,
        tickets: J.ticketPerShift,
        cleanStreetAdded: 0,
        today: { shifts: 1, xu: J.stall.xuMin, tickets: J.ticketPerShift },
      });
    const handlers = registerJobHandlers(socket, {
      store: { level: async () => J.stall.unlockLevel, today: async () => ({ shifts: 0, xu: 0, tickets: 0 }), pay },
      fail,
    });
    const act = (ingredient: string) => raw.emit(RealtimeEvents.JOB_ACT, { ingredient });
    const recipe = () => STALL_RECIPES.find((r) => r.code === states.at(-1)?.session?.stall?.orderCode)!;

    try {
      raw.emit(RealtimeEvents.JOB_START, { job: "stall" });
      await vi.advanceTimersByTimeAsync(0);
      const first = recipe();
      act(first.steps[0]!);
      await vi.advanceTimersByTimeAsync(0);
      raw.data.pos = { x: 0, y: 0 };
      act(first.steps[1]!);
      expect(fail).toHaveBeenLastCalledWith(socket, "NOT_IN_RANGE", expect.any(String));
      expect(states.at(-1)?.session?.stall?.step).toBe(1);

      raw.data.pos = counter.at;
      first.steps.slice(1).forEach(act);
      await vi.advanceTimersByTimeAsync(0);
      expect(states.at(-1)?.session?.stall?.completed).toBe(1);
      const next = recipe();
      next.steps.slice(0, -1).forEach(act);
      await vi.advanceTimersByTimeAsync(0);
      const deadline = states.at(-1)!.session!.endsAt;
      expect(deadline).toBe(Date.parse("2026-12-06T16:59:59.900Z"));
      vi.setSystemTime(deadline);
      act(next.steps.at(-1)!);
      await vi.advanceTimersByTimeAsync(0);
      expect(pay).toHaveBeenCalledTimes(1);
      expect(pay.mock.calls[0]?.[2]).toBe(J.stall.xuMin);

      await vi.advanceTimersByTimeAsync(250);
      expect(pay).toHaveBeenCalledTimes(2);
      expect(pay.mock.calls[1]?.[3]).toBe(pay.mock.calls[0]?.[3]);
      expect(pay.mock.calls.map((call) => call[4].toISOString())).toEqual([
        "2026-12-06T16:59:59.900Z", "2026-12-06T16:59:59.900Z",
      ]);
      expect(states.at(-1)).toMatchObject({ session: null, finished: { reason: "done", xu: J.stall.xuMin } });
    } finally {
      handlers.dispose();
      vi.useRealTimers();
    }
  });

  it("cấp 3 mở Dọn rác và giữ Phát báo, Phụ quán ở cấp 10", async () => {
    vi.useFakeTimers();
    const area = POIS.find((poi) => poi.code === J.cleanup.areas[0])!;
    const raw = Object.assign(new EventEmitter(), { data: { playerId: "p", pos: area.at, zoneId: area.zoneId } });
    const socket = raw as unknown as Parameters<typeof registerJobHandlers>[0];
    const states: JobStateEvent[] = [];
    raw.on(RealtimeEvents.JOB_STATE, (state) => states.push(state));
    const fail = vi.fn();
    let level = 2;
    const handlers = registerJobHandlers(socket, {
      store: { level: async () => level, today: async () => ({ shifts: 0, xu: 0, tickets: 0 }), pay: vi.fn() },
      fail,
    });
    try {
      raw.emit(RealtimeEvents.JOB_START, { job: "cleanup", area: area.code });
      await vi.advanceTimersByTimeAsync(0);
      expect(fail).toHaveBeenLastCalledWith(socket, "LEVEL_LOCKED", "Dọn rác mở ở Cấp 3");
      level = 3;
      for (const job of ["paper", "stall"] as const) {
        raw.emit(RealtimeEvents.JOB_START, { job });
        await vi.advanceTimersByTimeAsync(0);
        expect(fail).toHaveBeenLastCalledWith(socket, "LEVEL_LOCKED", `${J[job].name} mở ở Cấp 10`);
      }
      raw.emit(RealtimeEvents.JOB_START, { job: "cleanup", area: area.code });
      await vi.advanceTimersByTimeAsync(0);
      expect(states.at(-1)?.session?.job).toBe("cleanup");
    } finally {
      handlers.dispose();
      vi.useRealTimers();
    }
  });

  it("giữ ca trong lúc chốt thưởng và bỏ qua số ca đọc trước khi trả thưởng", async () => {
    vi.useFakeTimers();
    const area = POIS.find((poi) => poi.code === J.cleanup.areas[0])!;
    const raw = Object.assign(new EventEmitter(), { data: { playerId: "p", pos: area.at, zoneId: area.zoneId } });
    const socket = raw as unknown as Parameters<typeof registerJobHandlers>[0];
    const states: JobStateEvent[] = [];
    raw.on(RealtimeEvents.JOB_STATE, (state: JobStateEvent) => states.push(state));
    const before = { shifts: 0, xu: 0, tickets: 0 };
    const after = { shifts: 1, xu: J.cleanup.xu, tickets: J.ticketPerShift };
    const staleRead = Promise.withResolvers<typeof before>();
    const payout = Promise.withResolvers<Awaited<ReturnType<JobStore["pay"]>>>();
    const today = vi.fn<JobStore["today"]>().mockResolvedValueOnce(before).mockReturnValueOnce(staleRead.promise);
    const pay = vi.fn<JobStore["pay"]>().mockReturnValue(payout.promise);
    const handlers = registerJobHandlers(socket, { store: { level: async () => J.cleanup.unlockLevel, today, pay }, fail: vi.fn() });
    try {
      raw.emit(RealtimeEvents.JOB_START, { job: "cleanup", area: area.code });
      await vi.advanceTimersByTimeAsync(0);
      raw.emit(RealtimeEvents.JOB_INFO);
      for (const point of states.at(-1)!.session!.points) {
        raw.data.pos = point;
        handlers.onMove();
      }
      raw.emit(RealtimeEvents.JOB_INFO);
      raw.emit(RealtimeEvents.JOB_QUIT);
      expect(states.at(-1)?.session).not.toBeNull();
      expect(pay).toHaveBeenCalledTimes(1);
      expect(today).toHaveBeenCalledTimes(2);
      payout.resolve({ today: after, paid: after.xu, tickets: after.tickets, cleanStreetAdded: J.cleanStreet.pointsPerShift });
      await vi.advanceTimersByTimeAsync(0);
      staleRead.resolve(before);
      await vi.advanceTimersByTimeAsync(0);
      expect(states.at(-1)).toMatchObject({ today: after, session: null, finished: { reason: "done" } });
    } finally {
      handlers.dispose();
      vi.useRealTimers();
    }
  });

  it("Trả thưởng lại cùng mã: đọc kết quả đã ghi trước khi xét giới hạn ca và không cộng Phố Sạch lần nữa", async () => {
    const upsert = vi.fn();
    const findUnique = vi.fn().mockResolvedValue({
      entries: [{ currency: "GOLD", amount: 40n }, { currency: "TICKET", amount: 10n }],
    });
    const tx = {
      $queryRaw: vi.fn(),
      ledgerTransaction: {
        findUnique,
        findMany: vi.fn().mockResolvedValue(Array.from({ length: J.shiftsPerDay }, () => ({ entries: [{ amount: 40n }] }))),
      },
      ledgerEntry: { aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 30n } }) },
      cleanStreetContribution: { upsert },
    };
    const db = { $transaction: (callback: (input: typeof tx) => unknown) => callback(tx) };
    const store = createPrismaJobStore(db as unknown as Parameters<typeof createPrismaJobStore>[0], {
      get: async () => MINIGAME_CONFIG,
    });
    await expect(store.pay("player", "cleanup", 40, "shift", new Date())).resolves.toMatchObject({
      paid: 40, tickets: 10, cleanStreetAdded: J.cleanStreet.pointsPerShift,
    });
    expect(findUnique).toHaveBeenCalledWith(expect.objectContaining({
      where: { playerId_idempotencyKey: { playerId: "player", idempotencyKey: "job:shift" } },
    }));
    expect(upsert).not.toHaveBeenCalled();
  });

  it("Trả thưởng ca theo trần phiếu đã publish, tính cả phiếu từ mini-game", async () => {
    const config = structuredClone(MINIGAME_CONFIG);
    config.economy.ticket.dailyCap = 19;
    const wallet = { gold: 0n, gems: 0, tickets: 17 };
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const aggregate = vi.fn().mockResolvedValue({ _sum: { amount: 17n } });
    const tx = {
      $queryRaw: vi.fn(),
      wallet: { findUniqueOrThrow: vi.fn().mockResolvedValue(wallet), updateMany },
      ledgerTransaction: {
        findUnique: vi.fn().mockResolvedValue(null),
        findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn().mockResolvedValue({ id: "ledger" }),
      },
      ledgerEntry: { aggregate, create: vi.fn() },
      questProgress: { findMany: vi.fn().mockResolvedValue([{ id: "q", questCode: "S03" }]) },
      $executeRaw: vi.fn(),
    };
    const db = { $transaction: (callback: (input: typeof tx) => unknown) => callback(tx) };
    const store = createPrismaJobStore(db as unknown as Parameters<typeof createPrismaJobStore>[0], { get: async () => config });
    const completedAt = new Date("2026-12-06T16:59:59.900Z");
    await expect(store.pay("player", "stall", J.stall.xuMin, "shift", completedAt)).resolves.toMatchObject({
      paid: J.stall.xuMin, tickets: 2, today: { tickets: 19 },
    });
    // Ca đã trả công cộng tiến độ mục "làm thêm" của cốt truyện S03 trong cùng transaction
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(aggregate.mock.calls[0]?.[0].where.transaction.reason.in).toContain("TICKET_REWARD");
    const dayBounds = { gte: new Date("2026-12-05T17:00:00Z"), lt: new Date("2026-12-06T17:00:00Z") };
    expect(aggregate.mock.calls[0]?.[0].where.transaction.createdAt).toEqual(dayBounds);
    expect(tx.ledgerTransaction.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ createdAt: dayBounds }) }));
    expect(tx.ledgerTransaction.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ createdAt: completedAt }) }));
    expect(updateMany).toHaveBeenCalledWith({ where: { playerId: "player" }, data: { tickets: { increment: 2 } } });
  });
});
