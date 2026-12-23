import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import {
  countToday,
  getDatabaseClient,
  hasLiveCareerShift,
} from "@avoria/database";
import { BARISTA, JOBS_CONFIG } from "@avoria/game-config";
import { barista, startDiningPair } from "../src/jobs/barista";

it.skipIf(!process.env.RUN_DB_TESTS)(
  "serializes expired shift payout and restores a saved cup",
  async () => {
    const db = getDatabaseClient();
    const tag = "tea" + randomUUID().slice(0, 8);
    const { player } = await db.account.create({
      data: {
        email: tag + "@test.local",
        passwordHash: "x",
        player: {
          create: {
            username: tag,
            displayName: tag,
            wallet: { create: { gold: 0n } },
          },
        },
      },
      include: { player: true },
    });
    const playerId = player!.id,
      r = JOBS_CONFIG.career;
    await expect(
      barista(db, playerId, r, { action: "learn", request: randomUUID() }),
    ).rejects.toThrow("Chưa ứng tuyển");
    const apply = () =>
      barista(db, playerId, r, { action: "apply", request: randomUUID() });
    expect(await apply()).toMatchObject({
      applied: true,
      trained: false,
      hourly: 1196,
    });
    await expect(
      barista(db, playerId, r, { action: "start", request: randomUUID() }),
    ).rejects.toThrow();
    const lesson = await barista(db, playerId, r, {
      action: "learn",
      request: randomUUID(),
    });
    const deadline = lesson.shift!.deadline;
    expect(await hasLiveCareerShift(db, playerId, new Date(deadline - 1))).toBe(
      true,
    );
    expect(await hasLiveCareerShift(db, playerId, new Date(deadline))).toBe(
      false,
    );
    const expired = await barista(db, playerId, r, undefined, () => deadline);
    expect(expired.result).toMatchObject({
      practice: true,
      completed: 0,
      paid: 0,
      xp: 0,
    });
    expect(expired.points).toBe(0);
    expect(expired.shift).toBeUndefined();
    const retry = await barista(db, playerId, r, {
      action: "learn",
      request: randomUUID(),
    });
    const {
      id: trialId,
      deadline: trialDeadline,
      endsAt: trialEnd,
      ...trialCup
    } = retry.shift!;
    await db.careerShift.update({
      where: { id: trialId },
      data: { snapshot: { r, rank: 0, cup: { ...trialCup, mixed: true } } },
    });
    const card = await barista(db, playerId, r, {
      action: "serve",
      id: trialId,
      version: 0,
    });
    expect(card).toMatchObject({
      trained: true,
      points: 0,
      result: { paid: 0, xp: 0 },
    });
    expect((await apply()).trained).toBe(true);
    const applyRetail = await barista(db, playerId, r, {
      action: "apply",
      retail: true,
      request: randomUUID(),
    });
    expect(applyRetail).toMatchObject({
      trained: true,
      retail: { applied: true, trained: false, points: 0 },
    });
    const learn = await barista(db, playerId, r, {
      action: "learn",
      retail: true,
      request: randomUUID(),
    });
    const run = async (
      action: "stock" | "scan" | "bag" | "note",
      index: number,
      version: number,
    ) =>
      barista(db, playerId, r, { action, index, id: learn.shift!.id, version });
    const stock = await run("stock", 0, 0);
    expect((await run("stock", 0, 0)).shift).toEqual(stock.shift);
    const trial = learn.shift!.id;
    await barista(db, playerId, r, {
      id: trial,
      action: "counter",
      version: 1,
    });
    for (let i = 0; i < 3; i++) {
      await run("scan", i, i * 2 + 2);
      await run("bag", i, i * 2 + 3);
    }
    await run("note", 0, 8);
    const hired = await barista(db, playerId, r, {
      id: trial,
      action: "checkout",
      version: 9,
    });
    expect(hired).toMatchObject({
      trained: true,
      retail: { trained: true, points: 0 },
      result: { retail: true, paid: 0, xp: 0 },
    });
    const fixed = () => Date.UTC(2026, 11, 21, 6);
    const start = await barista(
      db,
      playerId,
      r,
      {
        action: "start",
        request: randomUUID(),
      },
      fixed,
    );
    const { id, endsAt } = start.shift!;
    expect(await hasLiveCareerShift(db, playerId, new Date(endsAt!))).toBe(
      false,
    );
    const resume = await barista(db, playerId, r, undefined, fixed);
    expect(resume.shift).toEqual(start.shift);
    const {
      id: _id,
      endsAt: _end,
      deadline: _deadline,
      ...cup
    } = resume.shift!;
    await db.careerShift.update({
      where: { id },
      data: { snapshot: { r, rank: 0, cup: { ...cup, completed: 5 } } },
    });
    const results = await Promise.all(
      [1, 2].map(() => barista(db, playerId, r, undefined, () => endsAt!)),
    );
    for (const { result } of results) {
      expect(result).toMatchObject({ paid: 260, xp: 70, completed: 5 });
    }
    await expect(
      barista(
        db,
        playerId,
        r,
        { action: "start", request: randomUUID() },
        () => endsAt! + 1,
      ),
    ).rejects.toThrow("Chưa thể nhận ca");
    expect(
      await db.ledgerTransaction.count({
        where: { playerId, idempotencyKey: "career:" + id },
      }),
    ).toBe(1);
    expect(
      (await db.wallet.findUniqueOrThrow({ where: { playerId } })).gold,
    ).toBe(260n);
    expect(
      (
        await db.careerProgress.findFirstOrThrow({
          where: { playerId, career: BARISTA },
        })
      ).points,
    ).toBe(5);
    const later = () => endsAt! + r.breakSeconds * 1000;
    const sale = await barista(
      db,
      playerId,
      r,
      { action: "start", retail: true, request: randomUUID() },
      later,
    );
    const { id: saleId, deadline: saleDeadline, ...register } = sale.shift!;
    await db.careerShift.update({
      where: { id: saleId },
      data: { snapshot: { r, rank: 0, cup: { ...register, completed: 5 } } },
    });
    const [first, second] = await Promise.all(
      [1, 2].map(() => barista(db, playerId, r, undefined, () => saleDeadline - 60000)),
    );
    for (const response of [first, second]) {
      expect(response).toMatchObject({
        points: 5,
        retail: { points: 5 },
        result: { retail: true, paid: 260, xp: 120 },
      });
    }
    expect(
      (await db.wallet.findUniqueOrThrow({ where: { playerId } })).gold,
    ).toBe(520n);
    // Trả công sớm không cho nhận ca kế tiếp sớm hơn.
    expect(first!.nextAt).toBe(saleDeadline + r.breakSeconds * 1000);
    await expect(
      barista(db, playerId, r, { action: "start", request: randomUUID() }, () => saleDeadline),
    ).rejects.toThrow("Chưa thể nhận ca");
    let now = saleDeadline + r.breakSeconds * 1000;
    const restaurant = (action: "apply" | "learn" | "start", chef = false) =>
      barista(
        db,
        playerId,
        r,
        {
          action,
          restaurant: true,
          ...(chef && { chef: true as const }),
          request: randomUUID(),
        },
        () => now,
      );
    await restaurant("apply");
    const lessonChef = await restaurant("learn", true);
    let current = lessonChef.shift!;
    const table = async (
      action:
        "order" | "cookOnions" | "plate" | "collect" | "deliverA" | "clear",
    ) => {
      const view = await barista(
        db,
        playerId,
        r,
        {
          action,
          id: current.id,
          version: current.version,
          index: 0,
        },
        () => now,
      );
      if (view.shift) current = view.shift;
      return view;
    };
    await table("order");
    now += r.kitchenPrepSeconds * 1000;
    await table("cookOnions");
    now += r.kitchenSeconds * 1000;
    expect(await table("plate")).toMatchObject({
      restaurant: { trained: true, points: 0 },
      result: { practice: true, paid: 0, xp: 0 },
    });
    for (const chef of [false, true]) {
      current = (await restaurant("start", chef)).shift!;
      expect(current.chef).toBe(chef);
      await table("order");
      if (chef) {
        now += r.kitchenPrepSeconds * 1000;
        await table("cookOnions");
      }
      now += r.kitchenSeconds * 1000;
      if (chef) await table("plate");
      else {
        await table("collect");
        await table("deliverA");
        await table("clear");
      }
      now = current.deadline;
      expect(
        await barista(db, playerId, r, undefined, () => now),
      ).toMatchObject({
        restaurant: { points: chef ? 2 : 1 },
        result: { restaurant: true, paid: 26, xp: 14 },
      });
      now += r.breakSeconds * 1000;
    }
    expect((await countToday(db, playerId, new Date(endsAt!))).shifts).toBe(0);
  },
  90000,
);

it.skipIf(!process.env.RUN_DB_TESTS)(
  "synchronizes two roles, rejects stale actions and preserves only earned pay after replacement",
  async () => {
    const db = getDatabaseClient(),
      r = JOBS_CONFIG.career;
    async function create() {
      const name = "duo" + randomUUID().slice(0, 8);
      const row = await db.account.create({
        data: {
          email: name + "@test.local",
          passwordHash: "x",
          player: {
            create: {
              username: name,
              displayName: name,
              wallet: { create: { gold: 0n } },
            },
          },
        },
        include: { player: true },
      });
      return row.player!.id;
    }
    const [a, b] = (await Promise.all([create(), create()])).sort() as [
      string,
      string,
    ];
    await db.careerProgress.createMany({
      data: [a, b].map((playerId) => ({
        playerId,
        career: "restaurant",
        trained: true,
      })),
    });
    await expect(startDiningPair(db, a, b, true, r)).rejects.toThrow();
    await db.friendship.create({
      data: { playerAId: a, playerBId: b, requestedBy: a, state: "ACCEPTED" },
    });
    const [chef, waiter] = await startDiningPair(db, a, b, true, r);
    const id = chef.shift!.id,
      deadline = chef.shift!.deadline;
    expect(waiter.shift!.deadline).toBe(deadline);
    const now = Date.now();
    const wrongRole = await barista(db, a, r, {
      id,
      action: "order",
      version: 0,
      index: 0,
    });
    expect(wrongRole.shift?.version).toBe(0);
    const order = {
      action: "order" as const,
      index: 0,
      version: 0,
      id: waiter.shift!.id,
    };
    await Promise.all([barista(db, b, r, order), barista(db, b, r, order)]);
    const first = await barista(db, a, r);
    expect(first.shift?.version).toBe(1);
    expect(first.shift?.dining?.[0].state).toBe("ordered");
    await barista(db, a, r, { ...order, id, version: 1 }, () => now);
    const prep = now + r.kitchenPrepSeconds * 1000;
    await barista(
      db,
      a,
      r,
      { ...order, id, version: 2, action: "cookOnions" },
      () => prep,
    );
    const end = prep + r.kitchenSeconds * 1000;
    await barista(
      db,
      a,
      r,
      { ...order, id, version: 3, action: "plate" },
      () => end,
    );
    expect((await barista(db, b, r)).shift?.dining?.[0].state).toBe("ready");
    const frozen = await barista(db, a, r, undefined, () => end, id);
    expect(frozen.shift).toMatchObject({ completed: 1, replaced: true });
    expect(
      (await barista(db, a, r, { action: "quit", id, version: 5 }, () => end))
        .shift?.quit,
    ).toBe(false);
    const solo = await barista(
      db,
      b,
      r,
      { ...order, action: "collect", version: 5 },
      () => end,
    );
    expect(solo.shift?.dining?.[0].state).toBe("tray");
    expect(solo.shift?.completed).toBe(0);
    expect(
      (await barista(db, a, r, undefined, () => deadline)).result?.paid,
    ).toBeGreaterThan(0);
    expect(
      (await barista(db, b, r, undefined, () => deadline)).result?.paid,
    ).toBe(0);
  },
  30000,
);

it.skipIf(!process.env.RUN_DB_TESTS)(
  "pays a pair as soon as both finish and keeps the next opening time",
  async () => {
    const db = getDatabaseClient(),
      r = { ...JOBS_CONFIG.career, cups: 1 };
    const [a, b] = (
      await Promise.all(
        [0, 1].map(async () => {
          const name = "duo" + randomUUID().slice(0, 8);
          const row = await db.account.create({
            data: {
              email: name + "@test.local",
              passwordHash: "x",
              player: {
                create: {
                  username: name,
                  displayName: name,
                  wallet: { create: { gold: 0n } },
                  careerProgress: { create: { career: "restaurant", trained: true } },
                },
              },
            },
            include: { player: true },
          });
          return row.player!.id;
        }),
      )
    ).sort() as [string, string];
    await db.friendship.create({
      data: { playerAId: a, playerBId: b, requestedBy: a, state: "ACCEPTED" },
    });
    const [chef, waiter] = await startDiningPair(db, a, b, true, r);
    const cook = { index: 0, id: chef.shift!.id },
      serve = { index: 0, id: waiter.shift!.id };
    const now = Date.now(),
      prep = now + r.kitchenPrepSeconds * 1000,
      end = prep + r.kitchenSeconds * 1000;
    const noOnions = chef.shift!.dining![0].noOnions;
    await barista(db, b, r, { ...serve, action: "order", version: 0 }, () => now);
    await barista(db, a, r, { ...cook, action: "order", version: 1 }, () => now);
    await barista(db, a, r, { ...cook, action: noOnions ? "cookPlain" : "cookOnions", version: 2 }, () => prep);
    const waiting = await barista(db, a, r, { ...cook, action: "plate", version: 3 }, () => end);
    // Bếp xong trước vẫn chờ phục vụ giao tới bàn.
    expect(waiting.shift).toMatchObject({ completed: 1 });
    await barista(db, b, r, { ...serve, action: "collect", version: 4 }, () => end);
    await barista(db, b, r, { ...serve, action: "deliverA", version: 5 }, () => end);
    const served = await barista(db, b, r, { ...serve, action: "clear", version: 6 }, () => end);
    const cooked = await barista(db, a, r, undefined, () => end);
    for (const view of [served, cooked]) {
      expect(view.shift).toBeFalsy();
      expect(view.result?.paid).toBeGreaterThan(0);
      expect(view.nextAt).toBe(chef.shift!.deadline + r.breakSeconds * 1000);
    }
    // Gọi lại sau khi chốt không được trả công lần hai.
    await Promise.all([a, b].map((id) => barista(db, id, r, undefined, () => end)));
    const wallets = await db.wallet.findMany({ where: { playerId: { in: [a, b] } } });
    expect(wallets.map((w) => Number(w.gold)).sort()).toEqual([served.result!.paid, cooked.result!.paid].sort());
  },
  30000,
);
