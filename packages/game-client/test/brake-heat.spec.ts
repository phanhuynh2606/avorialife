import { describe, expect, it } from "vitest";
import { VEHICLES } from "@avoria/game-config";
import { BRAKE_HEAT, brakeHeat } from "../src/vehicles/brake-heat";

const dt = 1 / 60;
const maxSpeed = VEHICLES.car!.speed;
// Ô tô Hatchback động cơ cấp 3: ga = tốc độ tối đa / 2,4 × 1,6 (accelPercent 20 mỗi cấp), nhả ga giảm 0,7 lần ga.
const liftOff = (maxSpeed / 2.4) * 1.6 * 0.7;
// Phanh hết lực của cùng xe khi thêm phanh cấp 3 (brakePercent 12 mỗi cấp): quãng phanh còn 64%.
const fullBrake = ((maxSpeed / 2.4) * 1.6 * 2.5) / 0.64;

/** Chạy `seconds` giây từ `from` m/s với giảm tốc `decel` m/s² (dừng ở 0), trả nhiệt ở khung cuối. */
function drive(from: number, decel: number, seconds: number, heat = 0) {
  let speed = from;
  for (let t = 0; t < seconds - 1e-9; t += dt) {
    const next = Math.max(0, speed - decel * dt);
    heat = brakeHeat(heat, next, speed, maxSpeed, dt);
    speed = next;
  }
  return heat;
}

describe("nhiệt kẹp phanh", () => {
  it("phanh gấp ở tốc độ cao thì nóng, phanh nhẹ hoặc chạy chậm thì không", () => {
    expect(drive(maxSpeed, 20, 0.25)).toBeGreaterThan(0.5);
    expect(drive(maxSpeed, fullBrake, maxSpeed / fullBrake)).toBeGreaterThan(0.5);
    expect(drive(12, 5, 1)).toBe(0);
    expect(drive(maxSpeed * BRAKE_HEAT.speed, 20, 0.2)).toBe(0);
    // Xe nâng cấp động cơ nhả ga đã giảm tốc trên 6 m/s²: không được tính là phanh.
    expect(liftOff).toBeGreaterThan(6);
    expect(drive(maxSpeed, liftOff, 1)).toBe(0);
  });

  it("nguội hết trong khoảng 3 s khi không phanh và luôn trong 0..1", () => {
    expect(drive(0, 0, 1.5, 0.9)).toBeCloseTo(0.4, 2);
    expect(drive(0, 0, 2.9, 1)).toBeCloseTo(0.033, 2);
    expect(drive(0, 0, 3.1, 1)).toBe(0);
    expect(brakeHeat(1, maxSpeed - 1, maxSpeed, maxSpeed, dt)).toBe(1);
    expect(brakeHeat(-3, 0, 0, maxSpeed, dt)).toBe(0);
    expect(brakeHeat(NaN, maxSpeed, maxSpeed, maxSpeed, dt)).toBe(0);
  });

  it.each<[string, number, number, number, number, number]>([
    ["tốc độ NaN", 0.4, NaN, 14, maxSpeed, dt],
    ["tốc độ khung trước NaN", 0.4, 14, NaN, maxSpeed, dt],
    ["dt = 0", 0.4, 10, 14, maxSpeed, 0],
    ["dt NaN", 0.4, 10, 14, maxSpeed, NaN],
    ["dt âm", 0.4, 10, 14, maxSpeed, -dt],
    ["tốc độ tối đa NaN", 0.4, 10, 14, NaN, dt],
  ])("không ra NaN khi %s", (_, prev, speed, prevSpeed, max, step) => {
    const heat = brakeHeat(prev, speed, prevSpeed, max, step);
    expect(Number.isNaN(heat)).toBe(false);
    expect(heat).toBeGreaterThanOrEqual(0);
    expect(heat).toBeLessThanOrEqual(1);
    expect(Math.abs(heat - 0.4)).toBeLessThan(0.02);
  });

  it("kẹp trong 0..1 với dữ liệu bất kỳ", () => {
    let seed = 7;
    const next = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
    const junk = [NaN, Infinity, -Infinity, 0, -1];
    const pick = () => (next() < 0.1 ? junk[Math.floor(next() * junk.length)]! : next() * 60 - 20);
    let heat = 0;
    for (let i = 0; i < 5000; i++) {
      heat = brakeHeat(next() < 0.05 ? pick() : heat, pick(), pick(), pick(), pick());
      expect(Number.isFinite(heat)).toBe(true);
      expect(heat).toBeGreaterThanOrEqual(0);
      expect(heat).toBeLessThanOrEqual(1);
    }
  });
});
