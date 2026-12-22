import { describe, it, expect, vi } from "vitest";
import { QuestService } from "../src/modules/quest/quest.service";
import {
  getGameDayKey,
  getGameDayStart,
  DAY_MS,
  DEFAULT_GAMEPLAY_CONFIG,
  testConfigReader,
  type QuestConfig,
} from "@avoria/game-config";

const now = new Date("2026-11-12T03:00:00Z");
const day = getGameDayKey(now);

it("đếm ca API theo sổ thưởng cùng ngày game, kể cả ca chỉ nhận Phiếu", async () => {
  const { service, db } = setup();
  db.ledgerTransaction.findMany.mockResolvedValue([
    { entries: [{ amount: 40n }] },
    { entries: [] },
  ]);
  const start = getGameDayStart(now);
  await expect(service.list("p_1", now)).resolves.toMatchObject({ shiftsToday: 2 });
  expect(db.ledgerTransaction.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: { playerId: "p_1", reason: "JOB_REWARD", NOT: { idempotencyKey: { startsWith: "career:" } }, createdAt: { gte: start, lt: new Date(start.getTime() + DAY_MS) } },
  }));
});

type Row = {
  id: string;
  playerId: string;
  questCode: string;
  periodKey: string;
  progress: number;
  steps: number[];
  state: string;
  claimedAt: Date | null;
};

// Prisma giả trong bộ nhớ: đủ các truy vấn QuestService dùng
function setup(
  opts: {
    level?: number;
    plotCount?: number;
    houseLevel?: number;
    bag?: Record<string, number>;
    quest?: QuestConfig;
    createdAt?: Date;
  } = {},
) {
  const rows: Row[] = [];
  let seq = 0;
  const key = (w: any) => w.playerId_questCode_periodKey ?? w;
  const match = (r: Row, w: any) =>
    Object.entries(w).every(([k, v]: [string, any]) => {
      const val = (r as any)[k];
      if (v && typeof v === "object" && !(v instanceof Date)) {
        if ("in" in v) return v.in.includes(val);
        if ("lt" in v) return val < v.lt;
        if ("not" in v) return val !== v.not;
      }
      return val === v;
    });
  const make = (d: any): Row => ({
    id: `q${++seq}`,
    progress: 0,
    steps: [],
    state: "ACTIVE",
    claimedAt: null,
    ...d,
  });
  const apply = (r: Row, data: any) => {
    for (const [k, v] of Object.entries(data))
      (r as any)[k] =
        v && typeof v === "object" && "increment" in (v as any)
          ? (r as any)[k] + (v as any).increment
          : v;
  };
  const bag = { ...(opts.bag ?? {}) };
  const ledger = vi.fn().mockResolvedValue({ id: "t1" });
  const db: any = {
    analyticsEvent: { create: vi.fn() },
    questProgress: {
      count: async ({ where }: any) => rows.filter((r) => match(r, where)).length,
      findMany: async ({ where }: any) => rows.filter((r) => match(r, where)),
      findFirst: async ({ where }: any) =>
        rows.find((r) => match(r, where)) ?? null,
      findUnique: async ({ where }: any) =>
        rows.find((r) => match(r, key(where))) ?? null,
      create: async ({ data }: any) => {
        if (
          rows.some((r) =>
            match(r, {
              playerId: data.playerId,
              questCode: data.questCode,
              periodKey: data.periodKey,
            }),
          )
        )
          throw Object.assign(new Error("dup"), { code: "P2002" });
        const r = make(data);
        rows.push(r);
        return r;
      },
      createMany: async ({ data }: any) => {
        let count = 0;
        for (const d of data)
          if (!rows.some((r) => match(r, d))) rows.push(make(d)), count++;
        return { count };
      },
      upsert: async ({ where, create, update }: any) => {
        const r = rows.find((x) => match(x, key(where)));
        if (r) apply(r, update);
        else rows.push(make(create));
      },
      updateMany: async ({ where, data }: any) => {
        const hit = rows.filter((r) => match(r, where));
        hit.forEach((r) => apply(r, data));
        return { count: hit.length };
      },
      delete: async ({ where }: any) =>
        rows.splice(
          rows.findIndex((r) => r.id === where.id),
          1,
        ),
    },
    $executeRaw: async (
      _s: TemplateStringsArray,
      i: number,
      _i2: number,
      amount: number,
      id: string,
    ) => {
      const r = rows.find((x) => x.id === id)!;
      r.steps[i - 1] = (r.steps[i - 1] ?? 0) + amount;
    },
    player: {
      findUnique: async () => ({
        id: "p_1",
        level: opts.level ?? 5,
        currentXp: 0n,
        createdAt: opts.createdAt ?? now,
      }),
      update: async () => ({ id: "p_1", level: opts.level ?? 5 }),
    },
    home: { findUnique: async () => ({ houseLevel: opts.houseLevel ?? 1 }) },
    farmPlot: { count: async () => opts.plotCount ?? 6 },
    npcAffinity: { upsert: vi.fn(), findMany: vi.fn().mockResolvedValue([]) },
    inventoryItem: {
      findMany: async () => Object.entries(bag).map(([code, quantity]) => ({ itemDefinition: { code }, quantity })),
      // countInventoryItem/removeInventoryItem đọc qua aggregate/findMany; giả lập tối thiểu
      aggregate: async ({ where }: any) => ({
        _sum: { quantity: bag[where.itemDefinition?.code] ?? 0 },
      }),
    },
    // Ledger & XP
    ledgerTransaction: {
      findUnique: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
      create: ledger,
    },
    wallet: {
      findUniqueOrThrow: vi.fn().mockResolvedValue({ gold: 100n, gems: 0, tickets: 10 }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    ledgerEntry: { create: vi.fn(), aggregate: vi.fn().mockResolvedValue({ _sum: { amount: null } }) },
    $queryRaw: vi.fn(async () => []),
  };
  db.$transaction = (cb: any) => cb(db);
  const service = new QuestService(
    db,
    testConfigReader({ ...DEFAULT_GAMEPLAY_CONFIG, quest: opts.quest ?? DEFAULT_GAMEPLAY_CONFIG.quest }) as any,
  );
  return { rows, db, ledger, service };
}

describe("API: QuestService v2", () => {
  it("kiểm tra lại điều kiện nhận sau khi lượt đổi nhiệm vụ nhả khóa", async () => {
    const { service, rows, db, ledger } = setup({ level: 15 });
    const { daily } = await service.list("p_1", now);
    const target = rows.find((row) => row.questCode === daily.quests[0]!.code)!;
    target.progress = 99;
    const replacement = DEFAULT_GAMEPLAY_CONFIG.quest.dailyPool.find(
      (quest) => quest.enabled && !daily.quests.some((item) => item.code === quest.code),
    )!;
    db.$queryRaw.mockImplementationOnce(async () => {
      rows.splice(rows.indexOf(target), 1, { ...target, questCode: replacement.code, progress: 0 });
      return [];
    });

    await expect(service.claim("p_1", target.questCode, now)).rejects.toThrow(/không tồn tại/);
    expect(ledger).not.toHaveBeenCalled();
    expect(rows.some((row) => row.questCode === target.questCode)).toBe(false);
  });

  it("không cho nhận thưởng tổng khi chưa có đủ bộ nhiệm vụ ngày", async () => {
    const defaults = DEFAULT_GAMEPLAY_CONFIG.quest;
    const { service } = setup({ quest: {
      ...defaults,
      dailyPool: defaults.dailyPool.map((quest) => ({ ...quest, enabled: false })),
    } });
    const { daily } = await service.list("p_1", now);
    expect(daily.quests).toHaveLength(0);
    expect(daily.claimable).toBe(false);
    await expect(service.claim("p_1", daily.code, now)).rejects.toThrow(/Chưa hoàn thành/);
  });

  it("mốc Chuyên Cần ghi Phiếu Giải Trí qua ledger thưởng nhiệm vụ", async () => {
    const { service, rows, ledger, db } = setup({ createdAt: new Date("2026-11-09T03:00:00Z") });
    for (const date of [9, 10, 11]) {
      const at = new Date(Date.UTC(2026, 10, date, 3));
      const { day } = await service.list("p_1", at);
      for (const row of rows.filter((r) => r.periodKey === day)) row.progress = 99;
    }
    await expect(service.claimWeekly("p_1", "w_attend_3", now)).resolves.toMatchObject({ mailed: [] });
    expect(ledger).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ reason: "QUEST_REWARD" }) }));
    expect(db.wallet.updateMany).toHaveBeenCalledWith({ where: { playerId: "p_1" }, data: { tickets: { increment: 10 } } });
  });
  it("rejects claiming an unfinished tutorial quest", async () => {
    const { service } = setup();
    await expect(service.claim("p_1", "tut_plant", now)).rejects.toThrow(
      /Chưa hoàn thành/,
    );
  });

  it("claims a finished tutorial quest once through the ledger", async () => {
    const { service, ledger } = setup();
    await service.track("p_1", "plant", 1, undefined, undefined, now);
    const res = await service.claim("p_1", "tut_plant", now);
    expect(res.rewardXu).toBe(20);
    expect(ledger.mock.calls[0][0].data).toMatchObject({
      reason: "QUEST_REWARD",
      idempotencyKey: "quest:tut_plant:once",
    });
    await expect(service.claim("p_1", "tut_plant", now)).rejects.toThrow(
      /Đã nhận/,
    );
  });

  it("tân thủ bước 5 (tạm) đếm ăn nông sản trong túi (eat_raw)", async () => {
    const { service } = setup();
    await service.track("p_1", "eat_raw", 1, undefined, undefined, now);
    const view = await service.list("p_1", now);
    expect(view.tutorial.find((q) => q.code === "tut_eat_city")).toMatchObject({
      claimable: true,
    });
  });

  it("ghi bộ 4 nhiệm vụ ngày vào DB, mỗi cái thưởng 30 + 3 × cấp, xong cả 4 nhận thêm thưởng tổng", async () => {
    const { service, rows, db } = setup({ level: 5 });
    const view = await service.list("p_1", now);
    expect(view.daily.quests).toHaveLength(4);
    expect(rows.filter((r) => r.periodKey === day)).toHaveLength(4);
    expect(view.daily.quests[0]!.rewardXu).toBe(45);
    await expect(service.claim("p_1", "daily_bonus", now)).rejects.toThrow(
      /Chưa hoàn thành/,
    );

    for (const r of rows.filter((r) => r.periodKey === day)) r.progress = 99;
    const first = await service.claim("p_1", view.daily.quests[0]!.code, now);
    expect(first.rewardXu).toBe(45);
    const bonus = await service.claim("p_1", "daily_bonus", now);
    expect(bonus.rewardXu).toBe(45);
    await vi.waitFor(() => {
      for (const count of [1, 4])
        expect(db.analyticsEvent.create).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({ eventName: "daily_claim", payload: { count } }),
          }),
        );
    });
  });

  it("track chỉ cộng nhiệm vụ ngày đúng sự kiện", async () => {
    const { service, rows } = setup({ level: 15 });
    const { daily } = await service.list("p_1", now);
    const pool = DEFAULT_GAMEPLAY_CONFIG.quest.dailyPool;
    const ev = pool.find((q) => q.code === daily.quests[0]!.code)!.event;
    await service.track("p_1", ev, 2, undefined, undefined, now);
    const counted = rows
      .filter((r) => r.periodKey === day && r.progress === 2)
      .map((r) => r.questCode);
    const expected = daily.quests
      .filter((q) => pool.find((p) => p.code === q.code)!.event === ev)
      .map((q) => q.code);
    expect(counted.sort()).toEqual(expected.sort());
  });

  it("bộ ngày thiếu (Admin gỡ mã giữa ngày) thì tự bù đủ 4", async () => {
    const { service, rows } = setup({ level: 15 });
    await service.list("p_1", now);
    rows.splice(
      rows.findIndex((r) => r.periodKey === day),
      1,
    );
    const { daily } = await service.list("p_1", now);
    expect(daily.quests).toHaveLength(4);
    expect(rows.filter((r) => r.periodKey === day)).toHaveLength(4);
  });

  it("đổi nhiệm vụ ngày 1 lần/ngày, nhiệm vụ mới khác nhiệm vụ cũ", async () => {
    const { service } = setup({ level: 15 });
    const { daily } = await service.list("p_1", now);
    const old = daily.quests[0]!.code;
    const res = await service.reroll("p_1", old, now);
    expect(res.quest.code).not.toBe(old);
    const after = await service.list("p_1", now);
    expect(after.daily.quests.map((q) => q.code)).toContain(res.quest.code);
    expect(after.daily.rerollsLeft).toBe(0);
    await expect(service.reroll("p_1", res.quest.code, now)).rejects.toThrow(
      /Hết lượt/,
    );
  });

  it.each([0, 1])("chỉ báo trả việc khi túi đủ đồ (hệ số %i)", async (factor) => {
    const { service, db } = setup({ level: 15, bag: {
      dish_banh_mi_nuong: factor, crop_sunflower: 5 * factor,
    } });
    for (const questCode of ["S01", "SN1"])
      await db.questProgress.create({ data: { playerId: "p_1", questCode, periodKey: "once", state: "ACTIVE", steps: [] } });
    const view = await service.list("p_1", now);
    const expected = factor ? "CLAIMABLE" : "ACTIVE";
    expect(view.story?.status).toBe(expected);
    expect(view.side.find((q) => q.code === "SN1")?.status).toBe(expected);
  });

  it("cốt truyện: khóa theo cấp, phải nhận mới đếm, đủ mục tiêu thì trả được", async () => {
    const low = setup({ level: 1 });
    expect((await low.service.list("p_1", now)).story).toMatchObject({
      code: "S01",
      status: "LOCKED",
    });

    const { service, db } = setup({ level: 3 });
    // S01 giao Bánh Mì Nướng: coi như đã trả xong để đi tới S02 (khai hoang 1 ô)
    await db.questProgress.create({
      data: {
        playerId: "p_1",
        questCode: "S01",
        periodKey: "once",
        state: "CLAIMED",
      },
    });
    await service.track("p_1", "expand", 1, undefined, undefined, now);
    let story = (await service.list("p_1", now)).story!;
    expect(story).toMatchObject({ code: "S02", status: "AVAILABLE" });
    expect(story.objectives[0]!.progress).toBe(0);

    await service.acceptStory("p_1", "S02", now);
    await service.track("p_1", "expand", 1, undefined, undefined, now);
    story = (await service.list("p_1", now)).story!;
    expect(story.status).toBe("CLAIMABLE");

    const res = await service.claim("p_1", "S02", now);
    expect(res).toMatchObject({ rewardXu: 50, rewardXp: 40 });
    expect(db.npcAffinity.upsert).toHaveBeenCalled();
    expect((await service.list("p_1", now)).story!.code).toBe("S03");
  });

  it("mục tiêu có filter chỉ đếm đúng mã; nâng nhà đọc cấp nhà hiện tại", async () => {
    const { service, db } = setup({ level: 15, houseLevel: 3 });
    for (const c of [
      "S01",
      "S02",
      "S03",
      "S04",
      "S05",
      "S06",
      "S07",
      "S08",
      "S09",
      "S10",
      "S11",
      "S12",
      "S13",
      "S14",
    ])
      await db.questProgress.create({
        data: {
          playerId: "p_1",
          questCode: c,
          periodKey: "once",
          state: "CLAIMED",
        },
      });
    await service.acceptStory("p_1", "S15", now);
    let story = (await service.list("p_1", now)).story!;
    expect(story.objectives.map((o) => o.progress)).toEqual([3, 0]);
    await service.track("p_1", "cook", 1, "dish_grilled_corn", undefined, now);
    story = (await service.list("p_1", now)).story!;
    expect(story.status).toBe("CLAIMABLE");
  });

  it("S16 đếm 3 món khác nhau: nấu lại cùng món không tính", async () => {
    const { service, db } = setup({ level: 16, houseLevel: 3 });
    for (let n = 1; n <= 15; n++)
      await db.questProgress.create({
        data: { playerId: "p_1", questCode: `S${String(n).padStart(2, "0")}`, periodKey: "once", state: "CLAIMED" },
      });
    await service.acceptStory("p_1", "S16", now);
    for (const d of ["dish_grilled_corn", "dish_grilled_corn", "dish_egg_carrot"])
      await service.track("p_1", "cook", 1, d, undefined, now);
    let story = (await service.list("p_1", now)).story!;
    expect(story.objectives[0]!.progress).toBe(2);
    await service.track("p_1", "cook", 1, "dish_strawberry_salad", undefined, now);
    story = (await service.list("p_1", now)).story!;
    expect(story.status).toBe("CLAIMABLE");
  });

  it("plot milestone is claimable once the plot count reaches it", async () => {
    const { service } = setup({ plotCount: 8 });
    const res = await service.claim("p_1", "plot_milestone_8", now);
    expect(res.rewardXu).toBe(20);
  });

  it("4 bước tân thủ đầu cộng đủ 90 XP để cùng 1 lần gặt lúa mì (10 XP) chắc chắn lên Cấp 2 mở Cà Rốt", async () => {
    const { service, db } = setup({ level: 1 });
    let level = 1;
    let currentXp = 0n;
    db.player.findUnique = async () => ({ id: "p_1", level, currentXp, createdAt: now });
    db.player.findUniqueOrThrow = async () => ({ id: "p_1", level, currentXp, maxEnergy: 100, mood: 50, clean: 100 });
    db.player.update = async ({ data }: any) => {
      if (data.level != null) level = data.level;
      if (data.currentXp != null) currentXp = data.currentXp;
      return { id: "p_1", level, currentXp };
    };
    await service.track("p_1", "plant", 3, undefined, undefined, now);
    await service.track("p_1", "harvest", 1, undefined, undefined, now);
    await service.track("p_1", "sell", 1, undefined, undefined, now);
    // Giả lập 10 XP từ 1 ô Lúa Mì đã thu hoạch
    currentXp = 10n;
    let totalXp = 0;
    for (const code of ["tut_plant", "tut_care", "tut_harvest", "tut_sell"]) {
      const r = await service.claim("p_1", code, now);
      totalXp += r.rewardXp;
    }
    expect(totalXp).toBe(90);
    expect(level).toBe(2);
    expect(db.analyticsEvent.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ eventName: "tutorial_step", payload: { n: 4 } }),
    }));
    await vi.waitFor(() => expect(db.analyticsEvent.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ eventName: "level_up", payload: { level: 2, playtime: 0, clock: "missing" } }),
    })));
  });
});

describe("questConfig: ngày/tuần ghim 00:00, tân thủ/cốt truyện ăn ngay", () => {
  it("lấy daily từ bản đầu ngày, tutorial/story từ bản Published mới nhất", async () => {
    const base = DEFAULT_GAMEPLAY_CONFIG.quest;
    const live = { ...base, dailyQuestBaseXu: 999, tutorial: base.tutorial.slice(0, 1), story: base.story.slice(0, 2) };
    const config = {
      get: async () => ({ version: 2, data: live }),
      getAt: async () => ({ version: 1, data: base }),
    };
    const svc = new QuestService({} as never, config as never);
    const merged = await (svc as unknown as { questConfig(d: Date): Promise<typeof base> }).questConfig(now);
    expect(merged.dailyQuestBaseXu).toBe(base.dailyQuestBaseXu);
    expect(merged.tutorial).toHaveLength(1);
    expect(merged.story).toHaveLength(2);
  });
});
