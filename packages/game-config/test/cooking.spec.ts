import { describe, it, expect } from "vitest";
import {
  COOKING_CONFIG,
  CROPS_CONFIG,
  LIVESTOCK_CONFIG,
  FISHING_CONFIG,
  findUnknownIngredients,
} from "../src/index";

// Giá bán thô thấp nhất của mỗi mã nguyên liệu
const rawPrice = new Map<string, number>([
  ...Object.values(CROPS_CONFIG).map(
    (c) => [c.productCode, c.sellXuPerUnit] as [string, number],
  ),
  ...Object.values(LIVESTOCK_CONFIG).flatMap((l) =>
    [l.product, l.meat?.cut, l.oldMeat].flatMap((item) =>
      item ? [[item.code, item.sellXu] as const] : [],
    ),
  ),
  ...FISHING_CONFIG.common.map((f) => [f.code, f.sellXu] as [string, number]),
]);

describe("cooking config", () => {
  it("mọi nguyên liệu đều có thật", () => {
    expect(
      findUnknownIngredients(COOKING_CONFIG, CROPS_CONFIG, LIVESTOCK_CONFIG),
    ).toEqual([]);
  });

  it("món bán ≥ 1,25 lần nguyên liệu bán thô và hồi tối đa 30 Thể lực", () => {
    for (const r of Object.values(COOKING_CONFIG.recipes)) {
      const raw = r.ingredients.reduce(
        (sum, i) =>
          sum + i.quantity * Math.min(...i.codes.map((c) => rawPrice.get(c)!)),
        0,
      );
      expect(r.sellXu, r.code).toBeGreaterThanOrEqual(raw * 1.25);
      expect(r.energy, r.code).toBeLessThanOrEqual(30);
    }
  });
});
