import { MINIGAME_CONFIG } from "@avoria/game-config";
import { describe, expect, it } from "vitest";
import { caroGame } from "../../src/minigame/games/caro";
import { playToEnd, seededRng } from "../../src/minigame/testing";
import type { BotLevel } from "../../src/minigame/types";

const rng = seededRng(1);
const defaults = MINIGAME_CONFIG.games.caro.opts;
type CaroState = ReturnType<typeof caroGame.create>;

function setup(block = true): CaroState {
  return caroGame.create(2, caroGame.parseOpts({ block }), rng);
}

function place(state: CaroState, seat: number, row: number, col: number) {
  return caroGame.apply(state, seat, { type: "place", row, col }, rng);
}

function play(state: CaroState, moves: readonly (readonly [number, number])[]) {
  for (const [row, col] of moves) {
    const next = place(state, state.turn, row, col);
    if (!next.ok) throw new Error(next.reason);
    state = next.state;
  }
  return state;
}

describe("Cờ Caro", () => {
  it("dùng mặc định từ config và từ chối tùy chọn ngoài giới hạn", () => {
    expect(caroGame.parseOpts({})).toEqual({
      size: defaults.size,
      block: true,
    });
    expect(() => caroGame.parseOpts({ size: 100 })).toThrow();
    expect(() => caroGame.parseOpts({ size: 15.5 })).toThrow();
    expect(() => caroGame.parseOpts({ block: "false" })).toThrow();
  });

  it.each([
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ] as const)("thắng với đúng năm quân theo hướng (%i, %i)", (dr, dc) => {
    const moves: [number, number][] = [];
    for (let i = 0; i < 5; i++) {
      moves.push([3 + i * dr, 7 + i * dc]);
      if (i < 4) moves.push([0, i]);
    }
    const ended = play(setup(), moves);
    expect(caroGame.result(ended)).toEqual({ winners: [0], draw: false });
    expect(caroGame.actors(ended)).toEqual([]);
    expect(place(ended, 1, 0, 5)).toMatchObject({ ok: false });
  });

  it.each([true, false])(
    "xử lý năm quân bị chặn hai đầu với block=%s",
    (block) => {
      const state = play(setup(block), [
        [3, 3],
        [3, 2],
        [3, 4],
        [3, 8],
        [3, 5],
        [0, 0],
        [3, 6],
        [0, 1],
        [3, 7],
      ]);
      expect(caroGame.result(state)).toEqual(
        block ? null : { winners: [0], draw: false },
      );
    },
  );

  it("tính biên bàn là một đầu bị chặn", () => {
    const state = play(setup(), [
      [3, 0],
      [3, 5],
      [3, 1],
      [0, 0],
      [3, 2],
      [0, 1],
      [3, 3],
      [0, 2],
      [3, 4],
    ]);
    expect(caroGame.result(state)).toBeNull();
  });

  it.each([true, false])(
    "không tính sáu quân nối liền với block=%s",
    (block) => {
      const state = play(setup(block), [
        [3, 1],
        [0, 0],
        [3, 2],
        [0, 1],
        [3, 3],
        [0, 2],
        [3, 5],
        [0, 3],
        [3, 6],
        [0, 5],
        [3, 4],
      ]);
      expect(caroGame.result(state)).toBeNull();
    },
  );

  it("hòa khi bàn đầy và không có hàng thắng", () => {
    const size = 13;
    const moves: [number, number][][] = [[], []];
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        moves[(row + Math.floor(col / 2)) % 2]!.push([row, col]);
      }
    }
    const [first, second] = moves;
    const state = caroGame.create(2, caroGame.parseOpts({ size }), rng);
    const ended = play(
      state,
      first!.flatMap((move, i) => (second![i] ? [move, second![i]!] : [move])),
    );
    expect(caroGame.result(ended)).toEqual({ winners: [], draw: true });
    expect(caroGame.actors(ended)).toEqual([]);
  });

  it("từ chối sai lượt, ô ngoài bàn, tọa độ lẻ, dữ liệu sai và ô đã có quân", () => {
    const state = play(setup(), [[0, 0]]);
    expect(place(state, 0, 0, 1)).toMatchObject({ ok: false });
    expect(place(state, 1, 0, 0)).toMatchObject({ ok: false });
    expect(place(state, 1, state.size, 0)).toMatchObject({ ok: false });
    expect(place(state, 1, 0, -1)).toMatchObject({ ok: false });
    expect(place(state, 1, 0, 1.5)).toMatchObject({ ok: false });
    expect(
      caroGame.apply(state, 1, { type: "place", row: "0", col: 1 }, rng),
    ).toMatchObject({ ok: false });
  });

  it("không mutate state cũ và dùng cùng view công khai cho mọi ghế", () => {
    const state = setup();
    Object.freeze(state.board);
    Object.freeze(state);
    const next = play(state, [[0, 0]]);
    expect(state.board[0]).toBeNull();
    expect(next.board[0]).toBe(0);
    expect(caroGame.view(next, null)).toEqual(caroGame.view(next, 1));
  });

  it("xử thắng ghế còn lại khi bỏ cuộc và giữ kết quả đã chốt", () => {
    const state = setup();
    expect(caroGame.forfeit(state, 2)).toBe(state);
    const ended = caroGame.forfeit(state, 0);
    expect(caroGame.result(ended)).toEqual({ winners: [1], draw: false });
    expect(caroGame.forfeit(ended, 1)).toBe(ended);
  });

  it("bot ưu tiên nước thắng ngay và chặn nước thắng của đối thủ", () => {
    const state = play(setup(), [
      [3, 1],
      [3, 0],
      [3, 2],
      [0, 0],
      [3, 3],
      [0, 1],
      [3, 4],
    ]);
    const move = { type: "place", row: 3, col: 5 };
    expect(caroGame.bot(caroGame.view(state, 1), 1, 2, rng)).toEqual(move);
    const finalTurn = play(state, [[0, 2]]);
    expect(caroGame.bot(caroGame.view(finalTurn, 0), 0, 3, rng)).toEqual(move);
  });

  it("kết thúc 50 ván seed 1–50 với đủ ba mức bot", () => {
    const levels: BotLevel[] = [1, 2, 3];
    for (let seed = 1; seed <= 50; seed++) {
      const game: typeof caroGame = {
        ...caroGame,
        bot: (view, seat, _level, random) =>
          caroGame.bot(
            view,
            seat,
            levels[(seed + seat) % levels.length]!,
            random,
          ),
      };
      const { result, steps } = playToEnd(
        game,
        2,
        defaults,
        seededRng(seed),
        Number(defaults.size) ** 2,
      );
      expect(steps).toBeGreaterThan(0);
      expect(result.winners.length).toBe(result.draw ? 0 : 1);
    }
  }, 30_000);
});
