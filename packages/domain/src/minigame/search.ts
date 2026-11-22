import type { BotLevel, Rng } from "./types";

/** Một thế cờ đối kháng 2 bên lần lượt: điểm luôn tính theo bên đang tới lượt (negamax). */
export interface SearchGame<P, M> {
  moves(p: P, capturesOnly: boolean): M[];
  play(p: P, m: M): P;
  evaluate(p: P): number;
  /** Điểm khi bên tới lượt hết nước đi (chiếu bí / bí nước), theo góc nhìn bên đó. */
  noMoves(p: P): number;
  /** Điểm thô để xếp nước: ăn quân to bằng quân nhỏ trước giúp cắt tỉa sớm. */
  orderKey?(p: P, m: M): number;
}

export interface SearchLevel {
  depth: number;
  ms: number;
  /** Nhiễu cộng vào điểm nước gốc cho bot mức thấp đi "giống người". */
  noise: number;
}

export const MATE = 100_000;
const TIMEOUT = new Error("search-timeout");
const QUIESCE_DEPTH = 4;

/** Tìm nước tốt nhất: đào sâu dần, hết giờ thì giữ kết quả độ sâu đã xong. */
export function searchBest<P, M>(
  g: SearchGame<P, M>,
  root: P,
  level: SearchLevel,
  rng: Rng,
  now: () => number = Date.now,
): M {
  const deadline = now() + level.ms;
  let nodes = 0;
  const order = (p: P, ms: M[]) =>
    g.orderKey ? ms.map((m) => ({ m, k: g.orderKey!(p, m) })).sort((a, b) => b.k - a.k).map((x) => x.m) : ms;

  const quiesce = (p: P, alpha: number, beta: number, depth: number): number => {
    const stand = g.evaluate(p);
    if (stand >= beta || depth <= 0) return stand;
    if (stand > alpha) alpha = stand;
    for (const m of order(p, g.moves(p, true))) {
      const v = -quiesce(g.play(p, m), -beta, -alpha, depth - 1);
      if (v >= beta) return v;
      if (v > alpha) alpha = v;
    }
    return alpha;
  };

  const negamax = (p: P, depth: number, alpha: number, beta: number): number => {
    if ((++nodes & 255) === 0 && now() > deadline) throw TIMEOUT;
    if (depth === 0) return quiesce(p, alpha, beta, QUIESCE_DEPTH);
    const ms = order(p, g.moves(p, false));
    if (ms.length === 0) {
      const end = g.noMoves(p);
      // Trừ thêm độ sâu còn lại để bên thắng ưu tiên chiếu bí sớm hơn
      return end < 0 ? end - depth : end;
    }
    let best = -Infinity;
    for (const m of ms) {
      const v = -negamax(g.play(p, m), depth - 1, -beta, -alpha);
      if (v > best) best = v;
      if (v > alpha) alpha = v;
      if (alpha >= beta) break;
    }
    return best;
  };

  const rootMoves = order(root, g.moves(root, false));
  let best: M = rootMoves[0]!;
  for (let depth = 1; depth <= level.depth; depth++) {
    try {
      let alpha = -Infinity;
      let pick = best;
      for (const m of [best, ...rootMoves.filter((x) => x !== best)]) {
        // Có nhiễu thì cần điểm thật của từng nước (cửa sổ đầy đủ): cắt tỉa chỉ trả cận, cộng nhiễu sẽ sai thứ tự
        const window = level.noise ? Infinity : -alpha;
        const v = -negamax(g.play(root, m), depth - 1, -Infinity, window) + (rng() - 0.5) * level.noise;
        if (v > alpha) {
          alpha = v;
          pick = m;
        }
      }
      best = pick;
    } catch (e) {
      if (e !== TIMEOUT) throw e;
      break;
    }
  }
  return best;
}

export const BOT_LEVELS: Record<BotLevel, SearchLevel> = {
  1: { depth: 1, ms: 200, noise: 120 },
  2: { depth: 2, ms: 500, noise: 30 },
  3: { depth: 4, ms: 1000, noise: 0 },
};
