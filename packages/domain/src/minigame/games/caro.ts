import { z } from "zod";
import type { GameResult, MinigameDefinition } from "../types";

const positiveInt = z.number().int().safe().positive();
const CaroOptsSchema = z
  .object({
    size: positiveInt,
    minSize: positiveInt,
    maxSize: positiveInt,
    block: z.boolean(),
    winLength: positiveInt,
    botRadius: positiveInt,
    botTopMoves: positiveInt,
    botWeights: z.array(z.number().int().safe().nonnegative()),
  })
  .refine(({ minSize, size, maxSize }) => minSize <= size && size <= maxSize, {
    path: ["size"],
    message: "Kích thước bàn Caro nằm ngoài giới hạn",
  })
  .refine(({ winLength, size }) => winLength <= size, {
    path: ["winLength"],
    message: "Chuỗi thắng Caro phải vừa trong bàn",
  })
  .refine(({ winLength, botWeights }) => botWeights.length === winLength + 1, {
    path: ["botWeights"],
    message: "Bảng điểm bot phải đủ trọng số từ 0 đến độ dài chuỗi thắng",
  });

type CaroOpts = z.infer<typeof CaroOptsSchema>;

type PlayerSeat = 0 | 1;
type Cell = PlayerSeat | null;

interface CaroView extends Omit<
  CaroOpts,
  "minSize" | "maxSize" | "botWeights"
> {
  botWeights: readonly number[];
  board: readonly Cell[];
  lastMove: number | null;
}

interface CaroState extends CaroView {
  turn: PlayerSeat;
  outcome: GameResult | null;
}

const DIRECTIONS = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
] as const;

function isInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

function otherSeat(seat: PlayerSeat): PlayerSeat {
  return seat === 0 ? 1 : 0;
}

function inside(size: number, row: number, col: number): boolean {
  return row >= 0 && row < size && col >= 0 && col < size;
}

function moveAt(size: number, index: number) {
  return { type: "place", row: Math.floor(index / size), col: index % size };
}

function lineLengths(
  view: CaroView,
  index: number,
  seat: PlayerSeat,
): number[] {
  const { size, board, block } = view;
  const { row, col } = moveAt(size, index);
  return DIRECTIONS.map(([dr, dc]) => {
    let length = 1;
    let open = false;
    for (const sign of [-1, 1]) {
      let r = row + sign * dr;
      let c = col + sign * dc;
      while (inside(size, r, c) && board[r * size + c] === seat) {
        length++;
        r += sign * dr;
        c += sign * dc;
      }
      open ||= inside(size, r, c) && board[r * size + c] === null;
    }
    // Một chuỗi phải có ít nhất một đầu trống nếu bật luật chặn hai đầu.
    return block && !open ? 0 : length;
  });
}

function candidates({ board, size, botRadius }: CaroView): number[] {
  const nearby = new Set<number>();
  board.forEach((cell, index) => {
    if (cell === null) return;
    const { row, col } = moveAt(size, index);
    for (
      let r = Math.max(0, row - botRadius);
      r <= Math.min(size - 1, row + botRadius);
      r++
    ) {
      for (
        let c = Math.max(0, col - botRadius);
        c <= Math.min(size - 1, col + botRadius);
        c++
      ) {
        const candidate = r * size + c;
        if (board[candidate] === null) nearby.add(candidate);
      }
    }
  });
  if (nearby.size > 0) return [...nearby];

  const middle = Math.floor(size / 2);
  const center = middle * size + middle;
  return board[center] === null ? [center] : [];
}

function score(view: CaroView, index: number, seat: PlayerSeat) {
  const attack = lineLengths(view, index, seat);
  const defense = lineLengths(view, index, otherSeat(seat));
  const value = [...attack, ...defense].reduce(
    (sum, length) => sum + (view.botWeights[length] ?? 0),
    0,
  );
  return { win: attack.includes(view.winLength), value };
}

function bestReply(view: CaroView, index: number, seat: PlayerSeat): number {
  const board = [...view.board];
  board[index] = seat;
  const after = { ...view, board };
  let best = 0;
  for (const reply of candidates(after)) {
    best = Math.max(best, score(after, reply, otherSeat(seat)).value);
  }
  return best;
}

export const caroGame: MinigameDefinition<CaroState, CaroView, CaroOpts> = {
  code: "caro",
  parseOpts(raw) {
    return CaroOptsSchema.parse(raw);
  },
  create(
    seatCount,
    { size, block, winLength, botRadius, botTopMoves, botWeights },
  ) {
    if (seatCount !== 2) {
      throw new Error("Số ghế không hợp lệ cho bàn Caro");
    }
    return {
      size,
      block,
      winLength,
      botRadius,
      botTopMoves,
      botWeights,
      board: Array.from({ length: size ** 2 }, () => null),
      turn: 0,
      lastMove: null,
      outcome: null,
    };
  },
  apply(state, seat, action) {
    if (state.outcome) return { ok: false, reason: "Ván Caro đã kết thúc" };
    if (seat !== state.turn)
      return { ok: false, reason: "Chưa tới lượt của bạn" };
    if (
      typeof action !== "object" ||
      action === null ||
      !("type" in action) ||
      action.type !== "place" ||
      !("row" in action) ||
      !isInteger(action.row) ||
      !("col" in action) ||
      !isInteger(action.col) ||
      !inside(state.size, action.row, action.col)
    ) {
      return { ok: false, reason: "Nước đi Caro không hợp lệ" };
    }
    const index = action.row * state.size + action.col;
    if (state.board[index] !== null)
      return { ok: false, reason: "Ô đã có quân" };

    const board = [...state.board];
    board[index] = seat;
    const next = { ...state, board, lastMove: index, turn: otherSeat(seat) };
    if (lineLengths(next, index, seat).includes(next.winLength)) {
      next.outcome = { winners: [seat], draw: false };
    } else if (!board.includes(null)) {
      next.outcome = { winners: [], draw: true };
    }
    return { ok: true, state: next };
  },
  view({
    size,
    block,
    winLength,
    botRadius,
    botTopMoves,
    botWeights,
    board,
    lastMove,
  }) {
    return {
      size,
      block,
      winLength,
      botRadius,
      botTopMoves,
      botWeights,
      board,
      lastMove,
    };
  },
  actors: (state) => (state.outcome ? [] : [state.turn]),
  result: (state) => state.outcome,
  bot(view, seat, level, rng) {
    if (seat !== 0 && seat !== 1) return null;
    const ranked = candidates(view).map((index) => {
      const { win, value } = score(view, index, seat);
      // Nước kết thúc ván không có lượt đáp để trừ điểm.
      const reply = level === 3 && !win ? bestReply(view, index, seat) : 0;
      return { index, win, value: value - reply };
    });
    ranked.sort((a, b) => Number(b.win) - Number(a.win) || b.value - a.value);
    const pool = level === 1 ? Math.min(view.botTopMoves, ranked.length) : 1;
    const move = ranked[level === 1 ? Math.floor(rng() * pool) : 0];
    return move === undefined ? null : moveAt(view.size, move.index);
  },
  forfeit(state, seat) {
    if (state.outcome || (seat !== 0 && seat !== 1)) return state;
    return { ...state, outcome: { winners: [otherSeat(seat)], draw: false } };
  },
};
