import { DRIVING_PRACTICE_RESULT, type DrivingExamView, type DrivingPracticeReport } from "@avoria/contracts";
import { gradeDrivingPractice, type DrivingTraceSample } from "@avoria/domain";
import type { GameBridge, GameEvent } from "@avoria/game-client/bridge";

const TICK_MS = 200;
// Đứng yên không phát cityMove; vẫn phải có mẫu để tính thời gian dừng xe.
const IDLE_SAMPLE_MS = 300;

/** Chấm sa hình ngay trên máy người chơi, để mạng trễ không làm trượt oan. */
export function judgeDrivingPractice(
  bridge: GameBridge,
  course: DrivingExamView["course"],
  deadline: number,
  last: Extract<GameEvent, { type: "cityMove" }> | undefined,
  onNext: (next: number) => void,
  onResult: (report: DrivingPracticeReport) => void,
) {
  const samples: DrivingTraceSample[] = [];
  let start: number | undefined;
  let next = 1;
  const push = (at: number) => {
    if (!last) return;
    start ??= at;
    samples.push({
      x: last.x,
      y: last.y,
      yaw: last.vehicleYaw,
      at,
      cityVisit: "",
      correctVehicle: !!last.riding,
      trail: [],
    });
  };
  const stop = () => {
    off();
    clearInterval(timer);
  };
  // Tab ẩn hoặc máy khựng thì không có mẫu nào: bù mẫu tại chỗ cũ thay vì coi là mất dấu xe.
  const fill = (now: number) => {
    for (let at = (samples.at(-1)?.at ?? now) + IDLE_SAMPLE_MS; at <= now; at += IDLE_SAMPLE_MS)
      push(at);
  };
  push(Date.now());
  const off = bridge.onEvent((event) => {
    if (event.type !== "cityMove") return;
    const now = Date.now();
    fill(now);
    last = event;
    push(now);
  });
  const timer = setInterval(() => {
    const now = Date.now();
    fill(now);
    const grade = gradeDrivingPractice(samples, { course, start: start ?? now, deadline, cityVisit: "" }, now);
    if (grade.next !== next) onNext((next = grade.next));
    if (grade.result === DRIVING_PRACTICE_RESULT.RUNNING) return;
    stop();
    onResult({ result: grade.result, next });
  }, TICK_MS);
  return stop;
}
