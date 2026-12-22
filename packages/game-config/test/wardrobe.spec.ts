import { describe, it, expect } from "vitest";
import {
  outfitError,
  resolveOutfit,
  starterOutfit,
  WARDROBE_CONFIG as cfg,
  nearestPalette,
  legacyOutfit,
  WardrobeSchema,
  parseStoredConfigPayload,
} from "../src";
describe("Tủ đồ", () => {
  it("bỏ món sai giới, trùng vị trí, thiếu điều kiện và màu lạ", () => {
    const base = starterOutfit("nam");
    expect(outfitError(base)).toBeNull();
    for (const extra of [
      ["hair-ponytail"],
      ["pin-polaris"],
      ["hat-cap", "hat-nonla"],
      ["tee"],
    ]) {
      const input = { ...base, items: [...base.items, ...extra] };
      expect(outfitError(input)).toBeTruthy();
      expect(outfitError(resolveOutfit(input))).toBeNull();
    }
    expect(resolveOutfit({ ...base, items: [], colors: { bad: "x" } })).toEqual(
      base,
    );
    expect(
      outfitError({ ...base, colors: { "tee-base": "fake" } }),
    ).toBeTruthy();
  });
  it("chọn màu gần nhất và bộ áo dài cũ", () => {
    expect(nearestPalette("hair-bun", "#211d21")).toBe("den");
    expect(
      legacyOutfit("female_01_aodai", { top: "", hair: "", bottom: "" }).items,
    ).toContain("aodai-mai");
  });
  it("bộ đắt hơn tổng giá từng món và mặc được", () => {
    expect(WardrobeSchema.safeParse(cfg).success).toBe(true);
    const stored = structuredClone(cfg);
    const gala = stored.presets["da-yen"]!;
    gala.colors = Object.fromEntries(Object.entries(gala.colors).reverse());
    expect(WardrobeSchema.safeParse(stored).success).toBe(true);
    stored.items.tee!.area = "đầu";
    expect(WardrobeSchema.safeParse(stored).success).toBe(false);
    expect(
      Object.values(cfg.presets)
        .map((p) => p.priceXu)
        .sort(),
    ).toEqual([3500, 3800, 4500, 5000]);
    for (const preset of Object.values(cfg.presets)) {
      expect(outfitError(preset)).toBeNull();
      expect(preset.priceXu).toBeGreaterThan(
        preset.items.reduce((sum, code) => sum + cfg.items[code]!.priceXu, 0),
      );
    }
  });
});

it("bản giá phát hành trước khi thêm món mới vẫn đọc được", () => {
  const { polo: _polo, ...items } = cfg.items;
  const read = parseStoredConfigPayload("wardrobe", { ...cfg, items: { ...items, hoodie: { ...items.hoodie, priceXu: 777 } } });
  expect(read.items.polo).toEqual(cfg.items.polo);
  expect(read.items.hoodie?.priceXu).toBe(777);
});
