import { z } from "zod";

import type { GameResult, MinigameDefinition, Seat } from "../types";

type Side = 0 | 1;

interface Move {
  type: "move";
  from: number;
  to: number;
}

interface CothuView {
  board: readonly number[];
  terrain: readonly string[];
  turn: Side;
  moves: Move[];
  rules: BoardRules;
}

interface CothuState {
  opts: CothuOpts;
  board: readonly number[];
  turn: Side;
  seen: ReadonlyMap<string, number>;
  result: GameResult | null;
}

function isRank(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

const positive = z.number().int().safe().positive();
const nonnegative = z.number().int().safe().nonnegative();
const CothuOptsSchema = z.object({
  terrain: z.array(z.string().min(1).refine((row) => !/[^.~aAbB]/.test(row))).nonempty(),
  upperSetup: z.array(z.string().min(1).refine((row) => !/[^.1-9]/.test(row))).nonempty(),
  ratRank: positive,
  elephantRank: positive,
  jumpRanks: z.array(positive),
  trappedRank: nonnegative,
  repeatLimit: positive.min(2),
  botDepths: z.tuple([positive, positive, positive]),
  botTrapPenalty: nonnegative,
}).strict().transform(({ terrain, upperSetup, repeatLimit, ...settings }, ctx) => {
  const { ratRank, elephantRank, jumpRanks, trappedRank, botDepths } = settings;

  const width = terrain[0].length;
  const cells = terrain.join("");
  const dens = [cells.indexOf("A"), cells.indexOf("B")] as const;
  const start = Array.from(cells, () => 0);
  if (terrain.some((row) => row.length !== width) ||
      dens.some((den) => den < 0 || cells.indexOf(cells[den]!, den + 1) !== -1) ||
      upperSetup.some((row) => row.length !== width) ||
      upperSetup.length * 2 > terrain.length) {
    ctx.addIssue({ code: "custom", path: ["terrain"], message: "Bố cục bàn Cờ Thú không hợp lệ" });
    return z.NEVER;
  }
  const ranks = new Set<number>();
  for (const [index, animal] of Array.from(upperSetup.join("")).entries()) {
    if (animal === ".") continue;
    const rank = Number(animal);
    const opposite = start.length - 1 - index;
    if (cells[index] !== "." || cells[opposite] !== "." || ranks.has(rank)) {
      ctx.addIssue({ code: "custom", path: ["upperSetup"], message: "Vị trí xuất phát Cờ Thú không hợp lệ" });
      return z.NEVER;
    }
    ranks.add(rank);
    start[index] = -rank;
    start[opposite] = rank;
  }
  if (ranks.size !== elephantRank || [...ranks].some((rank) => rank > elephantRank) ||
      !ranks.has(ratRank) || !jumpRanks.every((rank) => ranks.has(rank)) || ranks.has(trappedRank)) {
    ctx.addIssue({ code: "custom", path: ["upperSetup"], message: "Thứ bậc Cờ Thú không hợp lệ" });
    return z.NEVER;
  }

  return {
    terrain,
    upperSetup,
    start,
    repeatLimit,
    rules: {
      ...settings,
      width,
      height: terrain.length,
      cells,
      dens,
      winScore: Number.MAX_SAFE_INTEGER - Math.max(...botDepths),
    },
  };
});

type CothuOpts = z.output<typeof CothuOptsSchema>;
type BoardRules = CothuOpts["rules"];
const TRAPS = ["a", "b"] as const;
const STEPS = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const;

function opponent(side: Side): Side {
  return side === 0 ? 1 : 0;
}

function sideOf(piece: number): Side {
  return piece > 0 ? 0 : 1;
}

function effectiveRank(rules: BoardRules, piece: number, index: number): number {
  return rules.cells[index] === TRAPS[opponent(sideOf(piece))]
    ? rules.trappedRank
    : Math.abs(piece);
}

function canLand(rules: BoardRules, board: readonly number[], side: Side, from: number, to: number): boolean {
  if (to === rules.dens[side]) return false;
  const defender = board[to]!;
  if (defender === 0) return true;
  if (sideOf(defender) === side) return false;
  // Chuột ra/vào sông được đi vào ô trống, nhưng chỉ được ăn trên cùng loại địa hình.
  if ((rules.cells[from] === "~") !== (rules.cells[to] === "~")) return false;

  const attackRank = effectiveRank(rules, board[from]!, from);
  const defenseRank = effectiveRank(rules, defender, to);
  if (attackRank === rules.ratRank && defenseRank === rules.elephantRank) return true;
  if (attackRank === rules.elephantRank && defenseRank === rules.ratRank) return false;
  return attackRank >= defenseRank;
}

function* movesFrom(rules: BoardRules, board: readonly number[], side: Side, from: number): Generator<Move> {
  const piece = board[from];
  if (!piece || sideOf(piece) !== side) return;

  const originRow = Math.floor(from / rules.width);
  const originColumn = from % rules.width;
  const rank = Math.abs(piece);
  for (const [rowStep, columnStep] of STEPS) {
    let row = originRow + rowStep;
    let column = originColumn + columnStep;
    while (row >= 0 && row < rules.height && column >= 0 && column < rules.width) {
      const to = row * rules.width + column;
      if (rules.cells[to] !== "~" || rank === rules.ratRank) {
        if (canLand(rules, board, side, from, to)) yield { type: "move", from, to };
        break;
      }
      if (!rules.jumpRanks.includes(rank) || board[to] !== 0) break;
      row += rowStep;
      column += columnStep;
    }
  }
}

function* legalMoves(rules: BoardRules, board: readonly number[], side: Side): Generator<Move> {
  for (let from = 0; from < board.length; from += 1) {
    yield* movesFrom(rules, board, side, from);
  }
}

function afterMove(board: readonly number[], { from, to }: Move): number[] {
  const next = board.slice();
  next[to] = board[from]!;
  next[from] = 0;
  return next;
}

function parseMove(action: unknown, boardSize: number): Move | null {
  if (typeof action !== "object" || action === null ||
      !("type" in action) || action.type !== "move" ||
      !("from" in action) || !("to" in action) ||
      !isRank(action.from) || !isRank(action.to) ||
      action.from >= boardSize || action.to >= boardSize) return null;
  return { type: "move", from: action.from, to: action.to };
}

function positionKey(board: readonly number[], turn: Side): string {
  return `${turn}:${board.join(",")}`;
}

function win(side: Side): GameResult {
  return { winners: [side], draw: false };
}

function evaluate(rules: BoardRules, board: readonly number[], side: Side): number {
  let score = 0;
  for (const [index, piece] of board.entries()) {
    if (piece === 0) continue;
    const owner = sideOf(piece);
    const den = rules.dens[opponent(owner)];
    const distance = Math.abs(Math.floor(index / rules.width) - Math.floor(den / rules.width)) +
      Math.abs(index % rules.width - den % rules.width);
    const trapPenalty = rules.cells[index] === TRAPS[opponent(owner)] ? rules.botTrapPenalty : 0;
    const value = Math.abs(piece) * board.length - distance - trapPenalty;
    score += owner === side ? value : -value;
  }
  return score;
}

function prioritized(rules: BoardRules, moves: Move[], board: readonly number[], side: Side): Move[] {
  const den = rules.dens[opponent(side)];
  const priority = ({ to }: Move) => to === den ? Infinity : Math.abs(board[to]!);
  return moves.sort((left, right) => priority(right) - priority(left));
}

function search(rules: BoardRules, board: readonly number[], side: Side, depth: number, alpha: number, beta: number): number {
  const moves = legalMoves(rules, board, side);
  const first = moves.next();
  if (first.done) return -rules.winScore - depth;
  if (depth === 0) return evaluate(rules, board, side);

  let best = -Infinity;
  for (const move of prioritized(rules, [first.value, ...moves], board, side)) {
    if (move.to === rules.dens[opponent(side)]) return rules.winScore + depth;
    const score = -search(rules, afterMove(board, move), opponent(side), depth - 1, -beta, -alpha);
    best = Math.max(best, score);
    alpha = Math.max(alpha, best);
    if (alpha >= beta) break;
  }
  return best;
}

export const cothuGame: MinigameDefinition<CothuState, CothuView, CothuOpts> = {
  code: "cothu",
  parseOpts(raw) {
    return CothuOptsSchema.parse(raw);
  },
  create(seatCount, opts) {
    if (seatCount !== 2) {
      throw new Error("Cờ Thú cần đúng hai ghế");
    }
    const turn = 0;
    const board = opts.start.slice();
    return { opts, board, turn, seen: new Map([[positionKey(board, turn), 1]]), result: null };
  },
  apply(state, seat, action) {
    if (state.result || seat !== state.turn) return { ok: false, reason: "NOT_YOUR_TURN" };
    const { rules, repeatLimit } = state.opts;
    const move = parseMove(action, state.board.length);
    if (!move || !Array.from(movesFrom(rules, state.board, state.turn, move.from)).some(({ to }) => to === move.to)) {
      return { ok: false, reason: "INVALID_MOVE" };
    }

    const turn = opponent(state.turn);
    const board = afterMove(state.board, move);
    if (move.to === rules.dens[turn] || legalMoves(rules, board, turn).next().done) {
      return { ok: true, state: { ...state, board, turn, result: win(state.turn) } };
    }

    const key = positionKey(board, turn);
    const count = (state.seen.get(key) ?? 0) + 1;
    const seen = new Map(state.seen).set(key, count);
    const result = count >= repeatLimit ? { winners: [], draw: true } : null;
    return { ok: true, state: { ...state, board, turn, seen, result } };
  },
  view(state, seat) {
    const { rules, terrain } = state.opts;
    return {
      board: state.board,
      terrain,
      rules,
      turn: state.turn,
      moves: !state.result && seat === state.turn ? [...legalMoves(rules, state.board, state.turn)] : [],
    };
  },
  actors: (state) => state.result ? [] : [state.turn],
  result: (state) => state.result,
  bot(view, seat, level, rng) {
    if (seat !== view.turn || view.moves.length === 0) return null;
    const { rules } = view;
    const offset = Math.floor(rng() * view.moves.length);
    const moves = prioritized(rules, [...view.moves.slice(offset), ...view.moves.slice(0, offset)], view.board, view.turn);
    let best = -Infinity;
    let choice: Move | null = null;
    const depth = rules.botDepths[level - 1]! - 1;
    const other = opponent(view.turn);
    for (const move of moves) {
      if (move.to === rules.dens[other]) return move;
      const score = -search(rules, afterMove(view.board, move), other, depth, -Infinity, -best);
      if (score > best) {
        choice = move;
        best = score;
      }
    }
    return choice;
  },
  forfeit(state, seat: Seat) {
    if (state.result || (seat !== 0 && seat !== 1)) return state;
    return { ...state, result: win(opponent(seat)) };
  },
};
