import { createGameBridge } from "@avoria/game-client/bridge";
import { DRIVING_DRILLS } from "@avoria/game-config";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { judgeDrivingPractice } from "../src/lib/driving-judge";

const course = DRIVING_DRILLS.A1;
const { checkpoints } = course;
type Spot = { x: number; y: number };

beforeEach(() => {
  vi.useFakeTimers();
  const saved = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function begin() {
  const bridge = createGameBridge();
  const onProgress = vi.fn();
  const onResult = vi.fn();
  const stop = judgeDrivingPractice(bridge, { id: "exam", course }, Date.now() + 300_000, undefined, onProgress, onResult);
  const move = (p: Spot, riding = true) =>
    bridge.emit({ type: "cityMove", ...p, heading: 0, riding, vehicleYaw: 0 });
  const ride = (points: readonly Spot[]) => {
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1]!, points[i]!];
      const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.3);
      for (let k = 1; k <= steps; k++) {
        move({ x: a.x + ((b.x - a.x) * k) / steps, y: a.y + ((b.y - a.y) * k) / steps });
        vi.advanceTimersByTime(100);
      }
    }
  };
  return { move, ride, stop, onProgress, onResult };
}

it("chấm đậu lượt A1 bám đúng đường và báo cọc đang tới", () => {
  const { move, ride, onProgress, onResult } = begin();
  move(checkpoints[0]!);
  vi.advanceTimersByTime(20_000);
  ride(checkpoints);
  expect(onProgress).toHaveBeenCalledWith({ next: 5, faults: [] });
  expect(onResult).toHaveBeenCalledExactlyOnceWith({ result: "passed", faults: [] });
});

it("ra vạch, máy khựng hoặc xuống xe đều không làm trượt ngay", () => {
  const { move, onProgress, onResult } = begin();
  const start = checkpoints[0]!;
  move(start);
  move({ x: start.x, y: start.y + 9 });
  expect(onProgress).toHaveBeenLastCalledWith({ next: 1, faults: ["off_course"] });
  // Đồng hồ nhảy mà không timer nào chạy, giống lúc máy treo.
  vi.setSystemTime(Date.now() + 8_000);
  move(start);
  move(start, false);
  vi.advanceTimersByTime(5_000);
  expect(onResult).not.toHaveBeenCalled();
});

it("tải lại trang giữa bài thì chạy tiếp, hết giờ mới trượt", () => {
  const first = begin();
  first.move(checkpoints[0]!);
  first.ride(checkpoints.slice(0, 6));
  first.stop();
  const again = begin();
  const { next } = again.onProgress.mock.calls[0]![0];
  expect(next).toBeGreaterThanOrEqual(5);
  again.ride(checkpoints.slice(next - 1, next + 3));
  expect(again.onProgress).toHaveBeenLastCalledWith(expect.objectContaining({ faults: [] }));
  vi.advanceTimersByTime(300_000);
  expect(again.onResult).toHaveBeenCalledExactlyOnceWith({ result: "timeout", faults: [] });
});
