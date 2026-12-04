import type { BotLevel, GameResult } from "@avoria/contracts";
import type { MinigameCode } from "@avoria/game-config";

export type { BotLevel, GameResult };
export type Seat = number;
export type Rng = () => number;

export type ApplyResult<TState> =
  { ok: true; state: TState } | { ok: false; reason: string };

export interface MinigameDefinition<
  TState = unknown,
  TView = unknown,
  TOpts = unknown,
> {
  code: MinigameCode;
  parseOpts(raw: unknown): TOpts;
  create(seatCount: number, opts: TOpts, rng: Rng): TState;
  // Plugin kiểm tra action và giữ nguyên state cũ để lượt bị từ chối không ảnh hưởng ván.
  apply(
    state: TState,
    seat: Seat,
    action: unknown,
    rng: Rng,
  ): ApplyResult<TState>;
  // Ghế null nhận view công khai để khán giả không thấy dữ liệu riêng của người chơi.
  view(state: TState, seat: Seat | null): TView;
  actors(state: TState): Seat[];
  /** Các hành động có cùng khóa dùng chung một hạn chót. */
  deadlineKey?(state: TState): number;
  result(state: TState): GameResult | null;
  bot(view: TView, seat: Seat, level: BotLevel, rng: Rng): unknown;
  // Bỏ cuộc kết thúc ván hai ghế, hoặc chỉ loại ghế đó ở ván nhiều người.
  forfeit(state: TState, seat: Seat): TState;
  timeoutAction?(view: TView, seat: Seat): unknown;
}
