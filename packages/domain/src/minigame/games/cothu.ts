import { MINIGAME_CONFIG } from "@avoria/game-config";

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
}

interface CothuState {
  board: readonly number[];
  turn: Side;
  seen: ReadonlyMap<string, number>;
  result: GameResult | null;
}

function isRows(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 && value.every(
    (row: unknown) => typeof row === "string" && row.length > 0,
  );
}

function isRank(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function readRules() {
  const rules = MINIGAME_CONFIG.games.cothu.opts;
  const { terrain, upperSetup, ratRank, elephantRank, jumpRanks, trappedRank, repeatLimit, botDepths, botTrapPenalty } = rules;
  if (!isRows(terrain) || !isRows(upperSetup) ||
      !isRank(ratRank) || !isRank(elephantRank) || !isRank(trappedRank) ||
      !isRank(repeatLimit) || repeatLimit < 2 || !isRank(botTrapPenalty) ||
      !Array.isArray(jumpRanks) || !jumpRanks.every(isRank) ||
      !Array.isArray(botDepths) || botDepths.length !== 3 ||
      !botDepths.every((depth: unknown): depth is number => isRank(depth) && depth > 0)) {
    throw new Error("Cấu hình luật Cờ Thú không hợp lệ");
  }

  const width = terrain[0]!.length;
  const cells = terrain.join("");
  const dens = [cells.indexOf("A"), cells.indexOf("B")] as const;
  const start = Array.from(cells, () => 0);
  if (terrain.some((row) => row.length !== width || /[^.~aAbB]/.test(row)) ||
      dens.some((den) => den < 0 || cells.indexOf(cells[den]!, den + 1) !== -1) ||
      upperSetup.some((row) => row.length !== width || /[^.1-9]/.test(row)) ||
      upperSetup.length * 2 > terrain.length) {
    throw new Error("Cấu hình bàn Cờ Thú không hợp lệ");
  }
  const ranks = new Set<number>();
  Array.from(upperSetup.join("")).forEach((animal, index) => {
    if (animal === ".") return;
    const rank = Number(animal);
    const opposite = start.length - 1 - index;
    if (cells[index] !== "." || cells[opposite] !== "." || ranks.has(rank)) {
      throw new Error("Vị trí xuất phát Cờ Thú không hợp lệ");
    }
    ranks.add(rank);
    start[index] = -rank;
    start[opposite] = rank;
  });
  if (ranks.size !== elephantRank || [...ranks].some((rank) => rank > elephantRank) ||
      !ranks.has(ratRank) || !jumpRanks.every((rank) => ranks.has(rank)) || ranks.has(trappedRank)) {
    throw new Error("Cấu hình thứ bậc Cờ Thú không hợp lệ");
  }

  return { terrain, cells, dens, width, start, ratRank, elephantRank, jumpRanks, trappedRank, repeatLimit, botDepths, botTrapPenalty };
}

const rules = readRules();
const TRAPS = ["a", "b"] as const;
const STEPS = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const;

function opponent(side: Side): Side {
  return side === 0 ? 1 : 0;
}

function sideOf(piece: number): Side {
  return piece > 0 ? 0 : 1;
}

function effectiveRank(piece: number, index: number): number {
  return rules.cells[index] === TRAPS[opponent(sideOf(piece))]
    ? rules.trappedRank
    : Math.abs(piece);
}

function canLand(board: readonly number[], side: Side, from: number, to: number): boolean {
  if (to === rules.dens[side]) return false;
  const defender = board[to]!;
  if (defender === 0) return true;
  if (sideOf(defender) === side) return false;
  // Chuột ra/vào sông được đi vào ô trống, nhưng chỉ được ăn trên cùng loại địa hình.
  if ((rules.cells[from] === "~") !== (rules.cells[to] === "~")) return false;

  const attackRank = effectiveRank(board[from]!, from);
  const defenseRank = effectiveRank(defender, to);
  if (attackRank === rules.ratRank && defenseRank === rules.elephantRank) return true;
  if (attackRank === rules.elephantRank && defenseRank === rules.ratRank) return false;
  return attackRank >= defenseRank;
}

function* movesFrom(board: readonly number[], side: Side, from: number): Generator<Move> {
  const piece = board[from];
  if (!piece || sideOf(piece) !== side) return;

  const originRow = Math.floor(from / rules.width);
  const originColumn = from % rules.width;
  const rank = Math.abs(piece);
  for (const [rowStep, columnStep] of STEPS) {
    let row = originRow + rowStep;
    let column = originColumn + columnStep;
    while (row >= 0 && row < rules.terrain.length && column >= 0 && column < rules.width) {
      const to = row * rules.width + column;
      if (rules.cells[to] !== "~" || rank === rules.ratRank) {
        if (canLand(board, side, from, to)) yield { type: "move", from, to };
        break;
      }
      if (!rules.jumpRanks.includes(rank) || board[to] !== 0) break;
      row += rowStep;
      column += columnStep;
    }
  }
}

function* legalMoves(board: readonly number[], side: Side): Generator<Move> {
  for (let from = 0; from < board.length; from += 1) {
    yield* movesFrom(board, side, from);
  }
}

function afterMove(board: readonly number[], { from, to }: Move): number[] {
  const next = board.slice();
  next[to] = board[from]!;
  next[from] = 0;
  return next;
}

function parseMove(action: unknown): Move | null {
  if (typeof action !== "object" || action === null ||
      !("type" in action) || action.type !== "move" ||
      !("from" in action) || !("to" in action) ||
      !isRank(action.from) || !isRank(action.to) ||
      action.from >= rules.cells.length || action.to >= rules.cells.length) return null;
  return { type: "move", from: action.from, to: action.to };
}

function positionKey(board: readonly number[], turn: Side): string {
  return `${turn}:${board.join(",")}`;
}

function win(side: Side): GameResult {
  return { winners: [side], draw: false };
}

function evaluate(board: readonly number[], side: Side): number {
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

function prioritized(moves: Move[], board: readonly number[], side: Side): Move[] {
  const den = rules.dens[opponent(side)];
  const priority = ({ to }: Move) => to === den ? Infinity : Math.abs(board[to]!);
  return moves.sort((left, right) => priority(right) - priority(left));
}

const WIN_SCORE = Number.MAX_SAFE_INTEGER - Math.max(...rules.botDepths);

function search(board: readonly number[], side: Side, depth: number, alpha: number, beta: number): number {
  const moves = legalMoves(board, side);
  const first = moves.next();
  if (first.done) return -WIN_SCORE - depth;
  if (depth === 0) return evaluate(board, side);

  let best = -Infinity;
  for (const move of prioritized([first.value, ...moves], board, side)) {
    if (move.to === rules.dens[opponent(side)]) return WIN_SCORE + depth;
    const score = -search(afterMove(board, move), opponent(side), depth - 1, -beta, -alpha);
    best = Math.max(best, score);
    alpha = Math.max(alpha, best);
    if (alpha >= beta) break;
  }
  return best;
}

export const cothuGame: MinigameDefinition<CothuState, CothuView, undefined> = {
  code: "cothu",
  parseOpts(raw) {
    if (raw !== undefined && (raw === null || typeof raw !== "object" || Array.isArray(raw))) {
      throw new Error("Tùy chọn bàn Cờ Thú không hợp lệ");
    }
    // Bàn dùng luật cố định từ game-config để khách không thể gửi bậc hoặc bố cục khác.
    return undefined;
  },
  create(seatCount) {
    if (seatCount !== MINIGAME_CONFIG.games.cothu.players[0]) {
      throw new Error("Cờ Thú cần đúng hai ghế");
    }
    const turn = 0;
    const board = rules.start.slice();
    return { board, turn, seen: new Map([[positionKey(board, turn), 1]]), result: null };
  },
  apply(state, seat, action) {
    if (state.result || seat !== state.turn) return { ok: false, reason: "NOT_YOUR_TURN" };
    const move = parseMove(action);
    if (!move || !Array.from(movesFrom(state.board, state.turn, move.from)).some(({ to }) => to === move.to)) {
      return { ok: false, reason: "INVALID_MOVE" };
    }

    const turn = opponent(state.turn);
    const board = afterMove(state.board, move);
    if (move.to === rules.dens[turn] || legalMoves(board, turn).next().done) {
      return { ok: true, state: { ...state, board, turn, result: win(state.turn) } };
    }

    const key = positionKey(board, turn);
    const count = (state.seen.get(key) ?? 0) + 1;
    const seen = new Map(state.seen).set(key, count);
    const result = count >= rules.repeatLimit ? { winners: [], draw: true } : null;
    return { ok: true, state: { board, turn, seen, result } };
  },
  view(state, seat) {
    return {
      board: state.board,
      terrain: rules.terrain,
      turn: state.turn,
      moves: !state.result && seat === state.turn ? [...legalMoves(state.board, state.turn)] : [],
    };
  },
  actors: (state) => state.result ? [] : [state.turn],
  result: (state) => state.result,
  bot(view, seat, level, rng) {
    if (seat !== view.turn || view.moves.length === 0) return null;
    const offset = Math.floor(rng() * view.moves.length);
    const moves = prioritized([...view.moves.slice(offset), ...view.moves.slice(0, offset)], view.board, view.turn);
    let best = -Infinity;
    let choice: Move | null = null;
    const depth = rules.botDepths[level - 1]! - 1;
    const other = opponent(view.turn);
    for (const move of moves) {
      if (move.to === rules.dens[other]) return move;
      const score = -search(afterMove(view.board, move), other, depth, -Infinity, -best);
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
