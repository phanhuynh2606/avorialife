// Nhà ống Pháp–Việt quanh Nhà Thờ Lớn, với cửa hàng dưới các tầng ở.
// Nhà Thờ — nhịp nhà hẹp, biển hiệu và cửa kính: https://www.vietnameseiced.coffee/places/hanoi/cong-ca-phe-nha-tho/
// Ấu Triệu — dãy quán và mặt tiền cũ: https://dantri.com.vn/du-lich/co-hoa-phu-kin-pho-phuong-ha-noi-ruc-sang-trong-dip-le-29-20250822195818029.htm
// Góc Ấu Triệu – Lý Quốc Sư — cửa vòm và ban công sắt: https://cdn.hellodd.com/news/photo/202309/101882_320834_4157.jpg
// Nhà Chung – Nhà Thờ — hàng quán tầng trệt sát vỉa hè: https://vtv.vn/xa-hoi/ha-noi-tai-dien-tinh-trang-lan-chiem-via-he-long-duong-gay-un-tac-giao-thong-tren-pho-nha-tho-20231209004535887.htm

import type { FacadeAdd, FacadeOptions } from "./facade-french";

export const CATHEDRAL_FACADE = {
  // Nhịp hẹp và tầng trệt cao giữ dáng nhà ống trên chiều cao có sẵn từ OSM.
  groundHeight: 3.5,
  floorHeight: 2.95,
  maxUpperFloors: 4,
  bay: 3.2,
  roofBand: 0.24,
  // Mái vải và khung cửa đổi theo từng căn để phân biệt quán cà phê và tiệm nhỏ.
  shops: [
    {
      canvas: "#526451",
      stripe: "#d4c7a7",
      frame: "#534033",
      glow: "#edc78f",
      mullion: 0,
    },
    {
      canvas: "#894d43",
      stripe: "#dbc6a8",
      frame: "#493837",
      glow: "#efcca4",
      mullion: 0.14,
    },
    {
      canvas: "#c4ad91",
      stripe: null,
      frame: "#53504b",
      glow: "#eee3c9",
      mullion: 0.29,
    },
  ],
  canopyDepth: 0.68,
  canopySteps: 3,
  canopyStripes: 7,
  balconyDepth: 0.62,
  iron: "#343332",
  glass: "#434b4a",
  archChance: 0.28,
  archWidths: [0.78, 0.49, 0.2],
} as const;

export function cathedralFacade(add: FacadeAdd, opts: FacadeOptions) {
  const F = CATHEDRAL_FACADE;
  const { width, height, wall, trim, detailed, hash, variant } = opts;
  const ground = Math.min(F.groundHeight, height * 0.55);
  const roofBand = Math.min(F.roofBand, height * 0.08);
  const upperHeight = height - ground - roofBand;
  const upperFloors = opts.stories === undefined ? Math.min(
    F.maxUpperFloors,
    Math.max(1, Math.round(upperHeight / F.floorHeight)),
  ) : Math.max(0, opts.stories - 1);
  const floorHeight = upperHeight / Math.max(1, upperFloors);
  const bays = Math.max(1, Math.round(width / F.bay));
  const bayWidth = width / bays;
  const shop = F.shops[variant?.door ?? Math.floor(hash(40) * F.shops.length)]!;
  const pointed = variant ? variant.windows === 0 : hash(41) < F.archChance;

  add(0, height / 2, 0.015, width, height, 0.04, wall);
  add(0, ground + roofBand / 4, 0.08, width, roofBand / 2, 0.16, trim);
  add(0, height - roofBand / 2, 0.11, width, roofBand, 0.22, trim);

  for (let bay = 0; bay < bays; bay++) {
    const x = -width / 2 + bayWidth * (bay + 0.5);
    const shopWidth = bayWidth * 0.84;
    const shopHeight = ground * 0.64;
    const shopY = ground * 0.39;
    add(x, shopY, 0.045, shopWidth, shopHeight, 0.06, shop.frame);
    add(
      x,
      shopY,
      0.08,
      shopWidth * 0.91,
      shopHeight * 0.88,
      0.04,
      shop.glow,
      "lit",
    );
    add(
      x + shopWidth * shop.mullion,
      shopY,
      0.11,
      shopWidth * 0.035,
      shopHeight * 0.91,
      0.04,
      shop.frame,
    );
    add(
      x,
      ground * 0.9,
      0.08,
      shopWidth * 0.94,
      ground * 0.11,
      0.12,
      shop.frame,
    );
    if (detailed) {
      // Bậc thềm đá + chân cửa gỗ/sắt + đố ngang + đèn tường vàng ấm bên đố cửa
      add(x, 0.06, 0.14, shopWidth * 0.96, 0.12, 0.2, trim);
      add(x, shopY - shopHeight * 0.38, 0.11, shopWidth * 0.91, shopHeight * 0.14, 0.04, shop.frame);
      add(x, shopY + shopHeight * 0.24, 0.11, shopWidth * 0.91, shopHeight * 0.04, 0.04, shop.frame);
      add(x - shopWidth * 0.44, ground * 0.62, 0.14, 0.09, 0.16, 0.09, shop.glow, "lit");
    }

    // Ba bậc hộp hạ dần ra phố để gợi độ dốc của mái vải.
    const panelDepth = F.canopyDepth / F.canopySteps;
    const stripeWidth = shopWidth / F.canopyStripes;
    for (let step = 0; step < F.canopySteps; step++) {
      const z = panelDepth * (step + 0.5);
      const y = ground * (0.81 - step * 0.025);
      add(x, y, z, shopWidth, ground * 0.035, panelDepth, shop.canvas);
      if (detailed && shop.stripe) {
        for (let stripe = 1; stripe < F.canopyStripes; stripe += 2) {
          const sx = x - shopWidth / 2 + stripeWidth * (stripe + 0.5);
          add(
            sx,
            y + ground * 0.018,
            z,
            stripeWidth,
            ground * 0.01,
            panelDepth,
            shop.stripe,
          );
        }
      }
    }
    add(
      x,
      ground * 0.73,
      F.canopyDepth,
      shopWidth,
      ground * 0.065,
      0.05,
      shop.canvas,
    );

    for (let floor = 0; floor < upperFloors; floor++) {
      const base = ground + floor * floorHeight;
      const windowWidth = Math.min(1.28, bayWidth * 0.52) * (variant ? 0.8 + variant.windows * 0.1 : 1);
      const windowHeight = Math.min(1.85, floorHeight * 0.55);
      const sill = base + floorHeight * 0.18;
      const windowY = sill + windowHeight / 2;
      const arched = pointed && floor === 0;
      const frameDepth = 0.1;

      add(
        x,
        windowY,
        0.055,
        windowWidth * 1.14,
        windowHeight,
        frameDepth,
        trim,
      );
      add(x, windowY, 0.11, windowWidth, windowHeight, 0.04, F.glass, "glass");
      if (arched) {
        const stepHeight = floorHeight * 0.06;
        let step = 0;
        for (const scale of F.archWidths) {
          const y = sill + windowHeight + stepHeight * (step + 0.5);
          add(
            x,
            y,
            0.055,
            windowWidth * (scale + 0.14),
            stepHeight,
            frameDepth,
            trim,
          );
          add(
            x,
            y,
            0.11,
            windowWidth * scale,
            stepHeight,
            0.04,
            F.glass,
            "glass",
          );
          step++;
        }
      } else {
        add(
          x,
          sill + windowHeight,
          0.075,
          windowWidth * 1.22,
          floorHeight * 0.045,
          0.15,
          trim,
        );
      }
      if (detailed)
        add(
          x,
          windowY,
          0.135,
          windowWidth * 0.045,
          windowHeight,
          0.035,
          shop.frame,
        );
      add(x, sill, 0.1, windowWidth * 1.24, floorHeight * 0.045, 0.2, trim);

      if (floor === 0 && (variant?.balcony ?? true)) {
        const balconyWidth = Math.min(2.1, bayWidth * 0.78);
        const railHeight = Math.min(0.82, floorHeight * 0.39);
        const railY = sill + railHeight / 2;
        const bars = detailed ? 7 : 3;
        add(
          x,
          sill,
          F.balconyDepth / 2,
          balconyWidth,
          floorHeight * 0.06,
          F.balconyDepth,
          trim,
        );
        add(
          x,
          sill + railHeight,
          F.balconyDepth,
          balconyWidth,
          0.05,
          0.05,
          F.iron,
        );
        for (let bar = 0; bar < bars; bar++) {
          const offset = balconyWidth * ((bar + 0.5) / bars - 0.5);
          add(
            x + offset,
            railY,
            F.balconyDepth,
            Math.min(0.04, balconyWidth / bars),
            railHeight,
            0.035,
            F.iron,
          );
        }
        if (detailed) {
          for (const side of [-1, 1]) {
            const offset = side * balconyWidth * 0.46;
            add(
              x + offset,
              sill + railHeight,
              F.balconyDepth / 2,
              balconyWidth * 0.025,
              0.04,
              F.balconyDepth,
              F.iron,
            );
          }
        }
      }
    }
  }
}
