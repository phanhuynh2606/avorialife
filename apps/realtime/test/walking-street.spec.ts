import { expect, it, vi } from "vitest";
import {
  MINIGAME_CONFIG as cfg,
  RING_STALL,
  WALKING_STOPS,
  fromHanoiWorld,
  DAY_MS,
} from "@avoria/game-config";
import { QuickIntentSchema, type QuickView } from "@avoria/contracts";
import type { PrismaClient } from "@avoria/database";
import { QuickGames } from "../src/minigame/quick";
import { createPrismaMinigameWallet } from "../src/minigame/wallet-store";
import type { HubPlayer } from "../src/minigame/table";

const { ledger, earned } = vi.hoisted(() => ({
  ledger: vi.fn(),
  earned: vi.fn(async () => 0),
}));
vi.mock("@avoria/database", () => ({
  applyLedger: ledger,
  earnedTicketsToday: earned,
}));
function setup() {
  let now = DAY_MS;
  let row = { lakeDay: null as Date | null, lakeStops: [] as string[] };
  const db = {
    $transaction: (fn: (tx: unknown) => unknown) => fn(db),
    $queryRaw: vi.fn(),
    player: {
      findUniqueOrThrow: async () => structuredClone(row),
      update: async ({ data }: { data: typeof row }) => {
        row = data;
      },
    },
  };
  const wallet = createPrismaMinigameWallet(db as unknown as PrismaClient);
  const award = vi.fn(async () => 2);
  wallet.awardQuick = award;
  const player: HubPlayer = {
    playerId: "p",
    name: "An",
    ip: "test",
    pos: RING_STALL.at,
  };
  const games = new QuickGames(
    {
      wallet,
      now: () => now,
      config: { get: async () => cfg },
      emit: () => {},
      rng: Math.random,
      setTimer: () => () => {},
    },
    () => false,
  );
  return {
    player,
    games,
    award,
    at: (ms: number) => (now = DAY_MS + ms),
    check: () => games.command(player, { action: "checkin" }),
  };
}

it("requires world presence, stores four distinct daily stops and pays once under the shared cap", async () => {
  const { player, check, at } = setup();
  expect(WALKING_STOPS).toHaveLength(4);
  player.pos = fromHanoiWorld(RING_STALL.at);
  await expect(check()).rejects.toMatchObject({ code: "NOT_IN_RANGE" });
  const shore = WALKING_STOPS.find((p) => p.code === RING_STALL.code)!.at;
  player.pos = { ...shore, x: shore.x + 15.1 };
  await expect(check()).rejects.toThrow();
  for (const [i, stop] of WALKING_STOPS.entries()) {
    for (const other of WALKING_STOPS.slice(i + 1))
      expect(
        Math.hypot(stop.at.x - other.at.x, stop.at.y - other.at.y),
      ).toBeGreaterThanOrEqual(60);
    player.pos = stop.at;
    expect(await check()).toMatchObject({ tickets: i === 3 ? 10 : 0 });
    if (i < 3) expect(ledger).not.toHaveBeenCalled();
  }
  expect(await check()).toMatchObject({ tickets: 0 });
  expect(ledger).toHaveBeenCalledTimes(1);
  at(DAY_MS);
  earned.mockResolvedValueOnce(cfg.economy.ticket.dailyCap - 2);
  for (const [i, stop] of WALKING_STOPS.entries()) {
    player.pos = stop.at;
    expect(await check()).toMatchObject({ tickets: i === 3 ? 2 : 0 });
  }
  expect(ledger).toHaveBeenCalledTimes(2);
  expect(ledger.mock.calls[0]![5]).not.toEqual(ledger.mock.calls[1]![5]);
});

it("scores server targets, rejects replay, closes at eight and delegates to the shared award", async () => {
  const { player, games, at, award } = setup();
  const start = () =>
    games.command(player, {
      action: "start",
      game: "ring",
    }) as Promise<QuickView>;
  player.pos = WALKING_STOPS.find((p) => p.code !== RING_STALL.code)!.at;
  await expect(start()).rejects.toThrow();
  player.pos = RING_STALL.at;
  let v = await start();
  expect(v.duration).toBe(30000);
  expect(v.max).toBe(8);
  const { roundId } = v;
  for (let attempt = 0; attempt < 8; attempt++) {
    const { target, width, sweepMs } = v.ring!;
    at(2 * attempt * sweepMs + ((target + width / 2) * sweepMs) / 100 + 120);
    const live = () =>
      games.command(player, {
        action: "throw",
        roundId,
        attempt,
      }) as Promise<QuickView>;
    v = await live();
    expect(v.score).toBe(attempt + 1);
    await expect(live()).rejects.toThrow();
  }
  await games.command(player, { action: "read", roundId });
  expect(award).toHaveBeenCalledWith("p", roundId, 8, 8, cfg, expect.any(Date));
  const next = await start();
  at(60000);
  await expect(
    games.command(player, {
      action: "throw",
      roundId: next.roundId,
      attempt: 0,
    }),
  ).rejects.toMatchObject({ code: "TIME" });
});

it("counts a miss and rejects client-supplied throw timing", async () => {
  const { player, games, at } = setup();
  const { roundId, ring } = (await games.command(player, {
    action: "start",
    game: "ring",
  })) as QuickView;
  at(ring!.target > 40 ? 200 : ring!.sweepMs);
  const intent = { action: "throw", attempt: 0, roundId } as const;
  expect(await games.command(player, intent)).toMatchObject({
    hit: "Miss",
    score: 0,
    ring: { attempt: 1 },
  });
  expect(QuickIntentSchema.safeParse({ ...intent, elapsed: 0 }).success).toBe(
    false,
  );
});
