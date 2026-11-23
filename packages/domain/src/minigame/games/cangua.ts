import { z } from "zod";

import type { BotLevel, GameResult, MinigameDefinition, Rng, Seat } from "../types";

// Vị trí ngựa: -1 ở chuồng xuất phát, 0..55 tiến độ trên đường đua (0 = ô xuất quân, 55 = cửa đích), 56..61 = bậc 1..6
const STABLE = -1;
const GATE = 55;
const TRACK = 56;
const HORSES = 4;
const SAFE = [0, 7, 14, 21, 28, 35, 42, 49];
const PORTALS = [3, 17, 31, 45];
const PORTAL_JUMP = 14;

const optionsSchema = z
  .object({
    fun: z.boolean(),
    dice: z.union([z.literal(1), z.literal(2)]),
    moveMode: z.enum(["total", "split"]),
    exit2: z.enum(["d16", "any6"]),
    exit1: z.enum(["6", "16"]),
    noJump: z.boolean(),
    homeRule: z.enum(["thru", "vn", "count"]),
    dblUp: z.boolean(),
    dblHalf: z.boolean(),
    winRule: z.enum(["top4", "home"]),
    triple: z.boolean(),
    playOn: z.boolean(),
  })
  .strict();
export type CaNguaOpts = z.infer<typeof optionsSchema>;

export interface CaNguaMove {
  horse: number;
  to: number;
  use: number[];
  portal?: boolean;
  kick?: { seat: Seat; horse: number };
}

export interface CaNguaState {
  opts: CaNguaOpts;
  colors: number[];
  horses: number[][];
  turn: Seat;
  phase: "roll" | "move";
  dice: number[];
  used: number[];
  streak: number;
  finished: Seat[];
  forfeited: Seat[];
  last: string;
  over: boolean;
}

export type CaNguaView = Omit<CaNguaState, "opts"> & { rules: CaNguaOpts; moves: CaNguaMove[]; result: GameResult | null };

const square = (color: number, p: number) => (color * 14 + p) % TRACK;
const isSafe = (s: CaNguaState, sq: number) => s.opts.fun && SAFE.includes(sq);
const out = (s: CaNguaState, seat: Seat) => s.finished.includes(seat) || s.forfeited.includes(seat);

/** Ngựa nào đang đứng ở ô bàn `sq` (chỉ xét đường đua). */
function occupants(s: CaNguaState, sq: number) {
  const hits: { seat: Seat; horse: number }[] = [];
  s.horses.forEach((hs, seat) => {
    if (s.forfeited.includes(seat)) return;
    hs.forEach((p, horse) => {
      if (p >= 0 && p <= GATE && square(s.colors[seat]!, p) === sq) hits.push({ seat, horse });
    });
  });
  return hits;
}

function bonus(s: CaNguaState) {
  const [a, b] = s.dice as [number, number];
  if (s.opts.dice === 1) return a === 6;
  return a === b || (s.opts.exit2 === "d16" ? a + b === 7 && (a === 1 || a === 6) : a === 6 || b === 6);
}

function canExit(s: CaNguaState) {
  const [a] = s.dice as [number];
  if (s.opts.dice === 1) return a === 6 || (s.opts.exit1 === "16" && a === 1);
  return bonus(s);
}

/** Ngựa đi từ tiến độ `from` tới `to` trên đường đua: chặn nhảy đầu, không đứng chồng ngựa nhà, đá ngựa địch. */
function pathClear(s: CaNguaState, seat: Seat, from: number, to: number) {
  if (!s.opts.noJump) return true;
  for (let p = from + 1; p < to; p++) {
    const sq = square(s.colors[seat]!, p);
    if (!isSafe(s, sq) && occupants(s, sq).length) return false;
  }
  return true;
}

function trackLanding(s: CaNguaState, seat: Seat, from: number, to: number): { ok: boolean; kick?: CaNguaMove["kick"] } {
  if (!pathClear(s, seat, from, to)) return { ok: false };
  const color = s.colors[seat]!;
  const sq = square(color, to);
  const here = occupants(s, sq);
  if (isSafe(s, sq)) return { ok: true };
  if (here.some((h) => h.seat === seat)) return { ok: false };
  return { ok: true, kick: here[0] };
}

/** Lên bậc trong chuồng đích: bậc đích trống, noJump thì không vượt ngựa nhà. */
function homeFree(s: CaNguaState, seat: Seat, from: number, to: number) {
  if (to > TRACK + 5) return false;
  const hs = s.horses[seat]!;
  if (hs.includes(to)) return false;
  return !s.opts.noJump || !hs.some((p) => p > Math.max(from, GATE) && p < to);
}

/** Các bước đi có thể từ bộ xúc xắc còn lại; exact = chỉ dùng để dừng vừa khít cửa (luật vn). */
function stepOptions(s: CaNguaState) {
  const left = s.dice.map((d, i) => ({ d, i })).filter(({ i }) => !s.used.includes(i));
  const all = left.map(({ i }) => i);
  if (left.length === 1) return [{ k: left[0]!.d, use: all, exact: false }];
  const [a, b] = [left[0]!.d, left[1]!.d];
  if (s.opts.moveMode === "split") return left.map(({ d, i }) => ({ k: d, use: [i], exact: false }));
  const opts = [{ k: a + b, use: all, exact: false }];
  if (a === b && s.opts.dblHalf) opts.push({ k: a, use: all, exact: false });
  if (s.opts.homeRule === "vn") opts.push({ k: a, use: all, exact: true }, { k: b, use: all, exact: true });
  return opts;
}

export function legalMoves(s: CaNguaState): CaNguaMove[] {
  if (s.over || s.phase !== "move") return [];
  const seat = s.turn;
  const hs = s.horses[seat]!;
  const moves: CaNguaMove[] = [];
  const add = (m: CaNguaMove) => {
    if (!moves.some((x) => x.horse === m.horse && x.to === m.to && !!x.portal === !!m.portal)) moves.push(m);
  };
  const fresh = s.used.length === 0;
  const double = s.opts.dice === 2 && s.dice[0] === s.dice[1];

  hs.forEach((p, horse) => {
    if (p === STABLE) {
      // Ngựa trong chuồng như nhau nên chỉ cần 1 nước xuất quân
      if (!fresh || !canExit(s) || hs.indexOf(STABLE) !== horse) return;
      const land = trackLanding(s, seat, 0, 0);
      if (land.ok) add({ horse, to: 0, use: s.dice.map((_, i) => i), kick: land.kick });
      return;
    }
    const inHome = p > GATE;
    const all = s.dice.map((_, i) => i);
    // Leo bậc theo luật vào chuồng
    if (inHome || p === GATE) {
      const step = inHome ? p - GATE : 0;
      if (s.opts.homeRule === "thru" && inHome) {
        if (fresh && bonus(s) && homeFree(s, seat, p, p + 1)) add({ horse, to: p + 1, use: all });
        return;
      }
      if (s.opts.homeRule === "vn") {
        if (!fresh) return;
        if (double && s.opts.dblUp && homeFree(s, seat, p, p + 1)) add({ horse, to: p + 1, use: all });
        const values = new Set(s.dice);
        // Từ cửa ra n lên bậc n; ở bậc k phải ra đúng k+1
        for (const n of values) {
          const target = step === 0 ? n : n === step + 1 ? n : 0;
          if (target > 0 && homeFree(s, seat, p, GATE + target)) add({ horse, to: GATE + target, use: all });
        }
        return;
      }
      if (inHome) {
        for (const o of stepOptions(s)) if (!o.exact && homeFree(s, seat, p, p + o.k)) add({ horse, to: p + o.k, use: o.use });
        return;
      }
    }
    for (const o of stepOptions(s)) {
      const to = p + o.k;
      if (o.exact && to !== GATE) continue;
      if (to > GATE) {
        if (s.opts.homeRule === "vn") continue;
        if (!pathClear(s, seat, p, GATE + 1)) continue;
        if (homeFree(s, seat, GATE, to)) add({ horse, to, use: o.use });
        continue;
      }
      const land = trackLanding(s, seat, p, to);
      if (!land.ok) continue;
      add({ horse, to, use: o.use, kick: land.kick });
      const sq = square(s.colors[seat]!, to);
      if (s.opts.fun && PORTALS.includes(sq) && to + PORTAL_JUMP <= GATE) {
        // Cổng dịch chuyển bay thẳng, không xét nhảy đầu
        const jump = trackLanding({ ...s, opts: { ...s.opts, noJump: false } }, seat, to, to + PORTAL_JUMP);
        if (jump.ok) add({ horse, to: to + PORTAL_JUMP, use: o.use, portal: true, kick: jump.kick ?? land.kick });
      }
    }
  });
  return moves;
}

function won(s: CaNguaState, seat: Seat) {
  const hs = s.horses[seat]!;
  return s.opts.winRule === "home" ? hs.every((p) => p > GATE) : hs.every((p) => p >= GATE + 3);
}

function nextSeat(s: CaNguaState) {
  const n = s.horses.length;
  for (let k = 1; k <= n; k++) {
    const seat = (s.turn + k) % n;
    if (!out(s, seat)) return seat;
  }
  return s.turn;
}

function checkEnd(s: CaNguaState) {
  const alive = s.horses.map((_, i) => i).filter((i) => !out(s, i));
  if (alive.length <= 1 || (!s.opts.playOn && s.finished.length > 0)) s.over = true;
}

/** Hết nước đi: đổ thưởng thì đổ tiếp, không thì sang người kế. */
function endTurn(s: CaNguaState) {
  s.phase = "roll";
  s.used = [];
  if (out(s, s.turn) || !bonus(s)) {
    s.streak = 0;
    s.turn = nextSeat(s);
  }
}

function roll(s: CaNguaState, rng: Rng) {
  s.dice = Array.from({ length: s.opts.dice }, () => Math.floor(rng() * 6) + 1);
  s.used = [];
  s.streak = bonus(s) ? s.streak + 1 : 0;
  s.last = `Ghế ${s.turn + 1} đổ ${s.dice.join("-")}`;
  if (s.opts.triple && s.opts.dice === 2 && s.streak >= 3) {
    s.last += " — đổ thưởng 3 lần liền, mất lượt";
    s.streak = 0;
    s.phase = "roll";
    s.turn = nextSeat(s);
    return;
  }
  s.phase = "move";
  if (!legalMoves(s).length) {
    s.last += " — không có nước đi";
    endTurn(s);
  }
}

function play(s: CaNguaState, m: CaNguaMove) {
  const seat = s.turn;
  s.horses[seat]![m.horse] = m.to;
  if (m.kick) s.horses[m.kick.seat]![m.kick.horse] = STABLE;
  s.used = [...s.used, ...m.use];
  s.last = `Ghế ${seat + 1} đi ngựa ${m.horse + 1}${m.portal ? " qua cổng +14" : ""}${m.kick ? `, đá ngựa ghế ${m.kick.seat + 1}` : ""}`;
  if (!s.finished.includes(seat) && won(s, seat)) s.finished.push(seat);
  checkEnd(s);
  if (s.over) return;
  if (s.used.length < s.dice.length && legalMoves(s).length) return;
  endTurn(s);
}

const score = (hs: number[]) => hs.reduce((t, p) => t + p + 1, 0);

function result(s: CaNguaState): GameResult | null {
  if (!s.over) return null;
  const rest = s.horses
    .map((hs, seat) => ({ seat, v: score(hs) }))
    .filter(({ seat }) => !out(s, seat))
    .sort((x, y) => y.v - x.v)
    .map(({ seat }) => seat);
  const ranks = [...s.finished, ...rest, ...[...s.forfeited].reverse()];
  return { winners: [ranks[0]!], draw: false, ranks };
}

const clone = (s: CaNguaState): CaNguaState => ({
  ...s,
  horses: s.horses.map((h) => [...h]),
  dice: [...s.dice],
  used: [...s.used],
  finished: [...s.finished],
  forfeited: [...s.forfeited],
});

/**
 * Bot cấp 1 đi ngẫu nhiên; cấp 2 ưu tiên đá ngựa, vào chuồng, xuất quân rồi đi xa.
 * Cấp 3 (đo 400 ván/preset thắng cấp 2 ~60%): đá và xuất quân mạnh tay hơn, dồn bước cho ngựa
 * dẫn đầu về đích. Đã thử né ô bị đuổi / cứu ngựa bị doạ: không thắng thêm (cứu ngựa còn tệ đi) nên bỏ.
 */
function bot(v: CaNguaView, seat: Seat, level: BotLevel, rng: Rng) {
  if (v.result || v.turn !== seat) return null;
  if (v.phase === "roll") return { type: "roll" };
  if (!v.moves.length) return null;
  if (level === 1) return { type: "move", i: Math.floor(rng() * v.moves.length) };
  const [kick, exit, lead] = level === 3 ? [150, 120, 8] : [100, 40, 0];
  const from = (m: CaNguaMove) => v.horses[seat]![m.horse]!;
  const value = (m: CaNguaMove) => {
    const p = Math.max(from(m), 0);
    return (m.kick ? kick : 0) + (m.to > GATE ? 60 : 0) + (from(m) === STABLE ? exit : 0) + (m.to - p) * (1 + (lead * p) / GATE);
  };
  let best = 0;
  v.moves.forEach((m, i) => {
    if (value(m) > value(v.moves[best]!)) best = i;
  });
  return { type: "move", i: best };
}

export const canguaGame: MinigameDefinition<CaNguaState, CaNguaView, CaNguaOpts> = {
  code: "cangua",
  parseOpts: (raw) => optionsSchema.parse(raw),
  create(seatCount, opts, rng) {
    if (seatCount < 2 || seatCount > 4) throw new Error("Cờ Cá Ngựa cần 2–4 ghế");
    return {
      opts,
      // 2 người ngồi đối diện để đường đua cân bằng
      colors: Array.from({ length: seatCount }, (_, s) => (seatCount === 2 ? s * 2 : s)),
      horses: Array.from({ length: seatCount }, () => Array<number>(HORSES).fill(STABLE)),
      turn: Math.floor(rng() * seatCount),
      phase: "roll",
      dice: [],
      used: [],
      streak: 0,
      finished: [],
      forfeited: [],
      last: "",
      over: false,
    };
  },
  apply(state, seat, action, rng) {
    if (state.over || seat !== state.turn) return { ok: false, reason: "Chưa đến lượt của bạn" };
    const a = action as { type?: unknown; i?: unknown } | null;
    const s = clone(state);
    if (a?.type === "roll") {
      if (s.phase !== "roll") return { ok: false, reason: "Đã đổ xúc xắc, hãy chọn ngựa" };
      roll(s, rng);
      return { ok: true, state: s };
    }
    if (a?.type === "move" && typeof a.i === "number") {
      const m = legalMoves(s)[a.i];
      if (!m) return { ok: false, reason: "Nước đi không hợp lệ" };
      play(s, m);
      return { ok: true, state: s };
    }
    return { ok: false, reason: "Hành động không hợp lệ" };
  },
  view: (s) => {
    const { opts, ...rest } = s;
    return { ...rest, rules: opts, moves: legalMoves(s), result: result(s) };
  },
  actors: (s) => (s.over ? [] : [s.turn]),
  result,
  bot,
  forfeit(state, seat) {
    if (state.over || out(state, seat)) return state;
    const s = clone(state);
    s.forfeited.push(seat);
    checkEnd(s);
    if (!s.over && s.turn === seat) {
      s.phase = "roll";
      s.used = [];
      s.streak = 0;
      s.turn = nextSeat(s);
    }
    return s;
  },
  timeoutAction: (v) => (v.phase === "roll" ? { type: "roll" } : { type: "move", i: 0 }),
};
