import { expect, it } from "vitest";
import { outfitError, starterOutfit, WARDROBE_CONFIG as cfg } from "@avoria/game-config";
import { missingFrom, presetOutfit, wearItem, wornPreset } from "../src/components/wardrobe/outfit-state";

const none = { items: starterOutfit("nu").items, palettes: [], presets: [] };

it("mặc và cởi từng món luôn ra một bộ hợp lệ", () => {
  let outfit = starterOutfit("nu");
  for (const code of ["hoodie", "skirt-pleated", "hat-cap", "headphones", "dress-galaxy", "hoodie", "dress-galaxy", "dress-galaxy", "hair-bun", "tiara-astra", "hair-bob"]) {
    outfit = wearItem(outfit, code, cfg);
    expect([code, outfitError(outfit, cfg)]).toEqual([code, null]);
  }
  expect(outfit.items).not.toContain("tiara-astra");
  expect(wearItem(starterOutfit("nam"), "tee-base", cfg)).toEqual(starterOutfit("nam"));
});

it("tính đúng phần còn phải mua", () => {
  const outfit = { ...wearItem(starterOutfit("nu"), "hoodie", cfg), colors: { "hair-ponytail": "den", hoodie: "den" } };
  const second = Object.keys(outfit.colors).length;
  expect(second).toBe(2);
  const list = missingFrom(outfit, none, 50, cfg);
  expect(list[0]).toMatchObject({ request: { kind: "item", code: "hoodie" }, priceXu: cfg.items.hoodie!.priceXu });
  expect(list.some(({ request }) => request.code === "hair-ponytail")).toBe(false);
  expect(missingFrom(outfit, none, 1, cfg)[0]!.blocked).toMatch("Cần cấp");
});

it("bộ phối sẵn mua một lần, đổi một món thì món riêng của bộ không bán lẻ", () => {
  const code = Object.keys(cfg.presets).find((key) => cfg.presets[key]!.body === "nu")!;
  const outfit = presetOutfit(code, cfg);
  expect(outfitError(outfit, cfg)).toBeNull();
  expect(wornPreset(outfit, cfg)).toBe(code);
  expect(missingFrom(outfit, none, 50, cfg)).toEqual([expect.objectContaining({ request: { kind: "preset", code }, priceXu: cfg.presets[code]!.priceXu })]);
  const mixed = wearItem(outfit, "sneakers", cfg);
  expect(missingFrom(mixed, none, 50, cfg).some(({ blocked }) => blocked?.startsWith("Chỉ bán theo bộ"))).toBe(true);
});
