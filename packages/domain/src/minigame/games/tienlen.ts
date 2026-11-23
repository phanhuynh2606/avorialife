import { z } from "zod";
import type { BotLevel, GameResult, MinigameDefinition, Rng, Seat } from "../types";

// Lá bài = rank*4 + suit: rank 0..12 là 3,4,…,K,A,2; suit 0..3 là ♠ ‹ ♣ ‹ ♦ ‹ ♥, nên số lớn hơn = lá mạnh hơn
export type Card = number;
const rankOf = (c: Card) => Math.floor(c / 4);
const TWO = 12;
// State là JSON thuần; domain không có lib DOM/Node nên không dùng structuredClone
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const HAND_SIZE = 13;

export type ComboType = "single" | "pair" | "triple" | "quad" | "straight" | "pairseq";
export interface Combo {
  type: ComboType;
  cards: Card[];
  /** Lá cao nhất: so 2 bộ cùng loại cùng độ dài. */
  top: Card;
  /** Độ dài sảnh / số đôi thông. */
  len: number;
}

const OptsSchema = z
  .object({
    toiTrang: z.boolean().default(true),
    chatChong: z.boolean().default(true),
    veHeo: z.enum(["heoHang", "heo", "free"]).default("heoHang"),
    // Đồng màu, không J/Q/K: luật vùng miền, chỉ bàn Chơi vui bật (PO 23/11)
    toiTrangExtra: z.boolean().default(false),
  })
  .strip();
export type TienLenOpts = z.infer<typeof OptsSchema>;

export interface TienLenState {
  opts: TienLenOpts;
  hands: Card[][];
  turn: Seat;
  /** Bộ đang nằm trên bàn của vòng hiện tại; null = người tới lượt được đánh tự do. */
  table: { seat: Seat; combo: Combo } | null;
  /** Ghế đã bỏ lượt trong vòng này (mất quyền đánh tới vòng mới). */
  passed: Seat[];
  /** Thứ tự về; ghế bỏ cuộc được xếp cuối. */
  finished: Seat[];
  forfeited: Seat[];
  /** Về bằng heo/hàng khi luật cấm: hết bài nhưng xếp sau người còn bài. */
  penalized: Seat[];
  /** Lá bắt buộc trong nước đi đầu tiên (lá nhỏ nhất đã chia), -1 khi đã đi. */
  mustInclude: Card;
  toiTrang: { seat: Seat; kind: string } | null;
  log: { seat: Seat; combo: Combo | null }[];
  /** Tiền chặt heo/hàng đã chốt (vòng đã đóng). */
  chops: Transfer[];
  /** Dây chặt của vòng đang mở: chặt chồng thì người bị chặt sau cùng trả cả dây. */
  chain: Transfer | null;
}

/** 1 khoản trả "phần" giữa 2 ghế. */
export interface Transfer { from: Seat; to: Seat; pts: number; label: string }

export interface TienLenView {
  hand: Card[] | null;
  counts: number[];
  turn: Seat;
  table: TienLenState["table"];
  passed: Seat[];
  finished: Seat[];
  mustInclude: Card;
  toiTrang: TienLenState["toiTrang"];
  last: TienLenState["log"][number] | null;
  over: boolean;
  /** Điểm phạt cuối ván theo ghế (chỉ có khi ván kết thúc). */
  penalties: number[] | null;
  /** Sổ trả phần cuối ván: chặt, thối/cóng, tới trắng, tiền hạng; net[i] = phần ghế i được (+) / mất (−). */
  ledger: { items: Transfer[]; net: number[] } | null;
}

const ActionSchema = z.union([
  z.object({ type: z.literal("play"), cards: z.array(z.number().int().min(0).max(51)).min(1).max(HAND_SIZE) }),
  z.object({ type: z.literal("pass") }),
]);

/** Nhận dạng bộ bài; null nếu không phải bộ hợp lệ. */
export function classify(cards: Card[]): Combo | null {
  const cs = [...cards].sort((a, b) => a - b);
  const n = cs.length;
  if (new Set(cs).size !== n || n === 0) return null;
  const ranks = cs.map(rankOf);
  const top = cs[n - 1]!;
  const same = ranks.every((r) => r === ranks[0]);
  if (n === 1) return { type: "single", cards: cs, top, len: 1 };
  if (same && n === 2) return { type: "pair", cards: cs, top, len: 1 };
  if (same && n === 3) return { type: "triple", cards: cs, top, len: 1 };
  if (same && n === 4) return { type: "quad", cards: cs, top, len: 1 };
  const consecutive = (rs: number[]) => rs.every((r, i) => i === 0 || r === rs[i - 1]! + 1);
  // Sảnh và đôi thông không được chứa heo
  if (ranks.includes(TWO)) return null;
  if (n >= 3 && new Set(ranks).size === n && consecutive(ranks))
    return { type: "straight", cards: cs, top, len: n };
  if (n >= 6 && n % 2 === 0) {
    const pairRanks: number[] = [];
    for (let i = 0; i < n; i += 2) {
      if (ranks[i] !== ranks[i + 1]) return null;
      pairRanks.push(ranks[i]!);
    }
    if (consecutive(pairRanks)) return { type: "pairseq", cards: cs, top, len: n / 2 };
  }
  return null;
}

const isBomb = (c: Combo) => c.type === "quad" || (c.type === "pairseq" && c.len >= 3);
const isTwos = (c: Combo) => rankOf(c.top) === TWO && (c.type === "single" || c.type === "pair");

/** `next` có chặn được `prev` không (gồm luật chặt heo và chặt chồng). */
export function beats(prev: Combo, next: Combo, chatChong = true): boolean {
  if (prev.type === next.type && prev.len === next.len && prev.cards.length === next.cards.length)
    return next.top > prev.top;
  // Chặt heo: 3 đôi thông chặt 1 heo; tứ quý chặt 1–2 heo; 4 đôi thông chặt 1–2 heo
  if (isTwos(prev)) {
    if (prev.type === "single" && next.type === "pairseq" && next.len === 3) return true;
    if (next.type === "quad") return true;
    if (next.type === "pairseq" && next.len >= 4) return true;
    return false;
  }
  if (!chatChong) return false;
  // Chặt chồng: hàng mạnh hơn đè hàng vừa chặt
  if (prev.type === "pairseq" && prev.len === 3) return next.type === "quad" || (next.type === "pairseq" && next.len >= 4);
  if (prev.type === "quad") return next.type === "pairseq" && next.len >= 4;
  return false;
}

/** Tới trắng ngay khi chia, theo thứ tự ưu tiên: trả tên trường hợp hoặc null. */
export function instantWin(hand: Card[], extra = false): string | null {
  const byRank = new Map<number, number>();
  for (const c of hand) byRank.set(rankOf(c), (byRank.get(rankOf(c)) ?? 0) + 1);
  if (Array.from({ length: 12 }, (_, r) => byRank.has(r)).every(Boolean)) return "Sảnh rồng";
  if (byRank.get(TWO) === 4) return "Tứ quý heo";
  let run = 0;
  for (let r = 0; r < TWO; r++) {
    run = (byRank.get(r) ?? 0) >= 2 ? run + 1 : 0;
    if (run >= 5) return "Năm đôi thông";
  }
  const pairs = [...byRank.values()].reduce((s, k) => s + Math.floor(k / 2), 0);
  if (pairs >= 6) return "Sáu đôi";
  if (extra) {
    // Chất 0,1 = ♠♣ đen; 2,3 = ♦♥ đỏ
    const red = hand.filter((c) => c % 4 >= 2).length;
    if (red === 0 || red === hand.length) return "Đồng màu";
    if (![8, 9, 10].some((r) => byRank.has(r))) return "Không có J, Q, K";
  }
  if (byRank.get(0) === 4) return "Tứ quý 3";
  return null;
}

export interface PenaltyItem { label: string; pts: number }
const TOI_TRANG_PTS = 4;

/** Từng khoản phạt (phần) của bài còn trên tay: thối heo, thối hàng (tách tứ quý trước rồi gom đôi thông), cóng. */
export function thoiDetail(hand: Card[], cong: boolean): PenaltyItem[] {
  const items: PenaltyItem[] = [];
  const byRank = new Map<number, number>();
  for (const c of hand) byRank.set(rankOf(c), (byRank.get(rankOf(c)) ?? 0) + 1);
  const twos = hand.filter((c) => rankOf(c) === TWO);
  const redTwos = twos.filter((c) => c % 4 >= 2).length;
  if (twos.length > redTwos) items.push({ label: `Thối ${twos.length - redTwos} heo đen`, pts: twos.length - redTwos });
  if (redTwos) items.push({ label: `Thối ${redTwos} heo đỏ`, pts: redTwos * 2 });
  for (const [r, k] of byRank)
    if (r !== TWO && k === 4) {
      items.push({ label: "Thối tứ quý", pts: 4 });
      byRank.set(r, 0);
    }
  let run = 0;
  for (let r = 0; r <= TWO; r++) {
    if (r < TWO && (byRank.get(r) ?? 0) >= 2) run++;
    else {
      if (run >= 3) items.push({ label: `Thối ${run} đôi thông`, pts: run === 3 ? 3 : 5 + (run - 4) });
      run = 0;
    }
  }
  if (cong) items.push({ label: "Cóng", pts: 2 });
  return items;
}

export const thoiPoints = (hand: Card[], cong: boolean) => thoiDetail(hand, cong).reduce((t, i) => t + i.pts, 0);

const isHeo = (c: Combo) => c.cards.every((x) => rankOf(x) === TWO);

/** Giá bị chặt của bộ trên bàn (cùng bảng giá thối): heo đen 1/đỏ 2 mỗi lá; hàng theo loại. */
export function chopPrice(c: Combo): number {
  if (isHeo(c)) return c.cards.reduce((t, x) => t + (x % 4 >= 2 ? 2 : 1), 0);
  if (c.type === "quad") return 4;
  return c.len === 3 ? 3 : 5 + (c.len - 4);
}

/** Tiền hạng (phần) theo BGVN: 2 người thua → nhất 2; 3 người ba → nhất 2, nhì → nhất 1; 4 người bét → nhất 2, ba → nhì 1. */
function rankMoney(ranks: Seat[]): Transfer[] {
  const t = (from: number, to: number, pts: number): Transfer => ({ from: ranks[from]!, to: ranks[to]!, pts, label: "Tiền hạng" });
  if (ranks.length === 2) return [t(1, 0, 2)];
  if (ranks.length === 3) return [t(2, 0, 2), t(1, 0, 1)];
  return [t(3, 0, 2), t(2, 1, 1)];
}

const out = (s: TienLenState, i: Seat) =>
  s.finished.includes(i) || s.forfeited.includes(i) || s.penalized.includes(i);
const active = (s: TienLenState) => s.hands.map((_, i) => i).filter((i) => !out(s, i));

function nextSeat(s: TienLenState, from: Seat, skipPassed: boolean): Seat {
  const n = s.hands.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n;
    if (out(s, i)) continue;
    if (skipPassed && s.passed.includes(i)) continue;
    return i;
  }
  return from;
}

function isOver(s: TienLenState) {
  return !!s.toiTrang || active(s).length <= 1;
}

// Sau khi mọi người bỏ lượt: người đánh cuối mở vòng mới; nếu người đó đã về thì người kế tiếp "hưởng sái"
function closeRoundIfDone(s: TienLenState) {
  if (!s.table) return;
  const contenders = active(s).filter((i) => !s.passed.includes(i) && i !== s.table!.seat);
  if (contenders.length > 0) return;
  if (s.chain) s.chops.push(s.chain);
  s.chain = null;
  const owner = s.table.seat;
  s.turn = active(s).includes(owner) ? owner : nextSeat(s, owner, false);
  s.table = null;
  s.passed = [];
}

function create(seatCount: number, opts: TienLenOpts, rng: Rng): TienLenState {
  const deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  const hands = Array.from({ length: seatCount }, (_, s) =>
    deck.slice(s * HAND_SIZE, (s + 1) * HAND_SIZE).sort((a, b) => a - b),
  );
  // Bàn thiếu người có thể không chia 3♠: người cầm lá nhỏ nhất đi trước và phải đánh lá đó
  const lowest = Math.min(...hands.flat());
  const first = hands.findIndex((h) => h.includes(lowest));
  const state: TienLenState = {
    opts,
    hands,
    turn: first,
    table: null,
    passed: [],
    finished: [],
    forfeited: [],
    penalized: [],
    mustInclude: lowest,
    toiTrang: null,
    chops: [],
    chain: null,
    log: [],
  };
  if (opts.toiTrang)
    for (let s = 0; s < seatCount; s++) {
      const kind = instantWin(hands[s]!, opts.toiTrangExtra);
      if (kind) {
        state.toiTrang = { seat: s, kind };
        break;
      }
    }
  return state;
}

function apply(state: TienLenState, seat: Seat, raw: unknown) {
  const parsed = ActionSchema.safeParse(raw);
  if (!parsed.success) return { ok: false as const, reason: "Hành động không hợp lệ" };
  if (isOver(state)) return { ok: false as const, reason: "Ván đã kết thúc" };
  if (seat !== state.turn) return { ok: false as const, reason: "Chưa tới lượt" };
  const s = clone(state);
  const action = parsed.data;
  if (action.type === "pass") {
    if (!s.table) return { ok: false as const, reason: "Đang được đánh tự do, không bỏ lượt được" };
    s.passed.push(seat);
    s.log.push({ seat, combo: null });
    s.turn = nextSeat(s, seat, true);
    closeRoundIfDone(s);
    return { ok: true as const, state: s };
  }
  const hand = s.hands[seat]!;
  if (!action.cards.every((c) => hand.includes(c))) return { ok: false as const, reason: "Không có lá này trên tay" };
  const combo = classify(action.cards);
  if (!combo) return { ok: false as const, reason: "Bộ bài không hợp lệ" };
  if (s.mustInclude >= 0 && !combo.cards.includes(s.mustInclude))
    return { ok: false as const, reason: "Nước đầu phải có lá nhỏ nhất" };
  if (s.table && !beats(s.table.combo, combo, s.opts.chatChong))
    return { ok: false as const, reason: "Không chặn được bộ trên bàn" };
  const rest = hand.filter((c) => !combo.cards.includes(c));
  s.hands[seat] = rest;
  s.mustInclude = -1;
  // Hàng đè heo/hàng là chặt: chặt chồng thì người vừa chặt (nay bị chặt) gánh cả dây cũ
  const prev = s.table;
  if (prev && isBomb(combo) && (isHeo(prev.combo) || isBomb(prev.combo))) {
    const carried = s.chain && s.chain.to === prev.seat ? s.chain.pts : 0;
    if (s.chain && !carried) s.chops.push(s.chain);
    s.chain = { from: prev.seat, to: seat, pts: carried + chopPrice(prev.combo), label: isHeo(prev.combo) ? "Bị chặt heo" : "Bị chặt hàng" };
    if (carried) s.chain.label = "Bị chặt chồng";
  }
  s.table = { seat, combo };
  s.log.push({ seat, combo });
  if (rest.length === 0) {
    // Cấm về heo/hàng: vẫn cho đánh (không thì kẹt ván) nhưng xếp về chót
    const hasTwo = combo.cards.some((c) => rankOf(c) === TWO);
    const banned = s.opts.veHeo !== "free" && (hasTwo || (s.opts.veHeo === "heoHang" && isBomb(combo)));
    (banned ? s.penalized : s.finished).push(seat);
  }
  if (!isOver(s)) {
    s.turn = nextSeat(s, seat, true);
    closeRoundIfDone(s);
  }
  return { ok: true as const, state: s };
}

/** Chi tiết phạt cuối ván theo ghế; tới trắng thì mọi người còn lại trả 4 phần. */
const penaltyDetail = (s: TienLenState): PenaltyItem[][] =>
  s.hands.map((h, i) =>
    s.toiTrang
      ? i === s.toiTrang.seat
        ? []
        : [{ label: `Thua tới trắng (${s.toiTrang.kind})`, pts: TOI_TRANG_PTS }]
      : active(s).includes(i)
        ? thoiDetail(h, !s.log.some((l) => l.seat === i && l.combo))
        : [],
  );
const penalties = (s: TienLenState) => penaltyDetail(s).map((items) => items.reduce((t, x) => t + x.pts, 0));

/** Sổ trả phần cuối ván. Thối/cóng và tới trắng trả cho người về nhất. */
function ledger(s: TienLenState): { items: Transfer[]; net: number[] } {
  const res = result(s)!;
  const winner = res.winners[0]!;
  const items: Transfer[] = [...s.chops, ...(s.chain ? [s.chain] : [])];
  penaltyDetail(s).forEach((list, seat) => {
    for (const x of list) if (seat !== winner) items.push({ from: seat, to: winner, pts: x.pts, label: x.label });
  });
  if (!s.toiTrang) items.push(...rankMoney(res.ranks!));
  const net = s.hands.map(() => 0);
  for (const x of items) {
    net[x.from]! -= x.pts;
    net[x.to]! += x.pts;
  }
  return { items, net };
}

function result(s: TienLenState): GameResult | null {
  if (s.toiTrang) {
    const others = s.hands.map((_, i) => i).filter((i) => i !== s.toiTrang!.seat);
    return { winners: [s.toiTrang.seat], draw: false, ranks: [s.toiTrang.seat, ...others] };
  }
  if (!isOver(s)) return null;
  // Người còn bài xếp theo điểm thối/cóng: ít phạt hơn đứng trên
  const pen = penalties(s);
  const left = active(s).sort((a, b) => pen[a]! - pen[b]!);
  const ranks = [...s.finished, ...left, ...s.penalized, ...s.forfeited];
  return { winners: [ranks[0]!], draw: false, ranks };
}

function view(s: TienLenState, seat: Seat | null): TienLenView {
  return {
    hand: seat === null ? null : [...(s.hands[seat] ?? [])],
    counts: s.hands.map((h) => h.length),
    turn: s.turn,
    table: s.table,
    passed: [...s.passed],
    finished: [...s.finished],
    mustInclude: s.mustInclude,
    toiTrang: s.toiTrang,
    last: s.log[s.log.length - 1] ?? null,
    over: isOver(s),
    penalties: isOver(s) ? penalties(s) : null,
    ledger: isOver(s) ? ledger(s) : null,
  };
}

/** Mọi bộ có thể đánh từ tay: sảnh/đôi thông dùng lá nhỏ nhất mỗi rank, chỉ đổi chất ở lá trên cùng (đủ để so). */
export function candidates(hand: Card[]): Combo[] {
  const byRank = new Map<number, Card[]>();
  for (const c of [...hand].sort((a, b) => a - b)) {
    const r = rankOf(c);
    byRank.set(r, [...(byRank.get(r) ?? []), c]);
  }
  const out: Combo[] = [];
  const push = (cards: Card[]) => {
    const c = classify(cards);
    if (c) out.push(c);
  };
  for (const [, cs] of byRank) {
    cs.forEach((c) => push([c]));
    for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) push([cs[i]!, cs[j]!]);
    if (cs.length >= 3) for (let k = 0; k < cs.length; k++) push(cs.filter((_, i) => i !== k).slice(0, 3));
    if (cs.length === 4) push(cs);
  }
  for (let start = 0; start < TWO; start++) {
    for (let end = start + 2; end < TWO && byRank.has(end); end++) {
      if (!Array.from({ length: end - start + 1 }, (_, k) => byRank.has(start + k)).every(Boolean)) break;
      const base = Array.from({ length: end - start }, (_, k) => byRank.get(start + k)![0]!);
      for (const top of byRank.get(end)!) push([...base, top]);
    }
    for (let end = start + 2; end < TWO; end++) {
      const ok = Array.from({ length: end - start + 1 }, (_, k) => (byRank.get(start + k)?.length ?? 0) >= 2).every(Boolean);
      if (!ok) break;
      const base = Array.from({ length: end - start }, (_, k) => byRank.get(start + k)!.slice(0, 2)).flat();
      const tops = byRank.get(end)!;
      push([...base, tops[0]!, tops[tops.length - 1]!]);
    }
  }
  return out;
}

// Ước lượng "số lượt cần để về": ít lượt hơn = tay tốt hơn. Dùng để chọn nước không phá bộ.
function handTurns(hand: Card[]): number {
  let rest = [...hand];
  let turns = 0;
  const take = (pick: (cs: Combo[]) => Combo | undefined) => {
    for (;;) {
      const c = pick(candidates(rest));
      if (!c) return;
      rest = rest.filter((x) => !c.cards.includes(x));
      turns++;
    }
  };
  const longest = (t: ComboType) => (cs: Combo[]) =>
    cs.filter((c) => c.type === t && c.cards.length >= 3).sort((a, b) => b.cards.length - a.cards.length)[0];
  take(longest("pairseq"));
  take(longest("straight"));
  take((cs) => cs.find((c) => c.type === "quad"));
  take((cs) => cs.find((c) => c.type === "triple"));
  take((cs) => cs.find((c) => c.type === "pair"));
  return turns + rest.length;
}

function bot(v: TienLenView, _seat: Seat, level: BotLevel, rng: Rng): unknown {
  const hand = v.hand ?? [];
  let legal = candidates(hand).filter((c) => v.mustInclude < 0 || c.cards.includes(v.mustInclude));
  if (v.table) legal = legal.filter((c) => beats(v.table!.combo, c));
  // Không để kẹt ở lá cuối: tránh nước khiến phần còn lại chỉ còn heo/hàng không về được
  legal = legal.filter((c) => {
    const rest = hand.filter((x) => !c.cards.includes(x));
    return rest.length > 0 || !c.cards.some((x) => rankOf(x) === TWO);
  });
  if (legal.length === 0) return v.table ? { type: "pass" } : { type: "play", cards: [Math.min(...hand)] };
  const danger = Math.min(...v.counts.filter((n, i) => n > 0 && i !== _seat && !v.finished.includes(i)), 99);
  if (level === 1 && v.table && rng() < 0.3) return { type: "pass" };
  const scored = legal.map((c) => {
    const rest = hand.filter((x) => !c.cards.includes(x));
    let cost = handTurns(rest) * 10 + c.top / 52;
    const power = c.cards.some((x) => rankOf(x) === TWO) || isBomb(c);
    // Giữ heo/hàng tới cuối trừ khi đối thủ sắp về
    if (power && danger > 3) cost += 25;
    if (!v.table) cost -= c.cards.length * (level >= 2 ? 2 : 0.5);
    if (danger <= 2 && !v.table && level >= 2) cost -= c.cards.length >= danger ? 6 : 0;
    return { c, cost: cost + (level === 1 ? rng() * 8 : rng() * 0.5) };
  });
  scored.sort((a, b) => a.cost - b.cost);
  const best = scored[0]!;
  // Theo bài: chặn nếu không làm tay xấu đi nhiều, không thì nhường
  if (v.table && level >= 2) {
    const now = handTurns(hand) * 10;
    if (best.cost - now > 12 && danger > 2) return { type: "pass" };
  }
  return { type: "play", cards: best.c.cards };
}

export const tienlenGame: MinigameDefinition<TienLenState, TienLenView, TienLenOpts> = {
  code: "tienlen",
  parseOpts: (raw) => OptsSchema.parse(raw ?? {}),
  create,
  apply: (s, seat, action) => apply(s, seat, action),
  view,
  actors: (s) => (isOver(s) ? [] : [s.turn]),
  result,
  bot,
  forfeit(state, seat) {
    const s = clone(state);
    if (!out(s, seat)) s.forfeited.push(seat);
    s.passed = s.passed.filter((i) => i !== seat);
    if (!isOver(s)) {
      if (s.turn === seat) s.turn = nextSeat(s, seat, true);
      closeRoundIfDone(s);
    }
    return s;
  },
  // Hết giờ: đang mở vòng thì đánh lá nhỏ nhất (kèm lá bắt buộc), đang theo thì bỏ lượt
  timeoutAction: (v) =>
    v.table ? { type: "pass" } : { type: "play", cards: [v.mustInclude >= 0 ? v.mustInclude : Math.min(...(v.hand ?? [0]))] },
};
