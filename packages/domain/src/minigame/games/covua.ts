import { z } from "zod";
import type { BotLevel, GameResult, MinigameDefinition, Rng, Seat } from "../types";
import { BOT_LEVELS, MATE, nearRepeat, searchBest, type SearchGame } from "../search";

// Bàn 8×8, ô = hàng*8 + cột; hàng 0 là hàng 8 (Đen, ghế 1), hàng 7 là hàng 1 (Trắng, ghế 0, đi trước).
// Trắng viết hoa, Đen viết thường: K vua, Q hậu, R xe, B tượng, N mã, P tốt.
export type Board = (string | null)[];
const at = (r: number, c: number) => r * 8 + c;
const ok = (r: number, c: number) => r >= 0 && r < 8 && c >= 0 && c < 8;
const sideOf = (p: string): Seat => (p === p.toUpperCase() ? 0 : 1);
const up = (p: string) => p.toUpperCase();
const PROMOS = ["Q", "R", "B", "N"] as const;

const OptsSchema = z
  .object({
    maxPlies: z.number().int().positive().default(400),
    repeatDraw: z.number().int().min(2).default(3),
    fiftyMove: z.number().int().positive().default(100),
  })
  .strip();
export type CoVuaOpts = z.infer<typeof OptsSchema>;

export interface Move {
  from: number;
  to: number;
  promo?: (typeof PROMOS)[number];
}

/** Phần thế cờ cần cho luật đi (dùng chung cho ván thật và bot). */
export interface Pos {
  b: Board;
  side: Seat;
  /** Quyền nhập thành còn lại, tập con của "KQkq". */
  castle: string;
  /** Ô có thể bắt tốt qua đường, -1 nếu không. */
  ep: number;
}

export interface CoVuaState extends Pos {
  opts: CoVuaOpts;
  half: number;
  ply: number;
  last: Move | null;
  seen: Record<string, number>;
  over: GameResult | null;
  reason: string | null;
}

export interface CoVuaView {
  board: Board;
  turn: Seat;
  /** Công khai trong cờ vua; bot cần để sinh nước nhập thành/bắt tốt qua đường. */
  castle: string;
  /** Thế đã gặp đủ repeatDraw−1 lần (đi lại là bị xử hoà), để bot né lặp khi đang hơn. */
  seen: Record<string, number>;
  repeatDraw: number;
  ep: number;
  last: Move | null;
  check: boolean;
  over: GameResult | null;
  reason: string | null;
}

const ActionSchema = z.object({
  from: z.number().int().min(0).max(63),
  to: z.number().int().min(0).max(63),
  promo: z.enum(PROMOS).optional(),
});

export function initialBoard(): Board {
  const b: Board = Array(64).fill(null);
  const back = "RNBQKBNR";
  for (let c = 0; c < 8; c++) {
    b[at(0, c)] = back[c]!.toLowerCase();
    b[at(1, c)] = "p";
    b[at(6, c)] = "P";
    b[at(7, c)] = back[c]!;
  }
  return b;
}

const KNIGHT = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]] as const;
const KING = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
const ROOK = KING.slice(0, 4);
const BISHOP = KING.slice(4);

/** Ô `sq` có bị bên `by` tấn công không. */
export function attacked(b: Board, sq: number, by: Seat): boolean {
  const r = Math.floor(sq / 8);
  const c = sq % 8;
  const mine = (p: string | null | undefined, k: string) => !!p && sideOf(p) === by && up(p) === k;
  for (const [dr, dc] of KNIGHT) if (ok(r + dr, c + dc) && mine(b[at(r + dr, c + dc)], "N")) return true;
  for (const [dr, dc] of KING) if (ok(r + dr, c + dc) && mine(b[at(r + dr, c + dc)], "K")) return true;
  // Tốt Trắng tấn công lên trên: ô bị đánh nằm trên tốt 1 hàng
  const pr = by === 0 ? r + 1 : r - 1;
  for (const dc of [-1, 1]) if (ok(pr, c + dc) && mine(b[at(pr, c + dc)], "P")) return true;
  const ray = (dirs: readonly (readonly [number, number])[], kinds: string) => {
    for (const [dr, dc] of dirs) {
      let nr = r + dr;
      let nc = c + dc;
      while (ok(nr, nc)) {
        const p = b[at(nr, nc)];
        if (p) {
          if (sideOf(p) === by && kinds.includes(up(p))) return true;
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
    return false;
  };
  return ray(ROOK, "RQ") || ray(BISHOP, "BQ");
}

const kingSq = (b: Board, side: Seat) => b.indexOf(side === 0 ? "K" : "k");
export const inCheck = (p: Pos) => attacked(p.b, kingSq(p.b, p.side), (1 - p.side) as Seat);

function pseudo(p: Pos, capturesOnly: boolean): Move[] {
  const { b, side } = p;
  const out: Move[] = [];
  const enemy = (1 - side) as Seat;
  const push = (from: number, to: number) => {
    const t = b[to];
    if (t && sideOf(t) === side) return false;
    if (!capturesOnly || t) out.push({ from, to });
    return !t;
  };
  for (let i = 0; i < 64; i++) {
    const pc = b[i];
    if (!pc || sideOf(pc) !== side) continue;
    const r = Math.floor(i / 8);
    const c = i % 8;
    const k = up(pc);
    if (k === "N" || k === "K")
      for (const [dr, dc] of k === "N" ? KNIGHT : KING) if (ok(r + dr, c + dc)) push(i, at(r + dr, c + dc));
    if (k === "R" || k === "B" || k === "Q")
      for (const [dr, dc] of k === "R" ? ROOK : k === "B" ? BISHOP : KING) {
        let nr = r + dr;
        let nc = c + dc;
        while (ok(nr, nc) && push(i, at(nr, nc))) {
          nr += dr;
          nc += dc;
        }
      }
    if (k === "P") {
      const dir = side === 0 ? -1 : 1;
      const last = side === 0 ? 0 : 7;
      const add = (to: number) => {
        if (Math.floor(to / 8) === last) for (const promo of PROMOS) out.push({ from: i, to, promo });
        else out.push({ from: i, to });
      };
      const one = at(r + dir, c);
      if (ok(r + dir, c) && !b[one]) {
        // Phong cấp tính là nước "ồn" nên vẫn xét trong quiescence
        if (!capturesOnly || Math.floor(one / 8) === last) add(one);
        const start = side === 0 ? 6 : 1;
        if (!capturesOnly && r === start && !b[at(r + 2 * dir, c)]) out.push({ from: i, to: at(r + 2 * dir, c) });
      }
      for (const dc of [-1, 1]) {
        if (!ok(r + dir, c + dc)) continue;
        const to = at(r + dir, c + dc);
        const t = b[to];
        if ((t && sideOf(t) === enemy) || to === p.ep) add(to);
      }
    }
    if (k === "K" && !capturesOnly) {
      // Nhập thành: vua và xe chưa đi, ô giữa trống, vua không đang/đi qua/tới ô bị chiếu
      const row = side === 0 ? 7 : 0;
      const [kk, qq] = side === 0 ? ["K", "Q"] : ["k", "q"];
      if (i === at(row, 4) && !attacked(b, i, enemy)) {
        if (p.castle.includes(kk) && !b[at(row, 5)] && !b[at(row, 6)] && !attacked(b, at(row, 5), enemy) && !attacked(b, at(row, 6), enemy))
          out.push({ from: i, to: at(row, 6) });
        if (p.castle.includes(qq) && !b[at(row, 3)] && !b[at(row, 2)] && !b[at(row, 1)] && !attacked(b, at(row, 3), enemy) && !attacked(b, at(row, 2), enemy))
          out.push({ from: i, to: at(row, 2) });
      }
    }
  }
  return out;
}

export function play(p: Pos, m: Move): Pos {
  const b = p.b.slice();
  const pc = b[m.from]!;
  const k = up(pc);
  let ep = -1;
  if (k === "P" && m.to === p.ep) b[m.to + (p.side === 0 ? 8 : -8)] = null;
  if (k === "P" && Math.abs(m.to - m.from) === 16) ep = (m.to + m.from) / 2;
  b[m.to] = m.promo ? (p.side === 0 ? m.promo : m.promo.toLowerCase()) : pc;
  b[m.from] = null;
  if (k === "K" && Math.abs(m.to - m.from) === 2) {
    const rookFrom = m.to > m.from ? m.from + 3 : m.from - 4;
    const rookTo = m.to > m.from ? m.from + 1 : m.from - 1;
    b[rookTo] = b[rookFrom]!;
    b[rookFrom] = null;
  }
  // Vua/xe rời ô gốc hoặc xe bị ăn tại ô gốc thì mất quyền nhập thành tương ứng
  const lost: Record<number, string> = { 60: "KQ", 4: "kq", 63: "K", 56: "Q", 7: "k", 0: "q" };
  let castle = p.castle;
  for (const sq of [m.from, m.to]) for (const ch of lost[sq] ?? "") castle = castle.replace(ch, "");
  return { b, side: (1 - p.side) as Seat, castle, ep };
}

export const legalMoves = (p: Pos, capturesOnly = false) =>
  pseudo(p, capturesOnly).filter((m) => {
    const n = play(p, m);
    return !attacked(n.b, kingSq(n.b, p.side), n.side);
  });

function key(p: Pos) {
  const canCaptureEp = p.ep >= 0 && legalMoves(p).some(
    (m) => m.to === p.ep && up(p.b[m.from]!) === "P",
  );
  return p.b.map((x) => x ?? ".").join("") + p.side + p.castle + (canCaptureEp ? p.ep : -1);
}

// Chỉ còn vua, hoặc vua + 1 tượng/mã: không bên nào chiếu bí được
function insufficient(b: Board) {
  const rest = b.filter((x): x is string => !!x && up(x) !== "K");
  return rest.length === 0 || (rest.length === 1 && "BN".includes(up(rest[0]!)));
}

function finish(s: CoVuaState) {
  const k = key(s);
  s.seen[k] = (s.seen[k] ?? 0) + 1;
  const draw = (reason: string) => {
    s.over = { winners: [], draw: true };
    s.reason = reason;
  };
  if (legalMoves(s).length === 0) {
    if (inCheck(s)) {
      s.over = { winners: [1 - s.side], draw: false };
      s.reason = "Chiếu hết";
    } else draw("Hết nước đi (hoà pat)");
  } else if (insufficient(s.b)) draw("Không đủ quân chiếu hết");
  else if (s.seen[k]! >= s.opts.repeatDraw) draw("Lặp lại thế cờ");
  else if (s.half >= s.opts.fiftyMove) draw("Luật 50 nước");
  else if (s.ply >= s.opts.maxPlies) draw("Quá số nước");
}

function apply(state: CoVuaState, seat: Seat, raw: unknown) {
  const parsed = ActionSchema.safeParse(raw);
  if (!parsed.success) return { ok: false as const, reason: "Nước đi không hợp lệ" };
  if (state.over) return { ok: false as const, reason: "Ván đã kết thúc" };
  if (seat !== state.side) return { ok: false as const, reason: "Chưa tới lượt" };
  const m = parsed.data;
  const legal = legalMoves(state).find((x) => x.from === m.from && x.to === m.to && (x.promo ?? "Q") === (m.promo ?? "Q"));
  if (!legal) return { ok: false as const, reason: "Nước đi sai luật" };
  const reset = up(state.b[legal.from]!) === "P" || !!state.b[legal.to] || legal.to === state.ep;
  const s: CoVuaState = { ...state, ...play(state, legal), seen: { ...state.seen } };
  s.half = reset ? 0 : state.half + 1;
  s.ply++;
  s.last = legal;
  finish(s);
  return { ok: true as const, state: s };
}

// ---------------- Bot: điểm quân + bảng điểm vị trí (PST), tìm nước bằng search.ts ----------------
const VALUE: Record<string, number> = { K: 0, Q: 900, R: 500, B: 330, N: 320, P: 100 };

// Bảng điểm vị trí kiểu "Simplified Evaluation Function", nhìn từ phía Trắng, hàng 0 = hàng 8
const PST: Record<string, number[]> = {
  P: [
    0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0,
  ],
  N: [
    -50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20,
    20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50,
    -40, -30, -30, -30, -30, -40, -50,
  ],
  B: [
    -20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5,
    5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10,
    -10, -10, -10, -10, -20,
  ],
  R: [
    0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0,
    0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0,
  ],
  Q: [
    -20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20,
  ],
  K: [
    -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10,
    20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20,
  ],
};
// Tàn cuộc vua phải ra giữa bàn
const KING_END = [
  -50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10,
  30, 40, 40, 30, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0,
  -30, -30, -50, -30, -30, -30, -30, -30, -30, -50,
];

function evaluate(p: Pos): number {
  // Tàn cuộc: hết hậu hoặc mỗi bên còn ít quân lớn
  let heavy = 0;
  for (const x of p.b) if (x && up(x) !== "P" && up(x) !== "K") heavy += VALUE[up(x)]!;
  const endgame = heavy <= 2600 || !p.b.some((x) => x && up(x) === "Q");
  let score = 0;
  for (let i = 0; i < 64; i++) {
    const x = p.b[i];
    if (!x) continue;
    const s = sideOf(x);
    // Đen soi gương theo hàng để dùng chung bảng của Trắng
    const sq = s === 0 ? i : (7 - Math.floor(i / 8)) * 8 + (i % 8);
    const k = up(x);
    const v = VALUE[k]! + (k === "K" && endgame ? KING_END[sq]! : PST[k]![sq]!);
    score += s === p.side ? v : -v;
  }
  return score;
}

/** Thế cờ cho bot: kèm số lần mỗi thế đã gặp để nước gốc né lặp khi đang hơn. */
type SearchPos = Pos & { seen?: Record<string, number>; repeatDraw?: number };

const SEARCH: SearchGame<SearchPos, Move> = {
  moves: (p, caps) => legalMoves(p, caps),
  play: (p, m) => ({ ...play(p, m), seen: p.seen, repeatDraw: p.repeatDraw }),
  evaluate,
  noMoves: (p) => (inCheck(p) ? -MATE : 0),
  orderKey: (p, m) => (p.b[m.to] ? VALUE[up(p.b[m.to]!)]! * 10 - VALUE[up(p.b[m.from]!)]! : 0) + (m.promo === "Q" ? 800 : 0),
  key,
  id: (m) => m.from * 64 + m.to + (m.promo ? PROMOS.indexOf(m.promo) * 4096 + 4096 : 0),
  inCheck,
  drawsByRepetition: (p) => !!p.seen && (p.seen[key(p)] ?? 0) + 1 >= p.repeatDraw!,
};

export function bestMove(p: SearchPos, level: BotLevel, rng: Rng, now: () => number = Date.now): Move {
  return searchBest(SEARCH, p, BOT_LEVELS[level], rng, now);
}

export const covuaGame: MinigameDefinition<CoVuaState, CoVuaView, CoVuaOpts> = {
  code: "covua",
  parseOpts: (raw) => OptsSchema.parse(raw ?? {}),
  create: (_seats, opts) => {
    const pos: Pos = { b: initialBoard(), side: 0, castle: "KQkq", ep: -1 };
    return { ...pos, opts, half: 0, ply: 0, last: null, seen: { [key(pos)]: 1 }, over: null, reason: null };
  },
  apply: (s, seat, a) => apply(s, seat, a),
  view: (s) => ({ board: s.b.slice(), turn: s.side, castle: s.castle, seen: nearRepeat(s.seen, s.opts.repeatDraw), repeatDraw: s.opts.repeatDraw, ep: s.ep, last: s.last, check: !s.over && inCheck(s), over: s.over, reason: s.reason }),
  actors: (s) => (s.over ? [] : [s.side]),
  result: (s) => s.over,
  bot: (v, seat, level, rng) =>
    bestMove({ b: v.board, side: seat, castle: v.castle, ep: v.ep, seen: v.seen, repeatDraw: v.repeatDraw }, level, rng),
  forfeit: (s, seat) => ({ ...s, over: { winners: [1 - seat], draw: false }, reason: "Bỏ cuộc" }),
};
