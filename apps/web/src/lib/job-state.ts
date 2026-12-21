// Trạng thái ca làm thêm từ job:state: bảng nhận việc và thanh tiến độ đọc chung, cảnh 3D vẽ túi rác/điểm giao.
import { useSyncExternalStore } from "react";
import type { JobStateEvent } from "@avoria/contracts";
import { setJobMarkers } from "@avoria/game-client";
import { getGameDayKey } from "@avoria/game-config";

let state: JobStateEvent | null = null;
let stateDay: string | null = null;
const subs = new Set<() => void>();

export function setJobState(next: JobStateEvent | null) {
  state = next;
  stateDay = next ? getGameDayKey() : null;
  const s = next?.session;
  setJobMarkers(s && (s.job === "paper" || s.job === "cleanup") ? { job: s.job, points: s.points, done: s.done } : null);
  subs.forEach((f) => f());
}

export const getJobState = () => state;
export const getJobStateDay = () => stateDay;

export const useJobState = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    () => state,
    () => null,
  );
