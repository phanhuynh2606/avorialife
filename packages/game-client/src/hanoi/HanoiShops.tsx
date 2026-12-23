// Cửa hàng ở 4 cổng Hà Nội & 2 Tiệm Tiện Lợi bước vào được bên trong (Seamless Walk-In theo 2 bộ ảnh turnaround 4 góc).
import { useDispose } from "../hooks/use-dispose";
import { memo, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  HANOI_OFFSET,
  type HanoiConvenienceStoreDef,
} from "@avoria/game-config";
import { E, makeKit } from "../kit";
import { usePlayerPos } from "../hooks/use-player-pos";
import { extendBuildingBase } from "./geo-utils";

const COLORS = {
  plaster: "#e6b85c",
  plasterShade: "#d19d47",
  brick: "#b85a3a",
  brickDark: "#8f3f27",
  stone: "#b8aa93",
  stoneMoss: "#8c896a",
  tile: "#c44d31",
  tileRib: "#a63c24",
  wood: "#8b5e38",
  woodDark: "#5e3d23",
  woodLight: "#b58350",
  iron: "#3a3936",
  greenAwning: "#4a8b4f",
  greenShutter: "#4d8a50",
  greenDark: "#356639",
  ochreAwning: "#b8632d",
  ochreShutter: "#7c5234",
  brickFloor: "#b55d3c",
  clay: "#c46b3b",
  leaf: "#5b9639",
  burlap: "#c8a974",
  grain: "#e3b83a",
  cream: "#f0e4c8",
  red: "#cf4032",
  orange: "#e07b32",
  basket: "#c9953e",
  tomato: "#d63b2f",
  cabbage: "#88bc54",
  crate: "#476ba3",
  // Màu cửa hàng tiện lợi 24H (kiểu Circle/WinMart phố cổ)
  convWall: "#f2ece0",
  convRed: "#d63b2f",
  convGreen: "#2e8555",
  convOrange: "#e88a2e",
  convBlue: "#2b6cb0",
  convGlass: "#9ed0e0",
  convGlow: "#fff4cf",
  convFrame: "#3b444b",
  convTile: "#d8d3c8",
  convPink: "#d93b82",
  convSteel: "#b6bec4",
  convFloorWarm: "#d68d5c",
} as const;

type P = keyof typeof COLORS;

function mergeAll(entries: readonly (readonly [P, THREE.BufferGeometry])[]) {
  const geos = entries.map(([, g]) => g);
  const merged = mergeGeometries(geos);
  geos.forEach((g) => g.dispose());
  return merged;
}

/** Khung tường vàng phố cổ, bệ đá, mảng gạch lộ, mái ngói dốc và gờ đá đỉnh tường dùng chung cho 2 tiệm. */
function addMasonryShell(
  k: ReturnType<typeof makeKit<P>>,
  opts: {
    awningColor: P;
    shutterColor: P;
    shutterDark: P;
    seedOffset: number;
  },
) {
  const put = (
    p: P,
    g: THREE.BufferGeometry,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
    tone = 0.06,
  ) => k.add(p, g, [x, y, z], E(rx, ry, rz), tone);
  const B = (
    p: P,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) => put(p, k.box(w, h, d), x, y, z, rx, ry, rz);

  const W = 3.32;
  const D = 1.72;
  const H_FRONT = 2.68;
  const H_BACK = 3.48;
  const PLINTH_H = 0.16;

  // Bệ đá xếp khối quanh chân tiệm + nền gạch đỏ bên trong khoảng mở
  for (let i = 0; i < 6; i++) {
    const x = -W / 2 - 0.04 + (i + 0.5) * ((W + 0.08) / 6);
    B(i % 2 ? "stone" : "stoneMoss", (W + 0.06) / 6 - 0.02, PLINTH_H, 0.24, x, PLINTH_H / 2, D / 2 + 0.04);
  }
  B("stone", W + 0.14, PLINTH_H, D + 0.08, 0, PLINTH_H / 2, -0.02);
  B("brickFloor", 2.66, 0.03, 1.56, 0, PLINTH_H + 0.015, 0.06);

  // Tường hậu đặc cao tới mái sau
  B("plaster", W, H_BACK - PLINTH_H, 0.18, 0, PLINTH_H + (H_BACK - PLINTH_H) / 2, -D / 2 + 0.09);
  B("stoneMoss", W + 0.04, 0.22, 0.2, 0, PLINTH_H + 0.11, -D / 2 + 0.09);

  // Hai tường hồi hình thang dốc từ sau (H_BACK) ra trước (H_FRONT)
  const wallShape = new THREE.Shape([
    new THREE.Vector2(-D / 2, 0),
    new THREE.Vector2(D / 2, 0),
    new THREE.Vector2(D / 2, H_FRONT - PLINTH_H),
    new THREE.Vector2(-D / 2, H_BACK - PLINTH_H),
  ]);
  for (const s of [-1, 1]) {
    const wallGeo = new THREE.ExtrudeGeometry(wallShape, {
      depth: 0.22,
      bevelEnabled: false,
    }).rotateY(-Math.PI / 2);
    put("plaster", wallGeo, s * (W / 2) + (s > 0 ? 0 : 0.22), PLINTH_H, 0, 0, 0, 0, 0.05);
    // Chân tường rêu mốc dọc hông
    B("stoneMoss", 0.24, 0.22, D, s * (W / 2 - 0.11), PLINTH_H + 0.11, 0);
  }

  // Hai trụ mặt tiền + mảng tường trên cửa
  for (const s of [-1, 1]) {
    B("plaster", 0.34, H_FRONT - PLINTH_H, 0.24, s * (W / 2 - 0.17), PLINTH_H + (H_FRONT - PLINTH_H) / 2, D / 2 - 0.12);
    // Đấu cột đá nhẹ dưới gờ mái
    B("plasterShade", 0.38, 0.16, 0.28, s * (W / 2 - 0.17), H_FRONT - 0.08, D / 2 - 0.12);
  }
  B("plaster", W - 0.64, 0.52, 0.22, 0, H_FRONT - 0.26, D / 2 - 0.11);

  // Mảng gạch đỏ lộ vữa bong ở hông phải, hông trái, góc trên mặt tiền và lưng tường
  const patches: [number, number, number, number, number, number][] = [
    [W / 2 + 0.015, 0.95, 0.32, 0.03, 0.34, 0.38],
    [W / 2 + 0.015, 1.95, -0.35, 0.03, 0.28, 0.34],
    [W / 2 + 0.015, 0.62, -0.42, 0.03, 0.24, 0.3],
    [-W / 2 - 0.015, 1.35, 0.2, 0.03, 0.3, 0.36],
    [-W / 2 - 0.015, 0.72, -0.32, 0.03, 0.24, 0.28],
    [1.08, 2.38, D / 2 + 0.015, 0.32, 0.18, 0.03],
    [-1.12, 2.28, D / 2 + 0.015, 0.26, 0.14, 0.03],
    [0.55, 1.4, -D / 2 - 0.015, 0.42, 0.28, 0.03],
    [-0.68, 0.85, -D / 2 - 0.015, 0.36, 0.22, 0.03],
  ];
  patches.forEach(([x, y, z, w, h, d], idx) => {
    B(idx % 2 ? "brick" : "brickDark", w, h, d, x, y, z);
  });

  // Gờ đá đỉnh tường hai bên dốc theo mái + chóp bo tròn phía sau (đặc trưng nhà phố cổ)
  const slope = Math.atan2(H_BACK - H_FRONT, D);
  const roofLen = Math.hypot(D, H_BACK - H_FRONT);
  for (const s of [-1, 1]) {
    const cx = s * (W / 2 - 0.11);
    B("stone", 0.3, 0.16, roofLen + 0.14, cx, (H_FRONT + H_BACK) / 2 + 0.08, 0, slope, 0, 0);
    // Khối đá đầu trước và đỉnh sau
    B("stone", 0.34, 0.18, 0.34, cx, H_FRONT + 0.08, D / 2 - 0.04);
    B("stone", 0.34, 0.28, 0.34, cx, H_BACK + 0.14, -D / 2 + 0.04);
    put("stone", new THREE.CylinderGeometry(0.16, 0.16, 0.32, 10).rotateZ(Math.PI / 2), cx, H_BACK + 0.26, -D / 2 + 0.04);
  }

  // Mái ngói đỏ dốc về trước + các hàng sóng ngói ống
  const roofW = W - 0.48;
  B("tile", roofW, 0.1, roofLen + 0.08, 0, (H_FRONT + H_BACK) / 2 + 0.02, 0.02, slope, 0, 0);
  const cols = 13;
  for (let i = 0; i < cols; i++) {
    const x = -roofW / 2 + 0.11 + (i / (cols - 1)) * (roofW - 0.22);
    put(
      i % 2 ? "tile" : "tileRib",
      new THREE.CylinderGeometry(0.055, 0.06, roofLen + 0.12, 7).rotateX(Math.PI / 2 + slope),
      x,
      (H_FRONT + H_BACK) / 2 + 0.09,
      0.03,
    );
  }
  // Bậc ngói ngang tạo nhịp lợp
  for (let r = 0; r < 5; r++) {
    const t = (r + 0.5) / 5;
    const z = -D / 2 + 0.12 + t * (D - 0.14);
    const y = H_BACK - t * (H_BACK - H_FRONT) + 0.06;
    B("tileRib", roofW, 0.04, 0.09, 0, y, z, slope, 0, 0);
  }

  // Khung biển gỗ phía trên mái hiên + 4 đai sắt treo biển
  B("woodDark", 2.22, 0.46, 0.08, 0, 2.45, D / 2 + 0.03);
  B("wood", 2.08, 0.36, 0.09, 0, 2.45, D / 2 + 0.04);
  for (const bx of [-0.78, 0.78]) {
    B("iron", 0.06, 0.54, 0.11, bx, 2.45, D / 2 + 0.04);
  }

  // Mái hiên dốc + riềm lượn sóng + thanh gỗ chống chéo hai bên
  B(opts.awningColor, W - 0.12, 0.06, 0.88, 0, 2.13, D / 2 + 0.36, 0.22, 0, 0);
  const scallops = 11;
  for (let i = 0; i < scallops; i++) {
    const sx = -(W - 0.28) / 2 + (i / (scallops - 1)) * (W - 0.28);
    put(
      opts.awningColor,
      new THREE.CylinderGeometry(0.145, 0.145, 0.05, 8).rotateX(Math.PI / 2),
      sx,
      1.97,
      D / 2 + 0.77,
    );
  }
  for (const s of [-1, 1]) {
    B("woodDark", 0.06, 0.06, 0.78, s * (W / 2 - 0.28), 2.04, D / 2 + 0.34, 0.22, 0, 0);
    B("woodDark", 0.06, 0.52, 0.06, s * (W / 2 - 0.28), 1.88, D / 2 + 0.2, -0.65, 0, 0);
  }

  // Hai cánh cửa chớp gỗ gấp mở sang hai bên + bản lề sắt
  for (const s of [-1, 1]) {
    const baseX = s * (W / 2 - 0.33);
    // Cánh trong & cánh ngoài gấp chữ V nhẹ ra phía trước
    B(opts.shutterColor, 0.06, 1.84, 0.34, baseX, PLINTH_H + 0.94, D / 2 + 0.16, 0, s * 0.12, 0);
    B(opts.shutterDark, 0.06, 1.84, 0.28, baseX + s * 0.06, PLINTH_H + 0.94, D / 2 + 0.42, 0, -s * 0.18, 0);
    // Nan chớp ngang trên cửa
    for (let slat = 0; slat < 6; slat++) {
      B(opts.shutterDark, 0.08, 0.03, 0.24, baseX + s * 0.01, PLINTH_H + 1.05 + slat * 0.13, D / 2 + 0.17);
    }
    // Bản lề sắt
    for (const hy of [0.55, 1.15, 1.72]) {
      B("iron", 0.09, 0.08, 0.08, baseX + s * 0.03, hy, D / 2 + 0.3);
    }
  }

  // Khung gỗ lót bên trong hốc tiệm
  B("woodDark", 2.66, 1.98, 0.06, 0, PLINTH_H + 1.0, -D / 2 + 0.21);
  for (const s of [-1, 1]) {
    B("woodDark", 0.06, 1.98, D - 0.34, s * 1.31, PLINTH_H + 1.0, 0.02);
  }

  return { put, B, PLINTH_H, D };
}

/** Tiệm hạt giống theo ảnh mẫu reference-3q.png: kệ gói giống, quầy gỗ, 3 chậu cây con, 2 bao hạt, giỏ treo. */
function buildSeedShopGeometry() {
  const k = makeKit(COLORS, 41);
  const { put, B, PLINTH_H } = addMasonryShell(k, {
    awningColor: "greenAwning",
    shutterColor: "greenShutter",
    shutterDark: "greenDark",
    seedOffset: 0,
  });

  // Kệ gỗ hậu + kệ bên phải trưng bày gói hạt giống & hũ gốm
  for (const sy of [0.75, 1.22, 1.66]) {
    B("wood", 2.48, 0.05, 0.32, 0, PLINTH_H + sy, -0.52);
  }
  const packetColors: P[] = ["red", "leaf", "orange", "grain", "red"];
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 5; col++) {
      const px = -0.78 + col * 0.38;
      const py = PLINTH_H + (row === 0 ? 1.36 : 1.8);
      B("cream", 0.22, 0.26, 0.03, px, py, -0.45, -0.18, 0, 0);
      B(packetColors[(col + row * 2) % packetColors.length]!, 0.14, 0.13, 0.035, px, py, -0.43, -0.18, 0, 0);
    }
  }
  // Hũ gốm nhỏ trên kệ phải
  for (let i = 0; i < 3; i++) {
    put("clay", new THREE.CylinderGeometry(0.08, 0.065, 0.18, 8), 0.96, PLINTH_H + 0.86, -0.35 + i * 0.26);
    put("leaf", new THREE.SphereGeometry(0.09, 7, 5), 0.96, PLINTH_H + 1.0, -0.35 + i * 0.26);
  }

  // Quầy gỗ chính lệch trái + giá trưng bày gói giống 2 tầng nghiêng
  const cx = -0.34;
  const cz = 0.05;
  B("wood", 1.56, 0.78, 0.62, cx, PLINTH_H + 0.39, cz);
  B("woodLight", 1.66, 0.08, 0.7, cx, PLINTH_H + 0.8, cz);
  // Nan gỗ dọc mặt trước quầy
  for (let i = -3; i <= 3; i++) {
    B("woodDark", 0.03, 0.7, 0.03, cx + i * 0.2, PLINTH_H + 0.39, cz + 0.31);
  }
  // Hai hàng gói hạt giống nghiêng trên mặt quầy
  for (let tier = 0; tier < 2; tier++) {
    const ty = PLINTH_H + 0.97 + tier * 0.22;
    const tz = cz + 0.14 - tier * 0.16;
    B("woodDark", 1.32, 0.05, 0.14, cx - 0.05, ty - 0.1, tz);
    for (let i = 0; i < 5; i++) {
      const px = cx - 0.56 + i * 0.25;
      B("cream", 0.2, 0.24, 0.03, px, ty, tz, -0.32, 0, 0);
      B(packetColors[(i + tier) % packetColors.length]!, 0.12, 0.12, 0.035, px, ty, tz + 0.015, -0.32, 0, 0);
    }
  }
  // Chậu cây mini đặt góc phải mặt quầy
  put("clay", new THREE.CylinderGeometry(0.08, 0.06, 0.14, 8), cx + 0.68, PLINTH_H + 0.91, cz + 0.14);
  put("leaf", new THREE.SphereGeometry(0.09, 7, 5), cx + 0.68, PLINTH_H + 1.03, cz + 0.14);

  // 3 chậu đất nung trồng cây non phía trước bên trái quầy (cao giảm dần như ảnh mẫu)
  const pots: [number, number, number][] = [
    [-0.95, 0.24, 0.13],
    [-0.64, 0.21, 0.115],
    [-0.36, 0.17, 0.1],
  ];
  pots.forEach(([px, h, r]) => {
    const pz = 0.56;
    put("clay", new THREE.CylinderGeometry(r, r * 0.74, h, 10), px, PLINTH_H + h / 2, pz);
    put("clay", new THREE.CylinderGeometry(r * 1.08, r * 1.04, 0.04, 10), px, PLINTH_H + h - 0.01, pz);
    // Thân và 2 lá non vươn lên
    put("leaf", new THREE.CylinderGeometry(0.016, 0.02, h * 0.95, 6), px, PLINTH_H + h + h * 0.42, pz);
    put("leaf", new THREE.SphereGeometry(r * 0.72, 7, 5).scale(1.3, 0.5, 0.9), px - 0.06, PLINTH_H + h + h * 0.72, pz, 0.2, 0, 0.45);
    put("leaf", new THREE.SphereGeometry(r * 0.68, 7, 5).scale(1.3, 0.5, 0.9), px + 0.06, PLINTH_H + h + h * 0.85, pz, -0.2, 0, -0.45);
  });

  // 2 bao bố đựng hạt giống vàng góc phải phía trước
  for (const [sx, sz, h] of [
    [0.64, 0.34, 0.56],
    [0.98, 0.46, 0.46],
  ] as const) {
    put("burlap", new THREE.CylinderGeometry(0.17, 0.21, h, 10), sx, PLINTH_H + h / 2, sz);
    put("grain", new THREE.SphereGeometry(0.15, 8, 6).scale(1, 0.45, 1), sx, PLINTH_H + h - 0.01, sz);
  }

  // Giỏ mây treo dưới trần bên trái
  put("basket", new THREE.SphereGeometry(0.2, 10, 8).scale(1, 0.82, 1), -0.82, PLINTH_H + 1.56, 0.26);
  for (const dx of [-0.12, 0.12]) {
    B("woodLight", 0.025, 0.36, 0.025, -0.82 + dx * 0.6, PLINTH_H + 1.8, 0.26, 0, 0, -dx * 1.4);
  }

  return mergeAll(k.finish());
}

/** Tiệm thu mua nông sản đồng bộ kiến trúc phố cổ với Tiệm hạt giống: quầy cân, sọt rau củ, bao nông sản. */
function buildProduceShopGeometry() {
  const k = makeKit(COLORS, 73);
  const { put, B, PLINTH_H } = addMasonryShell(k, {
    awningColor: "ochreAwning",
    shutterColor: "ochreShutter",
    shutterDark: "woodDark",
    seedOffset: 10,
  });

  // Kệ gỗ hậu + thùng gỗ đựng nông sản
  for (const sy of [0.78, 1.35]) {
    B("wood", 2.48, 0.05, 0.34, 0, PLINTH_H + sy, -0.5);
  }
  for (let i = 0; i < 4; i++) {
    B("crate", 0.46, 0.24, 0.28, -0.78 + i * 0.52, PLINTH_H + 0.92, -0.48);
    put(i % 2 ? "tomato" : "grain", new THREE.SphereGeometry(0.16, 8, 6).scale(1.2, 0.55, 0.8), -0.78 + i * 0.52, PLINTH_H + 1.04, -0.48);
  }

  // Quầy thu mua gỗ + cân bàn cổ điển đặt trên mặt quầy
  B("wood", 1.56, 0.78, 0.62, 0.28, PLINTH_H + 0.39, 0.05);
  B("woodLight", 1.66, 0.08, 0.7, 0.28, PLINTH_H + 0.8, 0.05);
  for (let i = -3; i <= 3; i++) {
    B("woodDark", 0.03, 0.7, 0.03, 0.28 + i * 0.2, PLINTH_H + 0.39, 0.36);
  }
  // Cân đồng hồ + đĩa cân
  B("greenDark", 0.24, 0.28, 0.2, 0.05, PLINTH_H + 0.98, 0.08);
  B("cream", 0.16, 0.16, 0.03, 0.05, PLINTH_H + 1.0, 0.19);
  B("iron", 0.32, 0.03, 0.24, 0.05, PLINTH_H + 1.15, 0.08);
  // Khay nông sản vừa cân bên cạnh
  B("basket", 0.56, 0.14, 0.36, 0.65, PLINTH_H + 0.91, 0.08);
  put("cabbage", new THREE.SphereGeometry(0.13, 8, 6), 0.53, PLINTH_H + 1.04, 0.08);
  put("tomato", new THREE.SphereGeometry(0.11, 8, 6), 0.77, PLINTH_H + 1.02, 0.08);

  // Sọt tre đầy cà chua, cải xanh, ngô phía trước quầy
  const baskets: [number, number, P][] = [
    [-0.88, 0.42, "tomato"],
    [-0.42, 0.52, "cabbage"],
    [0.08, 0.54, "grain"],
  ];
  baskets.forEach(([bx, bz, fill]) => {
    put("basket", new THREE.CylinderGeometry(0.22, 0.17, 0.28, 10), bx, PLINTH_H + 0.14, bz);
    for (let j = 0; j < 4; j++) {
      const a = (j / 4) * Math.PI * 2;
      put(fill, new THREE.SphereGeometry(0.085, 7, 5), bx + Math.cos(a) * 0.09, PLINTH_H + 0.3, bz + Math.sin(a) * 0.09);
    }
    put(fill, new THREE.SphereGeometry(0.09, 7, 5), bx, PLINTH_H + 0.35, bz);
  });

  // Bao tải nông sản xếp góc trái
  for (const [sx, sz, h] of [
    [-0.95, -0.05, 0.58],
    [-0.64, 0.02, 0.48],
  ] as const) {
    put("burlap", new THREE.CylinderGeometry(0.17, 0.21, h, 10), sx, PLINTH_H + h / 2, sz);
    put("orange", new THREE.SphereGeometry(0.14, 8, 6).scale(1, 0.45, 1), sx, PLINTH_H + h - 0.01, sz);
  }

  return mergeAll(k.finish());
}

/** Nội thất bước vào được dùng chung cho cả 2 Tiệm Tiện Lợi (sàn gạch ấm, kệ snack, tủ mát 2 cánh, quầy thu ngân + POS). */
function addWalkInInterior(
  k: ReturnType<typeof makeKit<P>>,
  W: number,
  D: number,
  wallColor: P,
) {
  const put = (
    p: P,
    g: THREE.BufferGeometry,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) => k.add(p, g, [x, y, z], E(rx, ry, rz), 0.04);
  const B = (
    p: P,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    rx = 0,
  ) => put(p, k.box(w, h, d), x, y, z, rx);

  const H = 3.05;
  const doorHalf = 1.05;
  const sideW = W / 2 - doorHalf;

  // Bệ vỉa hè lát gạch + sàn gạch đỏ ấm bên trong tiệm
  B("stone", W + 0.9, 0.12, D + 1.5, 0, 0.06, 0.35);
  B("convFloorWarm", W - 0.36, 0.04, D - 0.32, 0, 0.13, 0);

  // Tường hậu + 2 tường hông (khớp STORE_WALL_OBSTACLES dày 0.24 m)
  B(wallColor, W, H, 0.22, 0, H / 2 + 0.1, -D / 2 + 0.11);
  for (const s of [-1, 1]) {
    B(wallColor, 0.22, H, D, s * (W / 2 - 0.11), H / 2 + 0.1, 0);
  }

  // Khung nhôm + vách kính lớn hai bên cửa trượt mở ở giữa (rộng 2.1 m)
  for (const x of [-W / 2 + 0.12, -doorHalf, doorHalf, W / 2 - 0.12]) {
    B("convFrame", 0.1, 2.52, 0.14, x, 1.38, D / 2 - 0.08);
  }
  B("convFrame", W - 0.2, 0.1, 0.14, 0, 2.6, D / 2 - 0.08);
  for (const s of [-1, 1]) {
    const cx = s * (doorHalf + sideW / 2);
    B(wallColor, sideW - 0.08, 0.48, 0.14, cx, 0.36, D / 2 - 0.08);
    B("convGlass", sideW - 0.14, 1.9, 0.04, cx, 1.58, D / 2 - 0.08);
  }

  // Kệ snack 3 tầng sát tường trái (chừa lối đi giữa rộng > 2.2 m)
  const goods: P[] = ["convRed", "convOrange", "convGreen", "convBlue", "grain", "cream"];
  for (let tier = 0; tier < 3; tier++) {
    const sy = 0.65 + tier * 0.56;
    B("convFrame", 0.42, 0.05, 2.4, -W / 2 + 0.44, sy, -0.2);
    for (let col = 0; col < 6; col++) {
      const gz = -1.2 + col * 0.4;
      B(goods[(col + tier * 2) % goods.length]!, 0.22, 0.32, 0.26, -W / 2 + 0.44, sy + 0.19, gz);
    }
  }

  // Tủ mát nước ngọt 2 cánh sáng đèn đặt sát tường hậu lệch trái
  B("convWall", 1.55, 2.2, 0.52, -0.55, 1.22, -D / 2 + 0.48);
  B("convGlow", 1.38, 1.65, 0.06, -0.55, 1.34, -D / 2 + 0.74);
  for (let row = 0; row < 4; row++) {
    const ry = 0.72 + row * 0.37;
    for (let col = 0; col < 5; col++) {
      put(
        goods[(col + row) % goods.length]!,
        new THREE.CylinderGeometry(0.05, 0.05, 0.22, 7),
        -1.08 + col * 0.26,
        ry,
        -D / 2 + 0.78,
      );
    }
  }

  // Quầy thu ngân gỗ + máy POS góc phải bên trong (lối giữa hoàn toàn trống)
  B("wood", 1.45, 0.94, 0.62, 1.85, 0.6, -0.75);
  B("woodLight", 1.52, 0.08, 0.68, 1.85, 1.1, -0.75);
  B("convFrame", 0.36, 0.28, 0.22, 1.72, 1.28, -0.75);
  // Kệ nhỏ sau lưng quầy
  for (let tier = 0; tier < 3; tier++) {
    B("wood", 1.2, 0.05, 0.28, 1.9, 0.75 + tier * 0.55, -D / 2 + 0.36);
  }

  // Cửa sắt mặt sau + cục nóng điều hòa (khớp mặt hậu cả 2 turnaround)
  B("convFrame", 0.95, 2.05, 0.06, 0.65, 1.15, -D / 2 - 0.02);
  B("convSteel", 0.85, 1.95, 0.07, 0.65, 1.15, -D / 2 - 0.03);

  return { put, B, H };
}

/** Bản 1 tầng Phố Cổ (khớp ảnh turnaround 1): tường vàng bong gạch, cửa chớp xanh + mái ngói hông, xe bánh mì, tủ kem, hoa giấy. */
function buildOldQuarterStoreGeometry() {
  const W = 6.2;
  const D = 4.0;
  const baseK = makeKit(COLORS, 101);
  const { put, B, H } = addWalkInInterior(baseK, W, D, "plaster");

  // Chân tường rêu & mảng gạch đỏ lộ vữa bong ở hông phải & lưng tường
  for (const s of [-1, 1]) {
    B("stoneMoss", 0.24, 0.24, D, s * (W / 2 - 0.11), 0.24, 0);
  }
  B("brick", 0.04, 0.36, 0.42, W / 2 + 0.01, 0.68, -0.7);
  B("brickDark", 0.04, 0.3, 0.36, W / 2 + 0.01, 1.85, 0.9);
  B("brick", 0.48, 0.36, 0.04, -1.6, 1.2, -D / 2 - 0.02);
  B("brickDark", 0.42, 0.28, 0.04, 2.1, 0.72, -D / 2 - 0.02);

  // Hông phải: cửa chớp gỗ xanh dưới mái ngói đỏ nhỏ
  B("greenShutter", 0.08, 1.18, 1.05, W / 2 + 0.02, 1.55, -0.15);
  B("greenDark", 0.1, 0.06, 1.08, W / 2 + 0.03, 1.55, -0.15);
  B("tile", 0.56, 0.08, 1.48, W / 2 + 0.24, 2.38, -0.15, 0);
  B("woodDark", 0.44, 0.06, 0.06, W / 2 + 0.2, 2.18, -0.78);
  B("woodDark", 0.44, 0.06, 0.06, W / 2 + 0.2, 2.18, 0.48);

  // Cục nóng điều hòa mặt sau
  B("cream", 0.72, 0.52, 0.28, 1.85, 2.25, -D / 2 - 0.16);
  put("convFrame", new THREE.CylinderGeometry(0.18, 0.18, 0.04, 10).rotateX(Math.PI / 2), 1.72, 2.25, -D / 2 - 0.31);

  // Hiên trước bên trái: Xe bánh mì kính có bánh xe
  const bx = -2.35;
  const bz = D / 2 + 0.52;
  B("convSteel", 1.15, 0.85, 0.58, bx, 0.62, bz);
  B("convOrange", 1.05, 0.68, 0.6, bx, 0.62, bz);
  B("convGlass", 1.08, 0.65, 0.52, bx, 1.38, bz);
  B("convSteel", 1.24, 0.08, 0.66, bx, 1.76, bz);
  for (let i = 0; i < 4; i++) {
    B("grain", 0.16, 0.09, 0.28, bx - 0.34 + i * 0.22, 1.46, bz);
  }
  for (const dx of [-0.42, 0.42]) {
    put("convFrame", new THREE.CylinderGeometry(0.16, 0.16, 0.06, 10).rotateZ(Math.PI / 2), bx + dx, 0.22, bz + 0.24);
  }

  // Tủ kem kính + thùng đá xanh đặt phía trái cửa trượt
  B("convWall", 1.1, 0.76, 0.56, -1.15, 0.5, D / 2 + 0.48);
  B("convRed", 1.12, 0.14, 0.58, -1.15, 0.82, D / 2 + 0.48);
  B("convGlass", 1.02, 0.14, 0.5, -1.15, 0.94, D / 2 + 0.48);
  B("convBlue", 0.58, 0.48, 0.42, -0.25, 0.36, D / 2 + 0.52);
  B("cream", 0.62, 0.07, 0.46, -0.25, 0.63, D / 2 + 0.52);

  // Chậu hoa giấy hồng góc phải hiên trước
  put("clay", new THREE.CylinderGeometry(0.24, 0.17, 0.42, 10), 2.42, 0.33, D / 2 + 0.46);
  put("leaf", new THREE.SphereGeometry(0.36, 8, 6), 2.42, 0.88, D / 2 + 0.46);
  for (const [dx, dy, dz] of [
    [-0.18, 0.15, 0.16],
    [0.18, 0.22, 0.12],
    [0, 0.32, -0.05],
    [-0.12, 0.04, -0.16],
  ] as const) {
    put("convPink", new THREE.SphereGeometry(0.16, 7, 5), 2.42 + dx, 0.92 + dy, D / 2 + 0.46 + dz);
  }

  // Phần mái + biển hiệu hộp đèn + 3 đèn chụp + mái hiên sọc (tự ẩn khi bước vào trong!)
  const upperK = makeKit(COLORS, 102);
  const uPut = (p: P, g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0) =>
    upperK.add(p, g, [x, y, z], E(rx, 0, 0), 0.04);
  const uB = (p: P, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0) =>
    uPut(p, upperK.box(w, h, d), x, y, z, rx);

  uB("plaster", W + 0.12, 0.24, D + 0.16, 0, H + 0.2, 0);
  uB("plasterShade", W + 0.22, 0.16, D + 0.24, 0, H + 0.38, 0);
  // Biển 3 sọc đỏ-trắng-xanh-cam bo góc phải
  uB("convRed", W - 0.1, 0.62, 0.26, 0, H - 0.12, D / 2 + 0.12);
  uB("convOrange", W - 0.06, 0.07, 0.28, 0, H + 0.22, D / 2 + 0.13);
  uB("cream", W - 0.06, 0.06, 0.28, 0, H - 0.44, D / 2 + 0.13);
  uB("convGreen", W - 0.06, 0.12, 0.28, 0, H - 0.53, D / 2 + 0.13);
  // 3 đèn chụp cổ điển trên nóc biển
  for (const lx of [-1.9, 0, 1.9]) {
    uB("convFrame", 0.06, 0.28, 0.34, lx, H + 0.46, D / 2 + 0.14);
    uPut("greenDark", new THREE.ConeGeometry(0.2, 0.18, 10), lx, H + 0.34, D / 2 + 0.32);
    uPut("convGlow", new THREE.SphereGeometry(0.08, 7, 5), lx, H + 0.25, D / 2 + 0.32);
  }
  // Mái hiên sọc xanh-cam-trắng dốc phía trước
  const stripes = 11;
  const sw = (W - 0.1) / stripes;
  const stripeColors: P[] = ["greenAwning", "cream", "convOrange", "cream"];
  for (let i = 0; i < stripes; i++) {
    const sx = -(W - 0.1) / 2 + (i + 0.5) * sw;
    uB(stripeColors[i % stripeColors.length]!, sw + 0.005, 0.07, 0.85, sx, H - 0.72, D / 2 + 0.48, 0.24);
  }
  // Dây leo xanh rủ nhẹ trên gờ mái
  uPut("leaf", new THREE.SphereGeometry(0.24, 7, 5).scale(1.4, 0.7, 0.8), W / 2 - 0.1, H + 0.32, -0.6);

  return {
    base: mergeAll(baseK.finish()),
    upper: mergeAll(upperK.finish()),
  };
}

/** Bản 2 tầng Đô Thị kiểu Circle K (khớp ảnh turnaround 2): tầng 1 kính hiện đại + tầng 2 ban công hoa giấy & bồn nước inox. */
function buildCircle2FStoreGeometry() {
  const W = 6.2;
  const D = 4.0;
  const baseK = makeKit(COLORS, 111);
  const { B, H } = addWalkInInterior(baseK, W, D, "convWall");

  // Ô cửa sổ phụ bên hông phải tầng 1 & ống nước mặt sau
  B("convFrame", 0.08, 0.95, 1.1, W / 2 + 0.01, 1.55, 0.2);
  B("convGlass", 0.09, 0.82, 0.96, W / 2 + 0.02, 1.55, 0.2);
  B("convSteel", 0.06, 2.7, 0.06, -2.5, 1.5, -D / 2 - 0.05);

  // Hiên trước bên trái: Thùng rác đỏ + Tủ hâm bánh mì inox + 2 ghế nhựa đỏ
  B("convRed", 0.42, 0.72, 0.42, -2.75, 0.48, D / 2 + 0.46);
  B("convSteel", 1.05, 1.38, 0.56, -1.85, 0.81, D / 2 + 0.48);
  B("convGlass", 0.95, 0.62, 0.58, -1.85, 1.1, D / 2 + 0.48);
  for (const gx of [-0.95, -0.55]) {
    B("convRed", 0.32, 0.38, 0.32, gx, 0.31, D / 2 + 0.52);
  }
  // Tủ kem kính bên phải hiên trước
  B("convWall", 1.25, 0.78, 0.58, 2.15, 0.51, D / 2 + 0.48);
  B("convBlue", 1.27, 0.22, 0.6, 2.15, 0.26, D / 2 + 0.48);
  B("convGlass", 1.18, 0.14, 0.52, 2.15, 0.95, D / 2 + 0.48);

  // Phần biển hiệu Circle K + toàn bộ Tầng 2 + ban công + bồn nước (tự ẩn khi bước vào tầng 1!)
  const upperK = makeKit(COLORS, 112);
  const uPut = (p: P, g: THREE.BufferGeometry, x: number, y: number, z: number) =>
    upperK.add(p, g, [x, y, z], E(0, 0, 0), 0.04);
  const uB = (p: P, w: number, h: number, d: number, x: number, y: number, z: number) =>
    uPut(p, upperK.box(w, h, d), x, y, z);

  // Biển hộp đèn đỏ-trắng-cam bo chạy vòng sang hông phải
  uB("convRed", W + 0.18, 0.56, 0.28, 0, H - 0.05, D / 2 + 0.12);
  uB("cream", W + 0.2, 0.1, 0.3, 0, H - 0.38, D / 2 + 0.13);
  uB("convOrange", W + 0.2, 0.12, 0.3, 0, H - 0.49, D / 2 + 0.13);
  // Nối biển sang hông phải
  uB("convRed", 0.14, 0.56, D + 0.12, W / 2 + 0.06, H - 0.05, 0);
  uB("convOrange", 0.16, 0.12, D + 0.14, W / 2 + 0.06, H - 0.49, 0);

  // Khối tầng 2 (y từ H+0.25 đến H+3.0)
  const y2 = H + 0.25;
  const h2 = 2.65;
  uB("convWall", W + 0.1, 0.22, D + 0.2, 0, y2 + 0.11, 0);
  uB("convWall", W, h2, D - 0.9, 0, y2 + 0.2 + h2 / 2, -0.45);
  // Cửa kính tầng 2 sáng đèn ấm
  uB("convFrame", 3.6, 2.0, 0.12, 0, y2 + 1.25, D / 2 - 0.9);
  uB("convGlow", 3.36, 1.82, 0.08, 0, y2 + 1.25, D / 2 - 0.87);
  // Lan can ban công tầng 2 + hoa giấy + cây xanh
  uB("convFrame", W - 0.4, 0.08, 0.08, 0, y2 + 1.05, D / 2 - 0.04);
  uB("convGlass", W - 0.5, 0.72, 0.04, 0, y2 + 0.65, D / 2 - 0.04);
  uPut("convPink", new THREE.SphereGeometry(0.45, 8, 6).scale(1.5, 0.8, 0.8), -2.1, y2 + 1.15, D / 2 - 0.05);
  uPut("leaf", new THREE.SphereGeometry(0.42, 8, 6).scale(1.4, 0.9, 0.8), -1.1, y2 + 1.05, D / 2 - 0.05);
  uPut("leaf", new THREE.SphereGeometry(0.46, 8, 6).scale(1.1, 1.2, 0.8), 1.9, y2 + 1.25, D / 2 - 0.22);

  // Cục nóng điều hòa + sân thượng có gờ + bồn nước inox
  uB("cream", 0.7, 0.5, 0.28, 2.35, y2 + 2.0, D / 2 - 0.5);
  uB("convWall", W + 0.14, 0.38, D + 0.18, 0, y2 + h2 + 0.36, 0);
  uPut("convSteel", new THREE.CylinderGeometry(0.46, 0.46, 0.82, 12), 1.75, y2 + h2 + 0.95, -0.5);
  uPut("convFrame", new THREE.CylinderGeometry(0.48, 0.48, 0.08, 12), 1.75, y2 + h2 + 0.55, -0.5);

  return {
    base: mergeAll(baseK.finish()),
    upper: mergeAll(upperK.finish()),
  };
}

/** Tường tiệm chắn camera, để lùi vào tiệm không chỉ thấy mặt sau bức tường. */
const CAMERA_BLOCK = { camBlock: true };

/** Tiệm tiện lợi bước thẳng vào bên trong (Cách 1): tự trượt mở cửa kính khi lại gần & tự ẩn mái/tầng 2 khi ở trong tiệm. */
export const WalkInConvenienceStore = memo(function WalkInConvenienceStore({
  store,
  floorY,
  sign,
}: {
  store: HanoiConvenienceStoreDef;
  floorY: number;
  sign: React.ReactNode;
}) {
  const playerPos = usePlayerPos();
  const upperRef = useRef<THREE.Group>(null);
  const leftDoor = useRef<THREE.Mesh>(null);
  const rightDoor = useRef<THREE.Mesh>(null);
  const slideRef = useRef(0);

  const geos = useMemo(() => {
    const storeGeometry =
      store.variant === "old-quarter"
        ? buildOldQuarterStoreGeometry()
        : buildCircle2FStoreGeometry();
    if (storeGeometry.base) extendBuildingBase(storeGeometry.base, floorY);
    return storeGeometry;
  }, [store.variant, floorY]);
  useDispose(geos, () => {
      geos.base?.dispose();
      geos.upper?.dispose();
    });

  const worldX = store.x + HANOI_OFFSET.x;
  const worldZ = store.y + HANOI_OFFSET.y;
  const cos = Math.cos(-store.rotY);
  const sin = Math.sin(-store.rotY);

  useFrame((_, dt) => {
    const dx = playerPos.x - worldX;
    const dz = playerPos.z - worldZ;
    // Chuyển tọa độ người chơi về hệ local của tiệm để kiểm tra vào cửa & vào trong tiệm
    const lx = dx * cos + dz * sin;
    const lz = -dx * sin + dz * cos;
    const inside =
      Math.abs(lx) < store.width / 2 + 0.25 &&
      lz > -store.depth / 2 - 0.1 &&
      lz < store.depth / 2 + 0.25;
    if (upperRef.current) {
      upperRef.current.visible = !inside;
    }
    const nearDoor = Math.hypot(lx, lz - store.depth / 2) < 3.6 || inside;
    const target = nearDoor ? 0.92 : 0;
    slideRef.current += (target - slideRef.current) * Math.min(1, dt * 7);
    if (leftDoor.current) leftDoor.current.position.x = -0.52 - slideRef.current;
    if (rightDoor.current) rightDoor.current.position.x = 0.52 + slideRef.current;
  });

  const doorZ = store.depth / 2 - 0.08;
  return (
    <group position={[store.x, floorY, store.y]} rotation-y={store.rotY}>
      {geos.base && (
        <mesh geometry={geos.base} castShadow receiveShadow userData={CAMERA_BLOCK}>
          <meshStandardMaterial vertexColors roughness={0.82} />
        </mesh>
      )}
      {/* Hai cánh cửa kính tự trượt mở sang 2 bên khi lại gần */}
      <mesh ref={leftDoor} position={[-0.52, 1.35, doorZ]}>
        <boxGeometry args={[1.02, 2.38, 0.05]} />
        <meshStandardMaterial color="#9ad2e3" transparent opacity={0.45} roughness={0.2} />
      </mesh>
      <mesh ref={rightDoor} position={[0.52, 1.35, doorZ]}>
        <boxGeometry args={[1.02, 2.38, 0.05]} />
        <meshStandardMaterial color="#9ad2e3" transparent opacity={0.45} roughness={0.2} />
      </mesh>
      {/* Mái, biển hiệu & tầng 2 tự ẩn khi người chơi bước vào bên trong tiệm */}
      <group ref={upperRef}>
        {geos.upper && (
          <mesh geometry={geos.upper} castShadow receiveShadow userData={CAMERA_BLOCK}>
            <meshStandardMaterial vertexColors roughness={0.8} />
          </mesh>
        )}
        {sign}
      </group>
    </group>
  );
});

export const HanoiGateShops = memo(function HanoiGateShops({
  stalls,
  floorY,
  stallZ,
}: {
  stalls: readonly { readonly x: number; readonly name: string }[];
  floorY: number;
  stallZ: number;
}) {
  const geos = useMemo(
    () => ({
      seed: buildSeedShopGeometry(),
      produce: buildProduceShopGeometry(),
    }),
    [],
  );
  useDispose(geos, () => {
      geos.seed?.dispose();
      geos.produce?.dispose();
    });

  return (
    <>
      {stalls.map((stall, index) => {
        const geometry = index === 0 ? geos.seed : geos.produce;
        if (!geometry) return null;
        return (
          <mesh
            key={stall.name}
            geometry={geometry}
            position={[stall.x, floorY, stallZ]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial vertexColors roughness={0.88} />
          </mesh>
        );
      })}
    </>
  );
});
