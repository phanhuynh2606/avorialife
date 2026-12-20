import { describe, expect, it } from "vitest";
import { SEASONS, WEATHER, WEATHER_CONFIG } from "@avoria/game-config";
import {
  rainbowWindowAt,
  firstWeatherBetween,
  hasRainBetween,
  resolveSeasonAt,
  resolveWeatherAt,
} from "../src/weather";

const epoch = Date.parse(WEATHER_CONFIG.epoch);
const hour = (n: number) => new Date(epoch + n * 3_600_000);

describe("world clock", () => {
  it("rotates at midnight UTC+7 every seven days, including before the epoch", () => {
    expect(
      [-1, 0, 1, 2, 3, 4].map((i) => resolveSeasonAt(hour(i * 168)).season),
    ).toEqual([SEASONS[3], ...SEASONS, SEASONS[0]]);
    expect(resolveSeasonAt(hour(0)).endsAt.toISOString()).toBe(
      "2026-12-07T17:00:00.000Z",
    );
    expect(
      resolveSeasonAt(new Date(hour(168).getTime() - 1)).daysRemaining,
    ).toBe(1);
  });

  it("uses a deterministic distribution aligned to three-hour windows", () => {
    expect(resolveWeatherAt(hour(0))).toEqual(resolveWeatherAt(hour(2)));
    expect(resolveWeatherAt(hour(0)).endsAt).toEqual(hour(3));
    expect(resolveWeatherAt(hour(3)).startsAt).toEqual(hour(3));
    const counts = new Map<string, number>();
    for (let i = 0; i < 8_000; i++) {
      const { code } = resolveWeatherAt(hour(i * 3));
      counts.set(code, (counts.get(code) ?? 0) + 1);
    }
    for (const [code, weight] of Object.entries(WEATHER_CONFIG.weights)) {
      expect(Math.abs((counts.get(code) ?? 0) / 80 - weight)).toBeLessThan(2);
    }
  });

  it("finds rain across offline windows and honors both boundaries", () => {
    const rain = firstWeatherBetween(
      WEATHER.RAINY,
      hour(0),
      hour(96),
      WEATHER_CONFIG,
    )!;
    const before = new Date(rain.getTime() - 1);
    expect(hasRainBetween(hour(0), before)).toBe(false);
    expect(hasRainBetween(hour(0), rain)).toBe(true);
    const next = new Date(rain.getTime() + 60_000);
    expect(
      firstWeatherBetween(WEATHER.RAINY, next, hour(99), WEATHER_CONFIG),
    ).toEqual(next);
    expect(hasRainBetween(next, rain)).toBe(false);
  });
});

describe("rainbowWindowAt", () => {
  it("opens for ten minutes after daytime rain", () => {
    const start = hour(84);
    const end = new Date(start.getTime() + 600_000);
    expect(rainbowWindowAt(start)).toEqual({ start, end });
    expect(rainbowWindowAt(new Date(+end - 1))).toEqual({ start, end });
    expect(rainbowWindowAt(end)).toBeNull();
  });
  it.each([[51, "rain to sun at night"], [81, "continued rain"], [57, "continued sun"]] as const)(
    "skips hour %i (%s)", (n) => expect(rainbowWindowAt(hour(n))).toBeNull(),
  );
});
