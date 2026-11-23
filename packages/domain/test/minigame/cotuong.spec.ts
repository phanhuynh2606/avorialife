import { describe, expect, it } from "vitest";
import {
  bestMove,
  cotuongGame as g,
  initialBoard,
  inCheck,
  legalMoves,
  type Board,
  type CoTuongState,
} from "../../src/minigame/games/cotuong";
import { seededRng } from "../../src";

const at = (r: number, c: number) => r * 9 + c;
const opts = g.parseOpts({});
// Bàn trống chỉ đặt quân cần cho từng ca luật
const empty = (pieces: Record<number, string>): Board => {
  const b: Board = Array(90).fill(null);
  for (const [i, p] of Object.entries(pieces)) b[Number(i)] = p;
  return b;
};
const has = (b: Board, side: 0 | 1, from: number, to: number) =>
  legalMoves(b, side).some((m) => m.from === from && m.to === to);

describe("Cờ Tướng — luật đi quân", () => {
  it("thế khai cuộc Đỏ có đúng 44 nước", () => {
    expect(legalMoves(initialBoard(), 0)).toHaveLength(44);
  });

  it("mã bị cản chân", () => {
    const b = empty({ [at(9, 4)]: "K", [at(0, 3)]: "k", [at(5, 4)]: "H", [at(4, 4)]: "P" });
    expect(has(b, 0, at(5, 4), at(3, 5))).toBe(false); // chân phía trên bị tốt chặn
    expect(has(b, 0, at(5, 4), at(4, 6))).toBe(true);
  });

  it("tượng không qua sông, bị cản mắt", () => {
    const b = empty({ [at(9, 4)]: "K", [at(0, 3)]: "k", [at(5, 2)]: "E", [at(6, 3)]: "P" });
    expect(has(b, 0, at(5, 2), at(3, 0))).toBe(false); // qua sông
    expect(has(b, 0, at(5, 2), at(7, 4))).toBe(false); // mắt tượng bị chặn
    expect(has(b, 0, at(5, 2), at(7, 0))).toBe(true);
  });

  it("pháo ăn phải có đúng 1 ngòi", () => {
    const b = empty({ [at(9, 4)]: "K", [at(0, 3)]: "k", [at(7, 0)]: "C", [at(5, 0)]: "P", [at(2, 0)]: "r" });
    expect(has(b, 0, at(7, 0), at(2, 0))).toBe(true);
    expect(has(b, 0, at(7, 0), at(6, 0))).toBe(true);
    const noScreen = empty({ [at(9, 4)]: "K", [at(0, 3)]: "k", [at(7, 0)]: "C", [at(2, 0)]: "r" });
    expect(has(noScreen, 0, at(7, 0), at(2, 0))).toBe(false);
  });

  it("tốt chỉ đi ngang sau khi qua sông", () => {
    const b = empty({ [at(9, 4)]: "K", [at(0, 3)]: "k", [at(6, 0)]: "P", [at(4, 8)]: "P" });
    expect(has(b, 0, at(6, 0), at(6, 1))).toBe(false);
    expect(has(b, 0, at(4, 8), at(4, 7))).toBe(true);
    expect(has(b, 0, at(4, 8), at(5, 8))).toBe(false); // không đi lùi
  });

  it("cấm lộ mặt tướng", () => {
    const b = empty({ [at(9, 4)]: "K", [at(0, 4)]: "k", [at(5, 4)]: "R" });
    expect(has(b, 0, at(5, 4), at(5, 0))).toBe(false); // xe rời cột làm 2 tướng nhìn nhau
    expect(inCheck(empty({ [at(9, 4)]: "K", [at(0, 4)]: "k" }), 0)).toBe(true);
  });

  it("chiếu bí thì ván kết thúc, bên bị chiếu thua", () => {
    // Đen: tướng ở cung, Đỏ: 2 xe dồn hàng 0 và 1
    const board = empty({ [at(9, 3)]: "K", [at(0, 4)]: "k", [at(1, 0)]: "R", [at(5, 8)]: "R" });
    const s: CoTuongState = { ...g.create(2, opts, seededRng(1)), board };
    const r = g.apply(s, 0, { from: at(5, 8), to: at(0, 8) }, seededRng(1));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(g.result(r.state)).toEqual({ winners: [0], draw: false });
      expect(r.state.reason).toBe("Chiếu bí");
    }
  });

  it("đi sai luật bị từ chối, không mutate state", () => {
    const s = g.create(2, opts, seededRng(1));
    const snap = JSON.stringify(s);
    expect(g.apply(s, 0, { from: at(9, 0), to: at(5, 0) }, seededRng(1)).ok).toBe(false); // xe bị tốt chặn
    expect(g.apply(s, 1, { from: at(0, 0), to: at(1, 0) }, seededRng(1)).ok).toBe(false); // chưa tới lượt
    expect(g.apply(s, 0, { from: at(7, 1), to: at(7, 4) }, seededRng(1)).ok).toBe(true);
    expect(JSON.stringify(s)).toBe(snap);
  });

  it("lặp thế cờ 3 lần thì hoà", () => {
    let s = g.create(2, opts, seededRng(1));
    const shuffle = [
      [at(9, 1), at(7, 2)], [at(0, 1), at(2, 2)], [at(7, 2), at(9, 1)], [at(2, 2), at(0, 1)],
    ];
    for (let k = 0; k < 2; k++)
      for (const [from, to] of shuffle) {
        const r = g.apply(s, s.turn, { from, to }, seededRng(1));
        if (!r.ok) throw new Error(r.reason);
        s = r.state;
      }
    expect(g.result(s)).toEqual({ winners: [], draw: true });
  });
});

describe("Cờ Tướng — bot", () => {
  it("bot ăn xe treo", () => {
    const b = empty({ [at(9, 4)]: "K", [at(0, 3)]: "k", [at(5, 0)]: "R", [at(5, 7)]: "r" });
    const m = bestMove(b, 0, 2, seededRng(1));
    expect(m).toEqual({ from: at(5, 0), to: at(5, 7) });
  });

  it("bot thấy nước thắng ngay", () => {
    const b = empty({ [at(9, 3)]: "K", [at(0, 4)]: "k", [at(1, 0)]: "R", [at(5, 8)]: "R" });
    // Thế này có 2 nước thắng: chiếu bí (xe xuống hàng 0) hoặc khoá hết nước của Đen (hết nước đi cũng là thua)
    const m = bestMove(b, 0, 3, seededRng(1));
    const next = b.slice();
    next[m.to] = next[m.from]!;
    next[m.from] = null;
    expect(legalMoves(next, 1)).toHaveLength(0);
  });

  it("bot né mất xe: sau nước của bot, Đen không ăn được xe", () => {
    // Xe Đỏ (5,2) bị mã Đen (3,1) đe doạ (chân mã (4,1) trống); 2 tướng lệch cột
    const b = empty({ [at(9, 3)]: "K", [at(0, 4)]: "k", [at(5, 2)]: "R", [at(3, 1)]: "h", [at(0, 0)]: "r" });
    const m = bestMove(b, 0, 2, seededRng(1));
    const next = b.slice();
    next[m.to] = next[m.from]!;
    next[m.from] = null;
    const rook = next.indexOf("R");
    expect(rook).toBeGreaterThanOrEqual(0);
    expect(legalMoves(next, 1).some((x) => x.to === rook)).toBe(false);
  });

  it("bot mức Khó nghĩ không quá ~1 giây mỗi nước", () => {
    let s = g.create(2, opts, seededRng(1));
    for (let i = 0; i < 4; i++) {
      const t0 = performance.now();
      const a = g.bot(g.view(s, s.turn), s.turn, 3, seededRng(i));
      expect(performance.now() - t0).toBeLessThan(1300);
      const r = g.apply(s, s.turn, a, seededRng(1));
      if (!r.ok) throw new Error(r.reason);
      s = r.state;
    }
  }, 30_000);

  it("ván bot mức 1 tự đấu luôn kết thúc (giới hạn số nước)", () => {
    for (let seed = 1; seed <= 3; seed++) {
      let s = g.create(2, g.parseOpts({ maxPlies: 80 }), seededRng(seed));
      while (!g.result(s)) {
        const seat = g.actors(s)[0]!;
        const r = g.apply(s, seat, g.bot(g.view(s, seat), seat, 1, seededRng(seed + s.ply)), seededRng(1));
        expect(r.ok).toBe(true);
        if (r.ok) s = r.state;
      }
      expect(s.ply).toBeLessThanOrEqual(80);
    }
  }, 60_000);
});
