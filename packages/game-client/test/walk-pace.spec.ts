import { expect, it } from "vitest";
import { walkPace } from "../src/walk-pace";

const run = (pace: number, moving: boolean, seconds: number, dt = 1 / 60, remaining?: number) => {
  for (let t = 0; t < seconds; t += dt) pace = walkPace(pace, moving, dt, remaining);
  return pace;
};

it("lấy đà nhanh, không bao giờ vượt tốc độ cho phép", () => {
  expect(walkPace(0, true, 1 / 60)).toBeGreaterThan(0.35);
  expect(walkPace(0, true, 1 / 60)).toBeLessThan(0.6);
  for (const dt of [1 / 144, 1 / 60, 1 / 20]) expect(run(0, true, 0.2, dt)).toBe(1);
});

it("thả phím thì chậm dần rồi đứng hẳn", () => {
  expect(walkPace(1, false, 1 / 60)).toBeGreaterThan(0.8);
  expect(run(1, false, 0.16)).toBe(0);
});

it("sắp tới điểm bấm thì chậm lại nhưng vẫn nhích tới đích", () => {
  expect(run(1, true, 0.2, 1 / 60, 3)).toBe(1);
  expect(walkPace(1, true, 1 / 60, 0.27)).toBeCloseTo(0.6);
  expect(walkPace(1, true, 1 / 60, 0)).toBe(0.35);
});
