import type { ComponentType } from "react";
import type { MinigameCode, SeatView } from "@avoria/contracts";

// Hợp đồng chung giữa panel bàn chơi và renderer từng game; renderer chỉ vẽ view server gửi
export interface BoardProps<V = unknown> {
  view: V;
  /** Mã bàn: ổn định khi tải lại trang và giống nhau với mọi người cùng bàn. */
  tableId: string;
  /** Được hiện gợi ý nước đi / xác suất (bàn dưới 2 người thật, xem hintsAllowed). */
  hints: boolean;
  mySeat: number | null;
  seats: SeatView[];
  canAct: boolean;
  act(action: unknown): void;
  deadline: number | null;
}

export type BoardRegistry = Partial<Record<MinigameCode, ComponentType<BoardProps<any>>>>;
