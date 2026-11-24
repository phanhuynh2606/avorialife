import { describe, expect, it } from "vitest";
import { MINIGAME_CONFIG } from "@avoria/game-config";
import { badFinish, beats, combo, samGame as g, white, type SamState } from "../../src/minigame/games/sam";
import { playToEnd, seededRng } from "../../src";

const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const c = (t: string) => RANKS.indexOf(t.slice(0, -1)) * 4 + "scdh".indexOf(t.slice(-1));
const cs = (t: string) => t.split(" ").map(c);
const opts = g.parseOpts(MINIGAME_CONFIG.games.sam.opts);

function deal(hands: string[], o = opts): SamState {
  const s = g.create(hands.length, { ...o, sam: false }, seededRng(1));
  Object.assign(s, { hands: hands.map(cs), first: 0, turn: 0, stage: "play", phase: "play", white: null, winner: null, chips: null, sam: null });
  return s;
}
const act = (s: SamState, seat: number, a: unknown) => {
  const r = g.apply(s, seat, a, seededRng(1));
  if (!r.ok) throw new Error(r.reason);
  return r.state;
};

describe("Sâm Lốc — bộ & chặt", () => {
  it("A-2-3 ‹ 2-3-4 ‹ J-Q-K ‹ Q-K-A, cấm K-A-2", () => {
    const a23 = combo(cs("As 2d 3h"))!, b = combo(cs("2s 3d 4h"))!, jqk = combo(cs("Js Qd Kh"))!, qka = combo(cs("Qs Kd Ah"))!;
    expect([a23.top, b.top, jqk.top, qka.top]).toEqual([2, 3, 12, 13]);
    expect(beats(a23, b) && beats(jqk, qka)).toBe(true);
    expect(combo(cs("Ks Ad 2h"))).toBeNull();
  });
  it("chất không hơn kém; tứ quý chặt 1 lá 2 nhưng không chặt đôi 2", () => {
    expect(beats(combo(cs("Ks")), combo(cs("Kh")))).toBe(false);
    expect(beats(combo(cs("2s")), combo(cs("5s 5c 5d 5h")))).toBe(true);
    expect(beats(combo(cs("2s 2h")), combo(cs("5s 5c 5d 5h")))).toBe(false);
    expect(combo(cs("3s 3c 4s 4c 5s 5c"))).toBeNull();
  });
  it("cấm về bằng 2, trừ khi tay chỉ còn toàn 2", () => {
    expect(badFinish(cs("As 2d 3h"), cs("As 2d 3h"))).toBe(true);
    expect(badFinish(cs("2s 2h"), cs("2s 2h"))).toBe(false);
  });
  it("5 kiểu ăn trắng theo thứ tự ưu tiên", () => {
    expect(white(cs("2s 2c 2d 2h 3s 5c 7d 9h Js Kc"))).toBe("Tứ quý 2");
    expect(white(cs("As 2c 3d 4h 5s 6c 7d 8h 9s 10c"))).toBe("Sảnh rồng");
    expect(white(cs("As 3s 5s 7s 9s Js Kc 4c 6c 8c"))).toBe("Đồng màu");
    expect(white(cs("3s 3c 3d 5s 5c 5d 7s 7c 7d Kh"))).toBe("Ba sám cô");
    expect(white(cs("3s 3c 5s 5c 7d 7h 9s 9h Jc Jd"))).toBe("Năm đôi");
  });
});

describe("Sâm Lốc — ván", () => {
  it("ghế còn chơi mở ván khi người đi đầu đã rời trong vòng hỏi Sâm", () => {
    let s = deal(["5s 6h", "7s Kh", "3s 4h"]);
    s.stage = "sam";
    s = g.forfeit(s, 0);
    s = act(s, 1, { type: "skip" });
    s = act(s, 2, { type: "skip" });
    expect(s.stage).toBe("play");
    expect(g.actors(s)).toEqual([1]);
  });

  it("mở vòng mới khi người cầm bàn rời và mọi ghế còn lại đã bỏ lượt", () => {
    let s = deal(["5s 6h", "7s Kh", "3s 4h"]);
    s = act(s, 0, { type: "play", cards: cs("5s") });
    s = g.forfeit(s, 0);
    s = act(s, 1, { type: "pass" });
    s = act(s, 2, { type: "pass" });
    expect(s.table).toBeNull();
    expect(g.actors(s)).toEqual([1]);
    expect(s.passed).toEqual([false, false, false]);
  });

  it("chặn Sâm: người báo đền 20×(n-1), người khác không trả", () => {
    let s = deal(["5s 6h", "7s Kh", "3s 4h"]);
    s.sam = 0;
    s = act(s, 0, { type: "play", cards: cs("5s") });
    s = act(s, 1, { type: "play", cards: cs("7s") });
    expect(s.phase).toBe("ended");
    expect(s.chips).toEqual([-40, 40, 0]);
  });
  it("thắng thường: trả 1 phần/lá còn lại, cóng 15", () => {
    let s = deal(["5s", "7s Kh 9d", "3s 4h"]);
    s.played[1] = 1;
    s = act(s, 0, { type: "play", cards: cs("5s") });
    expect(s.chips).toEqual([18, -3, -15]);
  });
  it("bỏ lượt cả vòng thì người cầm bàn đánh tự do", () => {
    let s = deal(["5s 9h", "3s Jh", "4c 8d"]);
    s = act(s, 0, { type: "play", cards: cs("9h") });
    s = act(s, 1, { type: "pass" });
    s = act(s, 2, { type: "pass" });
    expect(s.turn).toBe(0);
    expect(s.table).toBeNull();
  });
  it("view không lộ bài người khác", () => {
    const s = g.create(4, opts, seededRng(5));
    const v = g.view(s, 2);
    expect(v.hand).toEqual(s.hands[2]);
    expect(v.reveal).toBeNull();
    expect(g.view(s, null).hand).toBeNull();
  });
  it("50 ván bot 2–5 người đều kết thúc", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const { result } = playToEnd(g, 2 + (seed % 4), MINIGAME_CONFIG.games.sam.opts, seededRng(seed));
      expect(result.winners).toHaveLength(1);
    }
  });
});

describe("Sâm Lốc — luật phụ (tuỳ chọn)", () => {
  it("thối 2: mỗi lá 2 còn trên tay trả thêm thoiPay", () => {
    let s = deal(["5s", "7s Kh 9d", "2s 4h"], { ...opts, thoiPay: 2 });
    s.played = [1, 1, 1];
    s = act(s, 0, { type: "play", cards: cs("5s") });
    expect(s.chips).toEqual([7, -3, -4]);
  });
  it("báo 1: nhà trên đánh lẻ không phải lá to nhất thì đền làng", () => {
    let s = deal(["5s 9h", "3s Kh 8d", "Ah"], { ...opts, bao1: true });
    s.played = [1, 1, 1];
    s.turn = 1;
    s = act(s, 1, { type: "play", cards: cs("3s") });
    expect(s.owe).toEqual({ by: 1, to: 2 });
    s = act(s, 2, { type: "play", cards: cs("Ah") });
    expect(s.chips).toEqual([0, -4, 4]);
  });
});
