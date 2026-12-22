import { createGameBridge } from "@avoria/game-client/bridge";
import { DRIVING_DRILLS } from "@avoria/game-config";
import { afterEach, expect, it, vi } from "vitest";
import { judgeDrivingPractice } from "../src/lib/driving-judge";

afterEach(() => vi.useRealTimers());

function ride(points: { x: number; y: number }[]) {
  vi.useFakeTimers();
  const bridge = createGameBridge();
  const onNext = vi.fn();
  const onResult = vi.fn();
  const course = DRIVING_DRILLS.A1;
  const move = (p: { x: number; y: number }) =>
    bridge.emit({ type: "cityMove", ...p, heading: 0, riding: true, vehicleYaw: 0 });
  judgeDrivingPractice(bridge, course, Date.now() + 300_000, undefined, onNext, onResult);
  move(course.checkpoints[0]!);
  // Đứng chờ ở vạch lâu hơn khoảng mất dấu vẫn không bị coi là gián đoạn.
  vi.advanceTimersByTime(20_000);
  expect(onResult).not.toHaveBeenCalled();
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1]!, points[i]!];
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.3);
    for (let k = 1; k <= steps; k++) {
      move({ x: a.x + ((b.x - a.x) * k) / steps, y: a.y + ((b.y - a.y) * k) / steps });
      vi.advanceTimersByTime(100);
    }
  }
  vi.advanceTimersByTime(500);
  return { onNext, onResult };
}

it("chấm đậu lượt A1 bám đúng đường và báo cọc đang tới", () => {
  const { checkpoints } = DRIVING_DRILLS.A1;
  // Đường tim của làn, lách theo cọc ở bài quanh co.
  const { onNext, onResult } = ride(checkpoints);
  expect(onNext).toHaveBeenCalledWith(5);
  expect(onResult).toHaveBeenCalledOnce();
  expect(onResult).toHaveBeenCalledWith({ result: "passed", next: checkpoints.length });
});

it("báo trượt khi xe ra ngoài vạch", () => {
  const [start] = DRIVING_DRILLS.A1.checkpoints;
  const { onResult } = ride([start!, { x: start!.x, y: start!.y + 9 }]);
  expect(onResult).toHaveBeenCalledWith({ result: "off_course", next: 1 });
});

it("máy khựng nhiều giây giữa đường không bị coi là gián đoạn", () => {
  vi.useFakeTimers();
  const bridge = createGameBridge();
  const onResult = vi.fn();
  const course = DRIVING_DRILLS.A1;
  const move = (p: { x: number; y: number }) =>
    bridge.emit({ type: "cityMove", ...p, heading: 0, riding: true, vehicleYaw: 0 });
  judgeDrivingPractice(bridge, course, Date.now() + 300_000, undefined, vi.fn(), onResult);
  move(course.checkpoints[0]!);
  // Đồng hồ nhảy mà không timer nào chạy, rồi cityMove tới trước nhịp chấm.
  vi.setSystemTime(Date.now() + 8_000);
  move(course.checkpoints[0]!);
  vi.advanceTimersByTime(1_000);
  expect(onResult).not.toHaveBeenCalled();
});
