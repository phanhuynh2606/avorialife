import { expect, it } from "vitest";
import { outfitError, palettesFor, starterOutfit, WARDROBE_CONFIG as cfg } from "@avoria/game-config";
import { missingFrom, presetOutfit, sameOutfit, tailorOutfit, wearItem, wornPreset } from "../src/components/wardrobe/outfit-state";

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
  const saved = { ...starterOutfit("nu"), colors: { "hair-ponytail": "den" } };
  expect(tailorOutfit(outfit, saved, none, cfg)).toEqual(outfit);
  expect(missingFrom(mixed, none, 50, cfg).some(({ request }) => request.code === "hair-bun")).toBe(true);
  const fixed = tailorOutfit(mixed, saved, none, cfg);
  expect(outfitError(fixed, cfg)).toBeNull();
  expect(fixed.items).toContain("hair-ponytail");
  expect(fixed.colors).toEqual(saved.colors);
  expect(fixed.items).not.toContain("headpiece-mai");
  expect(missingFrom(fixed, none, 50, cfg).some(({ request }) => request.code === "hair-bun")).toBe(false);
  expect(tailorOutfit(mixed, saved, { ...none, items: [...none.items, "hair-bun"] }, cfg)).toEqual(mixed);
  expect(missingFrom(mixed, none, 50, cfg).some(({ blocked }) => blocked?.startsWith("Chỉ bán theo bộ"))).toBe(true);
});

it("so sánh theo món và màu thực tế, bỏ qua thứ tự và màu mặc định", () => {
  const saved = starterOutfit("nu");
  const hair = "hair-ponytail";
  const palettes = palettesFor(hair);
  const next = { ...saved, items: [...saved.items].reverse() };
  expect(sameOutfit(saved, { ...next, colors: { [hair]: palettes[0]!.id } })).toBe(true);
  expect(sameOutfit(saved, { ...next, colors: { [hair]: palettes[1]!.id } })).toBe(false);
});

it("bấm lại món đang mặc không gửi màu của món đã cởi", () => {
  const saved = starterOutfit("nu");
  expect(wearItem({ ...saved, colors: { hoodie: "den" } }, "hair-ponytail", cfg)).toEqual(saved);
});
