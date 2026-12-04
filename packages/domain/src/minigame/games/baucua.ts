import { z } from "zod";

import type { GameResult, MinigameDefinition, Rng, Seat } from "../types";

export const BAUCUA_FACES = ["nai", "bau", "ga", "ca", "cua", "tom"] as const;
type Face = (typeof BAUCUA_FACES)[number];

const pos = z.number().int().positive();
const optionsSchema = z
  .object({ rounds: pos, chips: z.array(pos).min(1), startChips: pos, relief: z.number().int().nonnegative() })
  .strict();
type BauCuaOpts = z.infer<typeof optionsSchema>;

export interface BauCuaState {
  opts: BauCuaOpts;
  round: number;
  chips: number[];
  bets: Record<Face, number>[];
  ready: boolean[];
  forfeited: Seat[];
  roll: Face[] | null;
  /** Lời/lỗ ván vừa lắc theo ghế. */
  delta: number[];
  over: boolean;
}
export type BauCuaView = Omit<BauCuaState, "opts"> & { rules: BauCuaOpts; result: GameResult | null };

const noBets = () => Object.fromEntries(BAUCUA_FACES.map((f) => [f, 0])) as Record<Face, number>;
const active = (s: BauCuaState) => s.chips.map((_, i) => i).filter((i) => !s.forfeited.includes(i));
const staked = (b: Record<Face, number>) => BAUCUA_FACES.reduce((t, f) => t + b[f], 0);

/** Mọi người chốt cược thì lắc 3 xúc xắc: cửa ra k mặt ăn ×k và nhận lại tiền đặt; cháy túi được cứu trợ. */
function settle(s: BauCuaState, rng: Rng) {
  s.roll = Array.from({ length: 3 }, () => BAUCUA_FACES[Math.floor(rng() * 6)]!);
  s.delta = s.chips.map(() => 0);
  for (const seat of active(s)) {
    const b = s.bets[seat]!;
    let back = 0;
    for (const f of BAUCUA_FACES) {
      const hits = s.roll.filter((x) => x === f).length;
      if (hits) back += b[f] * (hits + 1);
    }
    s.delta[seat] = back - staked(b);
    s.chips[seat]! += back;
  }
  s.over = s.round >= s.opts.rounds;
  if (!s.over)
    for (const seat of active(s)) if (s.chips[seat]! < Math.min(...s.opts.chips)) s.chips[seat]! += s.opts.relief;
  s.round++;
  s.bets = s.bets.map(noBets);
  s.ready = s.ready.map(() => false);
}

function result(s: BauCuaState): GameResult | null {
  if (!s.over) return null;
  const ranks = [...active(s).sort((a, b) => s.chips[b]! - s.chips[a]!), ...[...s.forfeited].reverse()];
  const top = s.chips[ranks[0]!]!;
  const winners = active(s).filter((i) => s.chips[i] === top);
  return { winners, draw: active(s).length > 1 && winners.length === active(s).length, ranks, chips: [...s.chips] };
}

const clone = (s: BauCuaState): BauCuaState => ({
  ...s,
  chips: [...s.chips],
  bets: s.bets.map((b) => ({ ...b })),
  ready: [...s.ready],
  forfeited: [...s.forfeited],
});

export const baucuaGame: MinigameDefinition<BauCuaState, BauCuaView, BauCuaOpts> = {
  code: "baucua",
  parseOpts: (raw) => optionsSchema.parse(raw),
  create(seatCount, opts) {
    return {
      opts,
      round: 1,
      chips: Array<number>(seatCount).fill(opts.startChips),
      bets: Array.from({ length: seatCount }, noBets),
      ready: Array<boolean>(seatCount).fill(false),
      forfeited: [],
      roll: null,
      delta: Array<number>(seatCount).fill(0),
      over: false,
    };
  },
  apply(state, seat, action, rng) {
    if (state.over || state.forfeited.includes(seat) || state.ready[seat] !== false)
      return { ok: false, reason: "Bạn đã chốt cược ván này" };
    const a = action as { type?: unknown; face?: unknown; chip?: unknown } | null;
    const s = clone(state);
    if (a?.type === "bet") {
      const face = BAUCUA_FACES.find((f) => f === a.face);
      if (!face || typeof a.chip !== "number" || !s.opts.chips.includes(a.chip)) return { ok: false, reason: "Cược không hợp lệ" };
      if (a.chip > s.chips[seat]!) return { ok: false, reason: "Không đủ chip" };
      s.chips[seat]! -= a.chip;
      s.bets[seat]![face] += a.chip;
    } else if (a?.type === "clear") {
      s.chips[seat]! += staked(s.bets[seat]!);
      s.bets[seat] = noBets();
    } else if (a?.type === "ready") {
      s.ready[seat] = true;
      if (active(s).every((i) => s.ready[i])) settle(s, rng);
    } else return { ok: false, reason: "Hành động không hợp lệ" };
    return { ok: true, state: s };
  },
  view: (s) => {
    const { opts, ...rest } = s;
    return { ...rest, rules: opts, result: result(s) };
  },
  // Mọi người đặt cược cùng lúc, ai chốt rồi thì chờ
  actors: (s) => (s.over ? [] : active(s).filter((i) => !s.ready[i])),
  deadlineKey: (s) => s.round,
  result,
  /**
   * May rủi thuần nên mức bot chỉ đổi "tính cách" cho giống người: Dễ đặt 1 chip nhỏ, Vừa 1–2 cửa,
   * Khó rải 1–3 cửa với mệnh giá to hơn nhưng giữ lại phần lớn túi. Mỗi lần gọi đặt 1 chip rồi tới lượt sau.
   */
  bot(v, seat, level, rng) {
    if (v.result || v.ready[seat]) return null;
    const placed = staked(v.bets[seat]!);
    const budget = Math.floor((v.chips[seat]! + placed) * ({ 1: 0.05, 2: 0.15, 3: 0.25 } as const)[level]);
    const faces = BAUCUA_FACES.filter((f) => v.bets[seat]![f] > 0).length;
    const wantFaces = level === 1 ? 1 : 1 + Math.floor(rng() * (level === 2 ? 2 : 3));
    const affordable = v.rules.chips.filter((c) => c <= v.chips[seat]! && placed + c <= Math.max(budget, Math.min(...v.rules.chips)));
    if (affordable.length && (placed === 0 || faces < wantFaces)) {
      const chip = level === 1 ? affordable[0]! : affordable[Math.floor(rng() * affordable.length)]!;
      return { type: "bet", face: BAUCUA_FACES[Math.floor(rng() * 6)], chip };
    }
    return { type: "ready" };
  },
  forfeit(state, seat) {
    if (state.over || state.forfeited.includes(seat)) return state;
    const s = clone(state);
    s.chips[seat]! += staked(s.bets[seat]!);
    s.bets[seat] = noBets();
    s.forfeited.push(seat);
    if (!active(s).length) s.over = true;
    // Không có rng ở đây nên để người còn lại chốt lại, lần chốt sau sẽ lắc
    else if (active(s).every((i) => s.ready[i])) s.ready = s.ready.map(() => false);
    return s;
  },
  timeoutAction: () => ({ type: "ready" }),
};
