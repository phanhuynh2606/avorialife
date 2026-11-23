import { MINIGAME_CONFIG } from "@avoria/game-config";
import { describe, expect, it } from "vitest";

import { cothuGame } from "../../src/minigame/games/cothu";
import { playToEnd, seededRng } from "../../src/minigame/testing";
import type { BotLevel } from "../../src/minigame/types";

const rng = seededRng(1);
const rawOpts = MINIGAME_CONFIG.games.cothu.opts;
const opts = cothuGame.parseOpts(rawOpts);
const square = (row: number, column: number) => row * 7 + column;
const piece = (row: number, column: number, rank: number) => [square(row, column), rank] as const;
const move = (from: number, to: number) => ({ type: "move", from, to });

function positionWithOpts(gameOpts: typeof opts, ...pieces: ReturnType<typeof piece>[]) {
  const state = cothuGame.create(2, gameOpts, rng);
  const board = state.board.map(() => 0);
  for (const [index, rank] of pieces) board[index] = rank;
  return { ...state, board, seen: new Map([[`0:${board.join(",")}`, 1]]) };
}

function position(...pieces: ReturnType<typeof piece>[]) {
  return positionWithOpts(opts, ...pieces);
}

function apply(state: ReturnType<typeof position>, action: ReturnType<typeof move>) {
  const next = cothuGame.apply(state, state.turn, action, rng);
  if (!next.ok) throw new Error(next.reason);
  return next.state;
}

describe("Cờ Thú", () => {
  it("xếp đủ tám bậc mỗi bên và ghế 0 đi trước", () => {
    const state = cothuGame.create(2, opts, rng);
    expect(state.board.filter(Boolean).sort((left, right) => left - right)).toEqual([
      -8, -7, -6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6, 7, 8,
    ]);
    expect(cothuGame.actors(state)).toEqual([0]);
  });

  it.each([
    [8, -7, true],
    [6, -7, false],
    [4, -4, true],
    [1, -8, true],
    [8, -1, false],
  ])("áp luật bậc và ngoại lệ Chuột–Voi với %i gặp %i", (attacker, defender, ok) => {
    const state = position(piece(2, 0, attacker), piece(2, 1, defender));
    expect(cothuGame.apply(state, 0, move(square(2, 0), square(2, 1)), rng).ok).toBe(ok);
  });

  it("chỉ Chuột lội sông và chỉ ăn quân trên cùng loại địa hình", () => {
    const intoWater = move(square(2, 1), square(3, 1));
    expect(cothuGame.apply(position(piece(2, 1, 1), piece(0, 0, -8)), 0, intoWater, rng).ok).toBe(true);
    expect(cothuGame.apply(position(piece(2, 1, 8), piece(0, 0, -8)), 0, intoWater, rng).ok).toBe(false);
    expect(cothuGame.apply(position(piece(2, 1, 1), piece(3, 1, -1)), 0, intoWater, rng).ok).toBe(false);
    const ratInWater = position(piece(3, 1, 1), piece(2, 1, -8), piece(4, 1, -1));
    expect(cothuGame.apply(ratInWater, 0, move(square(3, 1), square(2, 1)), rng).ok).toBe(false);
    expect(cothuGame.apply(ratInWater, 0, move(square(3, 1), square(4, 1)), rng).ok).toBe(true);
  });

  it.each([6, 7])("cho bậc %i nhảy ngang và dọc, Chuột của cả hai bên đều cản", (rank) => {
    const horizontal = move(square(3, 0), square(3, 3));
    const vertical = move(square(2, 1), square(6, 1));
    const other = piece(0, 0, -8);
    expect(cothuGame.apply(position(piece(3, 0, rank), other), 0, horizontal, rng).ok).toBe(true);
    expect(cothuGame.apply(position(piece(2, 1, rank), other), 0, vertical, rng).ok).toBe(true);
    for (const rat of [1, -1]) {
      expect(cothuGame.apply(position(piece(3, 0, rank), piece(3, 2, rat), other), 0, horizontal, rng).ok).toBe(false);
    }
    expect(cothuGame.apply(position(piece(3, 0, rank), piece(3, 3, rank - 1), other), 0, horizontal, rng).ok).toBe(false);
    expect(cothuGame.apply(position(piece(3, 0, rank), piece(3, 3, -8)), 0, horizontal, rng).ok).toBe(false);
  });

  it("hạ bậc quân chỉ khi quân đứng trong bẫy của đối phương", () => {
    const intoOwnTrap = move(square(6, 3), square(7, 3));
    expect(cothuGame.apply(position(piece(6, 3, 2), piece(7, 3, -8)), 0, intoOwnTrap, rng).ok).toBe(true);
    expect(cothuGame.apply(position(piece(6, 3, 8), piece(7, 3, -1)), 0, intoOwnTrap, rng).ok).toBe(true);
    expect(cothuGame.apply(position(piece(6, 3, 8), piece(7, 3, 1)), 0, intoOwnTrap, rng).ok).toBe(false);
    expect(cothuGame.apply(position(piece(1, 3, 8), piece(2, 3, -2)), 0, move(square(1, 3), square(2, 3)), rng).ok).toBe(false);
    expect(cothuGame.apply(position(piece(2, 3, 2), piece(1, 3, -8)), 0, move(square(2, 3), square(1, 3)), rng).ok).toBe(false);
  });

  it("cấm vào hang mình, vào hang địch thắng ngay", () => {
    const state = position(piece(7, 3, 3), piece(1, 3, 2), piece(0, 0, -7));
    expect(cothuGame.apply(state, 0, move(square(7, 3), square(8, 3)), rng).ok).toBe(false);
    const next = apply(state, move(square(1, 3), square(0, 3)));
    expect(cothuGame.result(next)).toEqual({ winners: [0], draw: false });
    expect(cothuGame.actors(next)).toEqual([]);
    expect(cothuGame.apply(next, 1, move(square(0, 0), square(1, 0)), rng).ok).toBe(false);
  });

  it("thắng khi đối phương hết quân hoặc bỏ cuộc", () => {
    const state = position(piece(2, 0, 2), piece(2, 1, -1));
    expect(cothuGame.result(apply(state, move(square(2, 0), square(2, 1))))?.winners).toEqual([0]);
    expect(cothuGame.result(cothuGame.forfeit(state, 0))?.winners).toEqual([1]);
    expect(cothuGame.forfeit(state, 2)).toBe(state);
  });

  it("thắng khi quân cuối của đối phương còn trên bàn nhưng bị khóa nước", () => {
    const state = position(piece(0, 0, -2), piece(0, 1, 8), piece(2, 0, 8));
    expect(cothuGame.result(apply(state, move(square(2, 0), square(1, 0))))?.winners).toEqual([0]);
  });

  it("từ chối action sai dạng, vượt biên và sai lượt trước khi đổi state", () => {
    const state = position(piece(2, 0, 2), piece(2, 1, -1));
    const from = square(2, 0);
    for (const action of [null, [], { from, to: 0 }, move(from, -1), move(from, 1.5)]) {
      expect(cothuGame.apply(state, 0, action, rng).ok).toBe(false);
    }
    expect(cothuGame.apply(state, 1, move(from, square(2, 1)), rng).ok).toBe(false);
  });

  it("apply không mutate state cũ, view khán giả chỉ gồm bàn công khai", () => {
    const state = cothuGame.create(2, opts, rng);
    const before = structuredClone(state);
    const view = cothuGame.view(state, 0);
    const next = cothuGame.apply(state, 0, cothuGame.bot(view, 0, 1, rng), rng);
    expect(next.ok).toBe(true);
    expect(state).toEqual(before);
    expect(cothuGame.view(state, null)).toEqual({ ...view, moves: [] });
  });

  it("xử hòa sau ba lần lặp cùng vị trí và lượt", () => {
    const initial = position(piece(8, 0, 2), piece(0, 0, -2));
    const cycle = [
      move(square(8, 0), square(7, 0)),
      move(square(0, 0), square(1, 0)),
      move(square(7, 0), square(8, 0)),
      move(square(1, 0), square(0, 0)),
    ];
    const first = cycle.reduce(apply, initial);
    expect(cothuGame.result(first)).toBeNull();
    expect(cothuGame.result(cycle.reduce(apply, first))).toEqual({ winners: [], draw: true });

    const publishedOpts = cothuGame.parseOpts({ ...rawOpts, repeatLimit: 2 });
    const published = positionWithOpts(publishedOpts, piece(8, 0, 2), piece(0, 0, -2));
    expect(cothuGame.result(cycle.reduce(apply, published))).toEqual({ winners: [], draw: true });
  });

  it.each([1, 2, 3] satisfies BotLevel[])("bot mức %i ưu tiên vào hang địch", (level) => {
    const state = position(piece(1, 3, 2), piece(2, 1, 8), piece(2, 2, -7));
    expect(cothuGame.bot(cothuGame.view(state, 0), 0, level, rng)).toEqual(move(square(1, 3), square(0, 3)));
  });

  it("bot mức 1 chọn ô an toàn thay vì bước vào bẫy địch", () => {
    const state = position(piece(2, 3, 2), piece(0, 0, -8));
    const view = cothuGame.view(state, 0);
    const action = cothuGame.bot(view, 0, 1, rng);
    expect(view.moves).toContainEqual(action);
    expect(action).not.toEqual(move(square(2, 3), square(1, 3)));

    const publishedOpts = cothuGame.parseOpts({ ...rawOpts, botTrapPenalty: 0 });
    const published = positionWithOpts(publishedOpts, piece(2, 3, 2), piece(0, 0, -8));
    expect(cothuGame.bot(cothuGame.view(published, 0), 0, 1, rng)).toEqual(move(square(2, 3), square(1, 3)));
  });

  it("từ chối opts thiếu dữ liệu, sai kiểu hoặc bố cục sai", () => {
    expect(() => cothuGame.parseOpts({})).toThrow();
    expect(() => cothuGame.parseOpts({ ...rawOpts, botDepths: [1, "2", 4] })).toThrow();
    expect(() => cothuGame.parseOpts({ ...rawOpts, terrain: ["A", "B."] })).toThrow();
    expect(() => cothuGame.create(3, opts, rng)).toThrow();
  });

  it("playToEnd kết thúc cả 20 seed với các mức bot xen kẽ", () => {
    const levels = [1, 2, 3] as const;
    // Bot tìm sâu hơn và né hoà do lặp nên ván dài hơn: 20 seed đủ phủ các cặp mức
    for (let seed = 1; seed <= 20; seed += 1) {
      const mixed = {
        ...cothuGame,
        bot: (...[view, seat, , random]: Parameters<typeof cothuGame.bot>) =>
          cothuGame.bot(view, seat, levels[(seed + seat) % levels.length] ?? 2, random),
      };
      const { result } = playToEnd(mixed, 2, rawOpts, seededRng(seed));
      expect(result.winners).toHaveLength(result.draw ? 0 : 1);
    }
  }, 60_000);
});
