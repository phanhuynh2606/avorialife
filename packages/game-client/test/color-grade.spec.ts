import { expect, it } from "vitest";
import { DITHER_STEP } from "../src/hooks/use-color-grade";

it("keeps the pixel noise centered within half an 8-bit step", () => {
  const fract = (x: number) => x - Math.floor(x);
  let sum = 0;
  let peak = 0;
  for (let y = 0.5; y < 256; y++) {
    for (let x = 0.5; x < 256; x++) {
      const n = fract(52.9829189 * fract(x * 0.06711056 + y * 0.00583715));
      const delta = (n - 0.5) * DITHER_STEP;
      sum += delta;
      peak = Math.max(peak, Math.abs(delta));
    }
  }
  expect(peak).toBeCloseTo(0.5 / 255, 6);
  expect(peak).toBeLessThanOrEqual(0.5 / 255);
  expect(sum / 65536).toBeCloseTo(0, 5);
});
