import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { countToday, getDatabaseClient } from "@avoria/database";
import { BARISTA, JOBS_CONFIG } from "@avoria/game-config";
import { barista } from "../src/jobs/barista";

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
            careerProgress: { create: { career: BARISTA } },
          },
        },
      },
      include: { player: true },
    });
    const playerId = player!.id,
      r = JOBS_CONFIG.career;
    const start = await barista(db, playerId, r, {
      action: "start",
      request: randomUUID(),
    });
    const { id, endsAt } = start.shift!;
    const resume = await barista(db, playerId, r);
    expect(resume.shift).toEqual(start.shift);
    const { id: _id, endsAt: _end, ...cup } = resume.shift!;
    await db.careerShift.update({
      where: { id },
      data: { snapshot: { r, rank: 0, cup: { ...cup, completed: 5 } } },
    });
    const results = await Promise.all(
      [1, 2].map(() => barista(db, playerId, r, undefined, () => endsAt!)),
    );
    for (const { result } of results) {
      expect(result).toMatchObject({ paid: 265, xp: 70, completed: 5 });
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
    ).toBe(265n);
    expect(
      (await db.careerProgress.findFirstOrThrow({ where: { playerId } }))
        .points,
    ).toBe(5);
    expect((await countToday(db, playerId, new Date(endsAt!))).shifts).toBe(0);
  },
  30000,
);
