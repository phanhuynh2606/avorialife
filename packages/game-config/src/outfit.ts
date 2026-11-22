// Ngoại hình đầu tiên đồng nhất với mẫu Character trong game-client.
export const DEFAULT_APPEARANCE = {
  gender: "male",
  skin: "#f1c7a5",
  hair: "short",
  hairColor: "#2a211d",
} as const;

// Chỉ gồm đồ khởi đầu miễn phí; bổ sung giá và cấp mở khi PO chốt.
const colors = [
  "#f4f1ea",
  "#8a6a48",
  "#3f6fa8",
  "#3b5f8a",
  "#2d2a28",
  "#6b4a2c",
  "#e8d6a0",
  "#e98a8a",
  "#f2e2b8",
  "#7a4a2a",
  "#5f9a35",
];
export const DEFAULT_OUTFIT = {
  top: { style: "tee", color: "#f4f1ea" },
  bottom: { style: "shorts", color: "#8a6a48" },
  shoes: { style: "sandals", color: "#3f6fa8" },
} as const;
export const OUTFIT_CATALOG = [
  ...["tee", "tank", "longsleeve", "baba"].map((style) => ({
    itemCode: `top_${style}`,
    slot: "top",
    style,
    colors,
  })),
  ...["shorts", "pants", "skirt"].map((style) => ({
    itemCode: `bottom_${style}`,
    slot: "bottom",
    style,
    colors,
  })),
  ...["sandals", "boots"].map((style) => ({
    itemCode: `shoes_${style}`,
    slot: "shoes",
    style,
    colors,
  })),
  ...["nonla", "cap"].map((style) => ({
    itemCode: `hat_${style}`,
    slot: "hat",
    style,
    colors,
  })),
];

/** Đồ đang mặc (dòng character_equipment) → bộ trang phục; món lạ/màu lạ bỏ qua, ô trống lấy mặc định. API và realtime dùng chung. */
export function outfitFromEquipment(
  equipment: { slot: string; itemCode: string; color: string }[],
): Record<string, { style: string; color: string }> {
  const parts: Record<string, { style: string; color: string }> = { ...DEFAULT_OUTFIT };
  for (const entry of equipment) {
    const item = OUTFIT_CATALOG.find((c) => c.itemCode === entry.itemCode && c.slot === entry.slot);
    if (item && item.colors.includes(entry.color)) parts[entry.slot] = { style: item.style, color: entry.color };
  }
  return parts;
}
