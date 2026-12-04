import { describe, expect, it } from "vitest";
import {
  bestMove,
  covuaGame as g,
  initialBoard,
  legalMoves,
  play,
  type Board,
  type CoVuaState,
  type Pos,
} from "../../src/minigame/games/covua";
import { seededRng } from "../../src";

// Ô theo ký hiệu cờ vua: "e2" → chỉ số bàn (hàng 0 = hàng 8)
const sq = (n: string) => (8 - Number(n[1])) * 8 + "abcdefgh".indexOf(n[0]!);
const opts = g.parseOpts({});
const empty = (pieces: Record<string, string>): Board => {
  const b: Board = Array(64).fill(null);
  for (const [k, p] of Object.entries(pieces)) b[sq(k)] = p;
  return b;
};
// Perft: đếm mọi chuỗi nước hợp lệ tới độ sâu d; số chuẩn đã biết nên bắt được mọi lỗi sinh nước
const perft = (p: Pos, d: number): number =>
  d === 0 ? 1 : legalMoves(p).reduce((n, m) => n + perft(play(p, m), d - 1), 0);
const start: Pos = { b: initialBoard(), side: 0, castle: "KQkq", ep: -1 };
const mv = (s: CoVuaState, from: string, to: string, promo?: "Q" | "N") => {
  const r = g.apply(s, s.side, { from: sq(from), to: sq(to), promo }, seededRng(1));
  if (!r.ok) throw new Error(`${from}${to}: ${r.reason}`);
  return r.state;
};

it.each(["absent", "pinned", "legal"] as const)("counts repetitions after e4 with %s en passant", (mode) => {
  let s = g.create(2, opts, seededRng(1));
  if (mode !== "absent") {
    s = { ...s, b: empty({
      e1: "K", d1: "R", e2: "P", g1: "N",
      [mode === "pinned" ? "d8" : "e8"]: "k", d4: "p", g8: "n",
    }), castle: "", seen: {} };
  }
  s = mv(s, "e2", "e4");
  expect(legalMoves(s).some((m) => m.from === sq("d4") && m.to === sq("e3"))).toBe(mode === "legal");
  const loop = [["g8", "f6"], ["g1", "f3"], ["f6", "g8"], ["f3", "g1"]] as const;
  for (const [from, to] of loop) s = mv(s, from, to);
  expect(s.over).toBeNull();
  for (const [from, to] of loop) s = mv(s, from, to);
  expect(s.over).toEqual(mode === "legal" ? null : { winners: [], draw: true });
});

describe("Cờ Vua — sinh nước", () => {
  it("perft khai cuộc: 20 / 400 / 8902", () => {
    expect(perft(start, 1)).toBe(20);
    expect(perft(start, 2)).toBe(400);
    expect(perft(start, 3)).toBe(8902);
  });

  it("perft thế 'Kiwipete' (nhập thành, bắt qua đường, phong cấp): 48 / 2039", () => {
    // r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -
    const fen = "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R";
    const b: Board = [];
    for (const ch of fen.replace(/\//g, "")) {
      if (/\d/.test(ch)) b.push(...Array(Number(ch)).fill(null));
      else b.push(ch);
    }
    const p: Pos = { b, side: 0, castle: "KQkq", ep: -1 };
    expect(perft(p, 1)).toBe(48);
    expect(perft(p, 2)).toBe(2039);
  });
});

describe("Cờ Vua — luật ván", () => {
  it("nhập thành cánh vua dời xe, mất quyền sau khi vua đi", () => {
    let s = g.create(2, opts, seededRng(1));
    for (const [f, t] of [["e2", "e4"], ["e7", "e5"], ["g1", "f3"], ["b8", "c6"], ["f1", "c4"], ["g8", "f6"]] as const) s = mv(s, f, t);
    s = mv(s, "e1", "g1");
    expect(s.b[sq("f1")]).toBe("R");
    expect(s.b[sq("h1")]).toBeNull();
    expect(s.castle).toBe("kq");
  });

  it("bắt tốt qua đường", () => {
    let s = g.create(2, opts, seededRng(1));
    for (const [f, t] of [["e2", "e4"], ["a7", "a6"], ["e4", "e5"], ["d7", "d5"]] as const) s = mv(s, f, t);
    s = mv(s, "e5", "d6");
    expect(s.b[sq("d5")]).toBeNull();
    expect(s.b[sq("d6")]).toBe("P");
  });

  it("chiếu hết kiểu 'nước 2' thì Đen thắng", () => {
    let s = g.create(2, opts, seededRng(1));
    for (const [f, t] of [["f2", "f3"], ["e7", "e5"], ["g2", "g4"], ["d8", "h4"]] as const) s = mv(s, f, t);
    expect(g.result(s)).toEqual({ winners: [1], draw: false });
    expect(s.reason).toBe("Chiếu hết");
  });

  it("hết nước mà không bị chiếu là hoà pat", () => {
    const s: CoVuaState = { ...g.create(2, opts, seededRng(1)), b: empty({ a8: "k", c7: "Q", b5: "K" }), castle: "" };
    const r = g.apply(s, 0, { from: sq("b5"), to: sq("b6") }, seededRng(1));
    expect(r.ok && g.result(r.state)).toEqual({ winners: [], draw: true });
  });

  it("phong cấp theo lựa chọn", () => {
    const s: CoVuaState = { ...g.create(2, opts, seededRng(1)), b: empty({ a7: "P", h1: "K", h8: "k" }), castle: "" };
    expect(mv(s, "a7", "a8", "N").b[sq("a8")]).toBe("N");
    expect(mv(s, "a7", "a8").b[sq("a8")]).toBe("Q");
  });

  it("không được đi để vua bị chiếu; không mutate state", () => {
    const s: CoVuaState = { ...g.create(2, opts, seededRng(1)), b: empty({ e1: "K", e2: "B", e8: "r", a8: "k" }), castle: "" };
    const snap = JSON.stringify(s);
    expect(g.apply(s, 0, { from: sq("e2"), to: sq("d3") }, seededRng(1)).ok).toBe(false); // tượng bị ghim
    expect(JSON.stringify(s)).toBe(snap);
  });

  it("chỉ còn 2 vua thì hoà", () => {
    const s: CoVuaState = { ...g.create(2, opts, seededRng(1)), b: empty({ e1: "K", e8: "k", d2: "r" }), castle: "" };
    const r = g.apply(s, 0, { from: sq("e1"), to: sq("d2") }, seededRng(1));
    expect(r.ok && r.state.reason).toBe("Không đủ quân chiếu hết");
  });
});

describe("Cờ Vua — bot", () => {
  it("bot thấy chiếu hết 1 nước", () => {
    const p: Pos = { b: empty({ g1: "K", a1: "R", h8: "k", g7: "p", h7: "p" }), side: 0, castle: "", ep: -1 };
    expect(bestMove(p, 3, seededRng(1))).toMatchObject({ from: sq("a1"), to: sq("a8") });
  });

  it("bot né mất hậu: sau nước của bot, Đen không ăn được hậu", () => {
    // Hậu d4 bị tốt e5 tấn công
    const p: Pos = { b: empty({ g1: "K", d4: "Q", g8: "k", e5: "p", d6: "p" }), side: 0, castle: "", ep: -1 };
    const next = play(p, bestMove(p, 2, seededRng(1)));
    const queen = next.b.indexOf("Q");
    expect(queen).toBeGreaterThanOrEqual(0);
    expect(legalMoves(next).some((m) => m.to === queen)).toBe(false);
  });

  it("bot chiếu hết trong 2 nước (thang xe)", () => {
    // 1.Ra7 Kg8 (nước duy nhất) 2.Rb8#
    let s: CoVuaState = { ...g.create(2, opts, seededRng(1)), b: empty({ c1: "K", a1: "R", b1: "R", h8: "k" }), castle: "" };
    for (let i = 0; i < 3 && !g.result(s); i++) {
      const seat = g.actors(s)[0]!;
      const r = g.apply(s, seat, g.bot(g.view(s, seat), seat, 3, seededRng(i)), seededRng(1));
      if (!r.ok) throw new Error(r.reason);
      s = r.state;
    }
    expect(g.result(s)).toEqual({ winners: [0], draw: false });
  });

  it("đang hơn thì bot không đi nước làm lặp thế lần 3", () => {
    const s0: CoVuaState = { ...g.create(2, opts, seededRng(1)), b: empty({ e1: "K", d1: "Q", e8: "k" }), castle: "" };
    const first = g.bot(g.view(s0, 0), 0, 2, seededRng(1)) as { from: number; to: number };
    const r = g.apply(s0, 0, first, seededRng(1));
    if (!r.ok) throw new Error(r.reason);
    const repeatKey = Object.keys(r.state.seen).find((k) => !(k in s0.seen))!;
    // Giả lập thế sau nước đó đã gặp 2 lần: đi lại là hoà do lặp, bot đang hơn hậu phải chọn nước khác
    const v = { ...g.view(s0, 0), seen: { [repeatKey]: 2 } };
    expect(g.bot(v, 0, 2, seededRng(1))).not.toEqual(first);
  });

  it("bot mức Khó nghĩ không quá ~1 giây mỗi nước", () => {
    let s = g.create(2, opts, seededRng(1));
    for (let i = 0; i < 4; i++) {
      const t0 = performance.now();
      const a = g.bot(g.view(s, s.side), s.side, 3, seededRng(i));
      expect(performance.now() - t0).toBeLessThan(1300);
      const r = g.apply(s, s.side, a, seededRng(1));
      if (!r.ok) throw new Error(r.reason);
      s = r.state;
    }
  }, 30_000);

  it("ván bot mức 1 tự đấu kết thúc trong giới hạn nước", () => {
    let s = g.create(2, g.parseOpts({ maxPlies: 60 }), seededRng(1));
    while (!g.result(s)) {
      const seat = g.actors(s)[0]!;
      const r = g.apply(s, seat, g.bot(g.view(s, seat), seat, 1, seededRng(s.ply)), seededRng(1));
      expect(r.ok).toBe(true);
      if (r.ok) s = r.state;
    }
    expect(s.ply).toBeLessThanOrEqual(60);
  }, 60_000);
});
