import { describe, expect, it } from "vitest";
import { MINIGAME_CONFIG, MinigameSchema } from "@avoria/game-config";
import { arrange, canDiscard, canEat, fits, khan, talaGame as g, uCard, type TalaState } from "../../src/minigame/games/tala";
import { playToEnd, seededRng } from "../../src";

// "As" = A♠, "10h" = 10♥ (s ‹ c ‹ d ‹ h); mã Át trước: rank 0..12 = A,2..10,J,Q,K
const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const c = (t: string) => RANKS.indexOf(t.slice(0, -1)) * 4 + "scdh".indexOf(t.slice(-1));
const cs = (t: string) => (t ? t.split(" ").map(c) : []);
const rank9 = (x: number) => x >> 2 === 8;
const opts = g.parseOpts(MINIGAME_CONFIG.games.tala.opts);

function deal(hands: string[], deck = "", o = opts): TalaState {
  const s = g.create(hands.length, o, seededRng(1));
  s.hands = hands.map(cs);
  s.deck = cs(deck);
  s.first = 0;
  s.turn = 0;
  s.stage = "discard";
  return s;
}
const act = (s: TalaState, seat: number, a: unknown) => {
  const r = g.apply(s, seat, a, seededRng(1));
  if (!r.ok) throw new Error(r.reason);
  return r.state;
};

describe("Tá Lả — xếp phỏm", () => {
  it("tách 1 lá của bộ 4 sang phỏm dây khi tổng lá lẻ nhỏ hơn", () => {
    const a = arrange(cs("7s 7c 7d 7h 5h 6h"))!;
    expect(a.left).toBe(0);
    expect(a.melds).toHaveLength(2);
  });
  it("A-2-3 là phỏm, Q-K-A thì không", () => {
    expect(arrange(cs("As 2s 3s"))!.left).toBe(0);
    expect(arrange(cs("Qs Ks As"))!.melds).toHaveLength(0);
  });
  it("2 lá đã ăn không được chung 1 phỏm", () => {
    expect(arrange(cs("5s 6s 7s"), cs("5s 6s"))).toBeNull();
    expect(canEat(cs("5s 9h"), cs("5s"), c("6s"))).toBe(false);
    expect(canEat(cs("5s 7s"), [], c("6s"))).toBe(true);
  });
  it("không đánh lá làm vỡ phỏm đang giữ lá đã ăn", () => {
    const hand = cs("5s 6s 7s Kh");
    expect(canDiscard(hand, cs("6s"), c("7s"))).toBe(false);
    expect(canDiscard(hand, cs("6s"), c("6s"))).toBe(false);
    expect(canDiscard(hand, cs("6s"), c("Kh"))).toBe(true);
  });
  it("ù 10 lá trả -1, ù 9 lá trả lá rác", () => {
    expect(uCard(cs("As 2s 3s 4h 4d 4c 9h 10h Jh Qh"), [])).toBe(-1);
    expect(uCard(cs("As 2s 3s 4h 4d 4c 9h 10h Jh Kc"), [])).toBe(c("Kc"));
    expect(uCard(cs("As 2s 5s 4h 4d 4c 9h 10h Jh Kc"), [])).toBeNull();
  });
  it("gửi bài: sáp chưa đủ 4, dây nối 2 đầu, không vòng K→A", () => {
    expect(fits(cs("7s 7c 7d"), c("7h"))).toBe(true);
    expect(fits(cs("6h 7h 8h"), c("5h"))).toBe(true);
    expect(fits(cs("Jh Qh Kh"), c("Ah"))).toBe(false);
  });
});

describe("Tá Lả — lượt & kết ván", () => {
  it("bốc rồi mới đánh; ăn lá người trước vừa đánh", () => {
    let s = deal(["5s 7s Kh Kd Qc Jc 9d 2c As 3h", "4h 4c 4d 9s 9c 10h 2d 8c 6d"], "Ac Ad");
    s = act(s, 0, { type: "discard", card: c("Kh") });
    expect(s.turn).toBe(1);
    expect(g.apply(s, 1, { type: "discard", card: c("9s") }, seededRng(1)).ok).toBe(false);
    s.piles[0] = [c("4s")];
    s.last = { by: 0, card: c("4s") };
    s = act(s, 1, { type: "eat" });
    expect(s.eaten[1]).toEqual([c("4s")]);
    expect(s.stage).toBe("discard");
  });
  it("lượt cuối hạ phỏm, nhấc gửi nối tiếp và hoà điểm thì người hạ trước đứng trên", () => {
    const s = deal(["6h 7h 8h 9c Kd", "5h 4h Js Jc Jd 2c"], "3d", { ...opts, turns: 1 });
    let t = act(s, 0, { type: "discard", card: c("Kd") });
    t = act(t, 1, { type: "draw" });
    expect(t.stage).toBe("lay");
    t = act(t, 1, { type: "lay" });
    expect(t.stage).toBe("send");
    // Nhấc cả 5♥ và 4♥ gửi nối tiếp vào dây 6♥-7♥-8♥ của ghế 0
    t = act(t, 1, { type: "send", cards: cs("5h 4h") });
    expect(t.stage).toBe("discard");
    t = act(t, 1, { type: "discard", card: c("2c") });
    expect(t.phase).toBe("ended");
    expect(t.laid[0]![0]).toEqual(cs("4h 5h 6h 7h 8h"));
    expect(t.done[1]).toEqual({ mom: false, pts: 3 });
    expect(t.order).toEqual([1, 0]);
    // Cùng 9 điểm: ghế đi trước (hạ trước) xếp trên
    const tie = deal(["6h 7h 8h 9c Kd", "Js Jc Jd 9s"], "2c", { ...opts, turns: 1 });
    let u = act(tie, 0, { type: "discard", card: c("Kd") });
    u = act(u, 1, { type: "draw" });
    u = act(u, 1, { type: "lay" });
    u = act(u, 1, { type: "discard", card: c("2c") });
    expect(u.order).toEqual([0, 1]);
  });
  it("móm trả 4, Nhì/Ba/Bét trả 1/2/3, ù mỗi nhà trả 5", () => {
    const s = deal(["As 2s 3s 4h 4d 4c 9h 10h Jh Qh", "Kc", "Qd", "5c 9s"], "");
    const u = act(s, 0, { type: "u" });
    expect(u.phase).toBe("ended");
    expect(u.chips).toEqual([15, -5, -5, -5]);
    const t = deal(["As 2s 3s Kc", "4h 4d 4c 2h", "5h 5d 5c 3h", "Qd Jd"], "9s 9c 9d", { ...opts, turns: 1 });
    let r = act(t, 0, { type: "discard", card: c("Kc") });
    for (const seat of [1, 2, 3]) {
      r = act(r, seat, { type: "draw" });
      r = act(r, seat, { type: "lay" });
      if (r.stage === "send") r = act(r, seat, { type: "skipSend" });
      r = act(r, seat, { type: "discard", card: r.hands[seat]!.find((x) => rank9(x))! });
    }
    expect(r.phase).toBe("ended");
    expect(r.order).toEqual([0, 1, 2, 3]);
    expect(r.chips).toEqual([7, -1, -2, -4]);
  });
  it("view không lộ bài người khác và nọc", () => {
    const s = g.create(4, opts, seededRng(3));
    const v = g.view(s, 1);
    expect(v.hand).toEqual(s.hands[1]);
    expect(JSON.stringify(v)).not.toContain('"deck"');
    expect(v.reveal).toBeNull();
    expect(g.view(s, null).hand).toBeNull();
  });
  it("config cũ trên DB chưa có tala vẫn parse được nhờ mặc định", () => {
    const { tala: _t, sam: _s, ...games } = MINIGAME_CONFIG.games;
    expect(MinigameSchema.parse({ ...MINIGAME_CONFIG, games }).games.tala.players).toEqual([2, 4]);
  });
  it("50 ván bot 2–4 người đều kết thúc", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const { result } = playToEnd(g, 2 + (seed % 3), MINIGAME_CONFIG.games.tala.opts, seededRng(seed));
      expect(result.winners).toHaveLength(1);
    }
  });
});

describe("Tá Lả — luật phụ (tuỳ chọn)", () => {
  const house = { ...opts, eatPay: 1, chotPay: 4, denLang: true, uKhan: true };
  it("tiền ăn cây: cây thứ k người bị ăn trả k", () => {
    let s = deal(["4s 9h Kd", "5s 6s Jh", "2c 8d Qh"], "Ac Ad", house);
    s = act(s, 0, { type: "discard", card: c("4s") });
    s = act(s, 1, { type: "eat" });
    expect(s.fines).toEqual([-1, 1, 0]);
  });
  it("ăn chốt: ăn lá đánh ở lượt cuối trả chotPay", () => {
    let s = deal(["4s 9h Kd", "5s 6s Jh", "2c 8d Qh"], "Ac Ad", house);
    s.turns[0] = house.turns - 1;
    s = act(s, 0, { type: "discard", card: c("4s") });
    s = act(s, 1, { type: "eat" });
    expect(s.fines).toEqual([-4, 4, 0]);
  });
  it("đền làng: người để ăn cây thứ 3 trả thay phần ù cả làng", () => {
    const s0 = deal(["9h Kd", "5s 6s 7s 8c 8d 8h Jh", "2c 8s Qh"], "Ac Ad", house);
    s0.turn = 1;
    s0.fed[1] = [0, 0, 2];
    const s = act(s0, 1, { type: "u" });
    expect(s.uBy).toBe(1);
    expect(s.denBy).toBe(2);
    expect(s.chips).toEqual([0, 10, -10]);
  });
  it("ù khan: tay không có cạ nào", () => {
    expect(khan(cs("As 4c 7d 10h Ks 3d 6h 9s Qc"))).toBe(true);
    expect(khan(cs("As 3s 7d 10h Ks 5d 8h Jc 4c"))).toBe(false);
  });
});
