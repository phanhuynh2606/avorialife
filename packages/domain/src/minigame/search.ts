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
  /** Khoá thế cờ (gồm bên đi) cho bảng nhớ; không có thì không dùng bảng nhớ. */
  key?(p: P): string;
  /** Số định danh nước đi, để nhớ nước gây cắt tỉa (killer/history). */
  id?(m: M): number;
  /** Bị chiếu thì đào thêm 1 nước để không bỏ sót chiếu bí. */
  inCheck?(p: P): boolean;
  /** Nước ở gốc dẫn tới thế đã lặp đủ để bị xử hoà: tính là hoà (0) để bên đang hơn không đi lặp. */
  drawsByRepetition?(p: P): boolean;
}

export interface SearchLevel {
  depth: number;
  ms: number;
  /** Nhiễu cộng vào điểm nước gốc cho bot mức thấp đi "giống người". */
  noise: number;
}

export const MATE = 100_000;

/** Chỉ giữ thế đã gặp đủ `repeatDraw − 1` lần: view gửi mỗi nước nên không kèm cả lịch sử ván. */
export const nearRepeat = (seen: Record<string, number>, repeatDraw: number) =>
  Object.fromEntries(Object.entries(seen).filter(([, n]) => n >= repeatDraw - 1));
const TIMEOUT = new Error("search-timeout");
const QUIESCE_DEPTH = 4;
const MAX_EXT = 4;
// Giới hạn bảng nhớ để 1 nước tìm không ngốn RAM server
const TT_MAX = 200_000;

type Bound = 0 | 1 | 2; // 0 đúng, 1 cận dưới (cắt beta), 2 cận trên (không vượt alpha)
interface Entry<M> { depth: number; score: number; bound: Bound; best: M | undefined }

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
  const tt = new Map<string, Entry<M>>();
  const killers: (M | undefined)[][] = [];
  const history = new Map<number, number>();
  const same = (a: M | undefined, b: M) => a !== undefined && g.id !== undefined && g.id(a) === g.id(b);

  /** Thứ tự: nước của bảng nhớ → ăn quân (MVV-LVA) → killer → history. */
  const order = (p: P, ms: M[], ply: number, hint?: M) => {
    const k = killers[ply] ?? [];
    return ms
      .map((m) => {
        let s = g.orderKey ? g.orderKey(p, m) : 0;
        if (same(hint, m)) s += 1e9;
        else if (s <= 0) {
          if (same(k[0], m)) s = 5e5;
          else if (same(k[1], m)) s = 4e5;
          else if (g.id) s = (history.get(g.id(m)) ?? 0) - 1e6;
        }
        return { m, s };
      })
      .sort((a, b) => b.s - a.s)
      .map((x) => x.m);
  };

  const quiesce = (p: P, alpha: number, beta: number, depth: number): number => {
    const stand = g.evaluate(p);
    if (stand >= beta || depth <= 0) return stand;
    if (stand > alpha) alpha = stand;
    for (const m of order(p, g.moves(p, true), 0)) {
      const v = -quiesce(g.play(p, m), -beta, -alpha, depth - 1);
      if (v >= beta) return v;
      if (v > alpha) alpha = v;
    }
    return alpha;
  };

  const negamax = (p: P, depth: number, alpha: number, beta: number, ply: number, ext: number): number => {
    if ((++nodes & 255) === 0 && now() > deadline) throw TIMEOUT;
    const check = !!g.inCheck?.(p);
    if (check && ext < MAX_EXT) {
      depth++;
      ext++;
    }
    if (depth <= 0) return quiesce(p, alpha, beta, QUIESCE_DEPTH);
    const key = g.key?.(p);
    const hit = key === undefined ? undefined : tt.get(key);
    // Điểm chiếu bí phụ thuộc độ sâu nên không lấy từ bảng nhớ để tránh chọn sai đường chiếu bí
    if (hit && hit.depth >= depth && Math.abs(hit.score) < MATE / 2) {
      if (hit.bound === 0) return hit.score;
      if (hit.bound === 1 && hit.score >= beta) return hit.score;
      if (hit.bound === 2 && hit.score <= alpha) return hit.score;
    }
    const ms = order(p, g.moves(p, false), ply, hit?.best);
    if (ms.length === 0) {
      const end = g.noMoves(p);
      // Trừ thêm độ sâu còn lại để bên thắng ưu tiên chiếu bí sớm hơn
      return end < 0 ? end - depth : end;
    }
    const alpha0 = alpha;
    let best = -Infinity;
    let bestMove: M | undefined;
    for (const m of ms) {
      const v = -negamax(g.play(p, m), depth - 1, -beta, -alpha, ply + 1, ext);
      if (v > best) {
        best = v;
        bestMove = m;
      }
      if (v > alpha) alpha = v;
      if (alpha >= beta) {
        if (g.id && !(g.orderKey && g.orderKey(p, m) > 0)) {
          const k = (killers[ply] ??= []);
          if (!same(k[0], m)) killers[ply] = [m, k[0]];
          history.set(g.id(m), (history.get(g.id(m)) ?? 0) + depth * depth);
        }
        break;
      }
    }
    if (key !== undefined && (tt.size < TT_MAX || tt.has(key)))
      tt.set(key, { depth, score: best, bound: best >= beta ? 1 : best <= alpha0 ? 2 : 0, best: bestMove });
    return best;
  };

  const rootMoves = order(root, g.moves(root, false), 0);
  let best: M = rootMoves[0]!;
  for (let depth = 1; depth <= level.depth; depth++) {
    try {
      let alpha = -Infinity;
      let pick = best;
      for (const m of [best, ...rootMoves.filter((x) => x !== best)]) {
        // Có nhiễu thì cần điểm thật của từng nước (cửa sổ đầy đủ): cắt tỉa chỉ trả cận, cộng nhiễu sẽ sai thứ tự
        const window = level.noise ? Infinity : -alpha;
        const child = g.play(root, m);
        const v =
          (g.drawsByRepetition?.(child) ? 0 : -negamax(child, depth - 1, -Infinity, window, 1, 0)) + (rng() - 0.5) * level.noise;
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

// Dễ: nhìn 2 nước nhưng nhiễu lớn nên hay chọn nước "tạm được"; Vừa: sâu 3 ít nhiễu; Khó: sâu 5 trong 1 giây
// (PO 23/11: sâu 6 quá khó với người chơi phổ thông). Hết giờ thì giữ độ sâu đã xong.
export const BOT_LEVELS: Record<BotLevel, SearchLevel> = {
  1: { depth: 2, ms: 300, noise: 150 },
  2: { depth: 3, ms: 600, noise: 25 },
  3: { depth: 5, ms: 1000, noise: 0 },
};
