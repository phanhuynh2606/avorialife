import { z } from "zod";
import type { BotLevel, GameResult, MinigameDefinition, Rng, Seat } from "../types";
import { BOT_LEVELS, MATE, nearRepeat, searchBest, type SearchGame } from "../search";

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
  /** Thế đã gặp đủ repeatDraw−1 lần (đi lại là bị xử hoà), để bot né lặp khi đang hơn. */
  seen: Record<string, number>;
  repeatDraw: number;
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

// ---------------- Bot: điểm quân + vị trí, tìm nước bằng search.ts ----------------
const VALUE: Record<string, number> = { K: 0, A: 200, E: 200, H: 400, R: 900, C: 450, P: 100 };

// Bảng điểm vị trí nhìn từ phía Đỏ (hàng 0 = đáy Đen, hàng 9 = đáy Đỏ); Sĩ, Tượng, Tướng không cần bảng
const PST: Record<string, number[]> = {
  // Tốt qua sông áp sát cung tướng địch rất mạnh, tốt chưa qua sông gần như vô dụng
  P: [
    0, 3, 6, 9, 12, 9, 6, 3, 0, 18, 36, 56, 80, 120, 80, 56, 36, 18, 14, 26, 42, 60, 80, 60, 42, 26, 14, 10, 20, 30, 34,
    40, 34, 30, 20, 10, 6, 12, 18, 18, 20, 18, 18, 12, 6, 2, 0, 8, 0, 8, 0, 8, 0, 2, 0, 0, -2, 0, 4, 0, -2, 0, 0, ...Array(27).fill(0),
  ],
  H: [
    4, 8, 16, 12, 4, 12, 16, 8, 4, 4, 10, 28, 16, 8, 16, 28, 10, 4, 12, 14, 16, 20, 18, 20, 16, 14, 12, 8, 24, 18, 24, 20,
    24, 18, 24, 8, 6, 16, 14, 18, 16, 18, 14, 16, 6, 4, 12, 16, 14, 12, 14, 16, 12, 4, 2, 6, 8, 6, 10, 6, 8, 6, 2, 4, 2, 8,
    8, 4, 8, 8, 2, 4, 0, 2, 4, 4, -2, 4, 4, 2, 0, 0, -4, 0, 0, 0, 0, 0, -4, 0,
  ],
  R: [
    14, 14, 12, 18, 16, 18, 12, 14, 14, 16, 20, 18, 24, 26, 24, 18, 20, 16, 12, 12, 12, 18, 18, 18, 12, 12, 12, 12, 18, 16,
    22, 22, 22, 16, 18, 12, 12, 14, 12, 18, 18, 18, 12, 14, 12, 12, 16, 14, 20, 20, 20, 14, 16, 12, 6, 10, 8, 14, 14, 14, 8,
    10, 6, 4, 8, 6, 14, 12, 14, 6, 8, 4, 8, 4, 8, 16, 8, 16, 8, 4, 8, -2, 10, 6, 14, 12, 14, 6, 10, -2,
  ],
  // Pháo đầu (trung lộ) mạnh ở khai cuộc, pháo tụt sâu vào đáy địch dễ bị bắt
  C: [
    6, 4, 0, -10, -12, -10, 0, 4, 6, 2, 2, 0, -4, -14, -4, 0, 2, 2, 2, 2, 0, -10, -8, -10, 0, 2, 2, 0, 0, -2, 4, 10, 4, -2,
    0, 0, 0, 0, 0, 2, 8, 2, 0, 0, 0, -2, 0, 4, 2, 6, 2, 4, 0, -2, 0, 0, 0, 2, 4, 2, 0, 0, 0, 4, 0, 8, 6, 10, 6, 8, 0, 4, 0,
    2, 4, 6, 6, 6, 4, 2, 0, 0, 0, 2, 6, 6, 6, 2, 0, 0,
  ],
};

function evaluate(b: Board, side: Seat): number {
  let score = 0;
  for (let i = 0; i < b.length; i++) {
    const p = b[i];
    if (!p) continue;
    const s = sideOf(p);
    const [r, c] = rc(i);
    // Đen soi gương theo hàng để dùng chung bảng của Đỏ
    const v = VALUE[kind(p)]! + (PST[kind(p)]?.[s === 0 ? i : at(H - 1 - r, c)] ?? 0);
    score += s === side ? v : -v;
  }
  return score;
}

interface Pos {
  b: Board;
  side: Seat;
  seen?: Record<string, number>;
  repeatDraw?: number;
}

const SEARCH: SearchGame<Pos, Move> = {
  moves: (p, caps) => legalMoves(p.b, p.side, caps),
  // Giữ seen để nước gốc biết thế nào sắp lặp; sâu hơn không cần
  play: (p, m) => ({ b: makeMove(p.b, m), side: (1 - p.side) as Seat, seen: p.seen, repeatDraw: p.repeatDraw }),
  evaluate: (p) => evaluate(p.b, p.side),
  // Cờ tướng: hết nước đi (kể cả không bị chiếu) là thua
  noMoves: () => -MATE,
  // MVV-LVA: ăn quân giá trị cao bằng quân rẻ trước
  orderKey: (p, m) => (p.b[m.to] ? VALUE[kind(p.b[m.to]!)]! * 10 - VALUE[kind(p.b[m.from]!)]! : -1),
  key: (p) => key(p.b, p.side),
  id: (m) => m.from * 90 + m.to,
  inCheck: (p) => inCheck(p.b, p.side),
  drawsByRepetition: (p) => !!p.seen && (p.seen[key(p.b, p.side)] ?? 0) + 1 >= p.repeatDraw!,
};

export function bestMove(
  b: Board,
  side: Seat,
  level: BotLevel,
  rng: Rng,
  now: () => number = Date.now,
  seen?: Record<string, number>,
  repeatDraw = 3,
): Move {
  return searchBest(SEARCH, { b, side, seen, repeatDraw }, BOT_LEVELS[level], rng, now);
}

export const cotuongGame: MinigameDefinition<CoTuongState, CoTuongView, CoTuongOpts> = {
  code: "cotuong",
  parseOpts: (raw) => OptsSchema.parse(raw ?? {}),
  create: (seats, opts) => create(seats, opts),
  apply: (s, seat, a) => apply(s, seat, a),
  view: (s) => ({ board: s.board.slice(), turn: s.turn, seen: nearRepeat(s.seen, s.opts.repeatDraw), repeatDraw: s.opts.repeatDraw, last: s.last, check: !s.over && inCheck(s.board, s.turn), over: s.over, reason: s.reason }),
  actors: (s) => (s.over ? [] : [s.turn]),
  result: (s) => s.over,
  bot: (v, seat, level, rng) => bestMove(v.board, seat, level, rng, Date.now, v.seen, v.repeatDraw),
  forfeit: (s, seat) => ({ ...s, over: { winners: [1 - seat], draw: false }, reason: "Bỏ cuộc" }),
};
