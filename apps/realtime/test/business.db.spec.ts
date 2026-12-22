import { randomUUID, randomInt } from "node:crypto";
import { expect, it } from "vitest";
import { getDatabaseClient } from "@avoria/database";
import {
  CareerRules,
  DAY_MS,
  getGameWeekWindow,
  JOBS_CONFIG,
  RESTAURANT,
  shopDeposit,
  shopIncome,
} from "@avoria/game-config";
import { businessBoard } from "../src/jobs/business";
import { barista } from "../src/jobs/barista";

it.skipIf(!process.env.RUN_DB_TESTS)(
  "rents once, funds a real worker and self-service, releases escrow and prioritizes renewal",
  async () => {
    const db = getDatabaseClient();
    const r = CareerRules.parse({
      ...JOBS_CONFIG.career,
      business: { ...JOBS_CONFIG.career.business, minShops: 1, maxShops: 1 },
    });
    const b = r.business,
      tier = r.careerRanks[b.ownerRank - 1]!;
    // Keep synthetic leases away from the current register, including on repeated runs.
    let now =
      +getGameWeekWindow(
        new Date(Date.UTC(randomInt(2200, 8000), 0, randomInt(1, 365))),
      ).start + DAY_MS;
    const clock = () => now;
    const create = async (level: number, points: number) => {
      const name = "biz" + randomUUID().slice(0, 9);
      const p = await db.player.create({
        data: {
          username: name,
          displayName: name,
          account: {
            create: { email: name + "@test.local", passwordHash: "x" },
          },
          level,
          wallet: { create: { gold: 100000n } },
          careerProgress: {
            create: { career: RESTAURANT, points, trained: true },
          },
        },
      });
      return p.id;
    };
    const [owner, worker, other] = await Promise.all([
      create(tier.level, tier.points),
      create(1, 0),
      create(tier.level, tier.points),
    ]);
    const gold = async (playerId: string) =>
      (await db.wallet.findUniqueOrThrow({ where: { playerId } })).gold;
    const list = () =>
      businessBoard(db, owner, r, { op: "list" }, new Date(now));
    const first = await list();
    const rent = (id: string) =>
      businessBoard(
        db,
        id,
        r,
        { op: "rent", career: RESTAURANT, week: first.week, rent: b.shopRent },
        new Date(now),
      );
    await expect(rent(worker)).rejects.toThrow();
    const [board] = await Promise.all([rent(owner), rent(owner)]);
    expect(await gold(owner)).toBe(100000n - BigInt(b.shopRent));
    expect((await rent(other)).queue).toBe(1);
    const shop = { leaseId: board.shops[0]!.id, slot: 1 };
    const maximum = Math.max(
      ...r.careerRanks.map((t) => shopDeposit(r, t.pay)),
    );
    expect(board.shops[0]?.deposit).toBe(maximum);
    expect(board.shops[0]?.accounts?.selfDeposit).toBe(
      shopDeposit(r, tier.pay),
    );
    const visitor = await businessBoard(
      db,
      worker,
      r,
      { op: "list" },
      new Date(now),
    );
    expect(visitor.shops[0]?.deposit).toBe(maximum);
    expect(visitor.shops[0]?.accounts).toBeUndefined();
    const manage = {
      op: "manage" as const,
      ...shop,
      version: 0,
      openHour: 0,
      closeHour: 24,
      hiring: true,
      stock: r.cups * 3,
    };
    await expect(
      businessBoard(db, worker, r, manage, new Date(now)),
    ).rejects.toThrow();
    await businessBoard(db, owner, r, manage, new Date(now));
    const start = (id: string) =>
      barista(
        db,
        id,
        r,
        {
          action: "start",
          restaurant: true,
          chef: true,
          shop,
          request: randomUUID(),
        },
        clock,
      );
    // A different card cannot bypass the counter's opening hours or its deposit.
    const expensive = CareerRules.parse({
      ...r,
      careerRanks: r.careerRanks.map((rank, i) => ({
        ...rank,
        pay: 90000 + i,
      })),
    });
    await expect(
      barista(
        db,
        worker,
        expensive,
        { action: "start", restaurant: true, shop, request: randomUUID() },
        clock,
      ),
    ).rejects.toThrow("không đủ");
    expect(await gold(owner)).toBe(100000n - BigInt(b.shopRent));
    await businessBoard(
      db,
      owner,
      r,
      { ...manage, version: 1, openHour: 8, closeHour: 18 },
      new Date(now),
    );
    await expect(start(worker)).rejects.toThrow();
    now += 9 * 3600000;
    const work = async (id: string) => {
      const c = (await start(id)).shift!;
      expect(c.slot).toBe(1);
      const held = shopDeposit(
        r,
        id === owner ? tier.pay : r.careerRanks[0]!.pay,
      );
      expect((await list()).shops[0]).toMatchObject({
        deposit: held,
        accounts: { held },
      });
      const action = (
        action: "order" | "cookOnions" | "plate",
        version: number,
      ) => barista(db, id, r, { id: c.id, action, version, index: 0 }, clock);
      await action("order", 0);
      now += r.kitchenPrepSeconds * 1000;
      await action("cookOnions", 1);
      now += r.kitchenSeconds * 1000;
      await action("plate", 2);
      await expect(start(other)).rejects.toThrow();
      now = c.deadline;
      const settle = () => barista(db, id, r, undefined, clock);
      const [a, d] = await Promise.all([settle(), settle()]);
      expect(a.result?.paid).toBe(d.result?.paid);
      now += r.breakSeconds * 1000;
      return a.result!;
    };
    const sale = await work(worker);
    const wage = r.careerRanks[0]!.pay;
    const bill = shopIncome(r, wage, wage);
    expect(sale.paid).toBe(bill.salary);
    expect(await gold(worker)).toBe(100000n + BigInt(bill.salary));
    expect(await gold(owner)).toBe(100000n + BigInt(bill.profit - b.shopRent));
    const own = await work(owner);
    expect(own.paid).toBe(tier.pay);
    const cash = await gold(owner);
    const totals = (await list()).shops[0]!.accounts!;
    expect(cash).toBe(
      100000n +
        BigInt(
          totals.gross -
            totals.tax -
            totals.supplies -
            bill.salary -
            b.shopRent,
        ),
    );
    const abandoned = (await start(worker)).shift!;
    expect(await gold(owner)).toBe(cash - BigInt(shopDeposit(r, wage)));
    await barista(
      db,
      worker,
      r,
      { action: "quit", id: abandoned.id, version: 0 },
      clock,
    );
    expect(await gold(owner)).toBe(cash);
    const lease = (await list()).shops[0]!;
    await businessBoard(
      db,
      owner,
      r,
      { op: "renew", ...shop, version: lease.version, renew: true },
      new Date(now),
    );
    await db.shopLease.update({
      where: { id: shop.leaseId },
      data: { workedSeconds: first.requiredSeconds },
    });
    now = first.end;
    expect((await list()).shops[0]?.mine).toBe(true);
    expect(await gold(owner)).toBe(cash - BigInt(b.shopRent));

    // The waitlisted player has no ledger entries, so financial retention does not apply.
    const { accountId } = await db.player.findUniqueOrThrow({
      where: { id: other },
    });
    await db.account.delete({ where: { id: accountId } });
    expect(await db.shopLease.count({ where: { ownerId: other } })).toBe(0);
    expect(
      await db.shopWeek.count({ where: { week: new Date(first.week) } }),
    ).toBe(1);
  },
  120000,
);
