import { z } from "zod";
import type { BotLevel, GameResult, MinigameDefinition, Rng, Seat } from "../types";

// Sâm Lốc theo boardgamevui.com/sam. Lá = rank*4 + suit, rank 0..12 = A,2..10,J,Q,K (Át trước); chất không phân hơn kém.
export type Card = number;
export const rank = (c: Card) => c >> 2;
export const suitOf = (c: Card) => c & 3;
/** Sức mạnh lá: 3 nhỏ nhất … A, 2 lớn nhất. */
export const power = (c: Card) => (rank(c) + 11) % 13;
export const sortHand = (cs: Card[]) => [...cs].sort((a, b) => power(a) - power(b) || suitOf(a) - suitOf(b));
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const HAND = 10;
const TWO = 1;

const OptsSchema = z
  .object({
    sam: z.boolean().default(true),
    // Phần trả: thắng báo Sâm/ăn trắng mỗi nhà, cóng; chặn Sâm thì người báo đền samPay*(n-1)
    samPay: z.number().int().nonnegative().default(20),
    whitePay: z.number().int().nonnegative().default(20),
    congPay: z.number().int().nonnegative().default(15),
    // Luật phụ (0/false = tắt như BGVN): thối mỗi lá 2 còn trên tay; báo 1 mà nhà trên không đánh lá lẻ to nhất thì đền làng
    thoiPay: z.number().int().nonnegative().default(0),
    bao1: z.boolean().default(false),
  })
  .strip();
export type SamOpts = z.infer<typeof OptsSchema>;

export type ComboType = "single" | "pair" | "triple" | "four" | "straight";
export interface Combo { t: ComboType; n: number; top: number }

/** Nhận bộ: lẻ/đôi/sám cô/tứ quý theo sức mạnh; sảnh ≥3 lá khác số (A-2-3 thấp nhất, Q-K-A cao nhất, cấm K-A-2). */
export function combo(cards: Card[]): Combo | null {
  const n = cards.length;
  if (!n) return null;
  const rs = cards.map(rank);
  if (rs.every((r) => r === rs[0])) {
    if (n > 4) return null;
    return { t: (["single", "pair", "triple", "four"] as const)[n - 1]!, n, top: power(cards[0]!) };
  }
  if (n < 3 || new Set(rs).size !== n) return null;
  const s = [...rs].sort((a, b) => a - b);
  if (s.every((r, i) => !i || r === s[i - 1]! + 1)) return { t: "straight", n, top: s[n - 1]! };
  // Sảnh Át cao: có Át, phần còn lại là n-1 lá cao nhất liền nhau tới K
  if (s[0] === 0 && s.slice(1).every((r, i) => r === 13 - (n - 1) + i)) return { t: "straight", n, top: 13 };
  return null;
}

/** Chặt: cùng loại cùng số lá và lớn hơn hẳn; tứ quý chặt được 1 lá 2. */
export function beats(a: Combo | null, b: Combo | null): boolean {
  if (!b) return false;
  if (!a) return true;
  if (b.t === "four" && a.t === "single" && a.top === 12) return true;
  return a.t === b.t && a.n === b.n && b.top > a.top;
}

/** Cấm về bằng 2: đánh hết tay bằng bộ có lá 2, trừ khi trên tay chỉ còn toàn 2 (để ván không kẹt). */
export const badFinish = (hand: Card[], cards: Card[]) =>
  cards.length === hand.length && cards.some((c) => rank(c) === TWO) && !hand.every((c) => rank(c) === TWO);

/** Ăn trắng ngay khi chia, đúng thứ tự ưu tiên BGVN. */
export function white(hand: Card[]): string | null {
  const cnt = new Map<number, number>();
  hand.forEach((c) => cnt.set(rank(c), (cnt.get(rank(c)) ?? 0) + 1));
  const vals = [...cnt.values()];
  if (cnt.get(TWO) === 4) return "Tứ quý 2";
  if (combo(hand)) return "Sảnh rồng";
  if (hand.every((c) => suitOf(c) < 2) || hand.every((c) => suitOf(c) >= 2)) return "Đồng màu";
  if (vals.filter((x) => x >= 3).length === 3) return "Ba sám cô";
  if (vals.reduce((t, x) => t + (x >> 1), 0) === 5) return "Năm đôi";
  return null;
}

/** Mọi bộ đánh được từ tay (đại diện mỗi cỡ của từng số + mọi sảnh), dùng cho bot và nút Gợi ý. */
export function allCombos(hand: Card[]): Card[][] {
  const h = sortHand(hand);
  const out = new Map<string, Card[]>();
  const add = (cs: Card[]) => {
    if (!combo(cs)) return;
    const k = sortHand(cs).join(",");
    if (!out.has(k)) out.set(k, sortHand(cs));
  };
  const by = new Map<number, Card[]>();
  h.forEach((c) => by.set(rank(c), [...(by.get(rank(c)) ?? []), c]));
  for (const cs of by.values()) for (let k = 1; k <= cs.length; k++) add(cs.slice(0, k));
  const runs = (order: number[], keep: (seg: number[]) => boolean) => {
    for (let i = 0; i < order.length; i++)
      for (let j = i; j < order.length && by.has(order[j]!); j++)
        if (j - i >= 2 && keep(order.slice(i, j + 1))) add(order.slice(i, j + 1).map((r) => by.get(r)![0]!));
  };
  runs([...Array(13).keys()], () => true);
  runs([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 0], (seg) => seg[seg.length - 1] === 0 && !seg.includes(TWO));
  return [...out.values()];
}

export interface SamState {
  opts: SamOpts;
  hands: Card[][];
  first: Seat;
  turn: Seat;
  stage: "sam" | "play";
  phase: "play" | "ended";
  sam: Seat | null;
  asked: boolean[];
  table: { cards: Card[]; cb: Combo } | null;
  tableBy: Seat | null;
  passed: boolean[];
  played: number[];
  last: { type: "sam" | "skip" | "pass"; by: Seat } | { type: "play"; by: Seat; cards: Card[] } | null;
  white: { seat: Seat; kind: string } | null;
  block: boolean;
  winner: Seat | null;
  chips: number[] | null;
  forfeited: Seat[];
  /** Ghế phải đền làng nếu nhà báo 1 về nhất (đã đánh lẻ không phải lá to nhất). */
  owe: { by: Seat; to: Seat } | null;
}

export type SamView = Omit<SamState, "hands"> & { hand: Card[] | null; counts: number[]; reveal: Card[][] | null };

const n = (s: SamState) => s.hands.length;
const out = (s: SamState, p: Seat) => s.forfeited.includes(p);

function finish(s: SamState, winner: Seat, extra: { white?: string; block?: boolean } = {}) {
  const chips = Array<number>(n(s)).fill(0);
  for (let p = 0; p < n(s); p++) {
    if (p === winner) continue;
    const pay = extra.white
      ? s.opts.whitePay
      : extra.block
        ? p === s.sam ? s.opts.samPay * (n(s) - 1) : 0
        : s.sam === winner
          ? s.opts.samPay
          : s.played[p]! > 0 ? s.hands[p]!.length : s.opts.congPay;
    // Thối 2 chỉ tính khi thua thường; đền làng thì người đánh sai trả thay
    const thoi = !extra.white && !extra.block && s.sam !== winner ? s.opts.thoiPay * s.hands[p]!.filter((c) => rank(c) === TWO).length : 0;
    const payer = s.owe && s.owe.to === winner && !extra.white && !extra.block ? s.owe.by : p;
    chips[payer]! -= pay + thoi;
    chips[winner]! += pay + thoi;
  }
  s.block = !!extra.block;
  s.winner = winner;
  s.chips = chips;
  s.phase = "ended";
}

/** Sang ghế kế tiếp còn trong vòng; vòng quay lại đúng người cầm bàn thì xoá bàn cho họ đánh tự do. */
function advance(s: SamState) {
  let t = s.turn;
  for (let k = 0; k < n(s); k++) {
    t = (t + 1) % n(s);
    if (t === s.tableBy && !out(s, t)) break;
    if (!out(s, t) && !s.passed[t]) {
      s.turn = t;
      return;
    }
  }
  s.table = null;
  s.passed = s.passed.map(() => false);
  t = s.tableBy ?? t;
  while (out(s, t)) t = (t + 1) % n(s);
  s.turn = t;
}

/** Đánh dấu ghế đã trả lời báo Sâm rồi hỏi ghế kế tiếp; hỏi đủ thì vào ván. */
function nextAsk(s: SamState, seat: Seat) {
  s.asked[seat] = true;
  let t = seat;
  for (let k = 0; k < n(s); k++) {
    t = (t + 1) % n(s);
    if (!s.asked[t] && !out(s, t)) {
      s.turn = t;
      return;
    }
  }
  startPlay(s);
}

function startPlay(s: SamState) {
  s.stage = "play";
  s.turn = s.first;
  while (out(s, s.turn)) s.turn = (s.turn + 1) % n(s);
}

function create(seatCount: number, opts: SamOpts, rng: Rng): SamState {
  const deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  const first = Math.floor(rng() * seatCount);
  const hands = Array.from({ length: seatCount }, (_, i) => sortHand(deck.slice(i * HAND, (i + 1) * HAND)));
  const s: SamState = {
    opts, hands, first, turn: first, stage: opts.sam ? "sam" : "play", phase: "play", sam: null,
    asked: hands.map(() => false), table: null, tableBy: null, passed: hands.map(() => false), played: hands.map(() => 0),
    last: null, white: null, block: false, winner: null, chips: null, forfeited: [], owe: null,
  };
  for (let i = 0; i < seatCount; i++) {
    const p = (first + i) % seatCount;
    const kind = white(hands[p]!);
    if (kind) {
      s.white = { seat: p, kind };
      finish(s, p, { white: kind });
      break;
    }
  }
  return s;
}

const ActionSchema = z.union([
  z.object({ type: z.literal("sam") }),
  z.object({ type: z.literal("skip") }),
  z.object({ type: z.literal("pass") }),
  z.object({ type: z.literal("play"), cards: z.array(z.number().int().min(0).max(51)).min(1).max(HAND) }),
]);

/** Lý do không đánh được bộ này (null = hợp lệ); dùng chung cho UI báo trực tiếp. */
export function canPlay(hand: Card[], table: Combo | null, cards: Card[]): string | null {
  if (!cards.length || new Set(cards).size !== cards.length || !cards.every((c) => hand.includes(c))) return "Chọn lá trên tay bạn.";
  const cb = combo(cards);
  if (!cb) return "Mấy lá này không thành bộ.";
  if (!beats(table, cb)) return "Không chặt được bài trên bàn.";
  if (badFinish(hand, cards)) return "Không được về bằng 2 – đánh 2 ra trước đi.";
  return null;
}

function apply(state: SamState, seat: Seat, raw: unknown) {
  if (state.phase !== "play") return { ok: false as const, reason: "Ván đã kết thúc." };
  if (seat !== state.turn) return { ok: false as const, reason: "Chưa tới lượt bạn." };
  const parsed = ActionSchema.safeParse(raw);
  if (!parsed.success) return { ok: false as const, reason: "Hành động không hợp lệ." };
  const a = parsed.data;
  const s = clone(state);
  if (s.stage === "sam") {
    if (a.type === "sam") {
      s.sam = seat;
      s.stage = "play";
      s.last = { type: "sam", by: seat };
    } else if (a.type === "skip") {
      s.last = { type: "skip", by: seat };
      nextAsk(s, seat);
    } else return { ok: false as const, reason: "Đang hỏi báo Sâm – chọn Báo Sâm hoặc Không." };
    return { ok: true as const, state: s };
  }
  if (a.type === "pass") {
    if (!s.table) return { ok: false as const, reason: "Bạn đang cầm lượt – phải đánh." };
    s.passed[seat] = true;
    s.last = { type: "pass", by: seat };
    advance(s);
    return { ok: true as const, state: s };
  }
  if (a.type !== "play") return { ok: false as const, reason: "Hành động không hợp lệ." };
  const h = s.hands[seat]!;
  const why = canPlay(h, s.table?.cb ?? null, a.cards);
  if (why) return { ok: false as const, reason: why };
  const block = s.sam !== null && !!s.table && s.tableBy === s.sam && seat !== s.sam;
  if (s.opts.bao1 && a.cards.length === 1) {
    let y = seat;
    do y = (y + 1) % n(s);
    while (out(s, y));
    // Nhà dưới báo 1 mà đánh lẻ không phải lá to nhất: ghi nợ đền làng
    if (y !== seat && s.hands[y]!.length === 1 && h.some((c) => power(c) > power(a.cards[0]!))) s.owe = { by: seat, to: y };
  }
  s.hands[seat] = h.filter((c) => !a.cards.includes(c));
  s.played[seat]!++;
  s.table = { cards: sortHand(a.cards), cb: combo(a.cards)! };
  s.tableBy = seat;
  s.last = { type: "play", by: seat, cards: sortHand(a.cards) };
  if (block) finish(s, seat, { block: true });
  else if (s.hands[seat]!.length === 0) finish(s, seat);
  else advance(s);
  return { ok: true as const, state: s };
}

function view(s: SamState, seat: Seat | null): SamView {
  return {
    hand: seat === null ? null : [...(s.hands[seat] ?? [])],
    counts: s.hands.map((h) => h.length),
    first: s.first, turn: s.turn, stage: s.stage, phase: s.phase, sam: s.sam, asked: [...s.asked],
    table: s.table, tableBy: s.tableBy, passed: [...s.passed], played: [...s.played], last: s.last,
    white: s.white, block: s.block, winner: s.winner, chips: s.chips,
    reveal: s.phase === "ended" ? clone(s.hands) : null, forfeited: [...s.forfeited], opts: s.opts, owe: s.owe,
  };
}

function result(s: SamState): GameResult | null {
  if (s.phase !== "ended" || s.winner === null) return null;
  const others = s.hands.map((_, i) => i).filter((p) => p !== s.winner).sort((a, b) => (s.chips![b]! - s.chips![a]!));
  return { winners: [s.winner], draw: false, ranks: [s.winner, ...others] };
}

function bot(v: SamView, seat: Seat, level: BotLevel, rng: Rng): unknown {
  const h = v.hand ?? [];
  if (v.stage === "sam") {
    const twos = h.filter((c) => rank(c) === TWO).length;
    const big = h.filter((c) => power(c) >= 10).length;
    return twos >= 3 && big >= 8 ? { type: "sam" } : { type: "skip" };
  }
  const opts = allCombos(h)
    .map((cs) => ({ cs, cb: combo(cs)! }))
    .filter((o) => beats(v.table?.cb ?? null, o.cb) && !badFinish(h, o.cs));
  if (!opts.length) return v.table ? { type: "pass" } : { type: "play", cards: [h[0]] };
  const all = opts.find((o) => o.cs.length === h.length);
  if (all) return { type: "play", cards: all.cs };
  const minOther = Math.min(...v.counts.filter((_, p) => p !== seat && !v.forfeited.includes(p)));
  if (!v.table) {
    const multi = opts.filter((o) => o.cs.length > 1 && o.cb.t !== "four").sort((a, b) => b.cs.length - a.cs.length || a.cb.top - b.cb.top);
    if (multi[0] && multi[0].cb.top < 11) return { type: "play", cards: multi[0].cs };
    const singles = opts.filter((o) => o.cb.t === "single").sort((a, b) => a.cb.top - b.cb.top);
    // Có nhà báo 1 thì đánh lá to nhất để chặn
    const pick = minOther === 1 ? singles[singles.length - 1] : singles[0];
    return { type: "play", cards: (pick ?? opts[0]!).cs };
  }
  const usable = opts
    .filter((o) => o.cb.t !== "four" || v.table!.cb.top === 12 || v.table!.cb.t === "four")
    .sort((a, b) => a.cb.top - b.cb.top);
  const best = usable[0];
  if (!best) return { type: "pass" };
  // Giữ 2 khi còn nhiều bài và chưa ai sắp về
  if (best.cb.top >= 12 && h.length > 4 && minOther > 2 && rng() < (level === 1 ? 0.2 : 0.5)) return { type: "pass" };
  return { type: "play", cards: best.cs };
}

export const samGame: MinigameDefinition<SamState, SamView, SamOpts> = {
  code: "sam",
  parseOpts: (raw) => OptsSchema.parse(raw ?? {}),
  create,
  apply: (s, seat, action) => apply(s, seat, action),
  view,
  actors: (s) => (s.phase === "play" ? [s.turn] : []),
  result,
  bot,
  forfeit(state, seat) {
    const s = clone(state);
    if (s.phase !== "play" || out(s, seat)) return s;
    s.forfeited.push(seat);
    const live = s.hands.map((_, i) => i).filter((p) => !out(s, p));
    // Còn 1 người, hoặc người báo Sâm bỏ cuộc: kết thúc ngay
    if (live.length === 1) finish(s, live[0]!);
    else if (s.sam === seat) {
      // Bỏ cuộc khi đang báo Sâm: đền mỗi nhà còn lại samPay thay vì dồn hết cho 1 ghế
      finish(s, live.find((p) => p > seat) ?? live[0]!, { block: true });
      s.chips = s.chips!.map((_, p) => (p === seat ? -s.opts.samPay * live.length : live.includes(p) ? s.opts.samPay : 0));
    }
    else if (s.turn === seat) {
      if (s.stage === "sam") nextAsk(s, seat);
      else advance(s);
    }
    return s;
  },
  // Hết giờ: không báo Sâm; đang theo thì bỏ lượt, cầm lượt thì đánh lá nhỏ nhất hợp lệ
  timeoutAction(v) {
    if (v.stage === "sam") return { type: "skip" };
    if (v.table) return { type: "pass" };
    const h = v.hand ?? [];
    const c = h.find((x) => !badFinish(h, [x])) ?? h[0];
    return { type: "play", cards: [c] };
  },
};
