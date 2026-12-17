import { describe, expect, it } from "vitest";
import { driveInput } from "./vehicle-motion";

describe("driveInput reverse braking", () => {
  it("reports active braking for keyboard and touch but not for coasting", () => {
    const dt = 0.04;
    const keys = new Set<string>();
    expect(driveInput(keys, 10, 0, 0, 13, true, dt).brakeDeceleration).toBe(0);
    const reverse = driveInput(new Set(["KeyS"]), 10, 0, 0, 13, true, dt);
    const touch = driveInput(keys, 10, 0, 0, 13, true, dt, { throttle: -1, turn: 0 });
    expect(reverse.brakeDeceleration).toBeCloseTo((10 - reverse.velocity) / dt);
    expect(reverse.brakeDeceleration).toBeGreaterThan(0);
    expect(touch.brakeDeceleration).toBe(reverse.brakeDeceleration);
  });

  it("stops forward motion at least as fast as the previous brake rate without reversing early", () => {
    const max = 10;
    const startSpeed = 4;
    const dt = 0.05;
    const brakeRate = (max / 2.4) * 2.5;
    let speed = startSpeed;
    let elapsed = 0;

    while (speed > 0.05) {
      const next = driveInput(new Set(["KeyS"]), speed, 0, 0, max, true, dt).velocity;
      expect(next).toBeGreaterThanOrEqual(0);
      speed = next;
      elapsed += dt;
    }

    expect(elapsed).toBeLessThanOrEqual(Math.ceil((startSpeed / brakeRate) / dt) * dt);
    expect(driveInput(new Set(["KeyS"]), 0.05, 0, 0, max, true, dt).velocity).toBeLessThan(0);
  });
});

describe("driveInput cần lái cảm ứng", () => {
  const max = 10, dt = 0.05;
  it("ga nửa chừng chỉ đạt nửa tốc độ tối đa, phím bấm thắng cần lái", () => {
    let v = 0;
    for (let i = 0; i < 200; i++) v = driveInput(new Set(), v, 0, 0, max, false, dt, { throttle: 0.5, turn: 0 }).velocity;
    expect(v).toBeCloseTo(5, 1);
    expect(driveInput(new Set(["KeyS"]), 5, 0, 0, max, false, dt, { throttle: 1, turn: 0 }).velocity).toBeLessThan(5);
  });
  it("rẽ trái theo cần như phím A", () => {
    const pad = driveInput(new Set(), 5, 0, 0, max, false, dt, { throttle: 1, turn: 1 });
    const key = driveInput(new Set(["KeyW", "KeyA"]), 5, 0, 0, max, false, dt);
    expect(pad.yaw).toBeCloseTo(key.yaw, 6);
  });
});

describe("nâng cấp xe trong cảm giác lái", () => {
  const dt = 0.02;
  const brakeTime = (tune?: { brakeDistanceMul: number }) => {
    let v = 15, steps = 0;
    while (v > 0.05 && steps < 1000) { v = driveInput(new Set(["KeyS"]), v, 0, 0, 15, true, dt, undefined, tune).velocity; steps++; }
    return steps;
  };
  it("phanh cấp cao dừng sớm hơn, lốp tốt quay đầu gắt hơn ở tốc độ cao", () => {
    expect(brakeTime({ brakeDistanceMul: 0.64 })).toBeLessThan(brakeTime());
    const turn = (slipMul?: number) => driveInput(new Set(["KeyA"]), 15, 1, 0, 15, true, dt, undefined, { slipMul }).yaw;
    expect(turn(0.7)).toBeGreaterThan(turn());
  });
});
