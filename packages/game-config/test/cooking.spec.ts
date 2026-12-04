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

// Cấp sớm nhất có được từng nguyên liệu (hạt giống, chuồng, câu cá)
const sourceLevel = new Map<string, number>([
  ...Object.values(CROPS_CONFIG).map(
    (c) => [c.productCode, c.unlockLevel] as [string, number],
  ),
  ...Object.values(LIVESTOCK_CONFIG).flatMap((l) =>
    [l.product, l.meat?.cut, l.oldMeat].flatMap((item) =>
      item ? [[item.code, l.unlockLevel] as const] : [],
    ),
  ),
  ...FISHING_CONFIG.common.map(
    (f) => [f.code, FISHING_CONFIG.unlockLevel] as [string, number],
  ),
]);

describe("cooking config", () => {
  it("mọi nguyên liệu đều có thật", () => {
    expect(
      findUnknownIngredients(COOKING_CONFIG, CROPS_CONFIG, LIVESTOCK_CONFIG),
    ).toEqual([]);
  });

  it("món không mở sớm hơn nguyên liệu của nó", () => {
    for (const r of Object.values(COOKING_CONFIG.recipes))
      for (const i of r.ingredients)
        expect(
          Math.min(...i.codes.map((c) => sourceLevel.get(c)!)),
          `${r.code} ← ${i.codes.join("/")}`,
        ).toBeLessThanOrEqual(r.unlockLevel);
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
