import { SEASONS, WEATHER } from "@avoria/game-config";
import { expect, it } from "vitest";
import { lightAt } from "../src/world";

function rgb(hex: string) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

it("keeps daylight and moonlight and blends every minute through dawn and dusk", () => {
  expect(lightAt(12)).toMatchObject({ intensity: 3.5, color: "#ffeccb" });
  expect(lightAt(0)).toMatchObject({ intensity: 0.85, color: "#9fb4e0" });
  for (const season of [undefined, ...SEASONS]) {
    for (const weather of [undefined, ...Object.values(WEATHER)]) {
      let previous = lightAt(0, season, weather);
      let intensity = 0, hemi = 0, distance = 0;
      const channel = { color: 0, hemiSky: 0, fog: 0 };
      for (let minute = 1; minute <= 1440; minute++) {
        const current = lightAt(minute / 60, season, weather);
        intensity = Math.max(intensity, Math.abs(current.intensity - previous.intensity));
        hemi = Math.max(hemi, Math.abs(current.hemi - previous.hemi));
        distance = Math.max(distance, Math.hypot(...current.sun.map((v, i) => v - previous.sun[i]!)));
        for (const key of ["color", "hemiSky", "fog"] as const) {
          const before = rgb(previous[key]);
          channel[key] = Math.max(channel[key], ...rgb(current[key]).map((v, i) => Math.abs(v - before[i]!)));
        }
        previous = current;
      }
      const profile = `${season}/${weather}`;
      // Nắng chiều đậm hơn nên mỗi phút đổi tối đa khoảng 2%, mắt khó nhận ra.
      expect(intensity, profile).toBeLessThan(0.022);
      expect(hemi, profile).toBeLessThan(0.008);
      expect(distance, profile).toBeLessThan(1.8);
      expect(channel.color, profile).toBeLessThanOrEqual(4);
      expect(channel.hemiSky, profile).toBeLessThanOrEqual(2);
      expect(channel.fog, profile).toBeLessThanOrEqual(10);
    }
  }
});

it("không để bình minh và hoàng hôn tối hơn nửa đêm", () => {
  const midnight = lightAt(0).hemi;
  for (const hour of [5.5, 6, 6.5, 17.5, 18, 18.5]) expect(lightAt(hour).hemi, `${hour}h`).toBeGreaterThanOrEqual(midnight);
});
