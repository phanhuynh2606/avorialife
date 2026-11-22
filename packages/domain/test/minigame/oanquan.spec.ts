import { describe, expect, it } from "vitest";

import { oanquanGame as game } from "../../src/minigame/games/oanquan";
import { playToEnd, seededRng } from "../../src/minigame/testing";
import type { BotLevel } from "../../src/minigame/types";

const rng = () => 0;
const directions = [-1, 1] as const;

function position(
  seeds: number[],
  options: { non?: boolean; quan?: number[]; scores?: [number, number] } = {},
) {
  const state = game.create(
    2,
    game.parseOpts({ non: options.non ?? false }),
    rng,
  );
  return {
    ...state,
    pits: state.pits.map((pit, index) => ({
      ...pit,
      seeds: seeds[index] ?? 0,
      quan: options.quan ? options.quan.includes(index) : pit.quan,
    })),
    scores: options.scores ?? state.scores,
  };
}

function sow(
  state: ReturnType<typeof position>,
  pit: number,
  direction: -1 | 1,
) {
  const move = game.apply(state, 0, { pit, direction }, rng);
  if (!move.ok) throw new Error(move.reason);
  return move.state;
}

describe("Ô Ăn Quan", () => {
  it("xếp 5 ô dân mỗi bên, 5 dân mỗi ô và 2 quân Quan", () => {
    const state = game.create(2, game.parseOpts(undefined), rng);
    expect(state.pits.map(({ seeds }) => seeds)).toEqual([
      5, 5, 5, 5, 5, 0, 5, 5, 5, 5, 5, 0,
    ]);
    expect(
      state.pits.flatMap(({ quan }, index) => (quan ? [index] : [])),
    ).toEqual([5, 11]);
    expect(game.actors(state)).toEqual([0]);
    expect(() => game.parseOpts({ non: "true" })).toThrow();
  });

  it.each(directions)(
    "rải theo chiều %i và giữ nguyên state cũ",
    (direction) => {
      const state = position([0, 0, 1, 0, 0, 0, 0, 1]);
      const original = structuredClone(state);
      const next = sow(state, 2, direction);
      expect(next.pits[2]?.seeds).toBe(0);
      expect(next.pits[2 + direction]?.seeds).toBe(1);
      expect(game.actors(next)).toEqual([1]);
      expect(state).toEqual(original);
    },
  );

  it("bốc ô dân sát sau viên cuối để rải tiếp, kể cả ô phía đối thủ", () => {
    const next = sow(position([0, 0, 0, 0, 1, 0, 2]), 4, 1);
    expect(next.pits.map(({ seeds }) => seeds).slice(4, 9)).toEqual([
      0, 1, 0, 1, 1,
    ]);
  });

  it("ăn dây chuyền qua các ô trống và dừng trước ô dân liền kề có quân", () => {
    const next = sow(position([1, 0, 0, 2, 0, 1, 3, 0, 0, 1]), 0, 1);
    expect(next.scores).toEqual([13, 0]);
    expect(next.pits[3]?.seeds).toBe(0);
    expect(next.pits[5]).toMatchObject({ seeds: 0, quan: false });
    expect(next.pits[6]?.seeds).toBe(3);
  });

  it.each([
    [0, { pit: 5, direction: 1 }],
    [0, { pit: 6, direction: 1 }],
    [0, { pit: 2, direction: 1 }],
    [1, { pit: 6, direction: 1 }],
    [0, { pit: 0, direction: 0 }],
    [0, { pit: 0.5, direction: 1 }],
    [0, { pit: 12, direction: 1 }],
    [0, null],
  ])("từ chối lượt hoặc nước đi không hợp lệ từ ghế %i", (seat, action) => {
    const state = position([1, 0, 0, 0, 0, 1, 1]);
    expect(game.apply(state, seat, action, rng)).toMatchObject({ ok: false });
  });

  it("rải lại 1 dân mỗi ô và tính phần thiếu thành nợ của ghế sắp đi", () => {
    const next = sow(
      position([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], {
        scores: [12, 2],
      }),
      0,
      1,
    );
    expect(next.pits.slice(6, 11).map(({ seeds }) => seeds)).toEqual([
      1, 1, 1, 1, 1,
    ]);
    expect(next.scores).toEqual([12, -3]);
    expect(game.actors(next)).toEqual([1]);
  });

  it("chặn quan non dưới 5 dân khi bật non và cho ăn từ đúng ngưỡng", () => {
    const seeds = [0, 0, 1, 0, 0, 4, 1];
    expect(sow(position(seeds, { non: true }), 2, 1).pits[5]?.quan).toBe(true);
    expect(sow(position(seeds), 2, 1).scores[0]).toBe(14);
    seeds[5] = 5;
    expect(sow(position(seeds, { non: true }), 2, 1).scores[0]).toBe(15);
  });

  it("dừng ngay khi hết cả hai ô quan, gom dân hai bên và xét điểm sau nợ", () => {
    const next = sow(
      position([0, 0, 1, 0, 0, 2, 0, 5], {
        quan: [5],
        scores: [-2, 6],
      }),
      2,
      1,
    );
    expect(next.pits.every(({ seeds, quan }) => seeds === 0 && !quan)).toBe(
      true,
    );
    expect(next.scores).toEqual([11, 11]);
    expect(game.result(next)).toEqual({ winners: [], draw: true });
    expect(game.actors(next)).toEqual([]);
    expect(game.apply(next, 0, { pit: 0, direction: 1 }, rng)).toMatchObject({
      ok: false,
    });
  });

  it("còn dân trong ô quan đã mất quân Quan thì ván vẫn tiếp tục", () => {
    const next = sow(
      position([0, 0, 1, 0, 0, 2, 0, 1, 0, 0, 0, 1], { quan: [5] }),
      2,
      1,
    );
    expect(game.result(next)).toBeNull();
    expect(next.pits[11]).toMatchObject({ seeds: 1, quan: false });
  });

  it("kết thúc ván khi một ghế bỏ cuộc và giữ nguyên kết quả sau đó", () => {
    const state = position([1, 0, 0, 0, 0, 0, 1]);
    const ended = game.forfeit(state, 0);
    expect(game.result(ended)).toEqual({ winners: [1], draw: false });
    expect(game.actors(ended)).toEqual([]);
    expect(game.forfeit(ended, 1)).toBe(ended);
  });

  it("mọi ghế và khán giả thấy cùng thông tin công khai", () => {
    const state = position([1, 0, 0, 0, 0, 0, 1]);
    expect(game.view(state, null)).toEqual(game.view(state, 0));
    expect(game.view(state, 1)).toEqual(game.view(state, 0));
  });

  it("playToEnd kết thúc 50 ván seed 1–50 với bot ba mức xen kẽ", () => {
    const levels: readonly BotLevel[] = [1, 2, 3];
    for (let seed = 1; seed <= 50; seed++) {
      const roll = seededRng(seed);
      let turn = 0;
      const mixedGame: typeof game = {
        ...game,
        bot(view, seat, _level, botRng) {
          const level = levels[(seed + turn++) % levels.length] ?? 2;
          return game.bot(view, seat, level, botRng);
        },
      };
      const { result, state } = playToEnd(
        mixedGame,
        2,
        { non: seed % 2 === 0 },
        roll,
      );
      expect(result.winners).toHaveLength(result.draw ? 0 : 1);
      expect(state.scores[0] + state.scores[1]).toBe(70);
    }
  });
});
