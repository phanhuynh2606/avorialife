import { ActIntentSchema, CreateIntentSchema } from "@avoria/contracts";
import { MINIGAME_CONFIG } from "@avoria/game-config";
import type { BotLevel, MinigameDefinition, Rng } from "../types";

type PlayerSeat = 0 | 1;
type Direction = "horizontal" | "vertical";
type Cell = "unknown" | "ship" | "miss" | "hit" | "sunk";
type Ship = number[];
type Action =
  | { type: "place"; row: number; col: number; direction: Direction }
  | { type: "shoot"; row: number; col: number }
  | { type: "reset" | "randomize" | "lock" | "autoPlace" };

interface Opts {
  size: number;
  fleet: number[];
  again: boolean;
  touch: boolean;
}

interface Player {
  fleet: Ship[];
  locked: boolean;
  received: number[];
}

interface State {
  opts: Opts;
  players: [Player, Player];
  turn: PlayerSeat;
  winner: PlayerSeat | null;
}

interface BoardView {
  cells: Cell[];
  sunk: number[];
}

interface View {
  size: number;
  fleet: number[];
  phase: "place" | "battle" | "ended";
  turn: PlayerSeat | null;
  playersReady: number;
  boards: [BoardView, BoardView];
  own: { board: BoardView; placed: number; locked: boolean } | null;
  opponent: BoardView | null;
}

const { opts: defaultOpts } = MINIGAME_CONFIG.games.bantau;
const optsSchema = CreateIntentSchema.shape.opts.unwrap();
const isInteger = (value: unknown): value is number =>
  Number.isSafeInteger(value);
const actionSchema = ActIntentSchema.innerType().shape.action.refine(
  (action): action is Action => {
    if (typeof action !== "object" || action === null || !("type" in action))
      return false;
    if (action.type === "place" || action.type === "shoot") {
      const hasPosition =
        "row" in action &&
        isInteger(action.row) &&
        "col" in action &&
        isInteger(action.col);
      return (
        hasPosition &&
        (action.type === "shoot" ||
          ("direction" in action &&
            (action.direction === "horizontal" ||
              action.direction === "vertical")))
      );
    }
    switch (action.type) {
      case "reset":
      case "randomize":
      case "lock":
      case "autoPlace":
        return true;
      default:
        return false;
    }
  },
);

function parseOpts(raw: unknown): Opts {
  const { size, fleet } = defaultOpts;
  if (
    !isInteger(size) ||
    size <= 0 ||
    !Array.isArray(fleet) ||
    !fleet.length ||
    !fleet.every((length) => isInteger(length) && length > 0 && length <= size)
  ) {
    throw new Error("Cấu hình lưới hoặc đội tàu không hợp lệ");
  }
  const opts = {
    ...defaultOpts,
    ...optsSchema.parse(raw === undefined ? {} : raw),
  };
  const configuredFleet = opts.fleet;
  // Phòng chỉ được đổi biến thể luật, vì kích cỡ lưới và đội tàu là cấu hình chung.
  if (
    opts.size !== size ||
    !Array.isArray(configuredFleet) ||
    configuredFleet.length !== fleet.length ||
    !fleet.every((length, index) => configuredFleet[index] === length) ||
    typeof opts.again !== "boolean" ||
    typeof opts.touch !== "boolean"
  ) {
    throw new Error("Tuỳ chọn Bắn Tàu không hợp lệ");
  }
  return { size, fleet: [...fleet], again: opts.again, touch: opts.touch };
}

function isSeat(seat: number): seat is PlayerSeat {
  return seat === 0 || seat === 1;
}

function opponent(seat: PlayerSeat): PlayerSeat {
  return seat === 0 ? 1 : 0;
}

function inBounds(size: number, row: number, col: number): boolean {
  return row >= 0 && row < size && col >= 0 && col < size;
}

function shipCells(
  size: number,
  length: number,
  row: number,
  col: number,
  direction: Direction,
): Ship {
  const horizontal = direction === "horizontal";
  if (
    !inBounds(size, row, col) ||
    !inBounds(
      size,
      row + (horizontal ? 0 : length - 1),
      col + (horizontal ? length - 1 : 0),
    )
  ) {
    return [];
  }
  return Array.from(
    { length },
    (_, offset) => row * size + col + offset * (horizontal ? 1 : size),
  );
}

function fits(opts: Opts, ship: Ship, occupied: Ship): boolean {
  return (
    ship.length > 0 &&
    ship.every((cell) =>
      occupied.every((other) => {
        if (opts.touch) return cell !== other;
        const rowDistance = Math.abs(
          Math.floor(cell / opts.size) - Math.floor(other / opts.size),
        );
        const colDistance = Math.abs((cell % opts.size) - (other % opts.size));
        return rowDistance + colDistance > 1;
      }),
    )
  );
}

function randomFleet(opts: Opts, rng: Rng): Ship[] | undefined {
  const { size, fleet } = opts;
  const candidates = fleet.map((length) =>
    Array.from({ length: size * size }, (_, cell) => {
      const row = Math.floor(cell / size);
      const col = cell % size;
      return [
        shipCells(size, length, row, col, "horizontal"),
        shipCells(size, length, row, col, "vertical"),
      ];
    })
      .flat()
      .filter((ship) => ship.length),
  );

  // Quay lui nếu vị trí đã chọn không còn đủ chỗ cho các tàu sau.
  function search(placed: Ship[]): Ship[] | undefined {
    const choices = candidates[placed.length];
    if (!choices) return placed;
    const start = Math.floor(rng() * choices.length);
    const occupied = placed.flat();
    for (let i = 0; i < choices.length; i++) {
      const ship = choices[(start + i) % choices.length];
      if (!ship || !fits(opts, ship, occupied)) continue;
      const complete = search([...placed, ship]);
      if (complete) return complete;
    }
    return undefined;
  }

  return search([]);
}

function actors(state: State): PlayerSeat[] {
  if (state.winner !== null) return [];
  const waiting = ([0, 1] as const).filter(
    (seat) => !state.players[seat].locked,
  );
  return waiting.length ? waiting : [state.turn];
}

function boardView(player: Player, size: number, reveal: boolean): BoardView {
  const received = new Set(player.received);
  const occupied = new Set(player.fleet.flat());
  const sunk = player.fleet.filter((ship) =>
    ship.every((cell) => received.has(cell)),
  );
  const sunkCells = new Set(sunk.flat());
  const cells = Array.from({ length: size * size }, (_, cell): Cell => {
    if (sunkCells.has(cell)) return "sunk";
    if (received.has(cell)) return occupied.has(cell) ? "hit" : "miss";
    return reveal && occupied.has(cell) ? "ship" : "unknown";
  });
  return { cells, sunk: sunk.map((ship) => ship.length) };
}

function chooseShot(view: View, level: BotLevel, rng: Rng): Action | undefined {
  const board = view.opponent;
  if (!board) return undefined;
  const { cells, sunk } = board;
  const { size } = view;
  const open = cells.flatMap((cell, index) =>
    cell === "unknown" ? [index] : [],
  );
  const lengths = [...view.fleet];
  for (const length of sunk) {
    const index = lengths.indexOf(length);
    if (index >= 0) lengths.splice(index, 1);
  }
  const stride = Math.min(...lengths);

  function run(
    cell: number,
    dr: number,
    dc: number,
    status: Cell,
    limit = size,
  ): number {
    let row = Math.floor(cell / size) + dr;
    let col = (cell % size) + dc;
    let count = 0;
    while (
      count < limit &&
      inBounds(size, row, col) &&
      cells[row * size + col] === status
    ) {
      count++;
      row += dr;
      col += dc;
    }
    return count;
  }

  let bestTarget = 0;
  let bestHunt = 0;
  const choices: number[] = [];
  for (const cell of open) {
    const target = Math.max(
      run(cell, 0, -1, "hit") + run(cell, 0, 1, "hit"),
      run(cell, -1, 0, "hit") + run(cell, 1, 0, "hit"),
    );
    const parity = (Math.floor(cell / size) + (cell % size)) % stride === 0;
    let hunt = Number(target === 0 && parity);
    if (hunt && level > 1) {
      const limit = stride - 1;
      const horizontal =
        run(cell, 0, -1, "unknown", limit) + run(cell, 0, 1, "unknown", limit);
      const vertical =
        run(cell, -1, 0, "unknown", limit) + run(cell, 1, 0, "unknown", limit);
      const fitsHere =
        Math.max(0, horizontal - limit + 1) + Math.max(0, vertical - limit + 1);
      hunt += level === 3 ? fitsHere : Number(fitsHere > 0);
    }
    // Ưu tiên kéo dài dãy trúng cùng trục trước khi săn theo ô cờ.
    if (target > bestTarget || (target === bestTarget && hunt > bestHunt)) {
      bestTarget = target;
      bestHunt = hunt;
      choices.length = 0;
    }
    if (target === bestTarget && hunt === bestHunt) choices.push(cell);
  }
  const cell = choices[Math.floor(rng() * choices.length)];
  return cell === undefined
    ? undefined
    : { type: "shoot", row: Math.floor(cell / size), col: cell % size };
}

export const bantauGame: MinigameDefinition<State, View, Opts> = {
  code: "bantau",
  parseOpts,
  create(seatCount, opts, rng) {
    if (seatCount !== MINIGAME_CONFIG.games.bantau.players[0])
      throw new Error("Bắn Tàu cần hai ghế");
    return {
      opts,
      players: [
        { fleet: [], locked: false, received: [] },
        { fleet: [], locked: false, received: [] },
      ],
      turn: rng() * seatCount < 1 ? 0 : 1,
      winner: null,
    };
  },
  apply(state, seat, raw, rng) {
    if (!isSeat(seat) || !actors(state).includes(seat))
      return { ok: false, reason: "Ghế chưa được hành động" };
    const parsed = actionSchema.safeParse(raw);
    if (!parsed.success)
      return { ok: false, reason: "Hành động Bắn Tàu không hợp lệ" };
    const action = parsed.data;
    const { opts } = state;
    const players: State["players"] = [...state.players];
    const player = players[seat];
    if (!player.locked) {
      switch (action.type) {
        case "place": {
          const length = opts.fleet[player.fleet.length];
          if (length === undefined)
            return { ok: false, reason: "Đã xếp đủ tàu" };
          const ship = shipCells(
            opts.size,
            length,
            action.row,
            action.col,
            action.direction,
          );
          if (!fits(opts, ship, player.fleet.flat()))
            return { ok: false, reason: "Tàu vượt biên, bị đè hoặc chạm cạnh" };
          players[seat] = { ...player, fleet: [...player.fleet, ship] };
          break;
        }
        case "reset":
          players[seat] = { ...player, fleet: [] };
          break;
        case "randomize":
        case "autoPlace": {
          const fleet = randomFleet(opts, rng);
          if (!fleet) return { ok: false, reason: "Không xếp được đội tàu" };
          players[seat] = {
            ...player,
            fleet,
            locked: action.type === "autoPlace",
          };
          break;
        }
        case "lock":
          if (player.fleet.length !== opts.fleet.length)
            return { ok: false, reason: "Chưa xếp đủ tàu" };
          players[seat] = { ...player, locked: true };
          break;
        default:
          return { ok: false, reason: "Chưa đến giai đoạn bắn" };
      }
      return { ok: true, state: { ...state, players } };
    }

    if (
      action.type !== "shoot" ||
      !inBounds(opts.size, action.row, action.col)
    ) {
      return { ok: false, reason: "Chọn một ô hợp lệ để bắn" };
    }
    const cell = action.row * opts.size + action.col;
    const targetSeat = opponent(seat);
    const target = players[targetSeat];
    if (target.received.includes(cell))
      return { ok: false, reason: "Ô này đã bị bắn" };
    const received = [...target.received, cell];
    players[targetSeat] = { ...target, received };
    const hit = target.fleet.some((ship) => ship.includes(cell));
    const winner =
      hit &&
      target.fleet.every((ship) =>
        ship.every((part) => received.includes(part)),
      )
        ? seat
        : null;
    return {
      ok: true,
      state: {
        ...state,
        players,
        winner,
        turn: hit && opts.again ? seat : targetSeat,
      },
    };
  },
  view(state, seat) {
    const { size, fleet } = state.opts;
    const [first, second] = state.players;
    const playersReady = Number(first.locked) + Number(second.locked);
    // Chỉ bàn của chính ghế được vẽ tàu chưa trúng, kể cả sau khi ván kết thúc.
    const boards: View["boards"] = [
      boardView(first, size, false),
      boardView(second, size, false),
    ];
    const player = seat !== null && isSeat(seat) ? state.players[seat] : null;
    const phase =
      state.winner !== null
        ? "ended"
        : first.locked && second.locked
          ? "battle"
          : "place";
    return {
      size,
      fleet: [...fleet],
      phase,
      turn: phase === "battle" ? state.turn : null,
      playersReady,
      boards,
      own: player
        ? {
            board: boardView(player, size, true),
            placed: player.fleet.length,
            locked: player.locked,
          }
        : null,
      opponent: seat !== null && isSeat(seat) ? boards[opponent(seat)] : null,
    };
  },
  actors,
  result: ({ winner }) =>
    winner === null ? null : { winners: [winner], draw: false },
  bot(view, _seat, level, rng) {
    return view.phase === "place"
      ? { type: "autoPlace" }
      : chooseShot(view, level, rng);
  },
  forfeit(state, seat) {
    return state.winner === null && isSeat(seat)
      ? { ...state, winner: opponent(seat) }
      : state;
  },
  timeoutAction: (view) =>
    view.phase === "place" ? { type: "autoPlace" } : undefined,
};
