import { MINIGAME_CONFIG } from "@avoria/game-config";
import { describe, expect, it } from "vitest";

import { baucuaGame as game, type BauCuaState } from "../../src/minigame/games/baucua";
import { playToEnd, seededRng } from "../../src/minigame/testing";

const opts = game.parseOpts(MINIGAME_CONFIG.games.baucua.opts);
// rng 0 → mặt đầu tiên (nai) cả 3 xúc xắc
const allNai = () => 0;

function step(s: BauCuaState, seat: number, action: unknown) {
  const r = game.apply(s, seat, action, allNai);
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}

describe("Bầu Cua", () => {
  it("mỗi người 100 chip, cả bàn cùng đặt", () => {
    const s = game.create(3, opts, allNai);
    expect(s.chips).toEqual([100, 100, 100]);
    expect(game.actors(s)).toEqual([0, 1, 2]);
  });

  it("cửa ra 3 mặt ăn ×3 và nhận lại tiền đặt; cửa không ra thì mất", () => {
    let s = game.create(2, opts, allNai);
    s = step(s, 0, { type: "bet", face: "nai", chip: 10 });
    s = step(s, 1, { type: "bet", face: "cua", chip: 20 });
    s = step(s, 0, { type: "ready" });
    expect(game.actors(s)).toEqual([1]);
    s = step(s, 1, { type: "ready" });
    expect(s.roll).toEqual(["nai", "nai", "nai"]);
    expect(s.chips).toEqual([130, 80]);
    expect(s.round).toBe(2);
  });

  it("không đặt quá số chip, mệnh giá phải đúng", () => {
    const s = game.create(1, opts, allNai);
    expect(game.apply(s, 0, { type: "bet", face: "nai", chip: 7 }, allNai).ok).toBe(false);
    const broke = { ...s, chips: [5] };
    expect(game.apply(broke, 0, { type: "bet", face: "nai", chip: 10 }, allNai).ok).toBe(false);
  });

  it("cháy túi được cứu trợ 20", () => {
    let s = { ...game.create(1, opts, allNai), chips: [5] };
    s = step(s, 0, { type: "bet", face: "cua", chip: 5 });
    s = step(s, 0, { type: "ready" });
    expect(s.chips).toEqual([20]);
  });

  it("hết 10 ván thì xếp hạng theo chip", () => {
    const { result, state } = playToEnd(game, 4, MINIGAME_CONFIG.games.baucua.opts, seededRng(3));
    expect(state.round).toBe(11);
    expect(result.ranks).toHaveLength(4);
    expect(result.chips).toHaveLength(4);
  });

  it("bot 3 mức đều chốt được và không đặt quá 1/4 túi", () => {
    for (const level of [1, 2, 3] as const) {
      let s = game.create(1, opts, allNai);
      const rng = seededRng(level);
      for (let i = 0; i < 20 && !s.ready[0] && s.round === 1; i++) s = step(s, 0, game.bot(game.view(s, 0), 0, level, rng));
      expect(s.round).toBe(2);
      expect(100 - s.chips[0]!).toBeLessThanOrEqual(25);
    }
  });

  it("bỏ cuộc thì trả lại tiền đặt và không chờ người đó", () => {
    let s = game.create(2, opts, allNai);
    s = step(s, 0, { type: "bet", face: "nai", chip: 10 });
    s = step(s, 1, { type: "ready" });
    s = game.forfeit(s, 0);
    expect(s.chips[0]).toBe(100);
    expect(game.actors(s)).toEqual([1]);
  });
});
