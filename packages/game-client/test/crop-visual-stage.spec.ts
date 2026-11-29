import { describe, expect, it } from "vitest";
import { cropVisualStage } from "../src/crop-visual-stage";

const planted = Date.parse("2026-01-01T00:00:00Z");
const duration = 100_000;
const growing = {
  status: "GROWING",
  cropKey: "seed_tomato",
  plantedAt: new Date(planted).toISOString(),
  harvestDueAt: new Date(planted + duration).toISOString(),
} as const;

describe("Hình dáng giai đoạn cây xomfarm", () => {
  it.each([
    [0, { stage: 0, model: null }],
    [0.15, { stage: 1, model: "mam" }],
    [0.5, { stage: 2, model: "lon" }],
    [0.749, { stage: 2, model: "lon" }],
    [0.75, { stage: 2, model: "gan_chin" }],
    [1.01, { stage: 2, model: "gan_chin" }],
  ])("tiến độ %s chỉ đổi hình trong trạng thái GROWING", (progress, expected) => {
    expect(cropVisualStage(growing, planted + duration * progress)).toEqual(expected);
  });

  it("dựa vào trạng thái server để hiện cây chín, héo hoặc ô trống", () => {
    expect(cropVisualStage({ ...growing, status: "READY" }, planted)).toEqual({ stage: 3, model: "chin" });
    expect(cropVisualStage({ ...growing, status: "WITHERED" }, planted)).toEqual({ stage: 4, model: "chin" });
    expect(cropVisualStage({ ...growing, status: "EMPTY" }, planted)).toEqual({ stage: -1, model: null });
    expect(cropVisualStage({ ...growing, harvestDueAt: null }, planted)).toEqual({ stage: 2, model: "lon" });
  });
});
