import { describe, expect, it } from "vitest";
import {
  createSceneProgress,
  createPreparationProgress,
} from "../src/scene-progress";

it("keeps real byte progress moving after geometry completes first", () => {
  const report = createPreparationProgress();
  expect(report(0, { geometry: 1 })).toBe(64);
  expect(report(0, { assets: 0.5 })).toBe(70);
  expect(report(0, { assets: 1 })).toBe(76);
  expect(report(0, { avatar: true })).toBe(78);
  expect(report(1, { assets: 0.5 })).toBe(18);
  expect(report(0, { geometry: 1 })).toBeUndefined();
});

describe("tiến độ chuyển cảnh", () => {
  it("chỉ gửi số nguyên tăng dần và giữ 100% cho cảnh đã sẵn sàng", () => {
    const advance = createSceneProgress();
    expect(advance(0, 12)).toBe(12);
    expect(advance(0, 12.2)).toBeUndefined();
    expect(advance(0, 10)).toBeUndefined();
    expect(advance(0, 100)).toBe(98);
    expect(advance(0, 100, true)).toBe(100);
    expect(advance(0, 100, true)).toBeUndefined();
  });

  it("bắt đầu lại khi đổi cảnh và bỏ qua kết quả của cảnh cũ", () => {
    const advance = createSceneProgress();
    expect(advance(0, 76)).toBe(76);
    expect(advance(1, 12)).toBe(12);
    expect(advance(0, 100, true)).toBeUndefined();
    expect(advance(1, 35)).toBe(35);
  });
});
