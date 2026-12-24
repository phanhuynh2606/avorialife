const START_PACE = 0.35;
const ACCELERATE_SECONDS = 0.18;
const STOP_SECONDS = 0.14;
const ARRIVE_METRES = 0.45;

/** Phần tốc độ đi bộ của khung này (0 đến 1): lấy đà lúc bước, chậm dần lúc dừng và khi sắp tới đích. */
export function walkPace(pace: number, moving: boolean, dt: number, remaining = Infinity) {
  if (!moving) return Math.max(0, pace - dt / STOP_SECONDS);
  // Bước đầu có sẵn một phần tốc độ để bấm phím là thấy đi ngay.
  const next = Math.min(1, Math.max(pace, START_PACE) + dt / ACCELERATE_SECONDS);
  return Math.min(next, Math.max(START_PACE, remaining / ARRIVE_METRES));
}
