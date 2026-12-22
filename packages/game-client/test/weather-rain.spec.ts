import { DONG_KINH_SQUARE, FOUNTAIN_SCALE, HANOI_SURFACE, toHanoiWorld } from "@avoria/game-config";
import { expect, it } from "vitest";
import { rainGround, wrapRain } from "../src/WeatherRain";

it("wraps around either camera axis without sliding the impact point", () => {
  for (const center of [-713.75, 0, 713.75]) {
    for (const delta of [-1000, -12, -11.9, 0, 11.9, 12, 1000]) {
      const wrapped = wrapRain(center + delta, center);
      expect(wrapped).toBeGreaterThanOrEqual(center - 12);
      expect(wrapped).toBeLessThan(center + 12);
      expect(wrapRain(center + delta + 24, center)).toBeCloseTo(wrapped);
    }
    expect(wrapRain(center + 12, center)).toBe(center - 12);
    expect(wrapRain(center + 5, center + 1)).toBe(center + 5);
  }
});

it.each([[0, 4.12], [2, 2.63], [4, 0.56]])("lands on the fountain at radius %i", (radius, lift) => {
  const square = toHanoiWorld(DONG_KINH_SQUARE);
  expect(rainGround(square.x + radius * FOUNTAIN_SCALE, square.y)).toBeCloseTo(HANOI_SURFACE.ground + lift);
});
