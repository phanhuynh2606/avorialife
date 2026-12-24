import type { BuyWardrobe, Outfit, Wardrobe } from "@avoria/contracts";
import { palettesFor, resolveOutfit, type WardrobeConfig } from "@avoria/game-config";

/** Mặc thêm hoặc cởi một món. Món mới luôn thắng món đang chiếm cùng chỗ; món không còn hợp tự cởi ra. */
export function wearItem(outfit: Outfit, code: string, cfg: WardrobeConfig): Outfit {
  const slot = cfg.items[code]?.slot;
  if (outfit.items.includes(code)) {
    // Chỉ phụ kiện cởi ra được; áo, quần, giày, tóc thì chọn món khác để thay. Cởi đầm thì trả về áo quần cho sẵn.
    if (slot !== "accessory" && slot !== "dress") return resolveOutfit(outfit, cfg);
    return resolveOutfit({ ...outfit, items: outfit.items.filter((item) => item !== code) }, cfg);
  }
  const rest = slot === "top" || slot === "bottom"
    ? outfit.items.filter((item) => cfg.items[item]?.slot !== "dress")
    : outfit.items;
  return resolveOutfit({ ...outfit, items: [code, ...rest] }, cfg);
}

export function presetOutfit(code: string, cfg: WardrobeConfig): Outfit {
  const { body, items, colors } = cfg.presets[code]!;
  return { body, items: [...items], colors: { ...colors } };
}

/** Bộ phối sẵn đang mặc nguyên vẹn, chưa đổi món hay màu nào. */
export function wornPreset(outfit: Outfit, cfg: WardrobeConfig) {
  return Object.keys(cfg.presets).find((code) => sameOutfit(cfg.presets[code]!, outfit));
}

export function sameOutfit(a: Outfit, b: Outfit) {
  return a.body === b.body && a.items.length === b.items.length &&
    a.items.every((item) => b.items.includes(item) && paletteId(a, item) === paletteId(b, item));
}

// Tiệm May không có tab tóc để bỏ kiểu tóc đang thử theo bộ.
export function tailorOutfit(next: Outfit, saved: Outfit, owned: Wardrobe, cfg: WardrobeConfig): Outfit {
  const hair = next.items.find((code) => cfg.items[code]?.slot === "hair");
  if (!hair || owned.items.includes(hair) || wornPreset(next, cfg)) return next;
  const original = saved.items.find((code) => cfg.items[code]?.slot === "hair");
  if (!original) return next;
  const colors = { ...next.colors };
  if (saved.colors[original]) colors[original] = saved.colors[original];
  return resolveOutfit({ ...next, items: next.items.map((code) => code === hair ? original : code), colors }, cfg);
}

export const paletteId = ({ colors }: Pick<Outfit, "colors">, item: string) => colors[item] ?? palettesFor(item)[0]?.id;

export const freeColors = (code: string, cfg: WardrobeConfig) => cfg.items[code]?.starter || cfg.items[code]?.slot === "hair";

export interface Missing {
  request: BuyWardrobe;
  name: string;
  priceXu: number;
  /** Lý do chưa mua được ngay. */
  blocked?: string;
}

/** Những gì còn phải mua để mặc được bộ này. Cả bộ phối sẵn tính một lần mua. */
export function missingFrom(outfit: Outfit, owned: Wardrobe, level: number, cfg: WardrobeConfig): Missing[] {
  const lock = (sale: { unlockLevel: number; enabled: boolean }) =>
    !sale.enabled ? "Đang ngừng bán" : level < sale.unlockLevel ? `Cần cấp ${sale.unlockLevel}` : undefined;
  const bundle = wornPreset(outfit, cfg);
  if (bundle && !owned.presets.includes(bundle)) {
    const preset = cfg.presets[bundle]!;
    const need = outfit.items.some((item) => !owned.items.includes(item) || cfg.items[item]!.presetOnly);
    if (need) return [{ request: { kind: "preset", code: bundle }, name: preset.name, priceXu: preset.priceXu, blocked: lock(preset) }];
  }
  return outfit.items.flatMap((code) => {
    const item = cfg.items[code]!;
    const list: Missing[] = [];
    if (!owned.items.includes(code)) {
      const from = item.presetOnly && Object.values(cfg.presets).find((preset) => preset.items.includes(code));
      list.push({ request: { kind: "item", code }, name: item.name, priceXu: item.priceXu, blocked: from ? `Chỉ bán theo bộ ${from.name}` : lock(item) });
    }
    const palettes = palettesFor(code);
    const id = outfit.colors[code];
    // Màu đầu tiên đi kèm món; đồ cho sẵn và tóc thì màu nào cũng miễn phí.
    if (id && id !== palettes[0]?.id && !freeColors(code, cfg) && !owned.palettes.includes(`${code}:${id}`)) {
      const special = cfg.specialPaletteItems.includes(code);
      list.push({
        request: { kind: "palette", code, palette: id },
        name: `${item.name} màu ${palettes.find((p) => p.id === id)?.name ?? id}`,
        priceXu: cfg.palettePriceXu[special ? "special" : "normal"],
        blocked: lock(item),
      });
    }
    return list;
  });
}
