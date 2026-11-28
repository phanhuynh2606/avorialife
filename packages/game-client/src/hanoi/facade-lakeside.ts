// Mặt tiền thương mại ven Hồ Gươm: kính trệt, nhịp ban công dài, phào ngang và sân thượng.
// Lê Thái Tổ: https://commons.wikimedia.org/wiki/File:Le_Thai_To_Street,_Hanoi,_9_March_2019.jpg
// Hàng Khay: https://commons.wikimedia.org/wiki/File:An_old_French_colonial_building_in_Hanoi_(1)_(37609063415).jpg
// 89 Đinh Tiên Hoàng: https://pop.culture.gouv.fr/notice/memoire/IVR11_20090000331
// Dãy cửa hàng đầu hồ: https://www.flickr.com/photos/tony_wasserman/4413184531
// Sân thượng Avalon: https://mytour.vn/en/blog/bai-viet/arrive-at-hanoi-and-enjoy-the-breathtaking-view-of-hoan-kiem-lake-from-the-heights-at-avalon-cafe-and-lounge-an-ideal-spot-for-relaxation-and-sightseeing.html

import type { FacadeAdd, FacadeOptions } from "./facade-french";
export type { FacadeAdd } from "./facade-french";

const LAKESIDE_FACADE = {
  // Giữ nhịp 3–6 tầng theo chiều cao có sẵn. Tầng trệt cao hơn để dành chỗ cho kính và biển hiệu.
  groundHeight: 4.2,
  floorHeight: 3.25,
  minStories: 3,
  maxStories: 6,
  bayWidth: 3.1,
  maxBays: 12,
  frenchShare: 0.25,
  terraceShare: 0.45,
  windowLightShare: 0.22,
  glass: "#496772",
  iron: "#333a3a",
  shopGlow: "#f1d5a6",
  shopSigns: ["#283937", "#592f33", "#2c343e", "#73563b"],
  signLettering: "#e6cd99",
  shutters: "#416552",
  umbrellaColors: ["#efe2c6", "#ac5145", "#59766a"],
  // Mép mái bám mặt tường, còn ô dù lùi vào mái để chừa khoảng trống trước phố.
  balconyDepth: 0.8,
  parapetHeight: 0.72,
  umbrellaHeight: 2.05,
  umbrellaWidth: 2.2,
  umbrellaZ: -1.25,
  salts: { french: 201, sign: 202, terrace: 203, umbrellas: 204, windows: 220 },
} as const;

export function lakesideFacade(add: FacadeAdd, o: FacadeOptions) {
  const F = LAKESIDE_FACADE;
  const { width, height, wall, trim, detailed, hash, variant } = o;
  const french = variant ? variant.windows === 0 : hash(F.salts.french) < F.frenchShare;
  const ground = Math.min(F.groundHeight, height * 0.42);
  const upper = o.stories === undefined ? Math.max(
    F.minStories - 1,
    Math.min(F.maxStories - 1, Math.round((height - ground) / F.floorHeight)),
  ) : Math.max(0, o.stories - 1);
  const floor = (height - ground) / Math.max(1, upper);
  const bays = Math.max(1, Math.min(F.maxBays, Math.round(width / F.bayWidth)));
  const bay = width / bays;
  const shopSign =
    F.shopSigns[Math.floor(hash(F.salts.sign) * F.shopSigns.length)]!;

  add(0, ground * 0.06, 0.06, width, ground * 0.12, 0.12, trim);
  add(0, ground * 0.94, 0.15, width, ground * 0.12, 0.3, trim);

  for (let i = 0; i < bays; i++) {
    const x = -width / 2 + bay * (i + 0.5);
    const shopWidth = bay * (variant ? 0.7 + variant.door * 0.08 : 0.86);
    add(
      x,
      ground * 0.43,
      0.06,
      shopWidth,
      ground * 0.62,
      0.08,
      F.shopGlow,
      "lit",
    );
    add(x, ground * 0.82, 0.09, shopWidth, ground * 0.15, 0.1, shopSign);
    if (detailed) {
      add(x, ground * 0.43, 0.115, bay * 0.025, ground * 0.62, 0.06, F.iron);
      add(x, ground * 0.66, 0.115, shopWidth, ground * 0.025, 0.06, F.iron);
      // Bậc thềm đá + tay nắm cửa kính đôi + mái hiên vải (~50% cửa hàng ven hồ)
      add(x, 0.07, 0.16, shopWidth * 0.94, 0.14, 0.22, trim);
      for (const s of [-1, 1]) {
        add(x + s * bay * 0.045, ground * 0.38, 0.14, bay * 0.014, ground * 0.18, 0.04, F.signLettering);
      }
      if (hash(F.salts.sign + 30 + i) < 0.5) {
        add(x, ground * 0.75, 0.28, shopWidth * 0.96, 0.06, 0.42, shopSign);
        add(x, ground * 0.71, 0.48, shopWidth * 0.96, 0.08, 0.04, F.signLettering);
      }
      add(
        x - bay * 0.23,
        ground * 0.82,
        0.15,
        bay * 0.08,
        ground * 0.075,
        0.035,
        F.signLettering,
      );
      add(
        x + bay * 0.06,
        ground * 0.82,
        0.15,
        bay * 0.36,
        ground * 0.035,
        0.035,
        F.signLettering,
      );
    }
  }

  for (let f = 0; f < upper; f++) {
    const base = ground + f * floor;
    const balcony = (variant?.balcony ?? true) && (!french || f === 0);
    const bandWidth = width * 0.94;
    add(
      0,
      base,
      balcony ? F.balconyDepth / 2 : 0.11,
      bandWidth,
      floor * 0.07,
      balcony ? F.balconyDepth : 0.22,
      trim,
    );
    if (balcony) {
      const railZ = F.balconyDepth - 0.04;
      add(
        0,
        base + floor * 0.31,
        railZ,
        bandWidth,
        floor * 0.035,
        0.08,
        F.iron,
      );
      if (!french) {
        add(
          0,
          base + floor * 0.17,
          railZ,
          bandWidth,
          floor * 0.26,
          0.045,
          F.glass,
          "glass",
        );
      } else if (!detailed) {
        add(
          0,
          base + floor * 0.14,
          railZ,
          bandWidth,
          floor * 0.2,
          0.065,
          F.iron,
        );
      }
    }

    for (let i = 0; i < bays; i++) {
      const x = -width / 2 + bay * (i + 0.5);
      const windowY = base + floor * 0.51;
      const windowWidth = bay * (french ? 0.39 : variant?.windows === 1 ? 0.62 : 0.79);
      const windowHeight = floor * (french ? 0.61 : 0.68);
      const lit =
        hash(F.salts.windows + f * F.maxBays + i) < F.windowLightShare;
      if (french) {
        // Khung đá và chớp xanh giữ dáng cửa đứng của các nhà kiểu Pháp–Đông Dương.
        add(
          x,
          windowY,
          0.04,
          bay * 0.48,
          windowHeight + floor * 0.08,
          0.1,
          trim,
        );
        add(
          x,
          windowY + windowHeight / 2 + floor * 0.06,
          0.11,
          bay * 0.66,
          floor * 0.07,
          0.22,
          trim,
        );
        add(
          x - bay * 0.31,
          windowY,
          0.06,
          bay * 0.14,
          windowHeight,
          0.1,
          F.shutters,
        );
        add(
          x + bay * 0.31,
          windowY,
          0.06,
          bay * 0.14,
          windowHeight,
          0.1,
          F.shutters,
        );
      }
      add(
        x,
        windowY,
        0.095,
        windowWidth,
        windowHeight,
        0.08,
        lit ? F.shopGlow : F.glass,
        lit ? "lit" : "glass",
      );
      if (detailed) {
        add(
          x,
          windowY,
          0.15,
          bay * 0.025,
          windowHeight,
          0.045,
          french ? trim : F.iron,
        );
        if (balcony) {
          const railZ = F.balconyDepth - 0.04;
          for (const offset of [-0.3, 0, 0.3]) {
            add(
              x + bay * offset,
              base + floor * 0.16,
              railZ,
              Math.min(0.06, bay * 0.04),
              floor * 0.29,
              0.05,
              F.iron,
            );
          }
        }
      }
    }
  }

  add(0, height - 0.11, 0.13, width, 0.22, 0.26, trim);
  add(
    0,
    height + F.parapetHeight / 2,
    -0.1,
    width,
    F.parapetHeight,
    0.22,
    wall,
  );
  add(0, height + F.parapetHeight, -0.1, width, 0.09, 0.3, trim);
  if (hash(F.salts.terrace) >= F.terraceShare) return;

  const umbrellas = width >= 2 * F.umbrellaWidth + 1 ? 2 : 1;
  const canopyWidth = Math.min(F.umbrellaWidth, (width / umbrellas) * 0.8);
  const canopyY = height + F.umbrellaHeight;
  const canopyZ = F.umbrellaZ;
  const colorIndex = Math.floor(
    hash(F.salts.umbrellas) * F.umbrellaColors.length,
  );
  for (let i = 0; i < umbrellas; i++) {
    const x = umbrellas === 1 ? 0 : width * (i - 0.5) * 0.48;
    const fabric =
      F.umbrellaColors[(colorIndex + i) % F.umbrellaColors.length]!;
    add(
      x,
      height + F.umbrellaHeight / 2,
      canopyZ,
      Math.min(0.08, canopyWidth),
      F.umbrellaHeight,
      0.08,
      F.iron,
    );
    add(x, canopyY, canopyZ, canopyWidth, 0.13, canopyWidth, fabric);
    add(
      x,
      canopyY + 0.13,
      canopyZ,
      canopyWidth * 0.64,
      0.14,
      canopyWidth * 0.64,
      fabric,
    );
    if (detailed) {
      add(
        x,
        height + 0.73,
        canopyZ,
        canopyWidth * 0.48,
        0.08,
        canopyWidth * 0.48,
        F.signLettering,
      );
    }
  }
}
