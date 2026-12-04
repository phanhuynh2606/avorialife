import { MINIGAME_CONFIG } from "@avoria/game-config";
import { describe, expect, it } from "vitest";
import { bantauGame } from "../../src/minigame/games/bantau";
import { playToEnd, seededRng } from "../../src/minigame/testing";
import type { BotLevel } from "../../src/minigame/types";

const game = bantauGame;
const rng = () => 0;
const configOpts = MINIGAME_CONFIG.games.bantau.opts;
type State = ReturnType<typeof game.create>;

function setup(overrides = {}) {
  return game.create(2, game.parseOpts({ ...configOpts, ...overrides }), rng);
}

function apply(state: State, seat: number, action: unknown) {
  const result = game.apply(state, seat, action, rng);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

function place(state: State, seat: number, row: number, col = 0) {
  return apply(state, seat, {
    type: "place",
    row,
    col,
    direction: "horizontal",
  });
}

function lockFleet(state: State, seat: number) {
  for (const row of [0, 1, 2, 3, 4]) state = place(state, seat, row);
  return apply(state, seat, { type: "lock" });
}

function shoot(state: State, seat: number, row: number, col: number) {
  return apply(state, seat, { type: "shoot", row, col });
}

describe("Bắn Tàu", () => {
  it("only the owner sees separate segments for ships touching end to end", () => {
    let state = setup();
    for (const row of [2, 4, 6]) state = place(state, 0, row);
    state = place(place(state, 0, 0), 0, 0, 3);
    state = apply(state, 0, { type: "lock" });
    state = lockFleet(state, 1);

    const owner = game.view(state, 0);
    expect(owner.own).toMatchObject({ ships: [
      [20, 21, 22, 23, 24], [40, 41, 42, 43], [60, 61, 62], [0, 1, 2], [3, 4],
    ] });
    const rival = game.view(state, 1);
    const publicView = game.view(state, null);
    expect(publicView.own).toBeNull();
    expect(rival.opponent).toEqual(publicView.boards[0]);
    expect(publicView.boards[0]).toEqual({ cells: Array(100).fill("unknown"), sunk: [] });
  });

  it("parse toàn bộ opts và từ chối trường thiếu hoặc sai kiểu", () => {
    expect(game.parseOpts(configOpts)).toEqual(configOpts);
    expect(() => game.parseOpts({})).toThrow();
    expect(() => game.parseOpts({ ...configOpts, again: "true" })).toThrow();
    expect(() => game.parseOpts({ ...configOpts, touch: 0 })).toThrow();
    expect(() => game.parseOpts({ ...configOpts, size: 0 })).toThrow();
    expect(() => game.parseOpts({ ...configOpts, fleet: [] })).toThrow();
    expect(() => game.parseOpts({ ...configOpts, fleet: [11] })).toThrow();
    expect(() =>
      game.parseOpts({ ...configOpts, size: 2, fleet: [2, 2, 2] }),
    ).toThrow();
  });

  it("dùng kích cỡ lưới và đội tàu mới khi xếp, bắn và chạy bot", () => {
    const opts = { ...configOpts, size: 4, fleet: [3], again: false };
    const parsed = game.parseOpts(opts);
    expect(parsed).toEqual(opts);
    expect(() => game.create(1, parsed, rng)).toThrow();
    expect(() => game.create(3, parsed, rng)).toThrow();

    let state = game.create(2, parsed, rng);
    for (const seat of [0, 1]) {
      state = place(state, seat, 0);
      state = apply(state, seat, { type: "lock" });
    }
    const view = game.view(state, 0);
    expect(view.size).toBe(4);
    expect(view.fleet).toEqual([3]);
    expect(view.own?.board.cells).toHaveLength(16);
    expect(game.bot(view, 0, 1, () => 0.25)).toEqual({
      type: "shoot",
      row: 0,
      col: 3,
    });
    expect(game.actors(shoot(state, 0, 0, 2))).toEqual([1]);
    expect(playToEnd(game, 2, opts, seededRng(9)).result.winners).toHaveLength(
      1,
    );
  });

  it("hai ghế cùng xếp, chỉ ghế chưa chốt còn là actor", () => {
    const state = setup();
    expect(game.actors(state)).toEqual([0, 1]);
    expect(game.apply(state, 0, { type: "lock" }, rng).ok).toBe(false);
    expect(
      game.apply(state, 0, { type: "shoot", row: 0, col: 0 }, rng).ok,
    ).toBe(false);
    const first = lockFleet(state, 1);
    expect(game.actors(first)).toEqual([0]);
    expect(game.apply(first, 1, { type: "reset" }, rng).ok).toBe(false);
    expect(game.actors(lockFleet(first, 0))).toEqual([0]);
  });

  it("xếp theo đúng độ dài, cấm đè hoặc vượt biên và kiểm tra touch", () => {
    const state = place(setup(), 0, 0);
    for (const [row, col] of [
      [0, 1],
      [0, 8],
      [10, 0],
      [-1, 0],
      [1, 0.5],
    ]) {
      expect(
        game.apply(
          state,
          0,
          { type: "place", row, col, direction: "horizontal" },
          rng,
        ).ok,
      ).toBe(false);
    }
    const vertical = apply(state, 0, {
      type: "place",
      row: 1,
      col: 0,
      direction: "vertical",
    });
    expect(
      game.view(vertical, 0).own?.board.cells.filter((cell) => cell === "ship"),
    ).toHaveLength(9);
    const spaced = place(setup({ touch: false }), 0, 0);
    expect(
      game.apply(
        spaced,
        0,
        { type: "place", row: 1, col: 0, direction: "horizontal" },
        rng,
      ).ok,
    ).toBe(false);
    expect(game.view(place(spaced, 0, 1, 5), 0).own?.placed).toBe(2);
  });

  it("timeout thay đội tàu nháp bằng đội ngẫu nhiên hợp lệ và chốt", () => {
    const state = place(setup({ touch: false }), 0, 9);
    const action = game.timeoutAction?.(game.view(state, 0), 0);
    const after = apply(state, 0, action);
    expect(game.actors(after)).toEqual([1]);
    expect(game.view(after, 0).own?.placed).toBe(5);
    expect(
      game.view(after, 0).own?.board.cells.filter((cell) => cell === "ship"),
    ).toHaveLength(17);
    expect(game.view(after, 0).own?.board).not.toEqual(
      game.view(state, 0).own?.board,
    );
  });

  it("giữ lượt khi bắn trúng nếu again bật, cấm bắn lặp và chuyển lượt khi trượt", () => {
    const start = lockFleet(lockFleet(setup(), 0), 1);
    expect(
      game.apply(start, 1, { type: "shoot", row: 0, col: 0 }, rng).ok,
    ).toBe(false);
    const hit = shoot(start, 0, 0, 0);
    expect(game.actors(hit)).toEqual([0]);
    expect(game.apply(hit, 0, { type: "shoot", row: 0, col: 0 }, rng).ok).toBe(
      false,
    );
    expect(game.actors(shoot(hit, 0, 9, 9))).toEqual([1]);
    const alternate = lockFleet(lockFleet(setup({ again: false }), 0), 1);
    expect(game.actors(shoot(alternate, 0, 0, 0))).toEqual([1]);
  });

  it("chìm hết tàu thì thắng, dừng nhận action và cho phép xử lý bỏ cuộc", () => {
    let state = lockFleet(lockFleet(setup(), 0), 1);
    for (const [row, length] of [5, 4, 3, 3, 2].entries()) {
      for (let col = 0; col < length; col++) {
        expect(game.result(state)).toBeNull();
        state = shoot(state, 0, row, col);
      }
      expect(game.view(state, 0).opponent?.sunk).toHaveLength(row + 1);
    }
    expect(game.result(state)).toEqual({ winners: [0], draw: false });
    expect(game.actors(state)).toEqual([]);
    expect(
      game.apply(state, 0, { type: "shoot", row: 9, col: 9 }, rng).ok,
    ).toBe(false);
    expect(game.result(game.forfeit(setup(), 0))).toEqual({
      winners: [1],
      draw: false,
    });
  });

  it("view không lộ tàu chưa trúng cho đối thủ và khán giả", () => {
    const draft = place(setup(), 1, 0);
    expect(
      game.view(draft, 0).opponent?.cells.every((cell) => cell === "unknown"),
    ).toBe(true);
    expect(game.view(draft, null).own).toBeNull();
    const start = lockFleet(lockFleet(setup(), 0), 1);
    const after = shoot(start, 0, 0, 0);
    const player = game.view(after, 0);
    const spectator = game.view(after, null);
    expect(player.opponent?.cells[0]).toBe("hit");
    expect(
      player.opponent?.cells.slice(1).every((cell) => cell === "unknown"),
    ).toBe(true);
    expect(spectator.own).toBeNull();
    expect(spectator.boards[1]).toEqual(player.opponent);
    expect(spectator.boards[0]?.cells.every((cell) => cell === "unknown")).toBe(
      true,
    );
    expect(game.view(after, 1).own?.board.cells[1]).toBe("ship");
  });

  it("apply không mutate state cũ", () => {
    const start = lockFleet(lockFleet(setup(), 0), 1);
    const before = structuredClone(start);
    shoot(start, 0, 0, 0);
    expect(start).toEqual(before);
    const draft = setup();
    const beforePlacement = structuredClone(draft);
    place(draft, 0, 0);
    expect(draft).toEqual(beforePlacement);
  });

  it("bot săn theo ô cờ rồi bắn tiếp trên trục của hai ô trúng", () => {
    const start = lockFleet(lockFleet(setup(), 0), 1);
    expect(game.bot(game.view(start, 0), 0, 2, rng)).toEqual({
      type: "shoot",
      row: 0,
      col: 0,
    });
    const hits = shoot(shoot(start, 0, 0, 0), 0, 0, 1);
    for (const level of [1, 2, 3] as const) {
      expect(game.bot(game.view(hits, 0), 0, level, rng)).toEqual({
        type: "shoot",
        row: 0,
        col: 2,
      });
    }
  });

  it("playToEnd kết thúc 50 ván seed 1..50 với bot đủ ba mức", () => {
    const levels: BotLevel[] = [1, 2, 3];
    for (let seed = 1; seed <= 50; seed++) {
      const varied = {
        ...game,
        bot: (...[view, seat, , random]: Parameters<typeof game.bot>) =>
          game.bot(
            view,
            seat,
            levels[(seed + seat) % levels.length] ?? 2,
            random,
          ),
      };
      const opts = {
        ...configOpts,
        again: seed % 2 === 0,
        touch: seed % 3 === 0,
      };
      expect(
        playToEnd(varied, 2, opts, seededRng(seed), 202).result.winners,
      ).toHaveLength(1);
    }
  });
});
