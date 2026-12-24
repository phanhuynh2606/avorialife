import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { RealtimeEvents, type JobStateEvent } from "@avoria/contracts";
import { JOBS_CONFIG as J, JobsConfigSchema, MINIGAME_CONFIG, POIS, STALL_RECIPES, findCityNavigationRoute, isWalkable, routeLength } from "@avoria/game-config";
import { registerJobHandlers } from "../src/jobs/gateway";
import { actChallenge, actStallSession, expireStallOrder, sessionComplete, sessionXu, startSession, stepSession, type JobSession } from "../src/jobs/session";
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
      for (const [shift, bags] of [6, 10, 15, 15].entries()) {
        const s = startSession("cleanup", a, at(a), 0, seeded(), shift) as JobSession;
        expect(s.points.length, a).toBe(bags);
        expect(s.points.every(isWalkable)).toBe(true);
      }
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
    const meters = s.points.reduce((sum, point, i) =>
      sum + routeLength(findCityNavigationRoute(s.points[i - 1] ?? at(J.paper.poi), point)), 0);
    const { walkSpeed, perStopSeconds, slack } = J.paperDeadline;
    expect(s.routeMeters).toBe(Math.round(meters));
    expect(s.endsAt).toBe(Math.ceil((meters / walkSpeed + s.points.length * perStopSeconds) * slack * 1000));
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
    const rng = () => 0.99;
    const s = startSession("stall", undefined, at(J.stall.poi), 0, rng) as JobSession;
    expect(s.stall).toBeDefined();
    expect(sessionXu(s, 1000)).toBe(0); // chưa xong đơn nào
    // Bấm sai nguyên liệu đầu tiên → reset bước, tăng mistakes
    const firstRecipe = STALL_RECIPES[s.stall!.orderIdx]!;
    expect(firstRecipe.steps.length).toBe(Math.min(...STALL_RECIPES.map((recipe) => recipe.steps.length)));
    expect(actStallSession(s, "khong_dung", rng, 0)).toBe(true);
    expect(s.stall!.step).toBe(0);
    expect(s.stall!.mistakes).toBe(1);
    expect(s.stall!.orderEndsAt).toBe((J.stallDifficulty.orderSecondsStart - J.stallDifficulty.wrongPenaltySeconds) * 1000);
    // Hoàn thành đúng 1 đơn → đạt xuMin (40)
    for (const ing of firstRecipe.steps) expect(actStallSession(s, ing, rng, 1000)).toBe(true);
    expect(s.stall!.completed).toBe(1);
    expect(s.stall!.orderEndsAt - 1000).toBe((J.stallDifficulty.orderSecondsStart - J.stallDifficulty.stepDown) * 1000);
    expect(STALL_RECIPES[s.stall!.orderIdx]!.steps.length).toBeGreaterThan(firstRecipe.steps.length);
    expect(sessionXu(s, 5000)).toBe(J.stall.xuMin);
    // Hoàn thành đủ targetOrders → đạt xuMax (80)
    while (s.stall!.completed < J.stall.targetOrders) {
      const r = STALL_RECIPES[s.stall!.orderIdx]!;
      for (const ing of r.steps) expect(actStallSession(s, ing, rng, 1000)).toBe(true);
    }
    expect(sessionXu(s, 5000)).toBe(J.stall.xuMax);
    expect(s.stall!.orderEndsAt - 1000).toBe(J.stallDifficulty.orderSecondsMin * 1000);
    const expires = s.stall!.orderEndsAt;
    expect(actStallSession(s, "banh_mi", rng, expires)).toBe(false);
    expect(expireStallOrder(s, expires, rng)).toBe(true);
    expect(s.stall).toMatchObject({ completed: J.stall.targetOrders, step: 0, orderStartedAt: expires });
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
      const orderEndsAt = states.at(-1)!.session!.stall!.orderEndsAt;
      await vi.advanceTimersByTimeAsync(orderEndsAt - Date.now());
      expect(states.at(-1)?.session?.stall).toMatchObject({ completed: 1, step: 0, orderStartedAt: orderEndsAt });
      expect(pay).not.toHaveBeenCalled();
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

  it("cấp 3 mở Dọn rác, dùng hạn mức đã publish và hủy ca khi rời phố", async () => {
    vi.useFakeTimers();
    const area = POIS.find((poi) => poi.code === J.cleanup.areas[0])!;
    const raw = Object.assign(new EventEmitter(), { data: { playerId: "p", pos: area.at, zoneId: area.zoneId } });
    const socket = raw as unknown as Parameters<typeof registerJobHandlers>[0];
    const states: JobStateEvent[] = [];
    raw.on(RealtimeEvents.JOB_STATE, (state) => states.push(state));
    const fail = vi.fn();
    const pay = vi.fn();
    let level = 2;
    const handlers = registerJobHandlers(socket, {
      store: {
        level: async () => level,
        today: async () => ({ shifts: 1, xu: 40, tickets: 10 }),
        config: { get: async () => JobsConfigSchema.parse({ cleanupBagsByShift: [4, 7], cleanupMapHints: 2 }) },
        pay,
      },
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
      // Máy khách hiệu chỉnh đồng hồ theo giờ server này khi đếm ngược ca.
      expect(states.at(-1)?.serverNow).toBe(Date.now());
      expect(states.at(-1)?.session?.points).toHaveLength(7);
      expect(states.at(-1)?.session?.cleanupMapHints).toBe(2);
      raw.emit(RealtimeEvents.ZONE_LEAVE);
      expect(states.at(-1)).toMatchObject({ session: null, finished: { reason: "quit" }, today: { shifts: 1 } });
      expect(pay).not.toHaveBeenCalled();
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
    const createMany = vi.fn().mockRejectedValueOnce(new Error("bảng thống kê hỏng")).mockResolvedValue({ count: 1 });
    const db = { $transaction: (callback: (input: typeof tx) => unknown) => callback(tx), sideJobShift: { createMany } };
    const store = createPrismaJobStore(db as unknown as Parameters<typeof createPrismaJobStore>[0], {
      get: async () => MINIGAME_CONFIG,
    });
    await expect(store.pay("player", "cleanup", 40, "shift", new Date(), new Date())).resolves.toMatchObject({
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
    const createMany = vi.fn().mockRejectedValueOnce(new Error("bảng thống kê hỏng")).mockResolvedValue({ count: 1 });
    const db = { $transaction: (callback: (input: typeof tx) => unknown) => callback(tx), sideJobShift: { createMany } };
    const store = createPrismaJobStore(db as unknown as Parameters<typeof createPrismaJobStore>[0], { get: async () => config });
    const completedAt = new Date("2026-12-06T16:59:59.900Z");
    const startedAt = new Date("2026-12-06T16:59:00Z");
    await expect(store.pay("player", "stall", J.stall.xuMin, "shift", completedAt, startedAt)).resolves.toMatchObject({
      paid: J.stall.xuMin, tickets: 2, today: { tickets: 19 },
    });
    // Ca đã trả công cộng tiến độ mục "làm thêm" của cốt truyện S03 trong cùng transaction
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(aggregate.mock.calls[0]?.[0].where.transaction.reason.in).toContain("TICKET_REWARD");
    const dayBounds = { gte: new Date("2026-12-05T17:00:00Z"), lt: new Date("2026-12-06T17:00:00Z") };
    expect(aggregate.mock.calls[0]?.[0].where.transaction.createdAt).toEqual(dayBounds);
    expect(tx.ledgerTransaction.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ createdAt: dayBounds }) }));
    tx.ledgerTransaction.findMany.mockResolvedValueOnce([{ entries: [{ amount: BigInt(J.dailyXuCap - 5) }] }]);
    await expect(store.pay("player", "pour", J.pour.xuMax, "cup", completedAt, startedAt)).resolves.toMatchObject({ paid: 5 });
    tx.ledgerTransaction.findMany.mockResolvedValueOnce(Array.from({length:J.shiftsPerDay},()=>({entries:[{amount:40n}]})));
    await expect(store.pay("player", "papers", J.papers.xuMax, "doc", completedAt, startedAt)).resolves.toMatchObject({ paid: 0, tickets: 0 });
    expect(tx.ledgerTransaction.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ createdAt: completedAt }) }));
    // Lỗi ghi thống kê ở ca đầu không làm mất tiền công; ca không được trả công thì không ghi.
    expect(createMany).toHaveBeenCalledTimes(2);
    expect(createMany).toHaveBeenLastCalledWith({
      data: { id: "cup", playerId: "player", job: "pour", startedAt, endedAt: completedAt, paid: 5 },
      skipDuplicates: true,
    });
    expect(updateMany).toHaveBeenCalledWith({ where: { playerId: "player" }, data: { tickets: { increment: 2 } } });
  });
});

it.each(["pour", "snip", "repair", "papers"] as const)(
  "Chấm %s theo đề server và từ chối phát lại",
  (job) => {
    const rng = () => 0;
    const rule = J[job];
    const s = startSession(job, undefined, at(rule.poi), 0, rng) as JobSession;
    const action = ({ pour: "release", snip: "hit", repair: "pump", papers: "approve" } as const)[job];
    const round = s.challenge!.round;
    expect(sessionComplete(s)).toBe(false);
    if (job === "pour") {
      expect(actChallenge(s, { round, action }, 0, rng)).toBe(false);
      actChallenge(s, { round, action: "hold" }, 0, rng);
    }
    actChallenge(
      s,
      { round, action: job === "repair" ? "oil" : job === "papers" ? "return" : action },
      0,
      rng,
    );
    expect(s.challenge?.correct).toBe(false);
    expect(sessionXu(s, 0)).toBe(0);
    expect(actChallenge(s, { round, action }, 1, rng)).toBe(false);
    let now = 1;
    for (let i = 1; i <= rule.targetOrders * rule.hits; i++) {
      const id = s.challenge!.round;
      if (job === "pour") actChallenge(s, { round: id, action: "hold" }, now, rng);
      now += job === "papers" ? 2600 : rule.sweepMs * 0.25 + 100;
      expect(actChallenge(s, { round: id, action }, now, rng)).toBe(true);
      if (i === rule.hits) expect(sessionXu(s, now)).toBe(40);
      if (i === rule.hits * 5) expect(sessionXu(s, now)).toBe(58);
    }
    expect(sessionXu(s, now)).toBe(80);
    expect(sessionComplete(s)).toBe(true);
    expect(actChallenge(s, { round: s.challenge!.round, action }, s.endsAt, rng)).toBe(false);
  },
);

it("Chặn ngoài ca, sai vị trí, đoán đề và quá 10 thao tác mỗi giây", async () => {
  vi.useFakeTimers();
  const raw = Object.assign(new EventEmitter(), {
    data: { playerId: "player", pos: at(J.repair.poi), zoneId: "city" },
  });
  const states: JobStateEvent[] = [];
  raw.on(RealtimeEvents.JOB_STATE, (state) => states.push(state));
  const fail = vi.fn();
  const pay = vi.fn();
  const handlers = registerJobHandlers(raw as unknown as Parameters<typeof registerJobHandlers>[0], {
    store: { level: async () => 10, today: async () => ({ shifts: 0, xu: 0, tickets: 0 }), pay },
    fail,
  });
  const act = (round: string) => raw.emit(RealtimeEvents.JOB_ACT, { round, action: "pump" });
  try {
    act(crypto.randomUUID());
    expect(states).toHaveLength(0);
    raw.emit(RealtimeEvents.JOB_START, { job: "repair" });
    await vi.advanceTimersByTimeAsync(0);
    const id = () => states.at(-1)!.session!.challenge!.round;
    expect(states[0]?.session).not.toHaveProperty("answer");
    act(crypto.randomUUID());
    raw.data.pos = at(J.paper.poi);
    act(id());
    expect(fail).toHaveBeenCalledWith(raw, "NOT_IN_RANGE", expect.any(String));
    expect(states).toHaveLength(1);
    raw.data.pos = at(J.repair.poi);
    await vi.advanceTimersByTimeAsync(1000);
    for (let i = 0; i < 15; i++) act(id());
    expect(states).toHaveLength(11);
    expect(pay).not.toHaveBeenCalled();
  } finally {
    handlers.dispose();
    vi.useRealTimers();
  }
});

it("Gội đầu nhận và làm được ở quầy trong tiệm, Dọn rác thì phải ra phố", async () => {
  vi.useFakeTimers();
  const room = { pos: { x: 3, y: 9 }, zoneId: "interior:tiem_goi_dau:0", interior: { door: at(J.snip.poi) } };
  const raw = Object.assign(new EventEmitter(), { data: { playerId: "player", ...room } });
  const states: JobStateEvent[] = [];
  raw.on(RealtimeEvents.JOB_STATE, (state) => states.push(state));
  const fail = vi.fn();
  const handlers = registerJobHandlers(raw as unknown as Parameters<typeof registerJobHandlers>[0], {
    store: { level: async () => 10, today: async () => ({ shifts: 0, xu: 0, tickets: 0 }), pay: vi.fn() },
    fail,
  });
  try {
    raw.emit(RealtimeEvents.JOB_START, { job: "cleanup", area: J.cleanup.areas[0] });
    await vi.advanceTimersByTimeAsync(0);
    expect(fail).toHaveBeenCalledWith(raw, "NOT_IN_ZONE", expect.any(String));
    raw.emit(RealtimeEvents.JOB_START, { job: "snip" });
    await vi.advanceTimersByTimeAsync(0);
    const first = states.at(-1)!.session!.challenge!.round;
    raw.emit(RealtimeEvents.JOB_ACT, { round: first, action: "hit" });
    await vi.advanceTimersByTimeAsync(0);
    expect(states.at(-1)!.session!.challenge!.round).not.toBe(first);
    expect(fail).toHaveBeenCalledTimes(1);
  } finally {
    handlers.dispose();
    vi.useRealTimers();
  }
});

it("Đủ chỉ tiêu là kết ca sớm và trả đủ công một lần", async () => {
  vi.useFakeTimers();
  const raw = Object.assign(new EventEmitter(), { data: { playerId: "player", pos: at(J.repair.poi), zoneId: "city" } });
  const states: JobStateEvent[] = [];
  raw.on(RealtimeEvents.JOB_STATE, (state) => states.push(state));
  const today = { shifts: 0, xu: 0, tickets: 0 };
  const pay = vi.fn(async (..._args: Parameters<JobStore["pay"]>) => ({ paid: J.repair.xuMax, tickets: 10, cleanStreetAdded: 0, today }));
  const handlers = registerJobHandlers(raw as unknown as Parameters<typeof registerJobHandlers>[0], {
    store: { level: async () => 10, today: async () => today, pay },
    fail: vi.fn(),
  });
  const tools: Record<string, string> = { "Lốp non hơi": "pump", "Xích khô": "oil", "Ốc phanh lỏng": "key" };
  try {
    raw.emit(RealtimeEvents.JOB_START, { job: "repair" });
    await vi.advanceTimersByTimeAsync(0);
    for (let i = 0; i < J.repair.targetOrders; i++) {
      expect(pay).not.toHaveBeenCalled();
      const { round, prompt } = states.at(-1)!.session!.challenge!;
      raw.emit(RealtimeEvents.JOB_ACT, { round, action: tools[prompt] });
      await vi.advanceTimersByTimeAsync(200);
    }
    expect(states.at(-2)!.session!.challenge!.completed).toBe(J.repair.targetOrders);
    expect(states.at(-1)).toMatchObject({ session: null, finished: { reason: "done", xu: J.repair.xuMax } });
    await vi.advanceTimersByTimeAsync(J.repair.timeLimitSec * 1000);
    expect(pay).toHaveBeenCalledTimes(1);
    expect(pay.mock.calls[0]![2]).toBe(J.repair.xuMax);
  } finally {
    handlers.dispose();
    vi.useRealTimers();
  }
});
