import type { SlotName } from "@avoria/game-config";

export type WardrobeTab = "preset" | SlotName;

export const TAILOR_TABS: readonly WardrobeTab[] = ["preset", "top", "bottom", "dress", "shoes", "accessory"];
export const SALON_TABS: readonly WardrobeTab[] = ["hair"];

export type WardrobeFrameId =
  | "full"
  | "head"
  | "ear"
  | "chest"
  | "back"
  | "legs"
  | "feet"
  | "watch"
  | "bracelet";

interface FrameSpec {
  label: string;
  center: readonly [number, number, number];
  /** Chiều cao vùng cần lấy nét (m), dùng cùng tỉ lệ fov=35 như scripts/wardrobe-photos.py. */
  height: number;
  way: readonly [number, number, number];
}

// Đồng bộ tọa độ bộ phận từ scripts/wardrobe-photos.py, nới nhẹ khung cận để hợp cả tỉ lệ gương dọc.
const FRAMES: Record<WardrobeFrameId, FrameSpec> = {
  full: { label: "Toàn thân", center: [0, 0.9, 0], height: 2.08, way: [0.38, 0.1, 0.95] },
  head: { label: "Đầu & Tóc", center: [0, 1.53, 0], height: 0.72, way: [0.42, 0.1, 0.9] },
  ear: { label: "Tai & Hoa tai", center: [0, 1.47, 0], height: 0.56, way: [0.85, 0.06, 0.65] },
  chest: { label: "Thân trên", center: [0, 1.1, 0], height: 0.98, way: [0.35, 0.1, 0.95] },
  back: { label: "Sau lưng", center: [0, 1.1, 0], height: 1.24, way: [0.55, 0.18, -0.85] },
  legs: { label: "Thân dưới", center: [0, 0.52, 0], height: 1.14, way: [0.4, 0.1, 0.92] },
  feet: { label: "Giày dép", center: [0, 0.14, 0.03], height: 0.68, way: [0.6, 0.42, 0.85] },
  watch: { label: "Cổ tay · Đồng hồ", center: [0.38, 0.87, 0.02], height: 0.46, way: [0.55, 0.18, 0.95] },
  bracelet: { label: "Cổ tay · Vòng tay", center: [-0.38, 0.87, 0.02], height: 0.46, way: [-0.55, 0.18, 0.95] },
};

const ACCESSORY_FRAME_PREFIXES: readonly [WardrobeFrameId, readonly string[]][] = [
  ["back", ["wings", "bag-backpack"]],
  ["chest", ["bag-tote", "scarf", "pin"]],
  ["watch", ["watch"]],
  ["bracelet", ["bracelet"]],
  ["ear", ["earrings"]],
];

export function accessoryFrameOf(code: string): WardrobeFrameId {
  for (const [frame, prefixes] of ACCESSORY_FRAME_PREFIXES) {
    if (prefixes.some((prefix) => code.startsWith(prefix))) return frame;
  }
  return "head";
}

export function frameForWardrobe(tab: WardrobeTab, itemCode?: string | null): WardrobeFrameId {
  if (tab === "preset" || tab === "dress") return "full";
  if (tab === "hair") return "head";
  if (tab === "top") return "chest";
  if (tab === "bottom") return "legs";
  if (tab === "shoes") return "feet";
  return itemCode ? accessoryFrameOf(itemCode) : "head";
}

export function frameLabel(frame: WardrobeFrameId): string {
  return FRAMES[frame].label;
}

/** Trả về [eyeX, eyeY, eyeZ, targetX, targetY, targetZ] cho Preview.tsx (fov=35). */
export function cameraViewForFrame(frame: WardrobeFrameId): [number, number, number, number, number, number] {
  const { center, height, way } = FRAMES[frame];
  const length = Math.hypot(way[0], way[1], way[2]);
  const dist = height * 1.586;
  return [
    center[0] + (way[0] / length) * dist,
    center[1] + (way[1] / length) * dist,
    center[2] + (way[2] / length) * dist,
    center[0],
    center[1],
    center[2],
  ];
}
