// Ai đang ngồi ghế nào trong Cung Giải Trí (lấy từ sảnh minigame), dùng chung cho người chơi và người khác trong phòng.
import { useSyncExternalStore } from "react";
import type { GameTable } from "@avoria/game-config";
import type { TableSummary } from "@avoria/contracts";

export interface SeatPose {
  x: number;
  z: number;
  /** Quay mặt vào tâm bàn. */
  yaw: number;
}

export const TABLE_SEATS = { board: 2, round: 4, big: 6 } as const;
export const TOP = { board: 1.3, round: 2.2, big: 4.2 } as const;

/** Ghế thứ i quanh bàn: góc a và bán kính r tính từ tâm bàn (ghế quay mặt vào tâm). */
export function chairAt(t: GameTable, i: number) {
  const n = TABLE_SEATS[t.kind];
  const a = (i / n) * Math.PI * 2 + (t.kind === "board" ? Math.PI / 2 : 0);
  const r = t.kind === "round" ? TOP.round / 2 + 0.55 : TOP[t.kind] / 2 + 0.5;
  return { a, r };
}

let seats = new Map<string, SeatPose>();
const subs = new Set<() => void>();

/** Ghi lại chỗ ngồi theo bàn gắn chỗ của phòng hiện tại; ghế vượt số ghế 3D thì người đó đứng. */
export function setHallSeats(tables: GameTable[], live: TableSummary[]) {
  const next = new Map<string, SeatPose>();
  for (const s of live) {
    const t = s.spot && s.status !== "ended" ? tables[s.spot.slot] : undefined;
    if (!t) continue;
    s.players?.forEach((id, i) => {
      if (!id || i >= TABLE_SEATS[t.kind]) return;
      const { a, r } = chairAt(t, i);
      next.set(id, { x: t.x + Math.sin(a) * r, z: t.y + Math.cos(a) * r, yaw: a + Math.PI });
    });
  }
  seats = next;
  subs.forEach((f) => f());
}

export const hallSeatOf = (playerId?: string) => (playerId ? seats.get(playerId) : undefined);

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};

/** Chỗ ngồi hiện tại của một người (đổi thì vẽ lại); undefined = đang đứng. */
export const useHallSeat = (playerId?: string) => useSyncExternalStore(subscribe, () => hallSeatOf(playerId), () => undefined);
