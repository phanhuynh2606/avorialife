import { describe, expect, it } from "vitest";
import {
  createSceneProgress,
  createPreparationProgress,
} from "../src/scene-progress";

it("keeps real byte progress moving after geometry completes first", () => {
  const report = createPreparationProgress();
  expect(report(0, { geometry: 1 })).toBe(48);
  expect(report(0, { assets: 0.5 })).toBe(54);
  expect(report(0, { assets: 1 })).toBe(60);
  expect(report(0, { avatar: true })).toBe(62);
  expect(report(1, { assets: 0.5 })).toBe(18);
  expect(report(0, { geometry: 1 })).toBeUndefined();
});

it("reserves a visible range for shaders and ignores late asset reports during it", () => {
  const preparation = createPreparationProgress();
  const progress = createSceneProgress();
  expect(progress(0, preparation(0, { geometry: 1, avatar: true })!)).toBe(62);
  expect(progress(0, 64)).toBe(64);
  expect(progress(0, 70)).toBe(70);
  expect(progress(0, preparation(0, { assets: 0 })!)).toBeUndefined();
  expect(progress(0, 78)).toBe(78);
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
