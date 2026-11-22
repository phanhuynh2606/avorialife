import { z } from "zod";
import type { BotLevel, GameResult, MinigameDefinition, Rng, Seat } from "../types";

// Bàn 9 cột × 10 hàng, ô = hàng*9 + cột; hàng 0 phía Đen (ghế 1), hàng 9 phía Đỏ (ghế 0, đi trước).
// Quân Đỏ viết hoa, Đen viết thường: K tướng, A sĩ, E tượng, H mã, R xe, C pháo, P tốt.
export type Board = (string | null)[];
const W = 9;
const H = 10;
const at = (r: number, c: number) => r * W + c;
const rc = (i: number) => [Math.floor(i / W), i % W] as const;
const inBoard = (r: number, c: number) => r >= 0 && r < H && c >= 0 && c < W;
const isRed = (p: string) => p === p.toUpperCase();
const sideOf = (p: string): Seat => (isRed(p) ? 0 : 1);
const kind = (p: string) => p.toUpperCase();

const OptsSchema = z
  .object({ maxPlies: z.number().int().positive().default(300), repeatDraw: z.number().int().min(2).default(3) })
  .strip();
export type CoTuongOpts = z.infer<typeof OptsSchema>;

export interface Move {
  from: number;
  to: number;
}

export interface CoTuongState {
  opts: CoTuongOpts;
  board: Board;
  turn: Seat;
  ply: number;
  last: Move | null;
  /** Số lần mỗi thế cờ (kèm bên đi) đã xuất hiện, để xử hoà lặp. */
  seen: Record<string, number>;
  over: GameResult | null;
  reason: string | null;
}

export interface CoTuongView {
  board: Board;
  turn: Seat;
  last: Move | null;
  check: boolean;
  over: GameResult | null;
  reason: string | null;
}

const ActionSchema = z.object({ from: z.number().int().min(0).max(89), to: z.number().int().min(0).max(89) });

export function initialBoard(): Board {
  const b: Board = Array(W * H).fill(null);
  const back = "RHEAKAEHR";
  for (let c = 0; c < W; c++) {
    b[at(0, c)] = back[c]!.toLowerCase();
    b[at(9, c)] = back[c]!;
  }
  for (const c of [1, 7]) {
    b[at(2, c)] = "c";
    b[at(7, c)] = "C";
  }
  for (const c of [0, 2, 4, 6, 8]) {
    b[at(3, c)] = "p";
    b[at(6, c)] = "P";
  }
  return b;
}

const inPalace = (side: Seat, r: number, c: number) =>
  c >= 3 && c <= 5 && (side === 0 ? r >= 7 : r <= 2);
const ownHalf = (side: Seat, r: number) => (side === 0 ? r >= 5 : r <= 4);

/** Nước đi giả hợp lệ (chưa xét tướng bị chiếu/lộ mặt). */
function pseudoMoves(b: Board, side: Seat, onlyCaptures = false): Move[] {
  const out: Move[] = [];
  const add = (from: number, r: number, c: number) => {
    if (!inBoard(r, c)) return;
    const t = b[at(r, c)];
    if (t && sideOf(t) === side) return;
    if (onlyCaptures && !t) return;
    out.push({ from, to: at(r, c) });
  };
  for (let i = 0; i < b.length; i++) {
    const p = b[i];
    if (!p || sideOf(p) !== side) continue;
    const [r, c] = rc(i);
    switch (kind(p)) {
      case "K":
        for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const)
          if (inPalace(side, r + dr, c + dc)) add(i, r + dr, c + dc);
        break;
      case "A":
        for (const [dr, dc] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const)
          if (inPalace(side, r + dr, c + dc)) add(i, r + dr, c + dc);
        break;
      case "E":
        for (const [dr, dc] of [[2, 2], [2, -2], [-2, 2], [-2, -2]] as const) {
          const nr = r + dr;
          const nc = c + dc;
          // Tượng không qua sông và bị cản ở "mắt tượng"
          if (inBoard(nr, nc) && ownHalf(side, nr) && !b[at(r + dr / 2, c + dc / 2)]) add(i, nr, nc);
        }
        break;
      case "H":
        for (const [dr, dc, lr, lc] of [
          [2, 1, 1, 0], [2, -1, 1, 0], [-2, 1, -1, 0], [-2, -1, -1, 0],
          [1, 2, 0, 1], [-1, 2, 0, 1], [1, -2, 0, -1], [-1, -2, 0, -1],
        ] as const)
          // Mã bị cản chân ở ô liền kề theo hướng đi
          if (inBoard(r + lr, c + lc) && !b[at(r + lr, c + lc)]) add(i, r + dr, c + dc);
        break;
      case "R":
      case "C": {
        const cannon = kind(p) === "C";
        for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          let nr = r + dr;
          let nc = c + dc;
          let screen = false;
          while (inBoard(nr, nc)) {
            const t = b[at(nr, nc)];
            if (!screen) {
              if (!t) {
                if (!onlyCaptures) out.push({ from: i, to: at(nr, nc) });
              } else if (!cannon) {
                if (sideOf(t) !== side) out.push({ from: i, to: at(nr, nc) });
                break;
              } else screen = true;
            } else if (t) {
              // Pháo ăn quân phải nhảy qua đúng 1 ngòi
              if (sideOf(t) !== side) out.push({ from: i, to: at(nr, nc) });
              break;
            }
            nr += dr;
            nc += dc;
          }
        }
        break;
      }
      case "P": {
        const fwd = side === 0 ? -1 : 1;
        add(i, r + fwd, c);
        if (!ownHalf(side, r)) {
          add(i, r, c + 1);
          add(i, r, c - 1);
        }
        break;
      }
    }
  }
  return out;
}

const kingSq = (b: Board, side: Seat) => b.findIndex((p) => p === (side === 0 ? "K" : "k"));

export function inCheck(b: Board, side: Seat): boolean {
  const k = kingSq(b, side);
  if (k < 0) return true;
  // Lộ mặt tướng: 2 tướng cùng cột không quân nào chắn
  const ok = kingSq(b, (1 - side) as Seat);
  if (ok >= 0 && ok % W === k % W) {
    const [r1] = rc(Math.min(k, ok));
    const [r2] = rc(Math.max(k, ok));
    let blocked = false;
    for (let r = r1 + 1; r < r2; r++) if (b[at(r, k % W)]) blocked = true;
    if (!blocked) return true;
  }
  return pseudoMoves(b, (1 - side) as Seat, true).some((m) => m.to === k);
}

function makeMove(b: Board, m: Move): Board {
  const n = b.slice();
  n[m.to] = n[m.from]!;
  n[m.from] = null;
  return n;
}

export function legalMoves(b: Board, side: Seat, onlyCaptures = false): Move[] {
  return pseudoMoves(b, side, onlyCaptures).filter((m) => !inCheck(makeMove(b, m), side));
}

const key = (b: Board, turn: Seat) => b.map((p) => p ?? ".").join("") + turn;

function create(_seats: number, opts: CoTuongOpts): CoTuongState {
  const board = initialBoard();
  return { opts, board, turn: 0, ply: 0, last: null, seen: { [key(board, 0)]: 1 }, over: null, reason: null };
}

function finish(s: CoTuongState) {
  const k = key(s.board, s.turn);
  s.seen[k] = (s.seen[k] ?? 0) + 1;
  // Hết nước đi (bị chiếu bí hoặc bí nước) là thua trong cờ tướng
  if (legalMoves(s.board, s.turn).length === 0) {
    s.over = { winners: [1 - s.turn], draw: false };
    s.reason = inCheck(s.board, s.turn) ? "Chiếu bí" : "Hết nước đi";
  } else if (s.seen[k]! >= s.opts.repeatDraw) {
    s.over = { winners: [], draw: true };
    s.reason = "Lặp lại thế cờ";
  } else if (s.ply >= s.opts.maxPlies) {
    s.over = { winners: [], draw: true };
    s.reason = "Quá số nước";
  }
}

function apply(state: CoTuongState, seat: Seat, raw: unknown) {
  const parsed = ActionSchema.safeParse(raw);
  if (!parsed.success) return { ok: false as const, reason: "Nước đi không hợp lệ" };
  if (state.over) return { ok: false as const, reason: "Ván đã kết thúc" };
  if (seat !== state.turn) return { ok: false as const, reason: "Chưa tới lượt" };
  const m = parsed.data;
  if (!legalMoves(state.board, seat).some((x) => x.from === m.from && x.to === m.to))
    return { ok: false as const, reason: "Nước đi sai luật" };
  const s: CoTuongState = { ...state, seen: { ...state.seen }, board: makeMove(state.board, m) };
  s.turn = (1 - seat) as Seat;
  s.ply++;
  s.last = m;
  finish(s);
  return { ok: true as const, state: s };
}

// ---------------- Bot: alpha-beta + quiescence, điểm quân + vị trí ----------------
const VALUE: Record<string, number> = { K: 0, A: 200, E: 200, H: 400, R: 900, C: 450, P: 100 };

function evaluate(b: Board, side: Seat): number {
  let score = 0;
  for (let i = 0; i < b.length; i++) {
    const p = b[i];
    if (!p) continue;
    const s = sideOf(p);
    const [r, c] = rc(i);
    let v = VALUE[kind(p)]!;
    // Tốt qua sông mạnh gấp đôi, càng gần cung tướng địch càng tốt; mã/pháo ưu tiên trung lộ
    if (kind(p) === "P" && !ownHalf(s, r)) v += 100 + (s === 0 ? 9 - r : r) * 5 - Math.abs(c - 4) * 5;
    if (kind(p) === "H" || kind(p) === "C") v += 12 - Math.abs(c - 4) * 3;
    score += s === side ? v : -v;
  }
  return score;
}

const MATE = 100000;

interface Search {
  deadline: number;
  nodes: number;
  now: () => number;
}

function quiesce(b: Board, side: Seat, alpha: number, beta: number, depth: number, ctx: Search): number {
  const stand = evaluate(b, side);
  if (stand >= beta || depth <= 0) return stand;
  if (stand > alpha) alpha = stand;
  for (const m of legalMoves(b, side, true)) {
    const v = -quiesce(makeMove(b, m), (1 - side) as Seat, -beta, -alpha, depth - 1, ctx);
    if (v >= beta) return v;
    if (v > alpha) alpha = v;
  }
  return alpha;
}

function negamax(b: Board, side: Seat, depth: number, alpha: number, beta: number, ctx: Search): number {
  ctx.nodes++;
  if ((ctx.nodes & 255) === 0 && ctx.now() > ctx.deadline) throw TIMEOUT;
  if (depth === 0) return quiesce(b, side, alpha, beta, 4, ctx);
  const moves = order(b, legalMoves(b, side));
  if (moves.length === 0) return -MATE - depth;
  let best = -Infinity;
  for (const m of moves) {
    const v = -negamax(makeMove(b, m), (1 - side) as Seat, depth - 1, -beta, -alpha, ctx);
    if (v > best) best = v;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  return best;
}

// Ăn quân giá trị cao bằng quân rẻ trước (MVV-LVA) để cắt tỉa sớm
const order = (b: Board, ms: Move[]) =>
  ms
    .map((m) => ({ m, k: b[m.to] ? VALUE[kind(b[m.to]!)]! * 10 - VALUE[kind(b[m.from]!)]! : -1 }))
    .sort((x, y) => y.k - x.k)
    .map((x) => x.m);

const TIMEOUT = new Error("timeout");
const LEVEL = { 1: { depth: 1, ms: 200, noise: 120 }, 2: { depth: 2, ms: 500, noise: 30 }, 3: { depth: 4, ms: 1000, noise: 0 } };

/** Tìm nước tốt nhất; đào sâu dần và dừng khi hết giờ, giữ kết quả độ sâu đã xong. */
export function bestMove(b: Board, side: Seat, level: BotLevel, rng: Rng, now: () => number = Date.now): Move {
  const cfg = LEVEL[level];
  const ctx: Search = { deadline: now() + cfg.ms, nodes: 0, now };
  const root = order(b, legalMoves(b, side));
  let best = root[0]!;
  for (let depth = 1; depth <= cfg.depth; depth++) {
    try {
      let alpha = -Infinity;
      let pick = best;
      // Nước tốt nhất lần trước xét trước để cắt tỉa hiệu quả hơn
      for (const m of [best, ...root.filter((x) => x !== best)]) {
        // Có nhiễu thì phải lấy điểm thật của từng nước (cửa sổ đầy đủ); cắt tỉa chỉ trả cận trên, cộng nhiễu sẽ sai thứ tự
        const window = cfg.noise ? Infinity : -alpha;
        const v = -negamax(makeMove(b, m), (1 - side) as Seat, depth - 1, -Infinity, window, ctx) + (rng() - 0.5) * cfg.noise;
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

export const cotuongGame: MinigameDefinition<CoTuongState, CoTuongView, CoTuongOpts> = {
  code: "cotuong",
  parseOpts: (raw) => OptsSchema.parse(raw ?? {}),
  create: (seats, opts) => create(seats, opts),
  apply: (s, seat, a) => apply(s, seat, a),
  view: (s) => ({ board: s.board.slice(), turn: s.turn, last: s.last, check: !s.over && inCheck(s.board, s.turn), over: s.over, reason: s.reason }),
  actors: (s) => (s.over ? [] : [s.turn]),
  result: (s) => s.over,
  bot: (v, seat, level, rng) => bestMove(v.board, seat, level, rng),
  forfeit: (s, seat) => ({ ...s, over: { winners: [1 - seat], draw: false }, reason: "Bỏ cuộc" }),
};
