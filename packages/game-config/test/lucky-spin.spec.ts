import { expect, it } from "vitest";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  SPIN_DEFAULT,
  SpinSchema,
  parseStoredConfigPayload,
  spinIndex,
} from "../src";

it("đọc bản cũ, kiểm tổng 100% và phân phối 100.000 lượt", () => {
  const { luckySpin, ...legacy } = DEFAULT_GAMEPLAY_CONFIG.retention;
  expect(parseStoredConfigPayload("retention", legacy).luckySpin).toEqual(
    SPIN_DEFAULT,
  );
  const { spinSlots } = luckySpin;
  expect(spinSlots.reduce((sum, s) => sum + s.percent, 0) / 100).toBe(1);
  const invalid = structuredClone(luckySpin);
  invalid.spinSlots[0]!.percent++;
  expect(SpinSchema.safeParse(invalid).success).toBe(false);
  const counts = spinSlots.map(() => 0);
  let seed = 29;
  for (let i = 0; i < 100_000; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const index = spinIndex(spinSlots, Math.floor((seed / 2 ** 32) * 100));
    counts[index]!++;
  }
  counts.forEach((n, i) =>
    expect(Math.abs(n / 100_000 - spinSlots[i]!.percent / 100)).toBeLessThan(
      0.005,
    ),
  );
});
