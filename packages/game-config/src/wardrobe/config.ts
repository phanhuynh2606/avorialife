import { z } from "zod";
import { AREA, CATALOG, PRESETS, PALETTES, fits, wornFiles } from "./catalog";

export const WARDROBE_BODY = { NAM: "nam", NU: "nu" } as const;
export const WARDROBE_SLOT = {
  HAIR: "hair",
  TOP: "top",
  BOTTOM: "bottom",
  DRESS: "dress",
  SHOES: "shoes",
  ACCESSORY: "accessory",
} as const;
const bodySchema = z.nativeEnum(WARDROBE_BODY);
type Body = z.infer<typeof bodySchema>;
const sale = {
  name: z.string().trim().min(1).max(80),
  priceXu: z.number().int().nonnegative().safe(),
  unlockLevel: z.number().int().min(1).max(100),
  enabled: z.boolean(),
};
const schema = z
  .object({
    items: z.record(
      z
        .object({
          ...sale,
          bodies: z.array(bodySchema),
          slot: z.nativeEnum(WARDROBE_SLOT),
          area: z.string().optional(),
          starter: z.boolean(),
          presetOnly: z.boolean(),
        })
        .strict(),
    ),
    presets: z.record(
      z
        .object({
          ...sale,
          body: bodySchema,
          items: z.array(z.string()),
          colors: z.record(z.string()),
        })
        .strict(),
    ),
    palettePriceXu: z
      .object({
        normal: sale.priceXu.positive(),
        special: sale.priceXu.positive(),
      })
      .strict(),
    specialPaletteItems: z.array(z.string()),
  })
  .strict();
export type WardrobeConfig = z.infer<typeof schema>;
export interface Wear {
  body: Body;
  items: string[];
  colors: Record<string, string>;
}
export function starterOutfit(body: Body): Wear {
  return {
    body,
    items: [
      body === "nam" ? "hair-fluffy" : "hair-ponytail",
      "tee-base",
      "joggers",
      "sandals-flipflop",
    ],
    colors: {},
  };
}
const catalogs = { nam: CATALOG.Nam!, nu: CATALOG["Nữ"]! };
const exclusive = [
  "aodai-hac",
  "tuxedo",
  "pin-polaris",
  "aodai-mai",
  "trousers-silk",
  "headpiece-mai",
  "shoes-stardust",
  "dress-galaxy",
  "tiara-astra",
  "shoes-celeste",
];
const prices: Record<string, number> = {
  hoodie: 600,
  cardigan: 650,
  bomber: 800,
  blazer: 900,
  sandals: 150,
  "hat-khandong": 400,
  "wings-butterfly": 2500,
  "wings-angel": 3000,
  headphones: 500,
  "bag-backpack": 550,
  "bag-tote": 450,
  "scarf-knit": 350,
  "watch-classic": 600,
};
const bySlot = {
  hair: 250,
  top: 350,
  bottom: 400,
  shoes: 500,
  dress: 450,
  accessory: 300,
};
const items: WardrobeConfig["items"] = {};
const presets: WardrobeConfig["presets"] = {};
const bundles: Record<Body, [string, number, number][]> = {
  nam: [
    ["hac-van", 3500, 6],
    ["da-yen", 4500, 14],
  ],
  nu: [
    ["mai-xuan", 3800, 6],
    ["ngan-ha", 5000, 18],
  ],
};
for (const body of Object.values(WARDROBE_BODY)) {
  const catalog = catalogs[body];
  for (const { slot, options } of catalog.slots)
    for (const [code, name] of Object.entries(options)) {
      if (!code) continue;
      if (items[code]) {
        items[code].bodies.push(body);
        continue;
      }
      const starter = starterOutfit(body).items.includes(code);
      const priceXu = starter ? 0 : (prices[code] ?? bySlot[slot]);
      items[code] = {
        slot,
        name,
        bodies: [body],
        starter,
        presetOnly: exclusive.includes(code),
        priceXu,
        enabled: true,
        unlockLevel:
          priceXu >= 2500
            ? priceXu === 3000
              ? 20
              : 16
            : Math.max(1, Math.floor(priceXu / 100)),
        ...(AREA[code] && { area: AREA[code] }),
      };
    }
  PRESETS[body === "nam" ? "Nam" : "Nữ"]!.forEach((p, i) => {
    const [code, priceXu, unlockLevel] = bundles[body][i]!;
    presets[code] = {
      body,
      name: p.name,
      items: wornFiles(catalog, p.outfit),
      colors: p.picked,
      priceXu,
      unlockLevel,
      enabled: true,
    };
  });
}
export const WARDROBE_CONFIG: WardrobeConfig = {
  items,
  presets,
  palettePriceXu: { normal: 100, special: 300 },
  specialPaletteItems: [...exclusive, "wings-angel", "wings-butterfly"],
};
export const palettesFor = (code: string) =>
  PALETTES[code.startsWith("hair-") ? "hair" : code] ?? [];
export function nearestPalette(code: string, hex: string) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return;
  let best: string | undefined,
    min = Infinity;
  for (const p of palettesFor(code)) {
    const color = Object.values(p.colors)[0];
    if (!color) continue;
    const distance = [1, 3, 5].reduce(
      (n, i) =>
        n +
        (parseInt(color.slice(i, i + 2), 16) -
          parseInt(hex.slice(i, i + 2), 16)) **
          2,
      0,
    );
    if (distance < min) {
      min = distance;
      best = p.id;
    }
  }
  return best;
}
function position(code: string, cfg: WardrobeConfig) {
  const item = cfg.items[code]!;
  return item.slot === "accessory" ? (item.area ?? code) : item.slot;
}
export function outfitError(
  { body, items, colors }: Wear,
  cfg = WARDROBE_CONFIG,
): string | null {
  const slots = new Set<string>();
  if (items.length > 16) return "Quá nhiều món";
  for (const code of items) {
    if (
      !Object.hasOwn(cfg.items, code) ||
      !cfg.items[code]?.bodies.includes(body)
    )
      return "Món không phù hợp nhân vật";
    const slot = position(code, cfg);
    if (slots.has(slot)) return "Trùng vị trí";
    slots.add(slot);
    if (!fits(catalogs[body], items, code))
      return "Các món không thể mặc cùng nhau";
  }
  const dress = slots.has("dress");
  if (
    !slots.has("hair") ||
    !slots.has("shoes") ||
    slots.has("top") === dress ||
    slots.has("bottom") === dress
  )
    return "Trang phục chưa đầy đủ hoặc bị chồng";
  for (const [code, id] of Object.entries(colors))
    if (!items.includes(code) || !palettesFor(code).some((p) => p.id === id))
      return "Màu không hợp lệ";
  return null;
}
export function resolveOutfit(input: Wear, cfg = WARDROBE_CONFIG): Wear {
  const result = starterOutfit(input.body);
  const chosen = new Map<string, string>();
  for (const code of [...input.items, ...result.items]) {
    if (
      !Object.hasOwn(cfg.items, code) ||
      !cfg.items[code]?.bodies.includes(input.body)
    )
      continue;
    const key = position(code, cfg);
    if (!chosen.has(key)) chosen.set(key, code);
  }
  if (chosen.has("dress")) {
    chosen.delete("top");
    chosen.delete("bottom");
  }
  const items = [...chosen.values()].filter((code) =>
    fits(catalogs[input.body], [...chosen.values()], code),
  );
  const colors = Object.fromEntries(
    Object.entries(input.colors).filter(
      ([code, id]) =>
        items.includes(code) && palettesFor(code).some((p) => p.id === id),
    ),
  );
  const fixed = { body: input.body, items, colors };
  return outfitError(fixed, cfg) ? result : fixed;
}
// Admin chỉ sửa dữ liệu bán hàng để món đã mua vẫn mặc được.
export const WardrobeSchema = schema.refine((cfg) => {
  if (
    Object.keys(cfg.items).length !== Object.keys(items).length ||
    Object.keys(cfg.presets).length !== Object.keys(presets).length
  )
    return false;
  for (const [code, base] of Object.entries(items)) {
    const item = cfg.items[code];
    if (
      !item ||
      item.slot !== base.slot ||
      item.area !== base.area ||
      item.starter !== base.starter ||
      item.presetOnly !== base.presetOnly ||
      item.bodies.join() !== base.bodies.join()
    )
      return false;
    if (
      item.starter
        ? item.priceXu !== 0 || item.unlockLevel !== 1
        : item.priceXu === 0
    )
      return false;
  }
  for (const [code, base] of Object.entries(presets)) {
    const preset = cfg.presets[code];
    if (
      !preset ||
      preset.body !== base.body ||
      preset.items.length !== base.items.length ||
      preset.items.some((v, i) => v !== base.items[i])
    )
      return false;
    // PostgreSQL có thể đổi thứ tự khóa của JSONB.
    if (
      Object.keys(preset.colors).length !== Object.keys(base.colors).length ||
      Object.entries(base.colors).some(
        ([item, id]) => preset.colors[item] !== id,
      )
    )
      return false;
    if (
      preset.unlockLevel < 6 ||
      preset.priceXu <=
        preset.items.reduce((sum, item) => sum + cfg.items[item]!.priceXu, 0)
    )
      return false;
  }
  return cfg.specialPaletteItems.every((code) =>
    Object.hasOwn(cfg.items, code),
  );
}, "Giữ nguyên cấu tạo trang phục và giá dương cho món bán");

export const LEGACY_BUNDLES: Record<string, string> = {
  male_01_aodai: "hac-van",
  female_01_aodai: "mai-xuan",
};
export function legacyBundle(preset: string) {
  return LEGACY_BUNDLES[preset];
}
export function legacyOutfit(
  preset: string,
  colors: Record<"hair" | "top" | "bottom", string>,
  cfg = WARDROBE_CONFIG,
): Wear {
  const code = legacyBundle(preset);
  const bundle = code && cfg.presets[code];
  if (bundle)
    return { body: bundle.body, items: bundle.items, colors: bundle.colors };
  const outfit = starterOutfit(preset.startsWith("female_") ? "nu" : "nam");
  for (const item of outfit.items) {
    const slot = cfg.items[item]!.slot;
    if (slot === "top" || slot === "bottom" || slot === "hair") {
      const id = nearestPalette(item, colors[slot]);
      if (id) outfit.colors[item] = id;
    }
  }
  return outfit;
}
