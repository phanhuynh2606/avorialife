// Cảnh tĩnh ngoài phố (Notion 28.6, task 53): đường + vỉa hè, nhà POI có đạo cụ riêng, dãy nhà ống dân sinh sinh theo hạt
// giống cố định, chợ trời, trà đá, quảng trường, công viên, bờ sông + cầu câu, cây hoa sữa, đèn đường, Cổng Xóm Vườn.
// Toàn bộ gộp theo vật liệu bằng makeKit (≈ 40 lần vẽ cho cả 600 × 160 m); biển hiệu tiếng Việt vẽ chung 1 canvas
// (Sign Atlas) → 1 lần vẽ, tự sáng lúc tối. Toạ độ bản đồ world.ts (x, y) = cảnh (x, z).
import { useDispose } from "./hooks/use-dispose";
import { Suspense, useMemo, useRef } from "react";
import { useGLTF } from "@react-three/drei";
import { attachKtx2 } from "./gltf-ktx2";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  AVORIA_ROAD_NETWORK,
  BUILDINGS,
  CITY_DISTRICTS,
  CITY_PARK,
  CITY_SPACES,
  COURTYARD_BENCHES,
  CITY_TREES,
  CITY_SCENERY,
  MARKET_STALLS,
  OBSTACLES,
  PARK_BENCHES,
  PIER,
  POIS,
  ROADS,
  STREET_LAMPS,
  type BuildingDef,
  type Facing,
} from "@avoria/game-config";
import { makeKit, type V3 } from "./kit";
import { lampLevel } from "./lamps";
import { nearestCityLights } from "./city-lighting";
import {
  CITY_LAYOUT_PREVIEW,
  planPreviewHouses,
  type HouseFrontage,
} from "./city-layout-preview";
import { usePlayerPos } from "./hooks/use-player-pos";
import {
  CITY_SIDEWALKS,
  CITY_SURFACE,
  citySurfaceHeight,
} from "./city-surface";

const COLORS = {
  asphalt: "#4a4c50",
  sidewalk: "#cdbfa6",
  marking: "#f2f2ea",
  grass: "#8db35a",
  plazaA: "#d8c9a8",
  plazaB: "#b98f6a",
  plazaC: "#ece3cf",
  wallCream: "#efe2c4",
  wallYellow: "#f2d27a",
  wallWhite: "#f4f1ea",
  wallMint: "#b8dcc8",
  wallBrick: "#c9775a",
  wallPink: "#efc1b4",
  wallPurple: "#7d62c4",
  roofTile: "#b5523b",
  roofFlat: "#bdb5a6",
  trim: "#fbf8f0",
  glass: "#3d5a6e",
  glassShop: "#9fcfe0",
  shade: "#2e2a27",
  door: "#6b4a32",
  shutter: "#4f8a5b",
  rail: "#3e3f42",
  pot: "#a8583c",
  plant: "#5f9a45",
  inox: "#c9ced3",
  awnRed: "#d6453b",
  awnBlue: "#3a78b8",
  awnYellow: "#f0c23a",
  awnGreen: "#4f9a5a",
  awnWhite: "#f6f3ea",
  steel: "#7d8389",
  wood: "#9b6b42",
  woodDark: "#6e4a2c",
  stone: "#b9b2a5",
  burlap: "#c8a774",
  plasticRed: "#d93a32",
  plasticBlue: "#2f6fb8",
  bark: "#6b5442",
  leaf: "#8fb35a",
  leafDark: "#5f8f3e",
  flower: "#f4f2dc",
  cross: "#2fa35a",
  flag: "#d8232a",
  interior: "#a88d6c",
  windowWarm: "#ead2a3",
  windowFrame: "#5b5044",
  pavementJoint: "#a49883",
  court: "#c6b397",
  marketPaving: "#b58e70",
  promenade: "#b7b3a6",
  districtGround: "#b5aa92",
} as const;
type Part = keyof typeof COLORS;
// Mặt đất phẳng: chỉ nhận bóng, không đổ bóng (đỡ tốn bản đồ bóng)
const FLAT = new Set<Part>([
  "asphalt",
  "sidewalk",
  "marking",
  "grass",
  "plazaA",
  "plazaB",
  "plazaC",
  "court",
  "marketPaving",
  "promenade",
  "districtGround",
  "pavementJoint",
]);
const WALLS: Part[] = [
  "wallCream",
  "wallYellow",
  "wallWhite",
  "wallMint",
  "wallBrick",
  "wallPink",
];
const AWNINGS: Part[] = [
  "awnRed",
  "awnBlue",
  "awnYellow",
  "awnGreen",
  "awnWhite",
];
const FLOOR_H = 3.2;
const FACE_ANGLE: Record<Facing, number> = {
  s: 0,
  n: Math.PI,
  e: Math.PI / 2,
  w: -Math.PI / 2,
};

/** Hạt giống cố định theo chỉ số nhà: dựng lại bao nhiêu lần cũng ra cùng phố. */
function seeded(seed: number) {
  let s = seed * 9301 + 49297;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
const pick = <T,>(r: () => number, list: readonly T[]) =>
  list[Math.floor(r() * list.length) % list.length]!;

type Kit = ReturnType<typeof makeKit<Part>>;
/** Biển hiệu cần vẽ vào atlas: tâm biển, hướng mặt (rad quanh trục đứng, 0 = nhìn về +z), kích thước, màu. */
interface Sign {
  text: string;
  at: V3;
  rotY: number;
  w: number;
  h: number;
  bg: string;
  fg: string;
}

// Kiểu riêng của từng công trình POI (số tầng, màu tường, mái, màu biển)
const POI_STYLE: Record<
  string,
  { floors: number; wall: Part; roof: "tile" | "flat"; bg: string; fg?: string }
> = {
  nha_van_hoa: {
    floors: 2,
    wall: "wallYellow",
    roof: "tile",
    bg: "#b8282a",
    fg: "#ffe9a8",
  },
  thu_y: {
    floors: 1,
    wall: "wallWhite",
    roof: "flat",
    bg: "#ffffff",
    fg: "#1f8a4c",
  },
  tiem_hat_giong: { floors: 1, wall: "wallCream", roof: "tile", bg: "#3f7d3a" },
  tra_da_ba_tu: { floors: 2, wall: "wallMint", roof: "tile", bg: "#2f6fb8" },
  tiem_tien_loi: { floors: 1, wall: "wallWhite", roof: "flat", bg: "#e0532f" },
  tram_thu_mua: { floors: 1, wall: "wallBrick", roof: "tile", bg: "#1f4f7a" },
  tiem_may: { floors: 2, wall: "wallPink", roof: "flat", bg: "#8a3a6a" },
  tiem_xe_dap: {
    floors: 2,
    wall: "wallYellow",
    roof: "flat",
    bg: "#2a2a2a",
    fg: "#ffd34a",
  },
  van_phong_phuong: {
    floors: 3,
    wall: "wallCream",
    roof: "flat",
    bg: "#b8282a",
    fg: "#ffe9a8",
  },
  khu_tro_choi: {
    floors: 2,
    wall: "wallPurple",
    roof: "flat",
    bg: "#1b1340",
    fg: "#5ff0ff",
  },
  quan_an_vat: { floors: 1, wall: "wallYellow", roof: "tile", bg: "#d6453b" },
  ben_tau: { floors: 1, wall: "wallWhite", roof: "tile", bg: "#1f4f7a" },
};
const poiName = (code: string) =>
  POIS.find((p) => p.code === code)?.name ?? code;

/** Dựng 1 khối nhà theo khung riêng: trục +z cục bộ = mặt tiền, gốc ở tâm đáy; `put` đổi sang toạ độ phố. */
function frame(k: Kit, b: BuildingDef) {
  const { rect, face } = b;
  const ew = face === "e" || face === "w";
  const W = ew ? rect.h : rect.w, // bề ngang mặt tiền
    D = ew ? rect.w : rect.h; // chiều sâu
  const th = FACE_ANGLE[face];
  const center: V3 = [rect.x + rect.w / 2, 0, rect.y + rect.h / 2];
  const put = (
    part: Part,
    g: THREE.BufferGeometry,
    x: number,
    y: number,
    z: number,
    tone = 0.06,
  ) => k.add(part, g.translate(x, y, z).rotateY(th), center, undefined, tone);
  /** Điểm cục bộ → toạ độ phố (cho biển hiệu). */
  const world = (x: number, y: number, z: number): V3 => {
    const c = Math.cos(th),
      s = Math.sin(th);
    return [center[0] + x * c + z * s, y, center[2] - x * s + z * c];
  };
  return { W, D, th, put, world };
}

/** Mái ngói 2 dốc nóc chạy dọc mặt tiền, đỉnh cao `rise`, nhô hiên 0,4 m. */
function gable(w: number, d: number, rise: number) {
  const s = new THREE.Shape();
  s.moveTo(-d / 2 - 0.4, 0);
  s.lineTo(d / 2 + 0.4, 0);
  s.lineTo(0, rise);
  s.closePath();
  // đùn theo z rồi xoay: trục đùn thành bề ngang (x), trục x của hình thành chiều sâu (z)
  return new THREE.ExtrudeGeometry(s, { depth: w + 0.3, bevelEnabled: false })
    .rotateY(-Math.PI / 2)
    .translate((w + 0.3) / 2, 0, 0);
}

/** Một căn nhà ống rộng `u` ở vị trí x0 trong khung: tầng trệt bán hàng, lầu có cửa sổ/ban công, mái ngói hoặc sân thượng. */
function tubeHouse(
  k: Kit,
  put: ReturnType<typeof frame>["put"],
  r: () => number,
  x0: number,
  u: number,
  D: number,
  o: {
    floors: number;
    wall: Part;
    roof: "tile" | "flat";
    shop?: boolean;
    detailed?: boolean;
    frontage?: HouseFrontage;
  },
) {
  const h = o.floors * FLOOR_H,
    cx = x0 + u / 2,
    fz = D / 2; // mặt tiền
  if (o.detailed) {
    // Shell + shallow bays instead of a black rectangle laid over a solid wall.
    put(o.wall, k.box(u - 0.06, h - 2.7, D), cx, 2.7 + (h - 2.7) / 2, 0);
    for (const side of [-1, 1])
      put(o.wall, k.box(0.2, 2.7, D), cx + side * (u / 2 - 0.13), 1.35, 0);
    put(o.wall, k.box(u - 0.06, 2.7, 0.2), cx, 1.35, -fz + 0.1);
    const bays = Math.max(1, Math.round(u / 4));
    const bayW = (u - 0.32) / bays;
    for (let i = 0; i < bays; i++) {
      const bx = cx - u / 2 + 0.16 + bayW * (i + 0.5);
      const opening = bayW - 0.28;
      const entry = i === Math.floor(bays / 2);
      put("interior", k.box(opening, 2.35, 0.12), bx, 1.38, fz - 0.6, 0.03);
      put("stone", k.box(bayW, 0.14, 0.8), bx, 0.11, fz - 0.25, 0.02);
      for (const side of [-1, 1])
        put(
          "windowFrame",
          k.box(0.09, 2.5, 0.22),
          bx + (side * opening) / 2,
          1.4,
          fz - 0.06,
          0.01,
        );
      for (const y of [0.2, 2.65])
        put(
          "windowFrame",
          k.box(opening + 0.14, 0.09, 0.22),
          bx,
          y,
          fz - 0.06,
          0.01,
        );
      if (entry) {
        for (const side of [-1, 1]) {
          put(
            "door",
            k.box(opening * 0.46, 1.0, 0.07),
            bx + side * opening * 0.25,
            0.72,
            fz - 0.08,
            0.03,
          );
          put(
            "glass",
            k.box(opening * 0.43, 1.22, 0.05),
            bx + side * opening * 0.25,
            1.84,
            fz - 0.08,
            0.02,
          );
          put(
            "inox",
            k.box(0.035, 0.24, 0.06),
            bx + side * 0.11,
            1.24,
            fz + 0.01,
            0,
          );
        }
        put("windowFrame", k.box(0.06, 2.4, 0.1), bx, 1.4, fz - 0.03, 0);
      } else {
        // Window display sits behind the frame; shelves and goods give readable depth.
        put(
          "windowWarm",
          k.box(opening - 0.12, 1.8, 0.04),
          bx,
          1.55,
          fz - 0.49,
          0.025,
        );
        for (const y of [0.75, 1.35, 1.95]) {
          put(
            "wood",
            k.box(opening - 0.16, 0.06, 0.28),
            bx,
            y,
            fz - 0.27,
            0.02,
          );
          for (let j = 0; j < 3; j++)
            put(
              j % 2 ? "burlap" : "awnGreen",
              k.box(0.18, 0.24, 0.14),
              bx + (j - 1) * opening * 0.25,
              y + 0.15,
              fz - 0.25,
              0.03,
            );
        }
        put("windowFrame", k.box(0.06, 2.4, 0.08), bx, 1.4, fz - 0.03, 0);
      }
      put("windowWarm", k.box(0.65, 0.05, 0.14), bx, 2.49, fz - 0.34, 0);
    }
  } else {
    put(o.wall, k.box(u - 0.06, h, D), cx, h / 2, 0);
    if (o.shop)
      put("glassShop", k.box(u * 0.72, 2.4, 0.1), cx, 1.3, fz + 0.03, 0.02);
    else {
      // Nhà ở có cửa và cửa sổ riêng; không dùng một mảng đen như cửa hàng đóng kín.
      put(
        "door",
        k.box(Math.min(1.1, u * 0.28), 2.2, 0.1),
        cx - u * 0.2,
        1.1,
        fz + 0.04,
        0.02,
      );
      put(
        "glass",
        k.box(u * 0.26, 1.15, 0.08),
        cx + u * 0.23,
        1.55,
        fz + 0.04,
        0.02,
      );
      for (const side of [-1, 1])
        put(
          "shutter",
          k.box(u * 0.07, 1.25, 0.08),
          cx + u * (0.23 + side * 0.17),
          1.55,
          fz + 0.08,
          0.02,
        );
    }
  }
  put("trim", k.box(u * 0.8, 0.14, 0.12), cx, 2.56, fz + 0.04);
  if (o.frontage) {
    put("stone", k.box(u - 0.12, 0.22, 0.08), cx, 0.11, fz + 0.03);
    put("trim", k.box(u - 0.15, 0.12, 0.12), cx, h - 0.15, fz + 0.04);
  }
  put("stone", k.box(u * 0.6, 0.15, 0.5), cx, 0.075, fz + 0.25, 0.03);
  put("stone", k.box(u * 0.5, 0.15, 0.3), cx, 0.225, fz + 0.15, 0.03);
  if (o.frontage === "porch" || (!o.frontage && r() < 0.45))
    put(
      o.frontage ? "roofTile" : pick(r, AWNINGS),
      k.box(u * 0.9, 0.08, 1.1).rotateX(0.32),
      cx,
      2.75,
      fz + 0.5,
      0.04,
    );
  if (o.frontage === "porch") {
    for (const side of [-1, 1]) {
      put(
        "woodDark",
        k.box(0.12, 2.65, 0.12),
        cx + side * u * 0.4,
        1.325,
        fz + 0.78,
      );
    }
  }
  for (let f = 1; f < o.floors; f++) {
    const y = f * FLOOR_H;
    put("trim", k.box(u, 0.16, 0.08), cx, y, fz + 0.03);
    put("glass", k.box(u * 0.46, 1.4, 0.08), cx, y + 1.5, fz + 0.03, 0.03);
    if (o.detailed) {
      const winW = u * 0.46;
      put(
        "windowWarm",
        k.box(winW - 0.1, 1.25, 0.025),
        cx,
        y + 1.5,
        fz + 0.085,
        0.02,
      );
      for (const sx of [-1, 0, 1])
        put(
          "windowFrame",
          k.box(0.055, 1.48, 0.08),
          cx + (sx * winW) / 2,
          y + 1.5,
          fz + 0.12,
          0,
        );
      for (const dy of [-0.73, 0, 0.73])
        put(
          "windowFrame",
          k.box(winW + 0.1, 0.055, 0.08),
          cx,
          y + 1.5 + dy,
          fz + 0.12,
          0,
        );
    }
    if (o.frontage || r() < 0.5)
      for (const sx of [-1, 1])
        put(
          "shutter",
          k.box(u * 0.13, 1.4, 0.06),
          cx + sx * u * 0.31,
          y + 1.5,
          fz + 0.06,
          0.04,
        );
    if (o.frontage === "balcony" || (!o.frontage && r() < 0.6)) {
      // ban công: sàn đua + tay vịn + song chắn + chậu cây
      put("trim", k.box(u * 0.86, 0.12, 0.8), cx, y + 0.06, fz + 0.4);
      put("rail", k.box(u * 0.86, 0.05, 0.05), cx, y + 1.0, fz + 0.78, 0);
      if (o.frontage === "balcony")
        for (const side of [-1, 1]) {
          put(
            "rail",
            k.box(0.05, 0.05, 0.75),
            cx + side * u * 0.43,
            y + 1,
            fz + 0.4,
            0,
          );
          put(
            "rail",
            k.box(0.04, 0.9, 0.04),
            cx + side * u * 0.43,
            y + 0.55,
            fz + 0.41,
            0,
          );
        }
      for (let i = 0; i <= 6; i++)
        put(
          "rail",
          k.box(0.03, 0.9, 0.03),
          cx - u * 0.43 + (u * 0.86 * i) / 6,
          y + 0.55,
          fz + 0.78,
          0,
        );
      if (r() < 0.7) {
        put(
          "pot",
          new THREE.CylinderGeometry(0.18, 0.13, 0.3, 8),
          cx - u * 0.28,
          y + 0.27,
          fz + 0.55,
        );
        put(
          "plant",
          new THREE.IcosahedronGeometry(0.3, 0),
          cx - u * 0.28,
          y + 0.6,
          fz + 0.55,
          0.12,
        );
      }
    }
  }
  if (o.roof === "tile")
    put(
      "roofTile",
      gable(u - (o.frontage ? 0.34 : 0.06), D, 1.4),
      cx,
      h,
      0,
      0.05,
    );
  else {
    // sân thượng: tường lan can + bồn nước inox (rất Việt Nam) + vài chậu cây
    put("trim", k.box(u, 0.8, 0.14), cx, h + 0.4, fz - 0.07);
    put("trim", k.box(u, 0.8, 0.14), cx, h + 0.4, -fz + 0.07);
    if (r() < 0.55)
      put(
        "inox",
        new THREE.CylinderGeometry(0.5, 0.5, 1.3, 12).rotateZ(Math.PI / 2),
        cx,
        h + 0.95,
        -fz + 1.2,
        0.02,
      );
    if (r() < 0.6)
      put(
        "plant",
        new THREE.IcosahedronGeometry(0.35, 0),
        cx + u * 0.25,
        h + 0.35,
        fz - 0.6,
        0.12,
      );
  }
}

/** Dãy nhà ống dân sinh trên 1 lô: chia mặt tiền thành căn 3,8–5,5 m, mỗi căn tầng/màu/mái riêng. */
function filler(k: Kit, b: BuildingDef, i: number, layoutPreview: boolean) {
  const r = seeded(i + 11);
  const { W, D, put } = frame(k, b);
  if (layoutPreview) {
    for (const house of planPreviewHouses(b)) {
      tubeHouse(k, put, r, house.x, house.width, house.depth, house);
    }
    return;
  }
  const x = b.rect.x + b.rect.w / 2,
    z = b.rect.y + b.rect.h / 2;
  const district = CITY_DISTRICTS.find(
    ({ rect }) =>
      x >= rect.x && x < rect.x + rect.w && z >= rect.y && z < rect.y + rect.h,
  );
  const trading =
    district?.character === "commercial" || district?.character === "market";
  const n = Math.max(1, Math.round(W / (3.8 + r() * 1.7)));
  for (let j = 0; j < n; j++)
    tubeHouse(k, put, r, -W / 2 + (W / n) * j, W / n, D - (r() < 0.3 ? 1 : 0), {
      floors: (trading ? 2 : 1) + Math.floor(r() * 2),
      wall: pick(r, WALLS),
      roof: r() < (trading ? 0.45 : 0.8) ? "tile" : "flat",
      shop: trading && r() < 0.7,
      detailed: b.rect.y === 86 && b.rect.x >= 180 && b.rect.x <= 220,
    });
}

type CityPropSpec = { name: string; width: number; pos: V3; rotY?: number };

/** Công trình POI: 1 khối theo POI_STYLE + đạo cụ đặc trưng đặt trên vỉa hè trước cửa + biển tên. */
function poiBuilding(k: Kit, b: BuildingDef, signs: Sign[], props: CityPropSpec[]) {
  const code = b.poi!;
  const st = POI_STYLE[code]!;
  const r = seeded(code.length * 31);
  const { W, D, th, put, world } = frame(k, b);
  const fz = D / 2;
  tubeHouse(k, put, r, -W / 2, W, D, {
    floors: st.floors,
    wall: st.wall,
    roof: st.roof,
    shop: true,
    detailed: code === "tiem_tien_loi" || code === "tram_thu_mua",
  });
  signs.push({
    text: poiName(code),
    at: world(0, 3.35, fz + 0.12),
    rotY: th,
    w: Math.min(W * 0.75, 9),
    h: 1.1,
    bg: st.bg,
    fg: st.fg ?? "#ffffff",
  });
  const prop = (
    part: Part,
    g: THREE.BufferGeometry,
    x: number,
    y: number,
    z: number,
  ) => put(part, g, x, y, fz + z);
  switch (code) {
    case "nha_van_hoa":
      // hiên cột + cột cờ + bảng tin sân trước
      for (const x of [-W * 0.35, -W * 0.12, W * 0.12, W * 0.35])
        prop(
          "trim",
          new THREE.CylinderGeometry(0.22, 0.22, 2.9, 10),
          x,
          1.45,
          1.4,
        );
      prop("trim", k.box(W * 0.8, 0.25, 3), 0, 3.0, 1.3);
      prop(
        "steel",
        new THREE.CylinderGeometry(0.06, 0.06, 9, 8),
        W / 2 + 2,
        4.5,
        4,
      );
      prop("flag", k.box(1.6, 1.0, 0.04), W / 2 + 2.8, 8.3, 4);
      prop("woodDark", k.box(2.4, 1.4, 0.12), -W / 2 + 2, 1.6, 4.5);
      prop("woodDark", k.box(0.1, 1.2, 0.1), -W / 2 + 1, 0.6, 4.5);
      prop("woodDark", k.box(0.1, 1.2, 0.1), -W / 2 + 3, 0.6, 4.5);
      break;
    case "thu_y":
      // dấu thập xanh trên mặt tiền
      put("cross", k.box(1.2, 0.36, 0.08), W * 0.32, 2.2, fz + 0.1);
      put("cross", k.box(0.36, 1.2, 0.08), W * 0.32, 2.2, fz + 0.1);
      break;
    case "tiem_hat_giong":
      for (let i = 0; i < 6; i++)
        prop(
          "burlap",
          new THREE.CylinderGeometry(0.32, 0.36, 0.7, 8),
          -W * 0.3 + i * 0.8,
          0.35,
          0.8 + (i % 2) * 0.5,
        );
      for (let i = 0; i < 8; i++) {
        prop(
          "pot",
          new THREE.CylinderGeometry(0.15, 0.11, 0.22, 8),
          W * 0.1 + (i % 4) * 0.5,
          0.11,
          0.7 + Math.floor(i / 4) * 0.5,
        );
        prop(
          "plant",
          new THREE.IcosahedronGeometry(0.16, 0),
          W * 0.1 + (i % 4) * 0.5,
          0.32,
          0.7 + Math.floor(i / 4) * 0.5,
        );
      }
      break;
    case "tram_thu_mua":
      // chồng sọt gỗ + bảng đơn hàng
      for (let i = 0; i < 9; i++)
        prop(
          "wood",
          k.box(0.7, 0.5, 0.5),
          -W * 0.35 + (i % 3) * 0.75,
          0.25 + Math.floor(i / 3) * 0.52,
          1.0,
        );
      prop("woodDark", k.box(2.2, 1.4, 0.1), W * 0.3, 1.7, 0.6);
      prop("trim", k.box(2.0, 1.2, 0.04), W * 0.3, 1.7, 0.66);
      break;
    case "tiem_tien_loi":
      // quầy bánh mì kính ngoài cửa
      prop("steel", k.box(1.6, 0.9, 0.7), -W * 0.25, 0.45, 0.8);
      prop("glassShop", k.box(1.5, 0.5, 0.6), -W * 0.25, 1.15, 0.8);
      break;
    case "tiem_may":
      // ma-nơ-canh + giá treo áo
      for (const x of [-W * 0.3, -W * 0.2]) {
        prop(
          "steel",
          new THREE.CylinderGeometry(0.03, 0.03, 1.1, 6),
          x,
          0.55,
          0.7,
        );
        prop(
          "awnRed",
          new THREE.CylinderGeometry(0.2, 0.26, 0.7, 10),
          x,
          1.35,
          0.7,
        );
        prop("wallCream", new THREE.SphereGeometry(0.13, 10, 8), x, 1.85, 0.7);
      }
      prop("steel", k.box(1.8, 0.04, 0.04), W * 0.25, 1.6, 0.8);
      for (let i = 0; i < 5; i++)
        prop(
          pick(r, AWNINGS),
          k.box(0.3, 0.8, 0.06),
          W * 0.25 - 0.7 + i * 0.35,
          1.15,
          0.8,
        );
      break;
    case "tiem_xe_dap":
      // giá dựng + 3 xe đạp mẫu
      for (let i = 0; i < 3; i++) {
        const x = -W * 0.3 + i * 1.1;
        for (const z of [-0.5, 0.5])
          prop(
            "rail",
            new THREE.TorusGeometry(0.33, 0.035, 6, 18).rotateY(Math.PI / 2),
            x,
            0.36,
            1.2 + z,
          );
        prop(
          pick(r, ["awnRed", "awnBlue", "awnGreen"] as const),
          k.box(0.05, 0.05, 1.0),
          x,
          0.62,
          1.2,
        );
        prop("rail", k.box(0.05, 0.5, 0.05), x, 0.6, 0.95);
      }
      prop("steel", k.box(3.6, 0.06, 0.06), -W * 0.3 + 1.1, 0.25, 0.55);
      break;
    case "khu_tro_choi":
      // viền đèn LED quanh biển + 2 ki-ốt game
      put("awnYellow", k.box(W * 0.8, 0.12, 0.1), 0, 4.0, fz + 0.12);
      put("awnYellow", k.box(W * 0.8, 0.12, 0.1), 0, 2.7, fz + 0.12);
      for (const x of [-W * 0.3, W * 0.3]) {
        prop("plasticBlue", k.box(0.9, 1.7, 0.7), x, 0.85, 0.9);
        prop("glassShop", k.box(0.7, 0.5, 0.05), x, 1.3, 1.26);
      }
      break;
    case "quan_an_vat":
      // xe nước mía (.glb) + bàn ghế thấp
      props.push({
        name: "xe_mia",
        width: 2.0,
        pos: world(-W * 0.25, 0, fz + 1.2),
        rotY: th,
      });
      for (let i = 0; i < 2; i++) {
        prop(
          "plasticBlue",
          k.box(0.7, 0.45, 0.7),
          W * 0.1 + i * 1.8,
          0.225,
          1.4,
        );
        for (const dx of [-0.6, 0.6])
          prop(
            "plasticRed",
            new THREE.CylinderGeometry(0.17, 0.17, 0.3, 8),
            W * 0.1 + i * 1.8 + dx,
            0.15,
            1.4,
          );
      }
      break;
    case "van_phong_phuong":
      // bậc tam cấp rộng + 4 cột + hòm thư góp ý + cột cờ
      for (let i = 0; i < 3; i++)
        prop(
          "stone",
          k.box(W * 0.5, 0.18, 1.2 - i * 0.35),
          0,
          0.09 + i * 0.18,
          0.6 - i * 0.17,
        );
      for (const x of [-W * 0.2, -W * 0.07, W * 0.07, W * 0.2])
        prop(
          "trim",
          new THREE.CylinderGeometry(0.25, 0.25, FLOOR_H - 0.2, 10),
          x,
          FLOOR_H / 2,
          0.4,
        );
      prop("awnGreen", k.box(0.45, 0.6, 0.3), W * 0.36, 1.3, 0.2);
      prop(
        "steel",
        new THREE.CylinderGeometry(0.06, 0.06, 10, 8),
        -W / 2 - 1,
        5,
        2,
      );
      prop("flag", k.box(1.6, 1.0, 0.04), -W / 2 - 0.2, 9.3, 2);
      break;
    case "ben_tau":
      prop("woodDark", k.box(0.1, 1.4, 0.1), 0, 0.7, 1.2);
      break;
  }
}

/** Lều sạp chợ trời: 4 cột tre, mái bạt sọc 3 màu, bàn sạp + sọt hàng. */
function stall(
  k: Kit,
  r: () => number,
  x: number,
  z: number,
  service?: "seed" | "produce",
) {
  const stripes: Part[] = service
    ? [service === "seed" ? "awnGreen" : "awnYellow", "awnWhite"]
    : [pick(r, AWNINGS), pick(r, AWNINGS), "awnWhite"];
  for (const [dx, dz] of [
    [-1.4, -1.1],
    [1.4, -1.1],
    [-1.4, 1.1],
    [1.4, 1.1],
  ])
    k.add(
      "wood",
      new THREE.CylinderGeometry(0.05, 0.05, 2.5, 6),
      [x + dx!, 1.25, z + dz!],
      undefined,
      0.05,
    );
  // 6 sọc mái 2 dốc: nửa trái dốc lên về giữa, nửa phải dốc xuống
  for (let i = 0; i < 6; i++) {
    const xo = (i - 2.5) * 0.52;
    k.add(
      stripes[i % stripes.length]!,
      k.box(0.53, 0.06, 2.6).rotateZ(xo < 0 ? 0.18 : -0.18),
      [x + xo, 2.45 + (1.56 - Math.abs(xo)) * 0.18, z],
      undefined,
      0.03,
    );
  }
  k.add("woodDark", k.box(2.4, 0.08, 1.2), [x, 0.8, z + 0.3]);
  for (const dx of [-1.1, 1.1])
    k.add("woodDark", k.box(0.08, 0.8, 1.1), [x + dx, 0.4, z + 0.3]);
  for (let i = 0; i < 3; i++)
    k.add(
      service === "seed"
        ? "burlap"
        : pick(r, ["burlap", "plant", "awnYellow", "awnRed"] as const),
      k.box(0.55, 0.3, 0.45),
      [x - 0.7 + i * 0.7, 0.99, z + 0.3],
      undefined,
      0.1,
    );
}

/** Cây phố: thân + 3 tán tròn; hoa sữa (cao, tán nhạt lấm tấm hoa trắng) hoặc cây bóng mát thường. */
function tree(k: Kit, r: () => number, x: number, z: number, hoaSua: boolean) {
  const h = hoaSua ? 5.5 + r() * 1.2 : 3.6 + r() * 1.2;
  k.add(
    "bark",
    new THREE.CylinderGeometry(0.16, 0.24, h, 7),
    [x, h / 2, z],
    undefined,
    0.06,
  );
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + r(),
      rr = (hoaSua ? 1.5 : 1.2) + r() * 0.5;
    k.add(
      hoaSua ? "leaf" : "leafDark",
      new THREE.IcosahedronGeometry(rr, 1),
      [x + Math.cos(a) * 0.8, h + 0.3 + r() * 0.8, z + Math.sin(a) * 0.8],
      undefined,
      0.1,
    );
    if (hoaSua)
      for (let j = 0; j < 4; j++)
        k.add(
          "flower",
          new THREE.IcosahedronGeometry(0.22, 0),
          [
            x + Math.cos(a + j) * (rr + 0.4),
            h + 0.4 + r() * 1.4,
            z + Math.sin(a + j) * (rr + 0.4),
          ],
          undefined,
          0.04,
        );
  }
}

/** Cột đèn đường cần đèn cong vươn ra lòng đường; trả vị trí bóng (để vẽ bóng phát sáng riêng). */
function lampPost(k: Kit, x: number, z: number, dir: 1 | -1, heads: V3[]) {
  k.add(
    "steel",
    new THREE.CylinderGeometry(0.08, 0.12, 6.4, 8),
    [x, 3.2, z],
    undefined,
    0.03,
  );
  k.add(
    "steel",
    k.box(0.06, 0.06, 1.4),
    [x, 6.3, z + dir * 0.7],
    undefined,
    0.03,
  );
  heads.push([x, 6.18, z + dir * 1.35]);
}

function addFarmGate(
  k: Kit,
  signs: Sign[],
  x: number,
  z: number,
  yaw = 0,
  areaLabel?: string,
  withMesh = true,
) {
  function at(dx: number, y: number, dz = 0): V3 {
    return [
      x + dx * Math.cos(yaw) + dz * Math.sin(yaw),
      y,
      z - dx * Math.sin(yaw) + dz * Math.cos(yaw),
    ];
  }
  const rotation = new THREE.Euler(0, yaw, 0);
  if (withMesh) {
    for (const dx of [-3.5, 3.5])
      k.add("wallCream", k.box(1, 4.2, 1), at(dx, 2.1), rotation, 0);
    k.add("roofTile", gable(8, 1.4, 0.7), at(0, 4.2), rotation, 0);
  }
  const sign: Sign = {
    text: poiName("cong_xom_vuon"),
    at: at(0, 3.6, withMesh ? -0.55 : -1.15),
    rotY: Math.PI + yaw,
    w: 5.6,
    h: 0.9,
    bg: "#b8282a",
    fg: "#ffe9a8",
  };
  if (!areaLabel) {
    signs.push(sign);
    return;
  }
  for (const dx of [-2, 2]) {
    k.add("woodDark", k.box(0.13, 0.55, 0.13), at(dx, 5.05), rotation, 0);
    k.add("woodDark", k.box(0.13, 0.18, 0.13), at(dx, 4.13), rotation, 0);
  }
  for (const [y, label] of [
    [5.5, areaLabel],
    [3.6, sign.text],
  ] as const) {
    k.add("woodDark", k.box(sign.w, sign.h, 0.14), at(0, y), rotation, 0);
    signs.push(
      { ...sign, text: label, at: at(0, y, -0.08) },
      { ...sign, text: label, at: at(0, y, 0.08), rotY: yaw },
    );
  }
}

/** Toàn bộ hình tĩnh của phố + danh sách biển hiệu + vị trí bóng đèn. */
function build(layoutPreview: boolean) {
  const k = makeKit(COLORS, 23);
  const signs: Sign[] = [];
  const heads: V3[] = [];
  const r = seeded(5);
  const slab = (
    part: Part,
    x: number,
    z: number,
    w: number,
    d: number,
    top: number,
  ) =>
    k.add(
      part,
      k.box(w, top, d),
      [x + w / 2, top / 2, z + d / 2],
      undefined,
      0,
    );

  // Sân công cộng và vườn nhỏ được dành từ mặt bằng, cùng nguồn với bản đồ 2D.
  for (const district of CITY_DISTRICTS) {
    const { x, y, w, h } = district.rect;
    slab("districtGround", x, y, w, h, 0.004);
  }
  for (const space of CITY_SPACES) {
    const { x, y, w, h } = space.rect;
    const part: Part =
      space.kind === "garden"
        ? "grass"
        : space.kind === "market"
          ? "marketPaving"
          : space.kind === "promenade"
            ? "promenade"
            : "court";
    const top = CITY_SURFACE[space.kind];
    slab(part, x, y, w, h, top);
    if (
      space.code === "vuon_san_chung_tay" ||
      space.code === "vuon_san_chung_dong"
    ) {
      const cx = x + w / 2,
        cz = y + h / 2;
      // Viền đá thấp quanh bồn hoa trung tâm sân chung, kèm 2 cây nhỏ, hoa và 1 cột đèn.
      k.add("stone", k.box(w + 0.3, 0.28, 0.24), [cx, top + 0.14, y - 0.08]);
      k.add("stone", k.box(w + 0.3, 0.28, 0.24), [
        cx,
        top + 0.14,
        y + h + 0.08,
      ]);
      k.add("stone", k.box(0.24, 0.28, h), [x - 0.08, top + 0.14, cz]);
      k.add("stone", k.box(0.24, 0.28, h), [x + w + 0.08, top + 0.14, cz]);
      tree(k, r, cx - 1.6, cz, true);
      tree(k, r, cx + 1.6, cz, true);
      lampPost(k, cx, cz, 1, heads);
      for (const dx of [-2.1, -0.8, 0.8, 2.1])
        for (const dz of [-0.9, 0.9])
          k.add(
            (dx + dz) % 2 === 0 ? "plasticRed" : "flower",
            k.box(0.45, 0.22, 0.45),
            [cx + dx, top + 0.12, cz + dz],
          );
    }
    // Viền và mạch lát nằm phẳng: xác định mép sân mà không thêm tường chắn lối.
    if (space.kind !== "garden") {
      for (const zz of [y + 0.12, y + h - 0.12])
        k.add(
          "pavementJoint",
          k.box(w - 0.24, 0.001, 0.1),
          [x + w / 2, top + 0.001, zz],
          undefined,
          0,
        );
      for (const xx of [x + 0.12, x + w - 0.12])
        k.add(
          "pavementJoint",
          k.box(0.1, 0.001, h - 0.24),
          [xx, top + 0.001, y + h / 2],
          undefined,
          0,
        );
      for (let zz = y + 2; zz < y + h - 0.5; zz += 2)
        k.add(
          "pavementJoint",
          k.box(w - 0.4, 0.001, 0.015),
          [x + w / 2, top + 0.001, zz],
          undefined,
          0,
        );
    }
  }

  for (const bench of COURTYARD_BENCHES) {
    const top = citySurfaceHeight(bench.x, bench.y);
    k.add("wood", k.box(1.8, 0.1, 0.5), [bench.x, top + 0.45, bench.y]);
    k.add("wood", k.box(1.8, 0.32, 0.08), [
      bench.x,
      top + 0.68,
      bench.y + 0.23,
    ]);
    for (const dx of [-0.65, 0.65])
      k.add("stone", k.box(0.15, 0.4, 0.4), [bench.x + dx, top + 0.2, bench.y]);
  }

  // Đường: vỉa hè lát gạch cao hơn mặt đất, lòng đường nhựa phủ lên (chỗ giao nhau trùng màu nên không lộ mép)
  for (const rd of CITY_SIDEWALKS)
    slab("sidewalk", rd.x, rd.y, rd.w, rd.h, CITY_SURFACE.sidewalk);
  for (const rd of ROADS)
    slab("asphalt", rd.x, rd.y, rd.w, rd.h, CITY_SURFACE.road);
  // vạch giữa đại lộ + phố Bắc
  for (const road of AVORIA_ROAD_NETWORK.corridors) {
    if (!road.markedCenter) continue;
    for (let x = road.from.x + 2; x < road.to.x - 2; x += 6)
      slab("marking", x, road.from.y - 0.08, 3, 0.16, CITY_SURFACE.marking);
  }
  // vạch qua đường ở đầu ngõ cổng
  for (const walk of AVORIA_ROAD_NETWORK.crosswalks)
    for (let i = 0; i < walk.w; i++)
      slab("marking", walk.x + i, walk.y, 0.5, walk.h, CITY_SURFACE.marking);
  // Pilot paving joints near the farm gate; clipped at the north-south road.
  for (const [x0, x1] of [
    [180, 197],
    [203, 236],
  ])
    for (const z of [97, 108]) {
      for (let x = x0!; x < x1!; x += 0.9)
        k.add(
          "pavementJoint",
          k.box(0.014, 0.002, 3),
          [x, CITY_SURFACE.sidewalk + 0.001, z! + 1.5],
          undefined,
          0,
        );
      for (let dz = 0.9; dz < 3; dz += 0.9)
        k.add(
          "pavementJoint",
          k.box(x1! - x0!, 0.002, 0.014),
          [(x0! + x1!) / 2, CITY_SURFACE.sidewalk + 0.001, z! + dz],
          undefined,
          0,
        );
    }

  // Khu mở: công viên (cỏ + lối dạo vòng + 12 ghế đá), quảng trường lát đá hoa văn tròn, dải cỏ Hoa Sữa
  slab(
    "grass",
    CITY_PARK.x,
    CITY_PARK.y,
    CITY_PARK.w,
    CITY_PARK.h,
    CITY_SURFACE.grass,
  );
  const park = POIS.find((p) => p.code === "cong_vien")!.at;
  k.add(
    "plazaA",
    new THREE.RingGeometry(9, 11, 40).rotateX(-Math.PI / 2),
    [park.x, 0.07, park.y],
    undefined,
    0,
  );
  const props: CityPropSpec[] = [
    { name: "cong_xom_vuon", width: 8.2, pos: [200, 0, 155] },
  ];
  for (const b of PARK_BENCHES) {
    props.push({
      name: "ghe_da",
      width: 1.6,
      pos: [b.x, citySurfaceHeight(b.x, b.y), b.y],
      rotY: -b.angle,
    });
  }
  const sq = POIS.find((p) => p.code === "quang_truong")!.at;
  k.add(
    "plazaC",
    new THREE.CircleGeometry(20, 48).rotateX(-Math.PI / 2),
    [sq.x, 0.06, sq.y],
    undefined,
    0,
  );
  for (const [r0, r1, part] of [
    [3, 4, "plazaB"],
    [8, 9, "plazaB"],
    [14, 15, "plazaB"],
    [18.5, 20, "plazaA"],
  ] as const)
    k.add(
      part,
      new THREE.RingGeometry(r0, r1, 48).rotateX(-Math.PI / 2),
      [sq.x, 0.065, sq.y],
      undefined,
      0,
    );
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    k.add(
      "plazaB",
      k.box(0.6, 0.01, 4).rotateY(-a),
      [sq.x + Math.cos(a) * 6, 0.065, sq.y + Math.sin(a) * 6],
      undefined,
      0,
    );
  }
  // sân khấu sự kiện (khớp vật cản 512..528 × 56..61) + phông
  k.add("woodDark", k.box(16, 1.0, 5), [520, 0.5, 58.5]);
  k.add("steel", k.box(16, 0.2, 0.2), [520, 4.6, 56.2], undefined, 0);
  for (const x of [512.2, 527.8])
    k.add("steel", k.box(0.2, 4.6, 0.2), [x, 2.3, 56.2], undefined, 0);
  k.add("awnRed", k.box(15, 3.2, 0.08), [520, 2.8, 56.1], undefined, 0);
  signs.push({
    text: poiName("quang_truong"),
    at: [520, 3.4, 56.2],
    rotY: 0,
    w: 10,
    h: 1.3,
    bg: "#b8282a",
    fg: "#ffe9a8",
  });

  // Cây (cùng toạ độ với CITY_TREES trong world.ts) & đèn đường (cùng toạ độ STREET_LAMPS)
  if (CITY_SCENERY.treesEnabled)
    for (const t of CITY_TREES) tree(k, r, t.x, t.y, t.hoaSua);
  for (const l of STREET_LAMPS) lampPost(k, l.x, l.y, l.dir, heads);

  // Chợ Trời: 3 × 3 sạp hoa quả (.glb, cùng toạ độ MARKET_STALLS) + cổng chào có biển
  const mk = POIS.find((p) => p.code === "cho_troi")!.at;
  for (const s of MARKET_STALLS)
    props.push({
      name: "sap_hoa_qua",
      width: 2.8,
      pos: [s.x, citySurfaceHeight(s.x, s.y), s.y],
    });
  for (const dx of [-4.5, 4.5])
    k.add("woodDark", new THREE.CylinderGeometry(0.15, 0.15, 4.4, 8), [
      mk.x + dx,
      2.2,
      35.2,
    ]);
  k.add("roofTile", k.box(10.4, 0.3, 0.8), [mk.x, 4.5, 35.2]);
  signs.push({
    text: poiName("cho_troi"),
    at: [mk.x, 3.85, 35.35],
    rotY: 0,
    w: 8,
    h: 1.0,
    bg: "#b8282a",
    fg: "#ffe9a8",
  });

  // Trà đá Bà Tư: góc vỉa hè dưới tán cây, dù che, bàn thấp + 8 ghế nhựa, phích nước, biển chữ A
  const td = POIS.find((p) => p.code === "tra_da_ba_tu")!.at;
  const tx = td.x + 4,
    tz = td.y + 1.5;
  if (CITY_SCENERY.treesEnabled) tree(k, r, tx + 3.5, tz - 1, false);
  k.add("steel", new THREE.CylinderGeometry(0.04, 0.04, 2.4, 6), [tx, 1.2, tz]);
  k.add(
    "awnGreen",
    new THREE.ConeGeometry(1.9, 0.6, 10),
    [tx, 2.5, tz],
    undefined,
    0.03,
  );
  k.add("woodDark", k.box(1.2, 0.4, 0.7), [tx, 0.2, tz]);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    k.add(
      i % 2 ? "plasticRed" : "plasticBlue",
      new THREE.CylinderGeometry(0.17, 0.15, 0.3, 8),
      [tx + Math.cos(a) * 1.1, 0.15, tz + Math.sin(a) * 0.85],
      undefined,
      0.03,
    );
  }
  k.add(
    "awnRed",
    new THREE.CylinderGeometry(0.1, 0.1, 0.4, 8),
    [tx + 0.3, 0.6, tz],
    undefined,
    0,
  );
  k.add("woodDark", k.box(0.9, 1.1, 0.06), [td.x - 1.5, 0.55, td.y - 0.6]);
  signs.push({
    text: "Trà Đá",
    at: [td.x - 1.5, 0.75, td.y - 0.65],
    rotY: Math.PI,
    w: 0.85,
    h: 0.45,
    bg: "#2f6fb8",
    fg: "#ffffff",
  });

  // Công viên: cổng biển tên phía đại lộ
  signs.push({
    text: poiName("cong_vien"),
    at: [park.x, 2.6, 113.2],
    rotY: Math.PI,
    w: 7,
    h: 0.9,
    bg: "#3f7d3a",
    fg: "#ffffff",
  });
  for (const dx of [-3.6, 3.6])
    k.add("stone", k.box(0.4, 3.1, 0.4), [park.x + dx, 1.55, 113.4]);

  // Bờ sông: kè đá + lan can (chừa đầu cầu), cầu gỗ chữ T, cọc neo, thuyền ở Bến Tàu
  k.add("stone", k.box(240, 0.5, 0.6), [480, 0.25, 155.7], undefined, 0.03);
  for (let x = 361; x < 600; x += 2.5)
    if (x < PIER.x - 0.5 || x > PIER.x + PIER.w + 0.5)
      k.add("rail", k.box(0.06, 0.9, 0.06), [x, 0.95, 155.7], undefined, 0);
  for (const [x0, x1] of [
    [360, PIER.x - 0.3],
    [PIER.x + PIER.w + 0.3, 600],
  ])
    k.add(
      "rail",
      k.box(x1! - x0!, 0.06, 0.06),
      [(x0! + x1!) / 2, 1.4, 155.7],
      undefined,
      0,
    );
  for (let z = PIER.y; z < 163; z += 0.5)
    k.add(
      "wood",
      k.box(PIER.w, 0.08, 0.42),
      [PIER.x + PIER.w / 2, 0.35, z + 0.25],
      undefined,
      0.08,
    );
  k.add(
    "wood",
    k.box(12, 0.08, 2.2),
    [PIER.x + PIER.w / 2, 0.35, 162.4],
    undefined,
    0.05,
  );
  for (const [x, z] of [
    [PIER.x, 157],
    [PIER.x + PIER.w, 157],
    [PIER.x, 160],
    [PIER.x + PIER.w, 160],
    [PIER.x - 4, 162.4],
    [PIER.x + PIER.w + 4, 162.4],
  ])
    k.add("woodDark", new THREE.CylinderGeometry(0.12, 0.12, 1.6, 8), [
      x!,
      0.2,
      z!,
    ]);
  signs.push({
    text: poiName("khu_cau_ca"),
    at: [PIER.x - 1.5, 1.5, 154.6],
    rotY: Math.PI,
    w: 4.6,
    h: 0.7,
    bg: "#1f4f7a",
    fg: "#ffffff",
  });
  k.add("woodDark", k.box(0.1, 1.3, 0.1), [PIER.x - 3.5, 0.65, 154.6]);
  k.add("woodDark", k.box(0.1, 1.3, 0.1), [PIER.x + 0.5, 0.65, 154.6]);
  // thuyền gỗ mũi nhọn neo ở Bến Tàu
  const boat = new THREE.CylinderGeometry(1.2, 0.8, 7, 10, 1, false, 0, Math.PI)
    .rotateZ(Math.PI / 2)
    .rotateX(Math.PI);
  k.add("awnBlue", boat, [584, 0.2, 158.5], undefined, 0.03);
  k.add("awnWhite", k.box(2.4, 1.2, 1.6), [584.5, 0.8, 158.5], undefined, 0.03);
  for (const x of [578, 590])
    k.add("woodDark", new THREE.CylinderGeometry(0.12, 0.12, 1.6, 8), [
      x,
      0.2,
      156.6,
    ]);

  // Tường hai bên cổng gốc khớp với vật cản ở rìa bản đồ; thân cổng dùng model cong_xom_vuon.glb.
  addFarmGate(k, signs, 200, 155, 0, layoutPreview ? "Xóm Vườn" : undefined, false);
  for (const o of OBSTACLES.slice(2, 4)) {
    k.add(
      "wallCream",
      k.box(o.w, 1.8, 0.4),
      [o.x + o.w / 2, 0.9, o.y + 1],
      undefined,
      0.04,
    );
    k.add("roofTile", k.box(o.w, 0.15, 0.7), [o.x + o.w / 2, 1.85, o.y + 1]);
  }
  // sau cổng là đồng lúa dẫn về vườn
  slab("grass", 150, 156, 100, 30, 0.03);

  BUILDINGS.forEach((b, i) =>
    b.poi ? poiBuilding(k, b, signs, props) : filler(k, b, i, layoutPreview),
  );
  if (layoutPreview) {
    for (const cluster of CITY_LAYOUT_PREVIEW) {
      stall(k, r, cluster.seedStall.x, cluster.seedStall.y, "seed");
      if ("produceStall" in cluster) {
        stall(k, r, cluster.produceStall.x, cluster.produceStall.y, "produce");
      }
      if (!("court" in cluster)) continue;
      const { gate, spawn, name, court } = cluster;
      slab("court", court.x, court.y, court.w, court.h, 0.045);
      const yaw = Math.atan2(gate.x - spawn.x, gate.y - spawn.y);
      addFarmGate(
        k,
        signs,
        gate.x + 3 * Math.sin(yaw),
        gate.y + 3 * Math.cos(yaw),
        yaw,
        name,
      );
    }
    const arcade = CITY_SPACES.find(
      ({ code }) => code === "san_khu_tro_choi",
    )!.rect;
    // Vạch ô chơi vẽ trên sân, chừa lối thẳng tới NPC ở giữa.
    for (const x of [arcade.x + 3, arcade.x + arcade.w - 11]) {
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 2; j++) {
          const px = x + i * 1.55;
          const z = arcade.y + 0.6 + j * 1.35;
          k.add(
            (i + j) % 2 ? "awnBlue" : "awnYellow",
            k.box(1.2, 0.006, 0.96),
            [px, citySurfaceHeight(px, z) + 0.005, z],
            undefined,
            0,
          );
        }
      }
    }
  }
  return { geos: k.finish(), signs, heads, props };
}

/** Sign Atlas: mọi biển hiệu vẽ chung 1 canvas, mỗi biển 1 dải; hình gộp thành 1 mesh có UV trỏ đúng dải. */
function signAtlas(signs: Sign[]) {
  const ROW = 128,
    c = document.createElement("canvas");
  c.width = 1024;
  c.height = THREE.MathUtils.ceilPowerOfTwo(signs.length * ROW);
  const g = c.getContext("2d")!;
  g.textAlign = "center";
  g.textBaseline = "middle";
  const geos = signs.map((s, i) => {
    const y = i * ROW;
    // chừa lề 4 px giữa các dải để lọc mipmap không lem màu biển bên cạnh
    g.fillStyle = s.bg;
    g.fillRect(0, y + 4, c.width, ROW - 8);
    g.strokeStyle = s.fg;
    g.lineWidth = 5;
    g.strokeRect(10, y + 12, c.width - 20, ROW - 24);
    g.fillStyle = s.fg;
    // chữ co theo tỉ lệ biển: biển dài thì chữ hẹp lại cho vừa
    const px = Math.min(76, (c.width - 60) / Math.max(4, s.text.length * 0.58));
    g.font = `700 ${px}px 'Be Vietnam Pro', sans-serif`;
    g.fillText(
      s.text.toUpperCase(),
      c.width / 2,
      y + ROW / 2 + 2,
      c.width - 60,
    );
    const p = new THREE.PlaneGeometry(s.w, s.h);
    const uv = p.getAttribute("uv");
    const v0 = 1 - (y + ROW - 6) / c.height,
      v1 = 1 - (y + 6) / c.height;
    for (let j = 0; j < uv.count; j++) uv.setY(j, uv.getY(j) > 0.5 ? v1 : v0);
    return p.rotateY(s.rotY).translate(...s.at);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { geo: mergeGeometries(geos)!, tex };
}

/** Vầng sáng tròn dưới chân đèn (cộng màu, không cần đèn thật); gộp tất cả thành 1 hình. */
function glows(heads: V3[]) {
  const geo = mergeGeometries(
    heads.map(([x, , z]) =>
      new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2).translate(x, 0.16, z),
    ),
  )!;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  rg.addColorStop(0, "rgba(255,206,140,1)");
  rg.addColorStop(1, "rgba(255,206,140,0)");
  g.fillStyle = rg;
  g.fillRect(0, 0, 64, 64);
  return { geo, tex: new THREE.CanvasTexture(c) };
}

/** Six reusable, shadow-free lights: emissive bulbs alone cannot illuminate the street. */
function StreetLights({ heads, night }: { heads: V3[]; night: number }) {
  const slots = useRef<(THREE.PointLight | null)[]>([]);
  const pos = usePlayerPos();
  const since = useRef(Infinity);
  const k = lampLevel(night);
  useFrame((_, dt) => {
    if ((since.current += dt) < 0.25) return;
    since.current = 0;
    const nearby = nearestCityLights(heads, pos.x, pos.z);
    slots.current.forEach((light, i) => {
      if (!light) return;
      const at = nearby[i];
      if (at) light.position.set(...at);
      // Keep the same light slots mounted to avoid shader recompiles as the player moves.
      light.intensity = at ? 95 * k : 0;
    });
  });
  return (
    <>
      {Array.from({ length: 6 }, (_, i) => (
        <pointLight
          key={i}
          ref={(light) => {
            slots.current[i] = light;
          }}
          color="#ffe2b0"
          intensity={0}
          distance={36}
          decay={2}
        />
      ))}
    </>
  );
}

/** Đạo cụ / công trình .glb ngoài phố: tự phóng theo bề rộng `width` và đặt đáy tại `Y=0`. */
function CityPropModel({ name, width, pos, rotY = 0 }: CityPropSpec) {
  const { scene } = useGLTF(`/models/city/${name}.glb`, true, true, attachKtx2);
  const model = useMemo(() => {
    const clone = scene.clone();
    clone.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(clone);
    const w = box.max.x - box.min.x;
    const s = w > 0.05 ? width / w : 1;
    clone.scale.setScalar(s);
    clone.position.y = -box.min.y * s;
    clone.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true;
    });
    return clone;
  }, [scene, width]);
  return <primitive object={model} position={pos} rotation-y={rotY} />;
}

export function CityStatic({
  night,
  layoutPreview = false,
}: {
  night: number;
  layoutPreview?: boolean;
}) {
  const { geos, signs, heads, props } = useMemo(
    () => build(layoutPreview),
    [layoutPreview],
  );
  const atlas = useMemo(() => signAtlas(signs), [signs]);
  const glow = useMemo(() => glows(heads), [heads]);
  const bulbs = useMemo(
    () =>
      mergeGeometries(
        heads.map(([x, y, z]) =>
          new THREE.BoxGeometry(0.5, 0.12, 0.3).translate(x, y, z),
        ),
      )!,
    [heads],
  );
  useDispose(geos, () => {
      for (const [, g] of geos) g.dispose();
      atlas.geo.dispose();
      atlas.tex.dispose();
      glow.geo.dispose();
      glow.tex.dispose();
      bulbs.dispose();
    });
  // đèn đường + hộp đèn biển hiệu bật từ chạng vạng (18:00 theo lightAt), sáng đủ khi tối hẳn
  const k = lampLevel(night);
  return (
    <>
      <Suspense fallback={null}>
        {props.map((p, i) => (
          <CityPropModel key={`${p.name}-${i}`} {...p} />
        ))}
      </Suspense>
      <StreetLights heads={heads} night={night} />
      {geos.map(([p, g]) => (
        <mesh
          key={p}
          geometry={g}
          castShadow={!FLAT.has(p)}
          receiveShadow
          userData={{ camBlock: p === "roofTile" }}
        >
          <meshStandardMaterial
            vertexColors
            roughness={
              p === "glass" || p === "glassShop" || p === "inox" ? 0.35 : 0.85
            }
            metalness={p === "inox" || p === "steel" ? 0.4 : 0}
            emissive={p === "windowWarm" ? "#ffe0a1" : "#000000"}
            emissiveIntensity={p === "windowWarm" ? k * 0.28 : 0}
          />
        </mesh>
      ))}
      <mesh geometry={atlas.geo}>
        <meshStandardMaterial
          map={atlas.tex}
          emissiveMap={atlas.tex}
          emissive="#ffffff"
          emissiveIntensity={k * 0.9}
          roughness={0.6}
        />
      </mesh>
      <mesh geometry={bulbs}>
        <meshStandardMaterial
          color="#f3ead8"
          emissive="#ffe2b0"
          emissiveIntensity={k * 8}
          roughness={0.3}
        />
      </mesh>
      <mesh geometry={glow.geo} visible={k > 0}>
        <meshBasicMaterial
          map={glow.tex}
          transparent
          opacity={0.5 * k}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
    </>
  );
}
