// Biệt thự phố Pháp phía Đông Hồ Gươm, tham chiếu tường vàng, chớp xanh, mái ngói và cổng:
// https://danviet.vn/can-canh-biet-thu-phap-co-duoc-trung-tu-chuan-bi-mo-cua-don-khach-o-ha-noi-2024012511343065-d841431.html
// https://thanhnien.vn/dien-mao-sau-tan-trang-cua-biet-thu-co-49-tran-hung-dao-sau-lan-gay-bao-mang-vi-185240129082206143.htm
// https://sunjinvietnam.vn/khanh-thanh-tru-so-51-tran-hung-dao-trai-tim-cua-gioi-van-hoc-nghe-thuat-nuoc-nha/
// https://special.nhandan.vn/dau-an-di-san-kien-truc-phap-hanoi/index.html
import type { FacadeAdd, FacadeOptions } from "./facade-french";

// Nhịp cửa cao và mái ngói có độ đua giữ dáng biệt thự khi nhìn từ phố.
// Chiều sâu hiên và hàng rào được giới hạn vì chỉ biết cạnh mặt tiền từ OSM.
const VILLA_FACADE = {
  thirdStoreyAt: 10.5,
  bayWidth: 3.3,
  maxSideBays: 3,
  wallCoat: "#d8ab5c",
  plinth: "#a08f76",
  shutters: ["#285b43", "#36684d"],
  shutterGroove: "#1e4634",
  glass: "#344645",
  glow: "#eed09b",
  terracotta: "#a24835",
  eave: "#784032",
  brick: "#a5684b",
  iron: "#2d3030",
  roofDepth: 3.6,
  roofFront: 0.52,
  roofSteps: [1, 0.91, 0.77, 0.63, 0.49],
  porchFront: 0.54,
  fenceZ: 0.66,
  fenceHeight: 1.35,
  postWidth: 0.34,
  maxGateWidth: 2.7,
  barSpacing: 0.24,
  maxBarsPerSpan: 24,
} as const;

export function villaFacade(add: FacadeAdd, opts: FacadeOptions) {
  const V = VILLA_FACADE;
  const { width, height, wall, trim, detailed, hash, variant } = opts;
  const storeys = opts.stories ?? (height < V.thirdStoreyAt ? 2 : 3);
  const floorHeight = height / storeys;
  const sideBays = Math.min(
    V.maxSideBays,
    Math.floor(width / (2 * V.bayWidth)),
  );
  const bayWidth = width / (2 * sideBays + 1);
  const shutter = hash(70) < 0.5 ? V.shutters[0] : V.shutters[1];

  add(0, height / 2, 0.015, width, height, 0.04, variant ? wall : V.wallCoat);
  add(0, 0.21, 0.055, width, 0.42, 0.12, V.plinth);
  for (let floor = 1; floor < storeys; floor++) {
    add(0, floor * floorHeight - 0.08, 0.08, width, 0.22, 0.16, wall);
  }
  for (let bay = -sideBays; bay <= sideBays; bay++) {
    const x = bay * bayWidth;
    const widthLimit = Math.min(1.24, bayWidth * 0.36);
    for (let floor = 0; floor < storeys; floor++) {
      const door = bay === 0 && floor === 0;
      const openingWidth = widthLimit * (variant ? 0.8 + (door ? variant.door : variant.windows) * 0.1 : 1);
      const openingHeight = floorHeight * (door ? 0.59 : 0.51);
      const bottom = floor * floorHeight + (door ? 0.2 : floorHeight * 0.24);
      const y = bottom + openingHeight / 2;
      const lit = hash(90 + (bay + sideBays) * 3 + floor) < 0.24;

      add(x, y, 0.049, openingWidth * 1.17, openingHeight + 0.14, 0.045, trim);
      add(
        x,
        y,
        0.076,
        openingWidth,
        openingHeight,
        0.028,
        lit ? V.glow : V.glass,
        lit ? "lit" : "glass",
      );
      add(x, y, 0.103, openingWidth * 0.045, openingHeight, 0.035, shutter);
      add(
        x,
        bottom + openingHeight + 0.1,
        0.09,
        openingWidth * 1.3,
        0.13,
        0.18,
        trim,
      );
      if (door) {
        if (detailed) {
          // Chân cánh cửa gỗ 2 cánh + tay nắm đồng cho lối vào chính biệt thự
          add(x, bottom + openingHeight * 0.18, 0.1, openingWidth * 0.92, openingHeight * 0.32, 0.03, shutter);
          for (const s of [-1, 1]) {
            add(x + s * openingWidth * 0.12, bottom + openingHeight * 0.48, 0.12, 0.035, 0.24, 0.03, "#c8a454");
          }
        }
        continue;
      }

      add(x, bottom - 0.04, 0.11, openingWidth * 1.28, 0.11, 0.22, trim);
      for (const side of [-1, 1]) {
        const leafX = x + side * openingWidth * 0.81;
        add(leafX, y, 0.071, openingWidth * 0.46, openingHeight, 0.05, shutter);
        if (detailed) {
          for (const groove of [-0.28, 0, 0.28]) {
            add(
              leafX,
              y + groove * openingHeight,
              0.1,
              openingWidth * 0.38,
              0.028,
              0.018,
              V.shutterGroove,
            );
          }
        }
      }
    }
  }

  // Hiên có hai cột và mái hắt ngói, chừa cửa chính giữa hai cột.
  const porchWidth = Math.min(3.7, bayWidth * 0.94);
  const porchHeight = floorHeight * 0.84;
  const columnWidth = Math.min(0.28, porchWidth * 0.09);
  add(0, 0.09, V.porchFront / 2, porchWidth, 0.18, V.porchFront, V.plinth);
  if (detailed) {
    // Bậc tam cấp đá trước hiên (giữ z + d/2 <= 0.72 theo chuẩn mặt tiền biệt thự)
    add(0, 0.05, V.porchFront + 0.09, porchWidth * 0.72, 0.1, 0.18, V.plinth);
  }
  for (const side of [-1, 1]) {
    const x = side * porchWidth * 0.41;
    add(x, porchHeight / 2, 0.39, columnWidth, porchHeight, 0.19, trim);
    if (detailed) {
      add(x, 0.24, 0.39, columnWidth * 1.4, 0.16, 0.24, trim);
      add(x, porchHeight - 0.08, 0.39, columnWidth * 1.4, 0.16, 0.24, trim);
      // Đèn lồng tường trên 2 cột hiên biệt thự
      add(x, porchHeight * 0.74, 0.54, 0.13, 0.2, 0.13, V.glow, "lit");
    }
  }
  add(0, porchHeight, V.porchFront / 2, porchWidth, 0.17, V.porchFront, trim);
  add(
    0,
    porchHeight + 0.15,
    V.porchFront / 2,
    porchWidth,
    0.14,
    V.porchFront,
    V.terracotta,
  );
  add(
    0,
    porchHeight + 0.27,
    V.porchFront * 0.39,
    porchWidth * 0.88,
    0.13,
    V.porchFront * 0.78,
    V.terracotta,
  );

  // Các bậc thu cả ngang lẫn sâu tạo dáng mái dốc, với diềm thấp nhô ra phố.
  const roofDepth = Math.min(V.roofDepth, width * 0.65);
  const roofZ = V.roofFront - roofDepth / 2;
  const roofStepHeight = Math.min(0.43, width * 0.055);
  add(0, height - 0.13, 0.14, width, 0.26, 0.29, trim);
  add(0, height - 0.065, roofZ, width, 0.13, roofDepth, V.eave);
  V.roofSteps.forEach((scale, step) => {
    add(
      0,
      height + (step + 0.5) * roofStepHeight,
      roofZ,
      width * scale,
      roofStepHeight,
      roofDepth * scale,
      V.terracotta,
    );
  });

  const postWidth = Math.min(V.postWidth, width * 0.09);
  const gateWidth = Math.min(V.maxGateWidth, width * 0.46);
  const gatePostX = (gateWidth + postWidth) / 2;
  const fenceWingWidth = width / 2 - gatePostX - postWidth / 2;
  const fenceHeight = Math.min(V.fenceHeight, floorHeight * 0.55);

  for (const side of [-1, 1]) {
    const x = side * gatePostX;
    add(
      x,
      fenceHeight * 0.61,
      V.fenceZ,
      postWidth,
      fenceHeight * 1.22,
      0.15,
      V.brick,
    );
    add(x, fenceHeight * 1.24, V.fenceZ, postWidth * 1.18, 0.1, 0.17, trim);
  }
  for (const [x, span, bottom, top] of [
    [-width / 2 + fenceWingWidth / 2, fenceWingWidth, 0.28, fenceHeight],
    [0, gateWidth, 0.1, fenceHeight * 1.08],
    [width / 2 - fenceWingWidth / 2, fenceWingWidth, 0.28, fenceHeight],
  ] as const) {
    if (x !== 0) add(x, bottom / 2, V.fenceZ, span, bottom, 0.15, V.brick);
    add(x, bottom + 0.04, V.fenceZ, span, 0.055, 0.047, V.iron);
    add(x, top - 0.08, V.fenceZ, span, 0.055, 0.047, V.iron);
    const bars = Math.min(
      detailed ? V.maxBarsPerSpan : 5,
      Math.ceil(span / V.barSpacing),
    );
    const pitch = span / bars;
    for (let bar = 0; bar < bars; bar++) {
      const barX = x - span / 2 + pitch * (bar + 0.5);
      add(
        barX,
        (top + bottom) / 2,
        V.fenceZ,
        Math.min(0.045, pitch * 0.55),
        top - bottom,
        0.04,
        V.iron,
      );
    }
  }
  add(
    0,
    fenceHeight * 0.57,
    V.fenceZ,
    Math.min(0.07, gateWidth * 0.08),
    fenceHeight * 0.99,
    0.055,
    V.iron,
  );
}
