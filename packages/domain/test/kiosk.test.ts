import { expect, it } from "vitest";
import {
  KIOSK_CONFIG as c,
  HOUR_MS,
  FISHING_CONFIG,
} from "@avoria/game-config";
import { advanceKiosks, kioskNet, kioskRate } from "../src/kiosk";
const base = FISHING_CONFIG.common[1]!.sellXu;
const stall = (quantity: number, slot = 1, category = "fish") => ({
  slot,
  cursor: new Date(0),
  gross: 0,
  progress: 0,
  lots: [
    {
      category,
      quantity,
      price: Math.floor((base * c.kioskPricePercent) / 100),
    },
  ],
});
it("compares weekly guild income against identical shop sales", () => {
  function simulate(n: number) {
    const s = stall(n);
    advanceKiosks([s], new Date(168 * HOUR_MS), c);
    return kioskNet(s.gross, c) - c.rentXu - (n - s.lots[0]!.quantity) * base;
  }
  const full = simulate(400),
    low = simulate(50);
  expect([full, low, 2 * full + 4 * low, 6 * full]).toEqual([
    900, -460, -40, 5400,
  ]);
  expect(kioskNet(11, c)).toBe(9);
});
it("shares demand until a neighbor empties and preserves fractional visits", () => {
  expect(kioskRate(1, 0, c)).toBe(1.6);
  expect(kioskRate(0, 4, c)).toBe(2.6);
  const a = [stall(100), stall(1, 2), stall(30, 3, "crop")],
    b = structuredClone(a);
  advanceKiosks(a, new Date(4 * HOUR_MS), c);
  for (let i = 1; i <= 240; i++) advanceKiosks(b, new Date(i * 60000), c);
  expect(a.map((s) => s.gross)).toEqual([364, 52, 416]);
  expect(b.map((s) => s.gross)).toEqual(a.map((s) => s.gross));
});
