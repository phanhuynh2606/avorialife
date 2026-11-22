import type { ComponentType } from "react";
import type { MinigameCode, SeatView } from "@avoria/contracts";

// Hợp đồng chung giữa panel bàn chơi và renderer từng game; renderer chỉ vẽ view server gửi
export interface BoardProps<V = unknown> {
  view: V;
  mySeat: number | null;
  seats: SeatView[];
  canAct: boolean;
  act(action: unknown): void;
  deadline: number | null;
}

export type BoardRegistry = Partial<Record<MinigameCode, ComponentType<BoardProps<any>>>>;
