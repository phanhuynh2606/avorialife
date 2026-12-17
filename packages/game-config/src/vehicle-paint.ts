import { z } from "zod";
import type { VehicleDef } from "./world";

// Chỉ nối thêm lựa chọn vì chỉ số đã lưu trên xe.
export const PAINT_NAMES = [
  "Nguyên bản",
  "Đỏ anh đào",
  "Cam lửa",
  "Vàng nắng",
  "Xanh ngọc",
  "Xanh biển",
  "Tím nho",
  "Trắng tuyết",
  "Đen huyền",
  "Hồng đào",
  "Xanh rêu",
];
export const PAINT_COLORS = [
  "",
  "#bf1837",
  "#ff6611",
  "#ffcf25",
  "#17b9aa",
  "#2461d2",
  "#7837a7",
  "#f6f8fa",
  "#222328",
  "#ff91a6",
  "#536a42",
];
export const PAINT_FINISHES = ["Bóng", "Mờ satin", "Ngọc trai"];
export const PAINT_STRIPES = ["Không", "Hai sọc", "Targa", "Ba màu"];
export const RIM_NAMES = ["Nguyên bản", "Bạc", "Đồng", "Than chì"];
export const RIM_STYLES = [
  "Nguyên bản",
  "Nan thể thao",
  "Đa chấu lưới",
  "Mâm đúc cổ",
  "Offroad",
];
export const RIM_COLORS = ["", "#d1d5dc", "#b07749", "#444952"];
const choice = (options: string[]) =>
  z.number().int().min(0).lt(options.length);
export const VehiclePaintSchema = z
  .object({
    paint: choice(PAINT_COLORS),
    finish: choice(PAINT_FINISHES),
    stripe: choice(PAINT_STRIPES),
    rim: choice(RIM_COLORS),
    rimStyle: choice(RIM_STYLES).default(0),
  })
  .strict();
export type VehiclePaint = z.infer<typeof VehiclePaintSchema>;
export const FACTORY_PAINT: VehiclePaint = {
  paint: 0,
  finish: 0,
  stripe: 0,
  rim: 0,
  rimStyle: 0,
};
export function readVehiclePaint(value: unknown) {
  return VehiclePaintSchema.safeParse(value).data;
}
export const DEFAULT_PAINT_PERCENT = 5;
export const DEFAULT_PAINT_FLOOR = 500;
export function paintPrice(def: VehicleDef) {
  const cost = (price: number) =>
    Math.ceil((price * (def.paintPercent ?? DEFAULT_PAINT_PERCENT)) / 100);
  return {
    GOLD: def.priceXu
      ? cost(def.priceXu)
      : (def.paintFloor ?? DEFAULT_PAINT_FLOOR),
    GEMS: def.priceGems ? cost(def.priceGems) : null,
  };
}
