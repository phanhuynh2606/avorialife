import { it, expect, vi } from "vitest";
import {
  QuickIntentSchema,
  type QuickIntent,
  type QuickView,
} from "@avoria/contracts";
import { MINIGAME_CONFIG as cfg, MOLE_GAME_POI } from "@avoria/game-config";
import { ARCADE_QUIZ } from "@avoria/game-config/arcade-quiz";
import { QuickGames } from "../src/minigame/quick";
import { quickTickets } from "../src/minigame/wallet-store";

function setup() {
  let now = 0;
  const finished = vi.fn();
  const player = {
    playerId: "a",
    name: "An",
    ip: "a",
    pos: null,
    interior: { code: MOLE_GAME_POI, room: 1 },
  };
  const games = new QuickGames(
    {
      now: () => now,
      config: { get: async () => cfg },
      emit: () => {},
      freeMatchFinished: finished,
      rng: Math.random,
      setTimer: () => () => {},
    },
    () => false,
  );
  return {
    at: (t: number) => (now = t),
    send: (intent: QuickIntent) =>
      games.command(player, intent) as Promise<QuickView>,
    player,
    finished,
  };
}
it("keeps answers private and binds one answer to each live question", async () => {
  expect(new Set(ARCADE_QUIZ.map(([q]) => q)).size).toBeGreaterThanOrEqual(60);
  for (const [, ...choices] of ARCADE_QUIZ)
    expect(new Set(choices).size).toBe(4);
  const { at, send, finished } = setup();
  const { question, roundId, duration } = await send({
    action: "start",
    game: "quiz",
  });
  expect(question).not.toHaveProperty("correct");
  const correct = ARCADE_QUIZ.find(([text]) => text === question!.text)![1];
  const answer = {
    action: "answer",
    roundId,
    token: question!.token,
    choice: question!.choices.indexOf(correct),
  } as const;
  await expect(send({ ...answer, token: roundId })).rejects.toMatchObject({
    code: "STALE",
  });
  expect((await send(answer)).score).toBe(1);
  await expect(send(answer)).rejects.toThrow();
  at(question!.until);
  await expect(send(answer)).rejects.toThrow();
  at(duration);
  await expect(send(answer)).rejects.toThrow();
  expect((await send({ action: "read", roundId })).score).toBe(1);
  await expect(send({ action: "read", roundId })).rejects.toThrow();
  expect(finished).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ tableId: roundId, game: "quiz", forfeited: false }),
    new Date(duration),
  );
});
it("đóng ván miễn phí bỏ dở đúng một lần", async () => {
  const { at, send, finished } = setup();
  const { roundId } = await send({ action: "start", game: "rhythm" });
  at(100);
  await send({ action: "cancel", roundId });
  await expect(send({ action: "cancel", roundId })).rejects.toThrow();
  expect(finished).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ tableId: roundId, game: "rhythm", forfeited: true }),
    new Date(100),
  );
});
it("scores one server-timed hit per note with bounded latency", async () => {
  const { at, send } = setup();
  const { roundId, notes } = await send({ action: "start", game: "rhythm" });
  async function tap(i: number, offset: number) {
    const n = notes![i]!;
    at(n.at + offset);
    return send({ action: "tap", roundId, lane: n.lane });
  }
  expect((await tap(0, -200)).hit).toBe("Miss");
  expect((await tap(0, 120)).hit).toBe("Perfect");
  expect((await tap(0, 121)).hit).toBe("Miss");
  expect(await tap(1, 250)).toMatchObject({ score: 3, hit: "Good" });
  expect((await tap(2, 271)).hit).toBe("Miss");
  at(cfg.quick.rhythmMs);
  expect((await send({ action: "read", roundId })).breakdown).toEqual({
    perfect: 1,
    good: 1,
    miss: notes!.length - 2,
  });
  expect(
    QuickIntentSchema.safeParse({ action: "tap", roundId, lane: 1, time: 12 })
      .success,
  ).toBe(false);
});
it("rejects remote, parallel and excessive commands", async () => {
  const { send, player } = setup();
  player.interior.code = "other";
  await expect(send({ action: "start", game: "quiz" })).rejects.toThrow();
  player.interior.code = MOLE_GAME_POI;
  const { roundId } = await send({ action: "start", game: "quiz" });
  await expect(send({ action: "start", game: "rhythm" })).rejects.toMatchObject(
    { code: "BUSY" },
  );
  for (let i = 0; i < 7; i++) await send({ action: "read", roundId });
  await expect(send({ action: "read", roundId })).rejects.toMatchObject({
    code: "RATE_LIMITED",
  });
});
it("applies shared tickets and paid round limits", () => {
  expect(quickTickets(cfg, 4, 8, 0, 0)).toBe(2);
  expect(quickTickets(cfg, 8, 8, 4, 29)).toBe(1);
  expect(quickTickets(cfg, 8, 8, 5, 0)).toBe(0);
  expect(quickTickets(cfg, 8, 8, 0, 30)).toBe(0);
});
