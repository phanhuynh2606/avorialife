import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import {
  countToday,
  getDatabaseClient,
  hasLiveCareerShift,
} from "@avoria/database";
import { JOBS_CONFIG } from "@avoria/game-config";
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
    const start = await barista(db, playerId, r, {
      action: "start",
      request: randomUUID(),
    });
    const { id, endsAt } = start.shift!;
    expect(await hasLiveCareerShift(db, playerId, new Date(endsAt!))).toBe(
      false,
    );
    const resume = await barista(db, playerId, r);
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
      (await db.careerProgress.findFirstOrThrow({ where: { playerId } }))
        .points,
    ).toBe(5);
    expect((await countToday(db, playerId, new Date(endsAt!))).shifts).toBe(0);
  },
  30000,
);
