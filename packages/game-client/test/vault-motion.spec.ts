import { describe, expect, it } from "vitest";
import { findVault } from "@avoria/game-config";
import {
  sampleVaultMotion,
  VAULT_PLAYBACK_RATE,
} from "../src/hooks/use-foot-animation";

describe("chuyển động vượt rào", () => {
  it("giữ nhịp qua tâm rào khi điểm đáp được đẩy xa thêm", () => {
    const start = { x: -0.8, y: 0 };
    const obstacle = { height: 1 };
    const plan = findVault(start, { x: 1, y: 0 }, (point) =>
      point.x >= -0.31 && point.x <= 0.47 ? obstacle : undefined,
    )!;
    const distance = plan.landing.x - start.x;
    const at = (phase: number) =>
      start.x +
      distance *
        sampleVaultMotion(phase, plan.crossing, plan.height, distance).travel;
    expect(at(0.36)).toBeCloseTo(0.1);
    expect(at(1)).toBeCloseTo(1);
  });
  it("đi qua giữa vật cản ở nhịp vượt và dừng ở vị trí đáp", () => {
    const pose = (phase: number) => sampleVaultMotion(phase, 0.475, 1, 2);
    expect(pose(0.12).travel).toBe(0);
    expect(pose(0.36).travel).toBeCloseTo(0.475);
    expect(pose(0.6).travel).toBeGreaterThan(0.96);
    expect(pose(0.6).travel).toBeLessThan(1);
    expect(pose(0.78).travel).toBe(1);
    expect(pose(1).travel).toBe(1);
    expect(pose(1).lift).toBeCloseTo(0);
  });

  it("thêm khoảng hở khi vật cản cao hơn hoặc đường vượt ngắn hơn", () => {
    const pose = (height: number, distance: number) =>
      sampleVaultMotion(0.5, 0.475, height, distance);
    expect(pose(1.2, 2).lift).toBeGreaterThan(pose(1, 2).lift);
    expect(pose(1.2, 1.4).lift).toBeGreaterThan(pose(1.2, 2).lift);
  });

  it("hạ vai khi chống tay và trả lại khoảng hở sau khi nhả tay", () => {
    const pose = (phase: number, support?: number) =>
      sampleVaultMotion(phase, 0.475, 1, 2, support);
    expect(pose(0.34, 1).lift).toBeLessThan(pose(0.34).lift);
    expect(pose(0.42, 1)).toEqual(pose(0.42));
    expect(pose(0.34, 1).travel).toBe(pose(0.34).travel);
  });

  it("phân bố quãng di chuyển để tránh lao vọt trong nhịp vượt", () => {
    const pose = (phase: number) => sampleVaultMotion(phase, 0.475, 1, 2);
    const step = 0.01;
    const seconds = (step * 1.6) / VAULT_PLAYBACK_RATE;
    const distances = Array.from(
      { length: 100 },
      (_, i) => 2 * (pose((i + 1) * step).travel - pose(i * step).travel),
    );
    expect(Math.max(...distances) / seconds).toBeLessThan(3.5);
  });
});
