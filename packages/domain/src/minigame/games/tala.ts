import { z } from "zod";
import type { BotLevel, GameResult, MinigameDefinition, Rng, Seat } from "../types";

// Tá Lả (Phỏm) theo boardgamevui.com/tala. Lá = rank*4 + suit, rank 0..12 = A,2..10,J,Q,K (Át trước, khác Tiến Lên).
export type Card = number;
export const rank = (c: Card) => c >> 2;
export const suit = (c: Card) => c & 3;
export const pts = (c: Card) => rank(c) + 1;
const sum = (cs: Card[]) => cs.reduce((t, c) => t + pts(c), 0);
const byRank = (a: Card, b: Card) => rank(a) - rank(b) || suit(a) - suit(b);
// State là JSON thuần; domain không có lib DOM/Node nên không dùng structuredClone
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

const OptsSchema = z
  .object({
    turns: z.union([z.literal(3), z.literal(4)]).default(4),
    // Phần trả cuối ván: ù mỗi nhà, móm, rồi Nhì/Ba/Bét trả theo thứ tự trong rankPay
    uPay: z.number().int().nonnegative().default(5),
    momPay: z.number().int().nonnegative().default(4),
    rankPay: z.array(z.number().int().nonnegative()).length(3).default([1, 2, 3]),
    // Luật phụ (0/false = tắt như BGVN): tiền ăn cây thứ k = eatPay*k, ăn chốt, đền làng, ù khan
    eatPay: z.number().int().nonnegative().default(0),
    chotPay: z.number().int().nonnegative().default(0),
    denLang: z.boolean().default(false),
    uKhan: z.boolean().default(false),
  })
  .strip();
export type TalaOpts = z.infer<typeof OptsSchema>;

export interface Done { mom: boolean; pts: number }
export type TalaLast =
  | { by: Seat; card: Card }
  | { by: Seat; card: null; eatenBy: Seat; ate: Card }
  | { by: Seat; card: null; drew: true }
  | { by: Seat; card: null; laid: number }
  | { by: Seat; card: null; sent: { c: Card; to: Seat }[] };

export interface TalaState {
  opts: TalaOpts;
  deck: Card[];
  hands: Card[][];
  eaten: Card[][];
  piles: Card[][];
  laid: (Card[][] | null)[];
  sent: { c: Card; to: Seat }[][];
  done: (Done | null)[];
  turns: number[];
  first: Seat;
  turn: Seat;
  stage: "draw" | "lay" | "send" | "discard";
  phase: "play" | "ended";
  last: TalaLast | null;
  uBy: Seat | null;
  order: Seat[] | null;
  chips: number[] | null;
  forfeited: Seat[];
  /** Tiền ăn cây/ăn chốt trả ngay trong ván, cộng vào kết quả cuối. */
  fines: number[];
  /** fed[p]: các ghế đã để p ăn bài, theo thứ tự (dùng cho đền làng). */
  fed: Seat[][];
  khan: boolean;
  denBy: Seat | null;
}

export interface TalaView {
  hand: Card[] | null;
  counts: number[];
  deckN: number;
  eaten: Card[][];
  piles: Card[][];
  laid: (Card[][] | null)[];
  sent: { c: Card; to: Seat }[][];
  done: (Done | null)[];
  turns: number[];
  first: Seat;
  turn: Seat;
  stage: "draw" | "lay" | "send" | "discard";
  phase: "play" | "ended";
  last: TalaLast | null;
  offer: Card | null;
  uBy: Seat | null;
  order: Seat[] | null;
  chips: number[] | null;
  reveal: Card[][] | null;
  forfeited: Seat[];
  opts: TalaOpts;
  fines: number[];
  fed: Seat[][];
  khan: boolean;
  denBy: Seat | null;
}

// ── Phỏm ──

/** Mọi phỏm có thể: sáp 3–4 lá cùng số (bộ 4 sinh thêm 4 bộ con 3 lá để tách 1 lá sang dây), dây ≥3 lá liên tiếp cùng chất (A-2-3 được, Q-K-A không). */
export function candidates(cards: Card[]): Card[][] {
  const out: Card[][] = [];
  for (let r = 0; r < 13; r++) {
    const g = cards.filter((c) => rank(c) === r).sort(byRank);
    if (g.length >= 3) out.push(g);
    if (g.length === 4) for (let i = 0; i < 4; i++) out.push(g.filter((_, k) => k !== i));
  }
  for (let s = 0; s < 4; s++) {
    const g = cards.filter((c) => suit(c) === s).sort(byRank);
    for (let i = 0; i < g.length; i++)
      for (let j = i + 1; j < g.length && rank(g[j]!) === rank(g[j - 1]!) + 1; j++) if (j - i >= 2) out.push(g.slice(i, j + 1));
  }
  return out;
}

export interface Arrangement { melds: Card[][]; rest: Card[]; left: number }

/** Xếp phỏm ít điểm lá lẻ nhất (hoà thì nhiều phỏm hơn); mọi lá đã ăn phải nằm trong phỏm, mỗi phỏm tối đa 1 lá ăn. */
export function arrange(cards: Card[], must: Card[] = []): Arrangement | null {
  const cand = candidates(cards).filter((m) => m.filter((c) => must.includes(c)).length <= 1);
  const total = sum(cards);
  let best: { melds: Card[][]; covered: number } | null = null;
  const used = new Set<Card>();
  const melds: Card[][] = [];
  const rec = (from: number, covered: number) => {
    if (must.every((c) => used.has(c))) {
      const better = !best || covered > best.covered || (covered === best.covered && melds.length > best.melds.length);
      if (better) best = { melds: melds.map((m) => [...m]), covered };
    }
    for (let k = from; k < cand.length; k++) {
      const m = cand[k]!;
      if (m.some((c) => used.has(c))) continue;
      m.forEach((c) => used.add(c));
      melds.push(m);
      rec(k + 1, covered + sum(m));
      melds.pop();
      m.forEach((c) => used.delete(c));
    }
  };
  rec(0, 0);
  if (!best) return null;
  const b = best as { melds: Card[][]; covered: number };
  const inMeld = new Set(b.melds.flat());
  return { melds: b.melds, rest: cards.filter((c) => !inMeld.has(c)).sort(byRank), left: total - b.covered };
}

export const canEat = (hand: Card[], eaten: Card[], card: Card) => {
  const a = arrange([...hand, card], [...eaten, card]);
  return !!a && a.melds.some((m) => m.includes(card));
};
export const canDiscard = (hand: Card[], eaten: Card[], c: Card) =>
  hand.includes(c) && !eaten.includes(c) && !!arrange(hand.filter((x) => x !== c), eaten);

/** Ù: -1 = cả tay toàn phỏm (không bỏ lá); lá c = bỏ c thì phần còn lại toàn phỏm; null = chưa ù. */
export function uCard(hand: Card[], eaten: Card[]): Card | -1 | null {
  const all = arrange(hand, eaten);
  if (all && all.rest.length === 0) return -1;
  for (const c of hand) {
    if (eaten.includes(c)) continue;
    const a = arrange(hand.filter((x) => x !== c), eaten);
    if (a && a.rest.length === 0 && a.melds.length > 0) return c;
  }
  return null;
}

/** Gửi được lá c vào phỏm đã hạ: sáp chưa đủ 4 cùng số, hoặc nối 2 đầu dây cùng chất (không vòng K→A). */
export function fits(meld: Card[], c: Card): boolean {
  if (meld.every((x) => rank(x) === rank(meld[0]!))) return meld.length < 4 && rank(c) === rank(meld[0]!);
  const rs = meld.map(rank);
  return suit(c) === suit(meld[0]!) && (rank(c) === Math.min(...rs) - 1 || rank(c) === Math.max(...rs) + 1);
}

/** Danh sách ghế & phỏm trên bàn có thể nhận lá c (dùng chung cho domain, bot và UI highlight lá gửi được). */
export function sendTargets(laid: (Card[][] | null)[], c: Card): { seat: Seat; meld: number }[] {
  const out: { seat: Seat; meld: number }[] = [];
  for (let q = 0; q < laid.length; q++)
    (laid[q] ?? []).forEach((m, i) => {
      if (fits(m, c)) out.push({ seat: q, meld: i });
    });
  return out;
}

/** Tập lá trên tay gửi được (kể cả gửi nối tiếp nhiều lá vào cùng 1 dây). */
export function sendableCards(laid: (Card[][] | null)[], hand: Card[]): Card[] {
  const sim = clone(laid);
  const rest = [...hand];
  const ok: Card[] = [];
  let moved = true;
  while (moved) {
    moved = false;
    for (let i = 0; i < rest.length; i++) {
      const c = rest[i]!;
      const t = sendTargets(sim, c)[0];
      if (!t) continue;
      sim[t.seat]![t.meld]!.push(c);
      sim[t.seat]![t.meld]!.sort(byRank);
      ok.push(c);
      rest.splice(i, 1);
      moved = true;
      break;
    }
  }
  return ok;
}

// ── Luật lượt ──

const live = (s: TalaState) => s.hands.map((_, i) => i).filter((i) => !s.forfeited.includes(i));

function offer(s: TalaState): Card | null {
  return s.phase === "play" && s.stage === "draw" && s.last && s.last.card !== null && s.last.by !== s.turn ? s.last.card : null;
}

/** Hạ phỏm tối ưu rồi tự gửi lá lẻ (điểm cao trước) vào mọi phỏm đã hạ trên bàn; móm thì không được gửi. */
function settle(s: TalaState, seat: Seat) {
  const a = arrange(s.hands[seat]!, s.eaten[seat]!) ?? { melds: [], rest: [...s.hands[seat]!], left: sum(s.hands[seat]!) };
  s.laid[seat] = a.melds.map((m) => [...m]);
  const rest = [...a.rest];
  if (a.melds.length > 0) {
    let moved = true;
    while (moved) {
      moved = false;
      for (let q = 0; q < s.laid.length && !moved; q++)
        for (const m of s.laid[q] ?? []) {
          const c = [...rest].sort((x, y) => pts(y) - pts(x)).find((x) => fits(m, x));
          if (c === undefined) continue;
          m.push(c);
          m.sort(byRank);
          rest.splice(rest.indexOf(c), 1);
          s.sent[seat]!.push({ c, to: q });
          moved = true;
          break;
        }
    }
  }
  s.hands[seat] = rest;
  s.done[seat] = { mom: a.melds.length === 0, pts: sum(rest) };
}

/** Kết ván: Ù đầu bảng › có phỏm › ít điểm › hạ trước; nhà thua trả phần cho người Nhất. */
function finish(s: TalaState, uBy: Seat | null = null) {
  const n = s.hands.length;
  for (let p = 0; p < n; p++) if (!s.done[p]) settle(s, p);
  const key = (p: Seat) => [p === uBy ? 0 : 1, s.forfeited.includes(p) ? 1 : 0, s.done[p]!.mom ? 1 : 0, s.done[p]!.pts, (p - s.first + n) % n];
  const order = s.hands.map((_, i) => i).sort((a, b) => {
    const ka = key(a), kb = key(b);
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i]! - kb[i]!;
    return 0;
  });
  const chips = [...s.fines];
  // Đền làng: người để nhà ù ăn cây thứ 3 trả thay phần ù của cả làng
  const den = s.opts.denLang && uBy !== null && s.fed[uBy]!.length >= 3 ? s.fed[uBy]![2]! : null;
  order.slice(1).forEach((p, i) => {
    const pay = uBy !== null ? s.opts.uPay : s.done[p]!.mom ? s.opts.momPay : s.opts.rankPay[Math.min(i, 2)]!;
    chips[den ?? p]! -= pay;
    chips[order[0]!]! += pay;
  });
  s.denBy = den;
  s.uBy = uBy;
  s.order = order;
  s.chips = chips;
  s.phase = "ended";
}

function next(s: TalaState) {
  const players = live(s);
  if (players.every((p) => s.turns[p]! >= s.opts.turns) || players.length < 2) return finish(s);
  let t = s.turn;
  do t = (t + 1) % s.hands.length;
  while (s.forfeited.includes(t));
  s.turn = t;
  s.stage = "draw";
  // Hết nọc mà không ăn được lá vừa đánh thì không còn nước hợp lệ: kết ván luôn
  const c = offer(s);
  if (s.deck.length === 0 && (c === null || !canEat(s.hands[t]!, s.eaten[t]!, c))) finish(s);
}

function create(seatCount: number, opts: TalaOpts, rng: Rng): TalaState {
  const deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  const first = Math.floor(rng() * seatCount);
  const hands: Card[][] = Array.from({ length: seatCount }, () => []);
  for (let s = 0; s < seatCount; s++) hands[s] = deck.splice(0, s === first ? 10 : 9).sort(byRank);
  const each = <T>(f: () => T) => Array.from({ length: seatCount }, f);
  const s: TalaState = {
    opts, deck, hands, first, turn: first,
    eaten: each(() => []), piles: each(() => []), laid: each(() => null), sent: each(() => []), done: each(() => null),
    turns: each(() => 0), stage: "discard", phase: "play", last: null, uBy: null, order: null, chips: null, forfeited: [],
    fines: each(() => 0), fed: each(() => []), khan: false, denBy: null,
  };
  if (opts.uKhan)
    for (let i = 0; i < seatCount; i++) {
      const p = (first + i) % seatCount;
      if (khan(hands[p]!)) {
        s.khan = true;
        finish(s, p);
        break;
      }
    }
  return s;
}

/** Ù khan: vừa chia xong không có cạ nào (không 2 lá cùng số, không 2 lá cùng chất cách ≤ 2 bậc). */
export const khan = (h: Card[]) => !h.some((c) => hope(h, c));

const ActionSchema = z.union([
  z.object({ type: z.literal("eat") }),
  z.object({ type: z.literal("draw") }),
  z.object({ type: z.literal("lay") }),
  z.object({ type: z.literal("send"), cards: z.array(z.number().int().min(0).max(51)).min(1).max(10) }),
  z.object({ type: z.literal("skipSend") }),
  z.object({ type: z.literal("u") }),
  z.object({ type: z.literal("discard"), card: z.number().int().min(0).max(51) }),
]);

function apply(state: TalaState, seat: Seat, raw: unknown) {
  if (state.phase !== "play") return { ok: false as const, reason: "Ván đã kết thúc." };
  if (seat !== state.turn) return { ok: false as const, reason: "Chưa tới lượt bạn." };
  const parsed = ActionSchema.safeParse(raw);
  if (!parsed.success) return { ok: false as const, reason: "Hành động không hợp lệ." };
  const a = parsed.data;
  const s = clone(state);
  const h = s.hands[seat]!, e = s.eaten[seat]!;
  const isFinalTurn = s.turns[seat]! + 1 >= s.opts.turns;
  if (a.type === "eat") {
    const c = offer(s);
    if (c === null) return { ok: false as const, reason: "Không có lá nào để ăn." };
    if (!canEat(h, e, c)) return { ok: false as const, reason: "Lá này không ghép được thành phỏm với bài của bạn." };
    const from = s.last!.by;
    s.piles[from]!.pop();
    h.push(c);
    h.sort(byRank);
    e.push(c);
    s.fed[seat]!.push(from);
    // Lá bị ăn là lá đánh ở lượt cuối của người đánh thì tính chốt, ngược lại tính theo số cây đã ăn
    const pay = s.turns[from]! >= s.opts.turns && s.opts.chotPay > 0 ? s.opts.chotPay : s.opts.eatPay * e.length;
    s.fines[from]! -= pay;
    s.fines[seat]! += pay;
    s.last = { by: from, card: null, eatenBy: seat, ate: c };
    s.stage = isFinalTurn ? "lay" : "discard";
  } else if (a.type === "draw") {
    if (s.stage !== "draw") return { ok: false as const, reason: "Bạn đã bốc rồi – đi tiếp đi." };
    if (s.deck.length === 0) return { ok: false as const, reason: "Hết nọc rồi." };
    h.push(s.deck.pop()!);
    h.sort(byRank);
    s.last = { by: seat, card: null, drew: true };
    s.stage = isFinalTurn ? "lay" : "discard";
  } else if (a.type === "lay") {
    if (s.stage !== "lay") return { ok: false as const, reason: "Chưa tới lúc hạ phỏm." };
    const arr = arrange(h, e) ?? { melds: [], rest: [...h], left: sum(h) };
    s.laid[seat] = arr.melds.map((m) => [...m]);
    s.hands[seat] = [...arr.rest];
    s.last = { by: seat, card: null, laid: arr.melds.length };
    if (s.hands[seat]!.length === 0) {
      s.done[seat] = { mom: false, pts: 0 };
      finish(s, seat);
    } else if (arr.melds.length > 0 && sendableCards(s.laid, s.hands[seat]!).length > 0) {
      s.stage = "send";
    } else {
      s.stage = "discard";
    }
  } else if (a.type === "send") {
    if (s.stage !== "send") return { ok: false as const, reason: "Chưa tới bước gửi bài." };
    const uniq = [...new Set(a.cards)];
    if (uniq.length !== a.cards.length || !uniq.every((c) => h.includes(c)))
      return { ok: false as const, reason: "Chọn lá lẻ đang có trên tay bạn." };
    // Gửi theo vòng để hỗ trợ nhấc nhiều lá nối tiếp (vd 5♥ + 4♥ gửi vào 6♥-7♥-8♥)
    const pending = [...uniq];
    const sentNow: { c: Card; to: Seat }[] = [];
    let moved = true;
    while (moved && pending.length > 0) {
      moved = false;
      for (let i = 0; i < pending.length; i++) {
        const c = pending[i]!;
        const t = sendTargets(s.laid, c)[0];
        if (!t) continue;
        s.laid[t.seat]![t.meld]!.push(c);
        s.laid[t.seat]![t.meld]!.sort(byRank);
        h.splice(h.indexOf(c), 1);
        pending.splice(i, 1);
        const rec = { c, to: t.seat };
        s.sent[seat]!.push(rec);
        sentNow.push(rec);
        moved = true;
        break;
      }
    }
    if (pending.length > 0) return { ok: false as const, reason: "Lá này không gửi được vào phỏm nào trên bàn." };
    s.last = { by: seat, card: null, sent: sentNow };
    if (h.length === 0) {
      s.done[seat] = { mom: false, pts: 0 };
      s.turns[seat]!++;
      next(s);
    } else if (sendableCards(s.laid, h).length === 0) {
      s.stage = "discard";
    }
  } else if (a.type === "skipSend") {
    if (s.stage !== "send") return { ok: false as const, reason: "Không ở bước gửi bài." };
    s.stage = "discard";
  } else if (a.type === "u") {
    if (s.stage === "draw") return { ok: false as const, reason: "Bốc hoặc ăn trước đã." };
    if (s.laid[seat] !== null) return { ok: false as const, reason: "Bạn đã hạ phỏm rồi." };
    const c = uCard(h, e);
    if (c === null) return { ok: false as const, reason: "Chưa ù được: còn lá lẻ ngoài phỏm." };
    if (c >= 0) {
      h.splice(h.indexOf(c), 1);
      s.piles[seat]!.push(c);
    }
    finish(s, seat);
  } else {
    const c = a.card;
    if (s.stage !== "discard") return { ok: false as const, reason: s.stage === "draw" ? "Bốc bài hoặc ăn trước đã." : "Hãy hạ phỏm / xong gửi trước khi đánh lá cuối." };
    if (!h.includes(c)) return { ok: false as const, reason: "Bạn không có lá đó." };
    // Nếu đã hạ phỏm (lượt cuối), các lá ăn đã nằm trên bàn nên lá lẻ còn lại đều đánh được
    if (s.laid[seat] === null) {
      if (e.includes(c)) return { ok: false as const, reason: "Lá đã ăn phải giữ lại trong phỏm." };
      if (!canDiscard(h, e, c)) return { ok: false as const, reason: "Đánh lá này thì phỏm có lá ăn sẽ bị vỡ." };
    }
    h.splice(h.indexOf(c), 1);
    s.piles[seat]!.push(c);
    s.turns[seat]!++;
    s.last = { by: seat, card: c };
    if (s.turns[seat]! >= s.opts.turns) {
      if (s.laid[seat] !== null) s.done[seat] = { mom: s.laid[seat]!.length === 0, pts: sum(h) };
      else settle(s, seat);
    }
    next(s);
  }
  return { ok: true as const, state: s };
}

function view(s: TalaState, seat: Seat | null): TalaView {
  const ended = s.phase === "ended";
  return {
    hand: seat === null ? null : [...(s.hands[seat] ?? [])],
    counts: s.hands.map((h) => h.length),
    deckN: s.deck.length,
    eaten: clone(s.eaten),
    piles: clone(s.piles),
    laid: clone(s.laid),
    sent: clone(s.sent),
    done: clone(s.done),
    turns: [...s.turns],
    first: s.first,
    turn: s.turn,
    stage: s.stage,
    phase: s.phase,
    last: s.last,
    offer: offer(s),
    uBy: s.uBy,
    order: s.order,
    chips: s.chips,
    fines: [...s.fines],
    fed: clone(s.fed),
    khan: s.khan,
    denBy: s.denBy,
    reveal: ended ? clone(s.hands) : null,
    forfeited: [...s.forfeited],
    opts: s.opts,
  };
}

function result(s: TalaState): GameResult | null {
  if (s.phase !== "ended" || !s.order) return null;
  return { winners: [s.order[0]!], draw: false, ranks: [...s.order] };
}

/** Còn cạ: lá khác cùng số, hoặc cùng chất cách ≤ 2 bậc. */
const hope = (h: Card[], c: Card) => h.some((x) => x !== c && (rank(x) === rank(c) || (suit(x) === suit(c) && Math.abs(rank(x) - rank(c)) <= 2)));

function bot(v: TalaView, seat: Seat, level: BotLevel, rng: Rng): unknown {
  const h = v.hand ?? [], e = v.eaten[seat] ?? [];
  if (v.stage === "draw") {
    const c = v.offer;
    if (c !== null && canEat(h, e, c)) {
      const before = arrange(h, e), after = arrange([...h, c], [...e, c])!;
      if (!before || after.left <= before.left + pts(c) / 2 || v.deckN === 0) return { type: "eat" };
    }
    return v.deckN > 0 ? { type: "draw" } : { type: "eat" };
  }
  if (v.stage === "lay") return uCard(h, e) !== null ? { type: "u" } : { type: "lay" };
  if (v.stage === "send") {
    const ok = sendableCards(v.laid, h);
    return ok.length > 0 ? { type: "send", cards: ok } : { type: "skipSend" };
  }
  if (v.laid[seat] === null && uCard(h, e) !== null) return { type: "u" };
  // Đã hạ phỏm (lượt cuối): bỏ lá lẻ điểm cao nhất
  if (v.laid[seat] !== null) {
    const hi = [...h].sort((a, b) => pts(b) - pts(a))[0];
    return { type: "discard", card: hi };
  }
  const lastTurn = v.turns[seat]! + 1 >= v.opts.turns;
  // Bot Dễ không giữ cạ và đôi khi bỏ lá tệ thứ nhì để dễ thở hơn
  const scored = h
    .filter((c) => canDiscard(h, e, c))
    .map((c) => ({ c, s: arrange(h.filter((x) => x !== c), e)!.left + (level > 1 && hope(h, c) && !lastTurn ? 6 : 0) - pts(c) * 0.01 }))
    .sort((a, b) => a.s - b.s);
  const pick = level === 1 && scored.length > 1 && rng() < 0.3 ? scored[1]! : scored[0];
  return { type: "discard", card: pick ? pick.c : h.find((c) => !e.includes(c)) ?? h[0] };
}

export const talaGame: MinigameDefinition<TalaState, TalaView, TalaOpts> = {
  code: "tala",
  parseOpts: (raw) => OptsSchema.parse(raw ?? {}),
  create,
  apply: (s, seat, action) => apply(s, seat, action),
  view,
  actors: (s) => (s.phase === "play" ? [s.turn] : []),
  result,
  bot,
  forfeit(state, seat) {
    const s = clone(state);
    if (s.phase !== "play" || s.forfeited.includes(seat)) return s;
    s.forfeited.push(seat);
    s.turns[seat] = s.opts.turns;
    if (!s.done[seat]) s.done[seat] = { mom: true, pts: sum(s.hands[seat]!) };
    if (live(s).length < 2) finish(s);
    else if (s.turn === seat) next(s);
    return s;
  },
  // Hết giờ: bốc (hết nọc mới ăn), các bước sau đi như bot Vừa nhưng không ngẫu nhiên
  timeoutAction(v, seat) {
    if (v.stage === "draw") return v.deckN > 0 ? { type: "draw" } : { type: "eat" };
    return bot(v, seat, 2, () => 0);
  },
};
