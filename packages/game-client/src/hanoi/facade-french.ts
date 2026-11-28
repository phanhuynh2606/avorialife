// Mặt tiền tân cổ điển Pháp khu Tràng Tiền: tầng trệt đá giả có rãnh ngang + cửa vòm kính trưng bày,
// tầng trên cửa sổ cao có chớp gỗ + mũ cửa, ban công sắt tầng 2, trụ áp tường giữa các nhịp, phào mái lớn + lan can con tiện.

/** Cùng chữ ký `add` trong frontage.ts: x dọc mặt tiền, y là tâm, z nhô ra phố. */
export type FacadeAdd = (
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  color: string,
  slot?: "solid" | "glass" | "lit",
) => void;

export const FRENCH_FACADE = {
  // tầng Pháp cao hơn nhà ống: trệt 4,2 m, tầng trên 3,6 m
  groundHeight: 4.2,
  floorHeight: 3.6,
  bay: 3.4,
  shutters: ["#2f5f45", "#3c6b4f", "#294f3f", "#4a6f5a"],
  iron: "#24282c",
  shopGlow: ["#f6dfaa", "#f1e4c6", "#f3d08e"],
} as const;

export interface FacadeOptions {
  width: number;
  height: number;
  wall: string;
  trim: string;
  /** Gần tuyến chính: thêm con tiện, nan chớp, răng cưa phào (xa thì bỏ cho nhẹ). */
  detailed: boolean;
  hash: (salt: number) => number;
  stories?: number;
  variant?: { door: number; windows: number; balcony: boolean };
}

/** Bóng đổ của rãnh/hốc: pha đen nhẹ vào màu tường. */
const darken = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1, 7), 16);
  const c = (s: number) => Math.round(((n >> s) & 255) * (1 - k));
  return `#${((c(16) << 16) | (c(8) << 8) | c(0)).toString(16).padStart(6, "0")}`;
};

export function frenchFacade(add: FacadeAdd, o: FacadeOptions) {
  const F = FRENCH_FACADE;
  const { width, height, wall, trim, detailed, hash, variant } = o;
  const G = Math.min(F.groundHeight, height * 0.45);
  const upper = Math.max(0, o.stories === undefined ? Math.floor((height - G - 0.9) / F.floorHeight) : o.stories - 1);
  const fh = upper ? (height - G - 0.9) / upper : 0;
  const bays = Math.max(1, Math.round(width / F.bay));
  const bw = width / bays;
  const shut = F.shutters[variant?.windows ?? Math.floor(hash(70) * F.shutters.length)]!;
  const groove = darken(wall, 0.18);

  // Tầng trệt đá giả: rãnh ngang mỗi 0,45 m + đế đá xám
  add(0, 0.3, 0.05, width, 0.6, 0.1, "#8b857a");
  for (let y = 0.9; y < G - 0.2; y += 0.45) add(0, y, 0.035, width, 0.04, 0.07, groove);
  // phào ngăn tầng trệt nhô ra như mái đua đá
  add(0, G + 0.12, 0.2, width + 0.1, 0.26, 0.4, trim);
  add(0, G - 0.06, 0.12, width, 0.1, 0.24, darken(trim, 0.08));

  for (let i = 0; i < bays; i++) {
    const x = -width / 2 + bw * (i + 0.5);
    // trụ áp tường chạy suốt chiều cao giữa các nhịp
    if (i > 0) {
      const px = -width / 2 + bw * i;
      add(px, G / 2, 0.09, 0.42, G, 0.18, trim);
      if (detailed) {
        // Đèn cầu tường gắn trên trụ đá giữa các nhịp showroom Pháp
        add(px, G * 0.66, 0.22, 0.14, 0.16, 0.14, "#f7e2a8", "lit");
      }
      if (upper) add(px, G + (height - G) / 2, 0.07, 0.3, height - G - 0.5, 0.14, trim);
    }

    // Cửa vòm tầng trệt: lòng kính trưng bày sáng ấm, vòm bậc thang 3 cấp + đá khoá đỉnh vòm
    const ow = Math.min(bw - 0.9, 2.3) * (variant ? 0.8 + variant.door * 0.1 : 1);
    const oh = G - 1.3;
    const glow = F.shopGlow[Math.floor(hash(80 + i) * F.shopGlow.length)]!;
    add(x, 0.2 + oh / 2, 0.03, ow, oh, 0.04, glow, "lit");
    add(x, 0.2 + oh * 0.72, 0.06, ow, 0.06, 0.04, F.iron); // song ngang cửa kính
    add(x, 0.2 + oh / 2, 0.06, 0.06, oh, 0.04, F.iron);
    if (detailed) {
      // Bậc tam cấp granite + tấm đá chân cửa & tay nắm đồng
      add(x, 0.08, 0.16, ow + 0.16, 0.16, 0.24, "#8b857a");
      add(x, 0.28, 0.07, ow * 0.94, 0.16, 0.04, F.iron);
      for (const s of [-1, 1]) add(x + s * 0.1, 0.2 + oh * 0.42, 0.09, 0.035, 0.42, 0.04, "#c8a454");
    }
    for (let k = 0; k < 3; k++) {
      const aw = ow * (0.86 - k * 0.24);
      add(x, 0.2 + oh + 0.12 + k * 0.17, 0.05, aw, 0.18, 0.08, glow, "lit");
    }
    add(x - ow / 2 - 0.09, 0.2 + oh / 2, 0.08, 0.16, oh + 0.4, 0.14, trim);
    add(x + ow / 2 + 0.09, 0.2 + oh / 2, 0.08, 0.16, oh + 0.4, 0.14, trim);
    add(x, 0.2 + oh + 0.62, 0.12, 0.34, 0.42, 0.2, trim); // đá khoá

    // Tầng trên: cửa sổ cao 1:2, khung đá, chớp gỗ 2 cánh, mũ cửa (tầng 2 mũ tam giác giả bằng 2 bậc)
    for (let f = 0; f < upper; f++) {
      const base = G + 0.25 + f * fh;
      const ww = Math.min(1.15, bw * 0.38) * (variant ? 0.8 + variant.windows * 0.1 : 1);
      const wh = Math.max(0.2, Math.min(2.3, fh - 0.9));
      const wy = base + 0.55 + wh / 2;
      const lit = hash(100 + f * 7 + i) < 0.4;
      add(x, wy, 0.03, ww, wh, 0.04, lit ? "#f5d790" : "#3c4a4c", lit ? "lit" : "glass");
      add(x, wy, 0.07, 0.05, wh, 0.03, trim);
      // khung đá quanh cửa + bậu có con-xon
      add(x - ww / 2 - 0.08, wy, 0.07, 0.14, wh + 0.1, 0.12, trim);
      add(x + ww / 2 + 0.08, wy, 0.07, 0.14, wh + 0.1, 0.12, trim);
      add(x, wy - wh / 2 - 0.07, 0.12, ww + 0.4, 0.12, 0.24, trim);
      // mũ cửa: tầng đầu (piano nobile) to 2 bậc, tầng trên 1 bậc
      add(x, wy + wh / 2 + 0.12, 0.13, ww + 0.5, 0.16, 0.26, trim);
      if (f === 0) add(x, wy + wh / 2 + 0.3, 0.1, ww + 0.2, 0.18, 0.2, trim);
      // chớp gỗ 2 cánh mở áp tường (60%) hoặc khép
      const open = hash(120 + f * 7 + i) < 0.6;
      for (const s of [-1, 1]) {
        const sx = open ? x + s * (ww / 2 + 0.16 + ww * 0.25) : x + s * ww * 0.25;
        add(sx, wy, open ? 0.06 : 0.09, ww * 0.48, wh, 0.04, shut);
        if (detailed)
          for (let y = wy - wh / 2 + 0.15; y < wy + wh / 2 - 0.1; y += 0.16)
            add(sx, y, open ? 0.085 : 0.115, ww * 0.44, 0.025, 0.02, darken(shut, 0.25));
      }

      // Ban công sắt tầng 2: sàn đá đua + lan can sắt hoa văn (thanh đứng dày + 2 thanh ngang)
      if (f === 0 && (variant?.balcony ?? true)) {
        const bwid = Math.min(bw - 0.3, ww + 1.3);
        add(x, base + 0.5, 0.35, bwid, 0.14, 0.7, trim);
        add(x, base + 0.38, 0.32, bwid * 0.9, 0.1, 0.55, darken(trim, 0.1));
        add(x, base + 1.52, 0.68, bwid, 0.05, 0.05, F.iron);
        add(x, base + 0.75, 0.68, bwid, 0.04, 0.04, F.iron);
        const bars = detailed ? Math.round(bwid / 0.11) : 4;
        for (let k = 0; k <= bars; k++) add(x - bwid / 2 + (k * bwid) / bars, base + 1.12, 0.68, 0.025, 0.8, 0.025, F.iron);
        for (const s of [-1, 1]) add(x + (s * bwid) / 2, base + 1.12, 0.35, 0.03, 0.8, 0.7, F.iron);
      }
    }
  }

  // Phào mái lớn: dải đỡ + răng cưa (dentil) + gờ đua; trên là lan can con tiện chạy dọc mái
  const top = height;
  add(0, top - 0.55, 0.1, width, 0.3, 0.2, trim);
  if (detailed) for (let dx = -width / 2 + 0.15; dx < width / 2; dx += 0.3) add(dx, top - 0.32, 0.22, 0.14, 0.16, 0.14, trim);
  add(0, top - 0.12, 0.3, width + 0.2, 0.24, 0.6, trim);
  add(0, top + 0.08, 0.32, width + 0.3, 0.08, 0.64, darken(trim, 0.08));
  // lan can mái: tay vịn + bệ + con tiện (xa thì làm tường lửng đặc)
  add(0, top + 0.2, 0.1, width, 0.14, 0.24, trim);
  add(0, top + 0.98, 0.1, width, 0.12, 0.28, trim);
  if (detailed) {
    for (let dx = -width / 2 + 0.12; dx < width / 2; dx += 0.22) add(dx, top + 0.6, 0.1, 0.09, 0.66, 0.09, trim);
    for (let i = 0; i <= bays; i++) add(-width / 2 + bw * i, top + 0.6, 0.1, 0.3, 0.9, 0.3, trim);
  } else add(0, top + 0.6, 0.06, width, 0.66, 0.12, darken(trim, 0.05));
}
