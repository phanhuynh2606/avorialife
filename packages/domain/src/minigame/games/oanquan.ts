import { MINIGAME_CONFIG, MinigameSchema } from "@avoria/game-config";

import type { BotLevel, GameResult, MinigameDefinition, Rng } from "../types";

type Player = 0 | 1;
type Direction = -1 | 1;

interface Move {
  pit: number;
  direction: Direction;
}

interface Pit {
  owner: Player | null;
  seeds: number;
  quan: boolean;
}

interface OanquanOpts {
  non: boolean;
}

interface OanquanView {
  pits: Pit[];
  scores: [number, number];
  turn: Player;
  opts: OanquanOpts;
  result: GameResult | null;
}

const defaults = MINIGAME_CONFIG.games.oanquan.opts;
const optionsSchema = MinigameSchema.shape.games.shape.oanquan.shape.opts;
const players = [0, 1] as const;
const directions = [-1, 1] as const;

function rule(key: string) {
  const value = defaults[key];
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`Cấu hình Ô Ăn Quan không hợp lệ: ${key}`);
  }
  return value;
}

const pitsPerSide = rule("pitsPerSide");
const seedsPerPit = rule("seedsPerPit");
const quanValue = rule("quanValue");
const minQuanSeeds = rule("minQuanSeeds");

function opponent(seat: Player): Player {
  return seat === 0 ? 1 : 0;
}

function ownsSeeds(pits: Pit[], seat: Player) {
  return pits.some((pit) => pit.owner === seat && pit.seeds > 0);
}

function empty(pit: Pit) {
  return !pit.quan && pit.seeds === 0;
}

function resolveMove(view: OanquanView, move: Move): OanquanView {
  const pits = view.pits.map((pit) => ({ ...pit }));
  const scores: [number, number] = [...view.scores];
  const seat = view.turn;
  const other = opponent(seat);
  const step = (index: number) =>
    (index + move.direction + pits.length) % pits.length;
  let index = move.pit;

  for (;;) {
    const start = pits[index]!;
    const seeds = start.seeds;
    start.seeds = 0;
    for (let count = 0; count < seeds; count++) {
      index = step(index);
      pits[index]!.seeds++;
    }
    index = step(index);
    const next = pits[index]!;
    if (next.owner === null || empty(next)) break;
  }

  const quanPits = pits.filter((pit) => pit.owner === null);
  // Sau lần ăn đầu tiên, chỉ ăn tiếp qua một ô trống để lượt không chuyển lại sang rải.
  while (empty(pits[index]!)) {
    const target = step(index);
    const pit = pits[target]!;
    if (empty(pit) || (pit.quan && view.opts.non && pit.seeds < minQuanSeeds))
      break;
    scores[seat] += pit.seeds + (pit.quan ? quanValue : 0);
    pit.seeds = 0;
    pit.quan = false;
    if (quanPits.every(empty)) break;
    index = step(target);
  }

  if (quanPits.every(empty)) {
    for (const pit of pits) {
      if (pit.owner !== null) scores[pit.owner] += pit.seeds;
      pit.seeds = 0;
    }
    const draw = scores[0] === scores[1];
    return {
      ...view,
      pits,
      scores,
      result: { draw, winners: draw ? [] : [scores[0] > scores[1] ? 0 : 1] },
    };
  }

  if (!ownsSeeds(pits, other)) {
    for (const pit of pits) {
      if (pit.owner === other) pit.seeds = 1;
    }
    // Điểm âm ghi phần dân vay để khi gom dân cuối ván chỉ tính khoản nợ một lần.
    scores[other] -= pitsPerSide;
  }
  return { ...view, pits, scores, turn: other };
}

function moves(view: OanquanView, seat: Player): Move[] {
  return view.pits.flatMap((pit, index) =>
    pit.owner === seat && pit.seeds > 0
      ? directions.map((direction) => ({ pit: index, direction }))
      : [],
  );
}

function chooseMove(
  view: OanquanView,
  seat: number,
  level: BotLevel,
  rng: Rng,
) {
  if (view.result || seat !== view.turn) return null;
  const player = view.turn;
  const candidates = moves(view, player);
  if (level === 1)
    return candidates[Math.floor(rng() * candidates.length)] ?? null;

  let best: Move | null = null;
  let bestScore = -Infinity;
  let bestKeepsSeeds = false;
  for (const move of candidates) {
    const next = resolveMove(view, move);
    let score = next.scores[player] - view.scores[player];
    if (next.result && !next.result.draw) {
      score = next.result.winners.includes(player) ? Infinity : -Infinity;
    } else if (!next.result && level === 3) {
      const other = next.turn;
      const bestReply = Math.max(
        0,
        ...moves(next, other).map(
          (reply) =>
            resolveMove(next, reply).scores[other] - next.scores[other],
        ),
      );
      score -= bestReply;
    }
    const keepsSeeds = ownsSeeds(next.pits, player);
    if (
      !best ||
      score > bestScore ||
      (score === bestScore && keepsSeeds && !bestKeepsSeeds)
    ) {
      best = move;
      bestScore = score;
      bestKeepsSeeds = keepsSeeds;
    }
  }
  return best;
}

export const oanquanGame: MinigameDefinition<
  OanquanView,
  OanquanView,
  OanquanOpts
> = {
  code: "oanquan",
  parseOpts(raw) {
    const { non = defaults.non } = optionsSchema.parse(
      raw === undefined ? {} : raw,
    );
    if (typeof non !== "boolean")
      throw new Error("Tùy chọn quan non phải là boolean");
    return { non };
  },
  create(seatCount, opts, rng) {
    if (seatCount !== players.length)
      throw new Error("Ô Ăn Quan cần đúng hai ghế");
    return {
      pits: players.flatMap((owner) => [
        ...Array.from({ length: pitsPerSide }, () => ({
          owner,
          seeds: seedsPerPit,
          quan: false,
        })),
        { owner: null, seeds: 0, quan: true },
      ]),
      scores: [0, 0],
      turn: rng() < 1 / seatCount ? 0 : 1,
      opts,
      result: null,
    };
  },
  apply(view, seat, action) {
    if (view.result || seat !== view.turn)
      return { ok: false, reason: "Chưa đến lượt của bạn" };
    if (
      typeof action !== "object" ||
      action === null ||
      !("pit" in action) ||
      !("direction" in action) ||
      typeof action.pit !== "number" ||
      !Number.isInteger(action.pit) ||
      (action.direction !== -1 && action.direction !== 1)
    ) {
      return { ok: false, reason: "Nước rải không hợp lệ" };
    }
    const pit = view.pits[action.pit];
    if (!pit || pit.owner !== seat || pit.seeds === 0) {
      return { ok: false, reason: "Hãy chọn ô dân có quân bên bạn" };
    }
    return {
      ok: true,
      state: resolveMove(view, {
        pit: action.pit,
        direction: action.direction,
      }),
    };
  },
  view: (state) => state,
  actors: (state) => (state.result ? [] : [state.turn]),
  result: (state) => state.result,
  bot: chooseMove,
  forfeit(state, seat) {
    if (state.result || (seat !== 0 && seat !== 1)) return state;
    return { ...state, result: { draw: false, winners: [opponent(seat)] } };
  },
};
