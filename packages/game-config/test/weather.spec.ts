import { describe, expect, it } from "vitest";
import {
  CROPS_CONFIG,
  parseConfigPayload,
  SEASONS,
  SEASONAL_CROPS,
  WEATHER_CONFIG,
} from "../src";

describe("weather config", () => {
  it("validates the approved UTC+7 schedule and four crop profiles", () => {
    expect(parseConfigPayload("weather", WEATHER_CONFIG)).toEqual(
      WEATHER_CONFIG,
    );
    expect(SEASONAL_CROPS.map((crop) => crop.season)).toEqual(SEASONS);
    const crops = parseConfigPayload("crops", CROPS_CONFIG);
    expect(SEASONAL_CROPS.map((crop) => crops[crop.code])).toEqual(
      SEASONAL_CROPS,
    );
    expect(
      SEASONAL_CROPS.map((crop) => [
        crop.seedCostXu,
        crop.growSeconds,
        crop.harvestQuantity,
        crop.sellXuPerUnit,
        crop.xpReward,
      ]),
    ).toEqual([
      [120, 7200, 4, 65, 95],
      [150, 9000, 4, 80, 115],
      [180, 10800, 5, 75, 130],
      [140, 7200, 4, 72, 100],
    ]);
  });

  it("rejects incomplete weather distributions and season removal from known seeds", () => {
    expect(() =>
      parseConfigPayload("weather", {
        ...WEATHER_CONFIG,
        weights: { ...WEATHER_CONFIG.weights, RAINY: 19 },
      }),
    ).toThrow();
    const [crop] = SEASONAL_CROPS;
    expect(() =>
      parseConfigPayload("crops", {
        ...CROPS_CONFIG,
        [crop!.code]: { ...crop, season: undefined },
      }),
    ).toThrow();
  });
});
