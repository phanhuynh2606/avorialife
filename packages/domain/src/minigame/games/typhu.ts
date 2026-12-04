import { z } from "zod";
import type { BotLevel, MinigameDefinition, Rng, Seat } from "../types";

// ======================= Dữ liệu bàn cờ (đọc từ config `minigame.games.typhu.opts`) =======================
const TileSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.enum(["go", "jail", "parking", "goToJail"]) }),
  z.object({ kind: z.literal("tax"), name: z.string(), amount: z.number().int().nonnegative() }),
  z.object({ kind: z.literal("card"), deck: z.enum(["tin", "quy"]) }),
  z.object({
    kind: z.literal("street"),
    name: z.string(),
    area: z.string().optional(),
    group: z.string(),
    price: z.number().int().positive(),
    house: z.number().int().positive(),
    rent: z.array(z.number().int().nonnegative()).length(6),
  }),
  z.object({ kind: z.literal("station"), name: z.string(), price: z.number().int().positive() }),
  z.object({ kind: z.literal("utility"), name: z.string(), price: z.number().int().positive() }),
]);
const CardSchema = z.object({
  text: z.string(),
  fx: z.enum(["moveTo", "moveBy", "nearestStation", "nearestUtility", "collect", "pay", "collectEach", "payEach", "repairs", "jail", "jailFree"]),
  to: z.number().int().optional(),
  by: z.number().int().optional(),
  amount: z.number().int().optional(),
  perHouse: z.number().int().optional(),
  perHotel: z.number().int().optional(),
});
const RulesSchema = z.object({
  startMoney: z.number().int().positive(),
  goSalary: z.number().int().nonnegative(),
  auction: z.boolean(),
  evenBuild: z.boolean(),
  needFullSet: z.boolean(),
  buildOnLanding: z.boolean(),
  housing: z.object({ houses: z.number().int().nonnegative(), hotels: z.number().int().nonnegative() }),
  mortgageRate: z.number().min(0).max(1),
  unmortgageInterest: z.number().min(0),
  jailFine: z.number().int().nonnegative(),
  jailMaxTurns: z.number().int().positive(),
  doublesToJail: z.number().int().positive(),
  stationRent: z.array(z.number().int()).length(4),
  utilityMult: z.array(z.number().int()).length(2),
  monopolyWin: z.boolean(),
  maxRounds: z.number().int().nonnegative(),
  buyback: z.boolean(),
  buybackMult: z.number().positive(),
  travel: z.boolean(),
  travelFee: z.number().int().nonnegative(),
  landmark: z.boolean(),
  tradeMaxSkew: z.number().min(0).max(1),
});
const OptsSchema = RulesSchema.extend({
  board: z.array(TileSchema).length(40),
  cards: z.object({ tin: z.array(CardSchema).min(1), quy: z.array(CardSchema).min(1) }),
});
export type TyPhuOpts = z.infer<typeof OptsSchema>;
type Rules = z.infer<typeof RulesSchema>;
type Tile = z.infer<typeof TileSchema>;
type Card = z.infer<typeof CardSchema>;

// ======================= Trạng thái ván =======================
export interface PlayerState {
  cash: number;
  pos: number;
  jailed: boolean;
  jailTurns: number;
  jailCards: ("tin" | "quy")[];
  bankrupt: boolean;
}
export interface TileState {
  owner: Seat | null;
  houses: number; // 0–4 nhà, 5 = khách sạn
  mortgaged: boolean;
}
export interface TradeOffer {
  from: Seat;
  to: Seat;
  give: { cash: number; tiles: number[]; jailCards: number };
  get: { cash: number; tiles: number[]; jailCards: number };
}
export type Phase =
  | { t: "roll" }
  | { t: "buy"; tile: number }
  | { t: "auction"; tile: number; bid: number; leader: Seat | null; bidders: Seat[]; at: number }
  | { t: "manage" }
  | { t: "travel" }
  | { t: "debt"; amount: number; to: Seat | null; then: "manage" | "roll"; resumeRoll?: number }
  | { t: "trade"; offer: TradeOffer; back: "roll" | "manage" }
  | { t: "over" };

export interface TyPhuState {
  rules: Rules;
  board: Tile[];
  cards: { tin: Card[]; quy: Card[] };
  decks: { tin: number[]; quy: number[] };
  players: PlayerState[];
  tiles: TileState[];
  bank: { houses: number; hotels: number };
  turn: Seat;
  phase: Phase;
  doubles: number;
  /** Đã đổ xúc xắc trong lượt hiện tại chưa (đổ đôi thì về false để đổ tiếp). */
  rolled: boolean;
  lastRoll: [number, number] | null;
  /** Đường đi của quân ở bước vừa rồi để client diễn hoạt nhảy từng ô. */
  moves: { seat: Seat; path: number[] }[];
  round: number;
  log: string[];
  winner: Seat | null;
  /** Ô vừa dừng: luật "xây ngay ô vừa dừng" chỉ cho xây ở ô này. */
  landed: number | null;
  /** Luật xây ô vừa dừng: mỗi lần dừng chỉ xây 1 đợt. */
  built: boolean;
}

export interface TyPhuView extends Omit<TyPhuState, "decks" | "cards" | "rules"> {
  rules: Rules;
  buildings: number[];
  /** Có khi đang chờ trả lời giao dịch. */
  tradeImpact?: ReturnType<typeof tradeImpact>;
  /** Có khi đang nợ: xem trước nút tự bán. */
  debtPlan?: ReturnType<typeof planAutoRaise>;
}

// ======================= Hành động =======================
const tiles = z.array(z.number().int().min(0).max(39)).max(28);
const side = z.object({ cash: z.number().int().nonnegative(), tiles, jailCards: z.number().int().min(0).max(2) });
const ActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("roll") }),
  z.object({ type: z.literal("buy") }),
  z.object({ type: z.literal("decline") }),
  z.object({ type: z.literal("bid"), amount: z.number().int().positive() }),
  z.object({ type: z.literal("passBid") }),
  z.object({ type: z.literal("build"), tile: z.number().int().min(0).max(39), count: z.number().int().min(1).max(4).optional() }),
  z.object({ type: z.literal("sell"), tile: z.number().int().min(0).max(39) }),
  z.object({ type: z.literal("mortgage"), tile: z.number().int().min(0).max(39) }),
  z.object({ type: z.literal("unmortgage"), tile: z.number().int().min(0).max(39) }),
  z.object({ type: z.literal("buyback") }),
  z.object({ type: z.literal("travel"), to: z.number().int().min(0).max(39) }),
  z.object({ type: z.literal("skipTravel") }),
  z.object({ type: z.literal("trade"), to: z.number().int().min(0).max(7), give: side, get: side }),
  z.object({ type: z.literal("tradeAccept") }),
  z.object({ type: z.literal("tradeReject") }),
  z.object({ type: z.literal("payJail") }),
  z.object({ type: z.literal("useJailCard") }),
  z.object({ type: z.literal("payDebt") }),
  z.object({ type: z.literal("autoPayDebt") }),
  z.object({ type: z.literal("bankrupt") }),
  z.object({ type: z.literal("endTurn") }),
]);
type Action = z.infer<typeof ActionSchema>;

// ======================= Tiện ích =======================
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const isOwnable = (t: Tile) => t.kind === "street" || t.kind === "station" || t.kind === "utility";
const priceOf = (t: Tile) => (isOwnable(t) ? (t as { price: number }).price : 0);
const nameOf = (s: TyPhuState, i: number) => {
  const t = s.board[i]!;
  return "name" in t ? t.name : t.kind === "card" ? (t.deck === "tin" ? "Cơ Hội" : "Khí Vận") : `ô ${i}`;
};
const alive = (s: TyPhuState) => s.players.map((_, i) => i).filter((i) => !s.players[i]!.bankrupt);
const groupTiles = (s: TyPhuState, group: string) =>
  s.board.map((t, i) => (t.kind === "street" && t.group === group ? i : -1)).filter((i) => i >= 0);
const ownsGroup = (s: TyPhuState, seat: Seat, group: string) =>
  groupTiles(s, group).every((i) => s.tiles[i]!.owner === seat);

function shuffle(n: number, rng: Rng) {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export function rentOf(s: TyPhuState, i: number, dice: number, mult = 1): number {
  const t = s.board[i]!;
  const st = s.tiles[i]!;
  if (st.owner === null || st.mortgaged) return 0;
  if (t.kind === "street") {
    if (st.houses > 0) return t.rent[st.houses]! * mult;
    return t.rent[0]! * (ownsGroup(s, st.owner, t.group) ? 2 : 1) * mult;
  }
  if (t.kind === "station") {
    const n = s.board.filter((b, k) => b.kind === "station" && s.tiles[k]!.owner === st.owner).length;
    return s.rules.stationRent[n - 1]! * mult;
  }
  if (t.kind === "utility") {
    const n = s.board.filter((b, k) => b.kind === "utility" && s.tiles[k]!.owner === st.owner).length;
    // Thẻ "đi đóng tiền điện nước" tính ×10 bất kể sở hữu mấy công ty
    return dice * (mult > 1 ? s.rules.utilityMult[1]! : s.rules.utilityMult[n - 1]!);
  }
  return 0;
}

/** Tài sản ròng = tiền + giá đất (thế chấp tính nửa) + giá nhà: dùng xếp hạng khi hết vòng. */
export function netWorth(s: TyPhuState, seat: Seat): number {
  let v = s.players[seat]!.cash;
  s.tiles.forEach((st, i) => {
    if (st.owner !== seat) return;
    const t = s.board[i]!;
    v += st.mortgaged ? priceOf(t) * s.rules.mortgageRate : priceOf(t);
    if (t.kind === "street") v += st.houses * t.house;
  });
  return Math.round(v);
}

// Tiền thu được nếu bán hết nhà (nửa giá) và thế chấp hết đất: biết có trả nổi nợ không
function liquidValue(s: TyPhuState, seat: Seat): number {
  let v = s.players[seat]!.cash;
  s.tiles.forEach((st, i) => {
    if (st.owner !== seat) return;
    const t = s.board[i]!;
    if (t.kind === "street") v += (st.houses * t.house) / 2;
    if (!st.mortgaged) v += Math.floor(priceOf(t) * s.rules.mortgageRate);
  });
  return v;
}

// ======================= Khởi tạo =======================
function create(seatCount: number, raw: TyPhuOpts, rng: Rng): TyPhuState {
  const { board: _b, cards: _c, ...rules } = raw;
  return {
    rules,
    board: raw.board,
    cards: raw.cards,
    decks: { tin: shuffle(raw.cards.tin.length, rng), quy: shuffle(raw.cards.quy.length, rng) },
    players: Array.from({ length: seatCount }, () => ({
      cash: rules.startMoney, pos: 0, jailed: false, jailTurns: 0, jailCards: [], bankrupt: false,
    })),
    tiles: raw.board.map(() => ({ owner: null, houses: 0, mortgaged: false })),
    bank: { ...rules.housing },
    turn: 0,
    phase: { t: "roll" },
    doubles: 0,
    rolled: false,
    lastRoll: null,
    moves: [],
    round: 1,
    log: [],
    winner: null,
    landed: null,
    built: false,
  };
}

// ======================= Di chuyển & xử lý ô =======================
function say(s: TyPhuState, msg: string) {
  s.log.push(msg);
  if (s.log.length > 30) s.log.shift();
}

function moveTo(s: TyPhuState, seat: Seat, to: number, passGo = true) {
  const p = s.players[seat]!;
  const path: number[] = [];
  for (let k = p.pos; k !== to; ) {
    k = (k + 1) % 40;
    path.push(k);
  }
  if (passGo && to < p.pos) {
    p.cash += s.rules.goSalary;
    say(s, `Ghế ${seat + 1} qua Xuất Phát nhận ${s.rules.goSalary}`);
  }
  p.pos = to;
  s.moves.push({ seat, path });
}

function sendToJail(s: TyPhuState, seat: Seat) {
  const p = s.players[seat]!;
  p.pos = s.board.findIndex((t) => t.kind === "jail");
  s.moves.push({ seat, path: [p.pos] });
  p.jailed = true;
  p.jailTurns = 0;
  s.doubles = 0;
  s.rolled = true;
  s.phase = { t: "manage" };
  say(s, `Ghế ${seat + 1} vào tù`);
}

/** Bắt `seat` trả `amount` cho `to` (null = ngân hàng); thiếu tiền thì chuyển sang pha trả nợ. */
function charge(s: TyPhuState, seat: Seat, amount: number, to: Seat | null) {
  if (amount <= 0) return;
  const p = s.players[seat]!;
  if (p.cash >= amount) {
    p.cash -= amount;
    if (to !== null) s.players[to]!.cash += amount;
    return;
  }
  s.phase = { t: "debt", amount, to, then: s.phase.t === "roll" ? "roll" : "manage" };
}

function afterLanding(s: TyPhuState) {
  // Đổ đôi (chưa vào tù) thì được đổ tiếp; nếu đang dở pha khác (mua/đấu giá/nợ) thì xử xong pha đó trước
  if (s.phase.t === "manage" || s.phase.t === "roll") {
    const again = s.doubles > 0 && !s.players[s.turn]!.jailed;
    s.rolled = !again;
    s.phase = again ? { t: "roll" } : { t: "manage" };
  }
}

// viaCard: thẻ đẩy tới Bãi Đỗ thì chỉ nghỉ, không mở du lịch (tránh chuỗi bay liên tiếp)
function land(s: TyPhuState, seat: Seat, dice: number, mult = 1, viaCard = false): void {
  const p = s.players[seat]!;
  const t = s.board[p.pos]!;
  const st = s.tiles[p.pos]!;
  s.landed = p.pos;
  s.built = false;
  s.phase = { t: "manage" };
  if (isOwnable(t)) {
    if (st.owner === null) {
      s.phase = { t: "buy", tile: p.pos };
      return;
    }
    if (st.owner !== seat) {
      const rent = rentOf(s, p.pos, dice, mult);
      if (rent > 0) say(s, `Ghế ${seat + 1} trả ${rent} tiền thuê ${nameOf(s, p.pos)}`);
      charge(s, seat, rent, st.owner);
    }
  } else if (t.kind === "tax") {
    say(s, `Ghế ${seat + 1} nộp ${t.name} ${t.amount}`);
    charge(s, seat, t.amount, null);
  } else if (t.kind === "goToJail") {
    return sendToJail(s, seat);
  } else if (t.kind === "card") {
    return drawCard(s, seat, t.deck, dice);
  } else if (t.kind === "parking" && s.rules.travel && !viaCard) {
    s.phase = { t: "travel" };
    return;
  }
  afterLanding(s);
}

function drawCard(s: TyPhuState, seat: Seat, deck: "tin" | "quy", dice: number): void {
  const idx = s.decks[deck].shift()!;
  const c = s.cards[deck][idx]!;
  // Thẻ ra tù được giữ (rút khỏi chồng); các thẻ khác xếp xuống đáy
  if (c.fx !== "jailFree") s.decks[deck].push(idx);
  say(s, `Ghế ${seat + 1} rút ${deck === "tin" ? "Cơ Hội" : "Khí Vận"}: ${c.text}`);
  const p = s.players[seat]!;
  const others = alive(s).filter((i) => i !== seat);
  const nearest = (kind: "station" | "utility") => {
    for (let k = 1; k <= 40; k++) if (s.board[(p.pos + k) % 40]!.kind === kind) return (p.pos + k) % 40;
    return p.pos;
  };
  s.phase = { t: "manage" };
  switch (c.fx) {
    case "moveTo":
      moveTo(s, seat, c.to!);
      return land(s, seat, dice, 1, true);
    case "moveBy":
      p.pos = (p.pos + c.by! + 40) % 40;
      s.moves.push({ seat, path: [p.pos] });
      return land(s, seat, dice, 1, true);
    case "nearestStation":
      moveTo(s, seat, nearest("station"));
      return land(s, seat, dice, 2, true);
    case "nearestUtility":
      moveTo(s, seat, nearest("utility"));
      return land(s, seat, dice, 2, true);
    case "collect":
      p.cash += c.amount!;
      break;
    case "pay":
      charge(s, seat, c.amount!, null);
      break;
    case "collectEach":
      // Người khác thiếu tiền thì trả được bao nhiêu trả bấy nhiêu (không bắt phá sản vì thẻ của người khác)
      for (const o of others) {
        const paid = Math.min(c.amount!, s.players[o]!.cash);
        s.players[o]!.cash -= paid;
        p.cash += paid;
      }
      break;
    case "payEach":
      // ponytail: thiếu tiền thì nợ ngân hàng (người khác không nhận), đủ thì chia cho từng người
      if (p.cash >= c.amount! * others.length) {
        p.cash -= c.amount! * others.length;
        for (const o of others) s.players[o]!.cash += c.amount!;
      } else charge(s, seat, c.amount! * others.length, null);
      break;
    case "repairs": {
      let cost = 0;
      s.tiles.forEach((st) => {
        if (st.owner !== seat) return;
        cost += st.houses === 5 ? c.perHotel! : st.houses * c.perHouse!;
      });
      charge(s, seat, cost, null);
      break;
    }
    case "jail":
      return sendToJail(s, seat);
    case "jailFree":
      p.jailCards.push(deck);
      break;
  }
  afterLanding(s);
}

function roll(s: TyPhuState, seat: Seat, rng: Rng) {
  const d: [number, number] = [1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)];
  const dbl = d[0] === d[1];
  const total = d[0] + d[1];
  s.lastRoll = d;
  s.moves = [];
  s.rolled = true;
  const p = s.players[seat]!;
  if (p.jailed) {
    if (dbl) {
      p.jailed = false;
      p.jailTurns = 0;
      say(s, `Ghế ${seat + 1} đổ đôi, ra tù`);
    } else if (++p.jailTurns >= s.rules.jailMaxTurns) {
      // Hết số lượt ở tù: bắt buộc nộp phạt rồi đi theo điểm vừa đổ
      p.jailed = false;
      p.jailTurns = 0;
      say(s, `Ghế ${seat + 1} ở tù đủ ${s.rules.jailMaxTurns} lượt, nộp phạt ${s.rules.jailFine}`);
      charge(s, seat, s.rules.jailFine, null);
      if (s.phase.t === "debt") {
        s.phase.resumeRoll = total;
        return;
      }
    } else {
      s.phase = { t: "manage" };
      return;
    }
    // Ra tù bằng đôi không được đổ thêm lượt
    s.doubles = 0;
    moveTo(s, seat, (p.pos + total) % 40);
    return land(s, seat, total);
  }
  s.doubles = dbl ? s.doubles + 1 : 0;
  if (s.doubles >= s.rules.doublesToJail) return sendToJail(s, seat);
  moveTo(s, seat, (p.pos + total) % 40);
  land(s, seat, total);
}

// ======================= Đấu giá, xây nhà, thế chấp =======================
function startAuction(s: TyPhuState, tile: number) {
  const order = alive(s);
  // Bắt đầu từ người kế tiếp người vừa từ chối
  const startAt = (order.indexOf(s.turn) + 1) % order.length;
  s.phase = { t: "auction", tile, bid: 0, leader: null, bidders: order, at: startAt };
}

function nextBidder(s: TyPhuState) {
  const a = s.phase as Extract<Phase, { t: "auction" }>;
  if (a.bidders.length === 0 || (a.bidders.length === 1 && a.leader === a.bidders[0])) {
    if (a.leader !== null) {
      s.players[a.leader]!.cash -= a.bid;
      s.tiles[a.tile]!.owner = a.leader;
      say(s, `Ghế ${a.leader + 1} thắng đấu giá ${nameOf(s, a.tile)} giá ${a.bid}`);
    } else say(s, `Không ai mua ${nameOf(s, a.tile)}`);
    s.phase = { t: "manage" };
    afterLanding(s);
    return;
  }
  a.at = a.at % a.bidders.length;
}

function canBuild(s: TyPhuState, seat: Seat, i: number): string | null {
  const t = s.board[i]!;
  const st = s.tiles[i]!;
  if (t.kind !== "street") return "Chỉ xây được trên đất phố";
  if (st.owner !== seat) return "Không phải đất của bạn";
  if (st.mortgaged) return "Đất đang thế chấp";
  if (st.houses >= 5) return s.rules.landmark ? "Đã có Landmark" : "Đã có khách sạn";
  const group = groupTiles(s, t.group);
  if (s.rules.needFullSet && !ownsGroup(s, seat, t.group)) return "Cần sở hữu đủ bộ màu";
  if (s.rules.buildOnLanding && s.landed !== i) return "Chỉ xây ở ô vừa dừng";
  if (s.rules.buildOnLanding && s.built) return "Lần dừng này đã xây rồi";
  if (group.some((k) => s.tiles[k]!.mortgaged)) return "Có đất trong bộ đang thế chấp";
  if (s.rules.evenBuild && st.houses > Math.min(...group.map((k) => s.tiles[k]!.houses))) return "Phải xây đều các ô trong bộ";
  if (st.houses === 4 ? s.bank.hotels === 0 : s.bank.houses === 0) return "Kho đã hết nhà";
  if (s.players[seat]!.cash < t.house) return "Không đủ tiền";
  return null;
}

function build(s: TyPhuState, seat: Seat, i: number) {
  const t = s.board[i] as Extract<Tile, { kind: "street" }>;
  const st = s.tiles[i]!;
  s.players[seat]!.cash -= t.house;
  if (st.houses === 4) {
    s.bank.hotels--;
    s.bank.houses += 4;
  } else s.bank.houses--;
  st.houses++;
}

function canSell(s: TyPhuState, seat: Seat, i: number): string | null {
  const t = s.board[i]!;
  const st = s.tiles[i]!;
  if (t.kind !== "street" || st.owner !== seat || st.houses === 0) return "Không có nhà để bán";
  if (s.rules.evenBuild && st.houses < Math.max(...groupTiles(s, t.group).map((k) => s.tiles[k]!.houses)))
    return "Phải bán đều các ô trong bộ";
  return null;
}

function sell(s: TyPhuState, seat: Seat, i: number) {
  const t = s.board[i] as Extract<Tile, { kind: "street" }>;
  const st = s.tiles[i]!;
  if (st.houses === 5) {
    s.bank.hotels++;
    // Khách sạn đổi lại 4 nhà; kho thiếu nhà thì phải bán thẳng về đất trống
    if (s.bank.houses >= 4) {
      s.bank.houses -= 4;
      st.houses = 4;
      s.players[seat]!.cash += t.house / 2;
    } else {
      s.players[seat]!.cash += (t.house * 5) / 2;
      st.houses = 0;
    }
    return;
  }
  s.bank.houses++;
  st.houses--;
  s.players[seat]!.cash += t.house / 2;
}

function canMortgage(s: TyPhuState, seat: Seat, i: number): string | null {
  const t = s.board[i]!;
  const st = s.tiles[i]!;
  if (!isOwnable(t) || st.owner !== seat) return "Không phải đất của bạn";
  if (st.mortgaged) return "Đã thế chấp";
  if (t.kind === "street" && groupTiles(s, t.group).some((k) => s.tiles[k]!.houses > 0)) return "Bán hết nhà trong bộ trước";
  return null;
}

const unmortgageCost = (s: TyPhuState, i: number) =>
  Math.ceil(priceOf(s.board[i]!) * s.rules.mortgageRate * (1 + s.rules.unmortgageInterest));

// ======================= Phá sản, kết thúc =======================
function goBankrupt(s: TyPhuState, seat: Seat, to: Seat | null) {
  const p = s.players[seat]!;
  // Nhà bán lại cho ngân hàng (nửa giá) trước khi giao đất
  s.tiles.forEach((st, i) => {
    if (st.owner !== seat) return;
    while (st.houses > 0) sell(s, seat, i);
  });
  if (to !== null) {
    const c = s.players[to]!;
    c.cash += Math.max(0, p.cash);
    c.jailCards.push(...p.jailCards);
    s.tiles.forEach((st) => {
      if (st.owner === seat) st.owner = to;
    });
  } else {
    s.tiles.forEach((st) => {
      if (st.owner === seat) Object.assign(st, { owner: null, houses: 0, mortgaged: false });
    });
    // Thẻ ra tù trả về đáy chồng
    for (const d of p.jailCards) s.decks[d].push(s.cards[d].findIndex((c) => c.fx === "jailFree"));
  }
  p.cash = 0;
  p.jailCards = [];
  p.bankrupt = true;
  say(s, `Ghế ${seat + 1} phá sản`);
}

function monopolyWinner(s: TyPhuState): Seat | null {
  if (!s.rules.monopolyWin) return null;
  for (const seat of alive(s)) {
    const groups = new Set(s.board.filter((t) => t.kind === "street").map((t) => (t as { group: string }).group));
    const full = [...groups].filter((g) => ownsGroup(s, seat, g)).length;
    const stations = s.board.every((t, i) => t.kind !== "station" || s.tiles[i]!.owner === seat);
    // Độc quyền 1 cạnh: mọi ô mua được trên cùng 1 cạnh bàn
    const side = [0, 1, 2, 3].some((k) =>
      s.board.slice(k * 10 + 1, k * 10 + 10).every((t, j) => !isOwnable(t) || (s.tiles[k * 10 + 1 + j]!.owner === seat && !s.tiles[k * 10 + 1 + j]!.mortgaged)),
    );
    if (full >= 3 || stations || side) return seat;
  }
  return null;
}

function checkOver(s: TyPhuState) {
  const left = alive(s);
  const mono = monopolyWinner(s);
  if (left.length <= 1 || mono !== null) {
    s.winner = mono ?? left[0] ?? null;
    s.phase = { t: "over" };
  } else if (s.rules.maxRounds > 0 && s.round > s.rules.maxRounds) {
    s.winner = left.reduce((a, b) => (netWorth(s, b) > netWorth(s, a) ? b : a));
    s.phase = { t: "over" };
  }
}

function endTurn(s: TyPhuState) {
  const left = alive(s);
  const idx = left.indexOf(s.turn);
  const next = left[(idx + 1) % left.length] ?? s.turn;
  if (next <= s.turn || idx < 0) s.round++;
  s.turn = next;
  s.doubles = 0;
  s.rolled = false;
  s.landed = null;
  s.built = false;
  s.phase = { t: "roll" };
  checkOver(s);
}

// ======================= Áp dụng hành động =======================
function canTrade(s: TyPhuState, o: TradeOffer): string | null {
  if (o.to === o.from || !s.players[o.to] || s.players[o.to]!.bankrupt) return "Không giao dịch được với ghế này";
  const ownsAll = (seat: Seat, tl: number[]) =>
    tl.every((i) => isOwnable(s.board[i]!) && s.tiles[i]!.owner === seat && s.tiles[i]!.houses === 0);
  if (!ownsAll(o.from, o.give.tiles) || !ownsAll(o.to, o.get.tiles)) return "Chỉ đổi đất không có nhà của chính mỗi bên";
  if (s.players[o.from]!.cash < o.give.cash || s.players[o.to]!.cash < o.get.cash) return "Không đủ tiền";
  if (s.players[o.from]!.jailCards.length < o.give.jailCards || s.players[o.to]!.jailCards.length < o.get.jailCards)
    return "Không đủ thẻ ra tù";
  if (s.rules.tradeMaxSkew > 0) {
    const a = tradeValue(s, o.give);
    const b = tradeValue(s, o.get);
    if (Math.abs(a - b) > Math.max(a, b) * s.rules.tradeMaxSkew)
      return `Bàn cược không cho giao dịch lệch quá ${Math.round(s.rules.tradeMaxSkew * 100)}%`;
  }
  return null;
}

// Giá trị 1 phía giao dịch: tiền + giá đất (đất thế chấp tính theo tỉ lệ thế chấp) + thẻ ra tù tính bằng tiền phạt
function tradeValue(s: TyPhuState, part: TradeOffer["give"]) {
  const land = part.tiles.reduce(
    (n, i) => n + priceOf(s.board[i]!) * (s.tiles[i]!.mortgaged ? s.rules.mortgageRate : 1),
    0,
  );
  return part.cash + land + part.jailCards * s.rules.jailFine;
}

function doTrade(s: TyPhuState, o: TradeOffer) {
  const move = (from: Seat, to: Seat, part: TradeOffer["give"]) => {
    s.players[from]!.cash -= part.cash;
    s.players[to]!.cash += part.cash;
    for (const i of part.tiles) s.tiles[i]!.owner = to;
    s.players[to]!.jailCards.push(...s.players[from]!.jailCards.splice(0, part.jailCards));
  };
  move(o.from, o.to, o.give);
  move(o.to, o.from, o.get);
  say(s, `Ghế ${o.from + 1} và ghế ${o.to + 1} giao dịch xong`);
}

const MANAGE = new Set(["build", "sell", "mortgage", "unmortgage", "trade"]);
const fail = (reason: string) => ({ ok: false as const, reason });

function apply(state: TyPhuState, seat: Seat, raw: unknown, rng: Rng) {
  const parsed = ActionSchema.safeParse(raw);
  if (!parsed.success) return fail("Hành động không hợp lệ");
  const a: Action = parsed.data;
  if (state.phase.t === "over") return fail("Ván đã kết thúc");
  if (!actorsOf(state).includes(seat)) return fail("Chưa tới lượt");
  const s = clone(state);
  const ph = s.phase;
  const p = s.players[seat]!;

  // Quản lý tài sản: trong lượt mình (trước/sau khi đổ) hoặc khi đang trả nợ
  if (MANAGE.has(a.type)) {
    // Đang nợ chỉ được bán nhà/thế chấp để gom tiền
    if (!(ph.t === "roll" || ph.t === "manage" || (ph.t === "debt" && (a.type === "sell" || a.type === "mortgage"))))
      return fail("Không làm được lúc này");
    if (a.type === "build") {
      const count = a.count ?? 1;
      // Xây nhiều nhà 1 lần chỉ có ở luật kiểu Việt và không vượt 4 nhà (Landmark phải đợi lần dừng sau)
      if (count > 1 && (!s.rules.buildOnLanding || s.tiles[a.tile]!.houses + count > 4)) return fail("Không xây được chừng ấy nhà");
      for (let k = 0; k < count; k++) {
        const why = k === 0 ? canBuild(s, seat, a.tile) : s.bank.houses === 0 ? "Kho đã hết nhà" : p.cash < (s.board[a.tile] as { house: number }).house ? "Không đủ tiền" : null;
        if (why) return fail(why);
        build(s, seat, a.tile);
      }
      s.built = true;
    } else if (a.type === "sell") {
      const why = canSell(s, seat, a.tile);
      if (why) return fail(why);
      sell(s, seat, a.tile);
    } else if (a.type === "mortgage") {
      const why = canMortgage(s, seat, a.tile);
      if (why) return fail(why);
      mortgage(s, seat, a.tile);
    } else if (a.type === "unmortgage") {
      const st = s.tiles[a.tile]!;
      if (st.owner !== seat || !st.mortgaged) return fail("Đất không thế chấp");
      const cost = unmortgageCost(s, a.tile);
      if (p.cash < cost) return fail("Không đủ tiền chuộc");
      p.cash -= cost;
      st.mortgaged = false;
    } else if (a.type === "trade") {
      const offer: TradeOffer = { from: seat, to: a.to, give: a.give, get: a.get };
      const why = canTrade(s, offer);
      if (why) return fail(why);
      s.phase = { t: "trade", offer, back: ph.t === "roll" ? "roll" : "manage" };
    }
    return { ok: true as const, state: s };
  }

  switch (ph.t) {
    case "roll":
      if (a.type === "payJail" || a.type === "useJailCard") {
        if (!p.jailed || s.rolled) return fail("Bạn không ở tù");
        if (a.type === "payJail") {
          if (p.cash < s.rules.jailFine) return fail("Không đủ tiền nộp phạt");
          p.cash -= s.rules.jailFine;
        } else {
          const d = p.jailCards.pop();
          if (!d) return fail("Không có thẻ ra tù");
          s.decks[d].push(s.cards[d].findIndex((c) => c.fx === "jailFree"));
        }
        p.jailed = false;
        p.jailTurns = 0;
        break;
      }
      if (a.type !== "roll") return fail("Hãy đổ xúc xắc");
      roll(s, seat, rng);
      break;
    case "buy":
      if (a.type === "buy") {
        const price = priceOf(s.board[ph.tile]!);
        if (p.cash < price) return fail("Không đủ tiền mua");
        p.cash -= price;
        s.tiles[ph.tile]!.owner = seat;
        say(s, `Ghế ${seat + 1} mua ${nameOf(s, ph.tile)}`);
        s.phase = { t: "manage" };
        afterLanding(s);
      } else if (a.type === "decline") {
        if (s.rules.auction) startAuction(s, ph.tile);
        else {
          s.phase = { t: "manage" };
          afterLanding(s);
        }
      } else return fail("Mua hay bỏ qua?");
      break;
    case "auction": {
      if (a.type === "bid") {
        if (a.amount <= ph.bid) return fail("Phải trả cao hơn giá hiện tại");
        if (a.amount > p.cash) return fail("Không đủ tiền");
        ph.bid = a.amount;
        ph.leader = seat;
        ph.at = (ph.at + 1) % ph.bidders.length;
      } else if (a.type === "passBid") {
        ph.bidders.splice(ph.at, 1);
      } else return fail("Trả giá hoặc bỏ");
      nextBidder(s);
      break;
    }
    case "travel":
      if (a.type === "travel") {
        const dest = s.board[a.to]!.kind;
        if (dest === "parking" || dest === "goToJail") return fail("Không bay tới ô này được");
        if (p.cash < s.rules.travelFee) return fail("Không đủ tiền vé du lịch");
        p.cash -= s.rules.travelFee;
        moveTo(s, seat, a.to);
        land(s, seat, 0);
      } else if (a.type === "skipTravel") {
        s.phase = { t: "manage" };
        afterLanding(s);
      } else return fail("Chọn nơi du lịch hoặc ở lại");
      break;
    case "debt":
      if (a.type === "payDebt" || a.type === "autoPayDebt") {
        if (a.type === "autoPayDebt") autoRaise(s, seat, ph.amount);
        if (p.cash < ph.amount) {
          if (a.type === "payDebt") return fail("Chưa đủ tiền, hãy bán nhà/thế chấp hoặc tuyên bố phá sản");
          goBankrupt(s, seat, ph.to);
          s.phase = { t: "manage" };
          endTurnIfMine(s, seat);
          break;
        }
        p.cash -= ph.amount;
        if (ph.to !== null) s.players[ph.to]!.cash += ph.amount;
        s.phase = { t: ph.then };
        if (ph.resumeRoll !== undefined) {
          s.doubles = 0;
          moveTo(s, seat, (p.pos + ph.resumeRoll) % 40);
          land(s, seat, ph.resumeRoll);
        } else afterLanding(s);
      } else if (a.type === "bankrupt") {
        if (liquidValue(s, seat) >= ph.amount) return fail("Vẫn còn đủ tài sản để trả nợ");
        goBankrupt(s, seat, ph.to);
        s.phase = { t: "manage" };
        endTurnIfMine(s, seat);
      } else return fail("Đang phải trả nợ");
      break;
    case "trade":
      if (a.type === "tradeAccept") {
        const why = canTrade(s, ph.offer);
        if (why) return fail(why);
        doTrade(s, ph.offer);
      } else if (a.type !== "tradeReject") return fail("Nhận hay từ chối giao dịch?");
      s.phase = { t: ph.back };
      break;
    case "manage":
      if (a.type === "buyback") {
        const st = s.tiles[p.pos]!;
        const t = s.board[p.pos]!;
        const value = priceOf(t) + (t.kind === "street" ? st.houses * t.house : 0);
        const cost = Math.round(value * s.rules.buybackMult);
        // Chỉ mua lại ô phố; bến xe/công ty không có nhà nên mua lại ×2 vô nghĩa
        if (!s.rules.buyback || t.kind !== "street" || st.owner === null || st.owner === seat || st.houses >= 5 || s.landed !== p.pos)
          return fail("Không mua lại được ô này");
        if (p.cash < cost) return fail("Không đủ tiền mua lại");
        p.cash -= cost;
        s.players[st.owner]!.cash += cost;
        say(s, `Ghế ${seat + 1} mua lại ${nameOf(s, p.pos)} giá ${cost}`);
        st.owner = seat;
        st.mortgaged = false;
        break;
      }
      if (a.type !== "endTurn") return fail("Hãy kết thúc lượt");
      endTurn(s);
      break;
  }
  checkOver(s);
  return { ok: true as const, state: s };
}

// Người phá sản trong lượt của chính mình thì chuyển lượt luôn
function endTurnIfMine(s: TyPhuState, seat: Seat) {
  if (s.turn === seat) endTurn(s);
  else s.phase = { t: "manage" };
}

export interface RaiseStep {
  kind: "sell" | "mortgage";
  tile: number;
  gain: number;
}

/** Danh sách món sẽ bán nhà rồi thế chấp (đất rẻ trước) để đủ `need`; dùng cho nút tự bán và xem trước. */
export function planAutoRaise(state: TyPhuState, seat: Seat, need: number): { steps: RaiseStep[]; enough: boolean } {
  const s = clone(state);
  const p = s.players[seat]!;
  const steps: RaiseStep[] = [];
  const mine = () => s.tiles.map((st, i) => (st.owner === seat ? i : -1)).filter((i) => i >= 0);
  while (p.cash < need) {
    const before = p.cash;
    const withHouse = mine()
      .filter((i) => !canSell(s, seat, i))
      .sort((a, b) => s.tiles[b]!.houses - s.tiles[a]!.houses);
    if (withHouse.length) {
      sell(s, seat, withHouse[0]!);
      steps.push({ kind: "sell", tile: withHouse[0]!, gain: p.cash - before });
      continue;
    }
    const plain = mine()
      .filter((i) => !canMortgage(s, seat, i))
      .sort((a, b) => priceOf(s.board[a]!) - priceOf(s.board[b]!));
    if (!plain.length) break;
    mortgage(s, seat, plain[0]!);
    steps.push({ kind: "mortgage", tile: plain[0]!, gain: p.cash - before });
  }
  return { steps, enough: p.cash >= need };
}

function mortgage(s: TyPhuState, seat: Seat, i: number) {
  s.tiles[i]!.mortgaged = true;
  s.players[seat]!.cash += Math.floor(priceOf(s.board[i]!) * s.rules.mortgageRate);
}

function autoRaise(s: TyPhuState, seat: Seat, need: number) {
  for (const step of planAutoRaise(s, seat, need).steps)
    if (step.kind === "sell") sell(s, seat, step.tile);
    else mortgage(s, seat, step.tile);
}

export interface TradeSideImpact {
  /** Nhóm màu bên này gom đủ nhờ kèo. */
  groups: string[];
  /** Gom đủ cả 4 bến xe nhờ kèo. */
  stations: boolean;
  /** Kèo xong là thắng độc quyền ngay. */
  winsNow: boolean;
}

/** Kèo giao dịch giúp mỗi bên gom bộ hay thắng ngay không, để HUD cảnh báo trước khi nhận. */
export function tradeImpact(state: TyPhuState, o: TradeOffer): { from: TradeSideImpact; to: TradeSideImpact } {
  const after = clone(state);
  doTrade(after, o);
  const groups = [...new Set(state.board.flatMap((t) => (t.kind === "street" ? [t.group] : [])))];
  const allStations = (s: TyPhuState, seat: Seat) => s.board.every((t, i) => t.kind !== "station" || s.tiles[i]!.owner === seat);
  const winner = monopolyWinner(after);
  const side = (seat: Seat): TradeSideImpact => ({
    groups: groups.filter((g) => !ownsGroup(state, seat, g) && ownsGroup(after, seat, g)),
    stations: !allStations(state, seat) && allStations(after, seat),
    winsNow: winner === seat,
  });
  return { from: side(o.from), to: side(o.to) };
}

function actorsOf(s: TyPhuState): Seat[] {
  const ph = s.phase;
  if (ph.t === "over") return [];
  if (ph.t === "auction") return [ph.bidders[ph.at]!];
  if (ph.t === "trade") return [ph.offer.to];
  if (ph.t === "debt") return [debtor(s)];
  return [s.turn];
}

// Nợ phát sinh trong lượt người khác chỉ có thể do người đang tới lượt (thuê/thuế/thẻ), nên con nợ là s.turn
const debtor = (s: TyPhuState) => s.turn;

// ======================= Bot =======================
const RESERVE: Record<BotLevel, number> = { 1: 50, 2: 150, 3: 200 };

function bot(v: TyPhuView, seat: Seat, level: BotLevel, rng: Rng): unknown {
  const s = v as unknown as TyPhuState;
  const p = s.players[seat]!;
  const ph = s.phase;
  const reserve = RESERVE[level];
  switch (ph.t) {
    case "buy": {
      const t = s.board[ph.tile]!;
      const price = priceOf(t);
      // Ưu tiên mua đất giúp gom bộ; mức 1 đôi khi bỏ qua cho giống người mới
      const helps = t.kind === "street" && groupTiles(s, t.group).some((k) => s.tiles[k]!.owner === seat);
      const keep = helps ? reserve / 2 : reserve;
      if (level === 1 && rng() < 0.2) return { type: "decline" };
      return p.cash - price >= keep ? { type: "buy" } : { type: "decline" };
    }
    case "auction": {
      const value = priceOf(s.board[ph.tile]!) * ({ 1: 0.9, 2: 1, 3: 1.15 } as const)[level];
      const next = ph.bid + 10;
      return next <= value && p.cash - next >= reserve ? { type: "bid", amount: next } : { type: "passBid" };
    }
    case "debt":
      return { type: "autoPayDebt" };
    case "trade": {
      // Bot chỉ nhận kèo mình lời rõ (giá trị nhận ≥ 1,2 lần giá trị đưa)
      const val = (part: TradeOffer["give"]) => part.cash + part.tiles.reduce((n, i) => n + priceOf(s.board[i]!), 0);
      return val(ph.offer.give) >= val(ph.offer.get) * 1.2 ? { type: "tradeAccept" } : { type: "tradeReject" };
    }
    case "travel":
      return { type: "skipTravel" };
    case "roll":
      if (p.jailed && !s.rolled) {
        if (p.jailCards.length) return { type: "useJailCard" };
        if (level >= 2 && p.cash > reserve * 3) return { type: "payJail" };
      }
      return { type: "roll" };
    case "manage": {
      // Xây khi dư tiền; mức 3 giữ nhà lại khi kho sắp hết để chặn đối thủ
      if (level >= 2) {
        for (let i = 0; i < 40; i++) {
          const t = s.board[i]!;
          if (!canBuild(s, seat, i) && t.kind === "street" && p.cash - t.house >= reserve) {
            const st = s.tiles[i]!;
            const room = s.rules.buildOnLanding && st.houses < 4 ? 4 - st.houses : 1;
            const count = Math.max(1, Math.min(room, s.bank.houses, Math.floor((p.cash - reserve) / t.house)));
            return { type: "build", tile: i, count };
          }
        }
        for (let i = 0; i < 40; i++)
          if (s.tiles[i]!.owner === seat && s.tiles[i]!.mortgaged && p.cash - unmortgageCost(s, i) >= reserve * 2)
            return { type: "unmortgage", tile: i };
      }
      return { type: "endTurn" };
    }
  }
  return { type: "endTurn" };
}

function view(s: TyPhuState): TyPhuView {
  const { decks: _d, cards: _c, ...pub } = clone(s);
  const v: TyPhuView = { ...pub, buildings: s.tiles.map((t) => t.houses) };
  if (s.phase.t === "trade") v.tradeImpact = tradeImpact(s, s.phase.offer);
  if (s.phase.t === "debt") v.debtPlan = planAutoRaise(s, debtor(s), s.phase.amount);
  return v;
}

const TIMEOUT: Record<string, unknown> = {
  roll: { type: "roll" },
  buy: { type: "decline" },
  auction: { type: "passBid" },
  manage: { type: "endTurn" },
  travel: { type: "skipTravel" },
  debt: { type: "autoPayDebt" },
  trade: { type: "tradeReject" },
};

export const typhuGame: MinigameDefinition<TyPhuState, TyPhuView, TyPhuOpts> = {
  code: "typhu",
  parseOpts: (raw) => OptsSchema.parse(raw),
  create,
  apply,
  // Cờ tỷ phú không có thông tin ẩn ngoài thứ tự chồng thẻ (đã bỏ khỏi view)
  view: (s) => view(s),
  actors: actorsOf,
  result: (s) =>
    s.phase.t === "over"
      ? {
          winners: s.winner === null ? [] : [s.winner],
          draw: s.winner === null,
          ranks: s.players.map((_, i) => i).sort((a, b) => netWorth(s, b) - netWorth(s, a)),
        }
      : null,
  bot,
  forfeit(state, seat) {
    const s = clone(state);
    if (!s.players[seat]!.bankrupt) goBankrupt(s, seat, null);
    if (s.turn === seat || (s.phase.t === "trade" && s.phase.offer.to === seat)) endTurn(s);
    if (s.phase.t === "auction") {
      s.phase.bidders = s.phase.bidders.filter((b) => b !== seat);
      nextBidder(s);
    }
    checkOver(s);
    return s;
  },
  timeoutAction: (v) => TIMEOUT[v.phase.t] ?? { type: "endTurn" },
};
