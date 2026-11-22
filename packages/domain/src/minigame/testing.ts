import type { GameResult, MinigameDefinition, Rng } from "./types";

export function seededRng(seed: number): Rng {
  let state = seed >>> 0;
  // Mulberry32 cho phép tái hiện chính xác ván lỗi trong test.
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 0x100000000;
  };
}

export function playToEnd<TState, TView, TOpts>(
  def: MinigameDefinition<TState, TView, TOpts>,
  seats: number,
  opts: unknown,
  rng: Rng,
  maxSteps = 10_000,
): { state: TState; result: GameResult; steps: number } {
  let state = def.create(seats, def.parseOpts(opts), rng);
  for (let steps = 0; steps <= maxSteps; steps++) {
    const result = def.result(state);
    if (result) return { state, result, steps };
    if (steps === maxSteps) break;

    const [seat] = def.actors(state);
    if (seat === undefined) {
      throw new Error(`${def.code}: chưa kết thúc nhưng không có ghế đến lượt`);
    }
    const action = def.bot(def.view(state, seat), seat, 2, rng);
    const next = def.apply(state, seat, action, rng);
    if (!next.ok) {
      throw new Error(`${def.code}: hành động bot bị từ chối: ${next.reason}`);
    }
    state = next.state;
  }
  throw new Error(`${def.code}: chưa kết thúc trong giới hạn ${maxSteps} bước`);
}
