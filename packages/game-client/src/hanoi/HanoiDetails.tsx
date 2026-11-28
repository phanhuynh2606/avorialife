import { useDispose } from "../hooks/use-dispose";
import { Character, SAMPLE_LOOKS } from "../character";
import { HanoiGateShops, WalkInConvenienceStore } from "./HanoiShops";
import { ServiceBuildings } from "./ServiceBuildings";
import { GameHall } from "./GameHall";
import { StreetTrees, type StreetTreeInstance, type TreeKind } from "../trees";
import { planDistrictTrees } from "./street-trees-plan";
import { OSM_PARK_TREES } from "./osm-park-trees";
import { HanoiFlags } from "./street-flags";
import { SidewalkLife } from "./sidewalk-life";
import { HANOI_MODELS } from "@avoria/assets-manifest";
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { memo, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { buildThapButGeometry } from "./thap-but";
import { HanoiStreetLife } from "./HanoiStreetLife";

import { HanoiPropsLayer } from "./HanoiPropsLayer";
import {
  LANDMARK_BUILDERS,
  TRANG_TIEN_PLAZA,
} from "./landmarks";
import { EXTRA_LANDMARKS } from "./landmarks-extended";
import { HanoiSigns } from "./HanoiSigns";
import { ChunkedMesh } from "./ChunkedMesh";
import * as THREE from "three/webgpu";
import {
  CONVENIENCE_STORES,
  COURT_DEPTH,
  COURT_PLANTERS,
  COURT_WIDTH,
  GATE_Z,
  HANOI_GATES,
  HANOI_MAP,
  HANOI_OFFSET,
  HANOI_SERVICES,
  SERVICE_BUILDINGS,
  HANOI_STALLS,
  HANOI_SURFACE,
  NGOC_SON,
  PARK_TREES,
  QUAN_AN_VAT_FRAME,
  hanoiSurfaceAt,
  STALL_Z,
  THE_HUC,
  TURTLE_TOWER,
  THAP_BUT,
  FUEL_STATIONS,
  WORLD_CONFIG,
  planWalkingStreetBarriers,
  walkingStreetOpen,
  courtPoint,
  roadWidth,
  serviceLots,
  type HanoiGate,
} from "@avoria/game-config";

const LAKE_WILLOWS = [
  [47, -43],
  [45.5, -33],
  [43.8, -22],
  [43.1, -12],
  [40.8, 7],
  [40.2, 19],
  [44.0, 29],
  [47.2, 38],
  [49.6, 49],
  [58, -110],
  [63, -155],
  [74, -205],
  [95, -255],
  [125, -295],
  [188, -285],
  [212, -230],
  [218, -165],
  [216, -95],
  [204, -20],
  [190, 55],
  [172, 125],
  [154, 185],
  [126, 232],
  [88, 250],
  [58, 225],
  [54, 155],
  [56, 95],
] as const;

const ISLAND_TREES = [
  [126, -273],
  [136, -290],
  [160, -290],
  [157.8, -270],
  [141.5, -256],
  [130.5, -263.5],
  [211.7, -270.6],
  [214.5, -288.3],
] as const;

// Gốc cây phải cách mọi nhà ≥ 2,5 m (tán không xuyên mái): toạ độ cây viết tay từ bản đồ cũ có thể rơi vào dãy nhà mới
const houseRings = HANOI_MAP.buildings.filter((b) => !b.glb && !b.hidden3d).map((b) => b.outline);
function nearHouse(x: number, z: number, r = 2.5) {
  for (const ring of houseRings) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i]!,
        b = ring[j]!;
      if (a.y > z !== b.y > z && x < ((b.x - a.x) * (z - a.y)) / (b.y - a.y) + a.x) inside = !inside;
      const dx = b.x - a.x,
        dy = b.y - a.y;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.y) * dy) / (dx * dx + dy * dy || 1)));
      if (Math.hypot(x - a.x - t * dx, z - a.y - t * dy) < r) return true;
    }
    if (inside) return true;
  }
  return false;
}
const inRing = (ring: readonly { x: number; y: number }[], x: number, z: number) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++)
    if (ring[i]!.y > z !== ring[j]!.y > z && x < ((ring[j]!.x - ring[i]!.x) * (z - ring[i]!.y)) / (ring[j]!.y - ring[i]!.y) + ring[i]!.x)
      hit = !hit;
  return hit;
};
// cây viết tay/sinh theo bờ có thể rơi xuống lòng hồ: bỏ cây nằm trong mặt nước (trừ đảo = lỗ của mặt nước)
const inWater = (x: number, z: number) =>
  HANOI_MAP.water.some((w) => inRing(w.outline, x, z) && !(w.holes ?? []).some((h) => inRing(h, x, z)));
const clearTrees = (list: StreetTreeInstance[]) =>
  list.filter(
    (t) =>
      !nearHouse(t.position[0], t.position[2]) &&
      !inWater(t.position[0], t.position[2]) &&
      // gốc cây không mọc giữa lòng đường (toạ độ viết tay/sinh theo phố cũ có thể lệch vào làn xe)
      hanoiSurfaceAt({ x: t.position[0], y: t.position[2] }) !== "road",
  );

// Cây Sấu Hà Nội trồng dọc vườn hoa, đảo Ngọc Sơn và 4 sân cổng.
const STREET_TREES: StreetTreeInstance[] = clearTrees([
  ...ISLAND_TREES.map<StreetTreeInstance>(([x, z], i) => ({
    position: [x, HANOI_SURFACE.greenery, z],
    scale: 0.9 + (i % 4) * 0.06,
    rotationY: i * 2.4,
  })),
  ...PARK_TREES.map<StreetTreeInstance>(({ x, y }, i) => ({
    position: [x, HANOI_SURFACE.greenery, y],
    scale: 0.8 + (i % 4) * 0.07,
    rotationY: i * 2.4,
  })),
  ...HANOI_GATES.flatMap((g) => [
    ...COURT_PLANTERS.map<StreetTreeInstance>(({ x, z }, i) => {
      const p = courtPoint(g, x, z + 0.09);
      return {
        position: [p.x, HANOI_SURFACE.court + 0.39, p.y],
        scale: 0.36 + i * 0.025,
        rotationY: i * 2.4,
      };
    }),
    ...[-7.6, 7.6].map<StreetTreeInstance>((x, i) => {
      const p = courtPoint(g, x, GATE_Z - 1.2);
      return {
        position: [p.x, HANOI_SURFACE.ground, p.y],
        scale: 0.72 + i * 0.06,
        rotationY: i * 2.4,
      };
    }),
  ]),
]);

const toTrees = (
  pts: readonly (readonly [number, number])[],
  y: number,
  base: number,
  step = 0.08,
): StreetTreeInstance[] =>
  clearTrees(
    pts.map(([x, z], i) => ({
      position: [x, y, z],
      scale: base + (i % 4) * step,
      rotationY: i * 1.9,
    })),
  );

/** Cây đúng phong cảnh Hà Nội & Hồ Gươm: Liễu rủ ven hồ, Phượng vĩ đỏ, Bằng lăng tím, Đa cổ thụ, Hoa giấy phố cổ. */
/** Lộc vừng mỗi 70 m dọc bờ Hồ Gươm, sát mép nước 1,6 m (cây nghiêng ra hồ như ảnh quen thuộc). */
function lakeLocVung() {
  const lake = [...HANOI_MAP.water].sort((a, b) => b.outline.length - a.outline.length)[0];
  if (!lake) return [];
  const ring = lake.outline;
  const c = ring.reduce((s, p) => ({ x: s.x + p.x / ring.length, y: s.y + p.y / ring.length }), { x: 0, y: 0 });
  const out: [number, number][] = [];
  let walked = 0,
    next = 30;
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1]!,
      b = ring[i]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    while (len > 0 && next <= walked + len) {
      const t = (next - walked) / len;
      const m = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      const d = Math.hypot(m.x - c.x, m.y - c.y) || 1;
      out.push([m.x + ((m.x - c.x) / d) * 1.6, m.y + ((m.y - c.y) / d) * 1.6]);
      next += 70;
    }
    walked += len;
  }
  return out;
}

/** Gom cây theo loài để mỗi loài là một lớp instanced. */
function districtTreeGroups() {
  const by = new Map<TreeKind, StreetTreeInstance[]>();
  for (const t of planDistrictTrees()) {
    const list = by.get(t.kind) ?? [];
    list.push({ position: [t.x, HANOI_SURFACE.sidewalk, t.z], scale: t.scale, rotationY: t.yaw });
    by.set(t.kind, list);
  }
  return [...by].map(([kind, instances]) => ({ kind, instances }));
}

/** Gom các nhóm cây trùng loài thành 1 InstancedMesh duy nhất mỗi loài để giữ draw call gọn. */
function mergeTreeGroups(list: readonly { kind: TreeKind; instances: StreetTreeInstance[] }[]) {
  const by = new Map<TreeKind, StreetTreeInstance[]>();
  for (const { kind, instances } of list) {
    const bucket = by.get(kind) ?? [];
    bucket.push(...instances);
    by.set(kind, bucket);
  }
  return [...by].map(([kind, instances]) => ({ kind, instances }));
}

const DECOR_TREES: { kind: TreeKind; instances: StreetTreeInstance[] }[] = mergeTreeGroups([
  { kind: "locvung", instances: toTrees(lakeLocVung(), HANOI_SURFACE.greenery, 0.9, 0.08) },
  // 297 gốc cây thật lọc từ 742 node natural=tree trên OSM quanh Hồ Gươm & Vườn hoa Lý Thái Tổ
  ...OSM_PARK_TREES.map(({ kind, points }) => ({
    kind,
    instances: toTrees(points, HANOI_SURFACE.greenery, kind === "banyan" ? 0.85 : 0.92, 0.07),
  })),
  // cây đường phố đúng loài từng phố (street-trees-plan.ts) thay cho bàng/hoa sữa xen đều mọi phố
  ...districtTreeGroups(),
  {
    kind: "willow",
    instances: toTrees(LAKE_WILLOWS, HANOI_SURFACE.greenery, 0.92, 0.06),
  },
  {
    kind: "flamboyant",
    instances: toTrees(
      [
        [49, -58],
        [62, 74],
        [106, 240],
        [164, 155],
        [214, -252],
        [-72, 108],
      ],
      HANOI_SURFACE.greenery,
      0.95,
      0.06,
    ),
  },
  {
    kind: "banglang",
    instances: toTrees(
      [
        [-94, 114],
        [-118, 120],
        [-144, 104],
        [-68, -134],
        [-16, -152],
        [136, 256],
        [176, 272],
      ],
      HANOI_SURFACE.greenery,
      0.88,
      0.06,
    ),
  },
  {
    kind: "banyan",
    instances: toTrees(
      [
        [148, -264],
        [80, 232],
        [-160, 82],
      ],
      HANOI_SURFACE.greenery,
      0.82,
      0.05,
    ),
  },
  {
    kind: "bougainvillea",
    instances: toTrees(
      [
        [serviceLots.tra_da_ba_tu[0] - 2.2, serviceLots.tra_da_ba_tu[1] - 0.5],
        [serviceLots.tra_da_ba_tu[0] + 2.2, serviceLots.tra_da_ba_tu[1] - 0.5],
        [serviceLots.nha_van_hoa[0] - 2.0, serviceLots.nha_van_hoa[1] - 0.6],
        [serviceLots.quang_truong[0] - 4.0, serviceLots.quang_truong[1] - 1.0],
        [serviceLots.quang_truong[0] + 4.0, serviceLots.quang_truong[1] - 1.0],
      ],
      HANOI_SURFACE.footway,
      0.82,
      0.04,
    ),
  },
  {
    kind: "peach",
    instances: toTrees(
      [
        [134, -278],
        [152, -284],
        [118, 260],
      ],
      HANOI_SURFACE.greenery,
      0.88,
      0.05,
    ),
  },
]);

const CITY_PROPS: {
  name: keyof typeof HANOI_MODELS;
  position: [number, number, number];
  size: number;
  rotationY?: number;
}[] = [
  // Chợ Trời Hoa Sữa: 3 sạp hoa quả đặt bám theo lô cho_troi
  { name: "sap_hoa_qua", position: [serviceLots.cho_troi[0] - 3.5, HANOI_SURFACE.greenery, serviceLots.cho_troi[1] - 2.8], size: 2.35 },
  { name: "sap_hoa_qua", position: [serviceLots.cho_troi[0], HANOI_SURFACE.greenery, serviceLots.cho_troi[1] - 3.6], size: 2.35 },
  { name: "sap_hoa_qua", position: [serviceLots.cho_troi[0] + 3.5, HANOI_SURFACE.greenery, serviceLots.cho_troi[1] - 2.8], size: 2.35 },
  // Sạp trái cây đặt ngay cạnh Tiệm Tiện Lợi Cô Mai
  { name: "sap_hoa_qua", position: [serviceLots.tiem_tien_loi[0] + 3.4, HANOI_SURFACE.footway, serviceLots.tiem_tien_loi[1] + 0.2], size: 2.05 },
  // Xe nước mía bên Quán Trà Đá Bà Tư & Quán Ăn Vặt
  { name: "xe_mia", position: [serviceLots.tra_da_ba_tu[0] + 3.2, HANOI_SURFACE.footway, serviceLots.tra_da_ba_tu[1] - 0.3], size: 1.75 },
  { name: "xe_mia", position: [serviceLots.quan_an_vat[0] - 2.5, HANOI_SURFACE.greenery, serviceLots.quan_an_vat[1] - 1.0], size: 1.75 },
  // Ghế đá công viên, quảng trường & vỉa hè phố Hàng Trống
  { name: "ghe_da", position: [serviceLots.cong_vien[0] - 4, HANOI_SURFACE.footway, serviceLots.cong_vien[1] - 3], size: 1.65, rotationY: 0.4 },
  { name: "ghe_da", position: [serviceLots.cong_vien[0] + 4, HANOI_SURFACE.footway, serviceLots.cong_vien[1] - 3], size: 1.65, rotationY: -0.4 },
  { name: "ghe_da", position: [serviceLots.quang_truong[0] - 5, HANOI_SURFACE.greenery, serviceLots.quang_truong[1] - 4], size: 1.65, rotationY: 0.5 },
  { name: "ghe_da", position: [serviceLots.quang_truong[0] + 5, HANOI_SURFACE.greenery, serviceLots.quang_truong[1] - 4], size: 1.65, rotationY: -0.5 },
  { name: "ghe_da", position: [-120.2, HANOI_SURFACE.footway, 122.2], size: 1.65, rotationY: 0 },
  { name: "ghe_da", position: [-96.5, HANOI_SURFACE.greenery, 121.5], size: 1.65, rotationY: Math.PI },
];

function buildDetails() {
  const parts: THREE.BufferGeometry[] = [];
  const matrix = new THREE.Matrix4();
  const add = (geometry: THREE.BufferGeometry, color: string) => {
    geometry.applyMatrix4(matrix);
    const tint = new THREE.Color(color);
    const colors = new Float32Array(geometry.attributes.position!.count * 3);
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    parts.push(geometry);
  };
  const box = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    tilt = 0,
  ) =>
    add(new THREE.BoxGeometry(w, h, d).rotateX(tilt).translate(x, y, z), color);

  for (const gate of HANOI_GATES) {
    matrix
      .makeRotationY(THREE.MathUtils.degToRad(gate.angle))
      .setPosition(gate.x, 0, gate.y);
    const floor = HANOI_SURFACE.court;
    box(0, floor / 2, 0, COURT_WIDTH, floor, COURT_DEPTH, "#c5b59c");
    for (const { x, z, width, depth } of COURT_PLANTERS) {
      box(x, floor + 0.18, z, width, 0.36, depth, "#9b8770");
      box(x, floor + 0.375, z, width - 0.17, 0.04, depth - 0.17, "#637e49");
      box(
        x,
        floor + 0.42,
        z - depth / 2 + 0.17,
        width - 0.08,
        0.1,
        0.31,
        "#7f6047",
      );
      for (const [dx, color] of [
        [-0.65, "#bb6959"],
        [0.58, "#d2a25d"],
      ] as const)
        add(
          new THREE.SphereGeometry(0.26, 7, 4)
            .scale(1, 0.71, 1)
            .translate(x + dx, floor + 0.52, z + 0.19),
          color,
        );
    }
    for (const x of [-2.08, 2.08]) {
      box(x, 1.63, GATE_Z, 0.54, 3.1, 0.65, "#ddc89d");
      box(x, 0.24, GATE_Z, 0.62, 0.32, 0.73, "#817769");
      box(x, 2.95, GATE_Z, 0.69, 0.22, 0.79, "#be9c67");
    }
    box(0, 3.12, GATE_Z, 4.78, 0.39, 0.76, "#d4b480");
    for (const side of [-1, 1]) {
      box(
        0,
        3.57,
        GATE_Z + side * 0.35,
        5.24,
        0.18,
        0.9,
        "#8c4333",
        side * 0.39,
      );
      for (let x = -2.42; x < 2.5; x += 0.23)
        box(
          x,
          3.66,
          GATE_Z + side * 0.35,
          0.065,
          0.085,
          0.86,
          "#a3543d",
          side * 0.39,
        );
      box(0, 2.65, GATE_Z + 0.29 * side, 1.74, 0.28, 0.065, "#52382b");
    }
    box(0, 4.02, GATE_Z, 3.44, 0.52, 0.14, "#722e28");

    const front = courtPoint(gate, 0, COURT_DEPTH / 2);
    const dx = gate.entrance.x - front.x;
    const dz = gate.entrance.y - front.y;
    matrix
      .makeRotationY(Math.atan2(dx, dz))
      .setPosition(front.x + dx / 2, 0, front.y + dz / 2);
    box(
      0,
      HANOI_SURFACE.entrance - 0.03,
      0,
      3.9,
      0.06,
      Math.hypot(dx, dz) + 0.3,
      "#b4a58c",
    );
    matrix
      .makeRotationY(THREE.MathUtils.degToRad(gate.angle))
      .setPosition(gate.x, 0, gate.y);
  }

  // Quán Dì Út theo ảnh docs/references/hanoi-street/quan-di-ut.png: mặt tiền mở sáng ấm, mái bạt sọc xanh,
  // tủ kính đồ chiên, bếp ga + chảo, thùng đá, 3 bàn inox thấp + ghế nhựa đỏ/xanh, bảng menu. Gốc = chân tường, +Z ra phố.
  function diUtStall() {
    const F = QUAN_AN_VAT_FRAME;
    matrix.makeRotationY(THREE.MathUtils.degToRad(F.deg)).setPosition(F.x, HANOI_SURFACE.sidewalk, F.y);
    const cyl = (x: number, y: number, z: number, r: number, h: number, color: string) =>
      add(new THREE.CylinderGeometry(r, r * 0.9, h, 10).translate(x, y, z), color);
    box(0, 0.02, 1.9, 5.4, 0.04, 3.8, "#b9b0a2");
    // mặt tiền nhà: lòng tiệm sáng ấm + khung cửa gỗ xanh + nền gạch đỏ
    box(0.4, 1.35, 0.04, 3.2, 2.6, 0.06, "#f2cf86");
    for (const sx of [-1.25, 2.05]) box(sx, 1.35, 0.1, 0.14, 2.7, 0.12, "#2f6b55");
    box(0.4, 2.72, 0.1, 3.5, 0.14, 0.12, "#2f6b55");
    // mái tôn + bạt sọc xanh trắng, 2 cột thép trước
    box(0, 2.95, 1.25, 5.6, 0.05, 2.6, "#8f9aa0", -0.18);
    for (let i = 0; i < 11; i++) {
      const sx = -2.5 + i * 0.5;
      const c = i % 2 ? "#f4f1ea" : "#5b6fc4";
      box(sx, 2.55, 1.85, 0.5, 0.04, 2.5, c, -0.14);
      box(sx, 2.27, 3.08, 0.5, 0.26, 0.03, c);
    }
    for (const sx of [-2.6, 2.6]) box(sx, 1.2, 3.05, 0.06, 2.4, 0.06, "#7d8487");
    for (let i = 0; i < 5; i++) add(new THREE.SphereGeometry(0.08, 8, 6).translate(-2 + i, 2.25, 2.9), "#fff2c0");
    // tủ kính đồ chiên trên xe đẩy inox
    box(-1.5, 0.45, 1.4, 1.5, 0.8, 0.6, "#c6c9cc");
    box(-1.5, 1.1, 1.4, 1.5, 0.5, 0.6, "#cfe3e6");
    ([["#d98a3a", -2.0], ["#f0c64a", -1.5], ["#e7a25a", -1.0]] as const).forEach(([c, sx]) => box(sx, 0.95, 1.4, 0.42, 0.12, 0.42, c));
    box(-1.5, 1.38, 1.4, 1.55, 0.05, 0.65, "#b9bdc0");
    cyl(-1.95, 1.5, 1.4, 0.05, 0.22, "#c8282a");
    cyl(-1.8, 1.5, 1.4, 0.05, 0.22, "#f2bf2a");
    // bếp ga + chảo, bình ga, rổ rau, thùng đá đỏ
    box(1.1, 0.45, 0.8, 1.1, 0.9, 0.6, "#b9bdc0");
    cyl(1.1, 0.98, 0.8, 0.28, 0.12, "#2b2b2b");
    cyl(0.35, 0.3, 0.6, 0.18, 0.6, "#3f7a52");
    box(1.1, 1.1, 0.35, 0.6, 0.22, 0.35, "#c8282a");
    box(2.1, 0.25, 0.7, 0.75, 0.5, 0.5, "#d33b30");
    box(2.1, 0.52, 0.7, 0.77, 0.06, 0.52, "#f2f0ea");
    // 3 bàn inox thấp, mỗi bàn 2–3 ghế nhựa đỏ/xanh
    for (const [tx, tz] of [[-1.7, 2.55], [0.1, 2.75], [1.8, 2.55]] as const) {
      box(tx, 0.5, tz, 0.85, 0.04, 0.55, "#c6c9cc");
      for (const lx of [-0.38, 0.38]) for (const lz of [-0.24, 0.24]) box(tx + lx, 0.25, tz + lz, 0.04, 0.5, 0.04, "#9ea2a5");
      [[-0.55, 0], [0.55, 0], [0, 0.5]].forEach(([sx, sz], k) =>
        cyl(tx + sx!, 0.15, tz + sz!, 0.15, 0.3, (k + Math.round(tx)) % 2 ? "#2f6ec2" : "#cc4238"),
      );
      cyl(tx + 0.2, 0.6, tz, 0.035, 0.18, "#c8282a");
    }
    // bảng menu phấn + chậu cây hai bên
    box(2.75, 0.7, 2.2, 0.7, 1.0, 0.05, "#2e2b27", -0.15);
    box(2.75, 0.7, 2.2, 0.76, 1.06, 0.03, "#8a5f3b", -0.15);
    for (const sx of [-2.4, 2.4]) {
      cyl(sx, 0.25, 0.45, 0.22, 0.5, "#e8e2d6");
      add(new THREE.SphereGeometry(0.42, 7, 5).scale(1, 1.2, 1).translate(sx, 0.85, 0.45), "#4f8a3a");
    }
    matrix.identity();
  }

  matrix.identity();
  // lô có công trình img2threejs riêng (SERVICE_BUILDINGS) cũng không dựng quầy gỗ chung
  const NO_STALL = new Set<string>(["tiem_xe_dap", "cong_vien", "quang_truong", "nha_van_hoa", "van_phong_phuong", "khu_cau_ca", "ben_tau", "tiem_tien_loi", "tiem_goi_dau", ...SERVICE_BUILDINGS.map((b) => b.code)]);
  for (const { code, x, y } of HANOI_SERVICES) {
    if (NO_STALL.has(code) || code in FUEL_STATIONS) continue;
    if (code === "quan_an_vat") {
      diUtStall();
      continue;
    }
    box(x, 0.08, y, 4.6, 0.04, 3.8, "#cbb27e");
    if (code === "tra_da_ba_tu") {
      // Quầy vách nhà phía sau + dù che + bàn trà đá thấp, phích nước & 4 ghế nhựa
      box(x, 0.52, y + 1.45, 2.6, 0.84, 0.62, "#8a5f3b");
      box(x, 2.38, y + 1.2, 3.8, 0.14, 1.4, "#3d7a4f", -0.22);
      for (const sx of [-1.6, 1.6]) box(x + sx, 1.2, y + 1.65, 0.08, 2.2, 0.08, "#5c4a38");
      const tx = x + 2.1, tz = y - 0.15;
      add(new THREE.CylinderGeometry(0.04, 0.04, 2.4, 6).translate(tx, 1.25, tz), "#b6bcc2");
      add(new THREE.CylinderGeometry(0.12, 1.45, 0.45, 8).translate(tx, 2.45, tz), "#3d7a4f");
      box(tx, 0.28, tz, 0.85, 0.36, 0.65, "#8a5f3b");
      add(new THREE.CylinderGeometry(0.08, 0.09, 0.28, 8).translate(tx - 0.18, 0.6, tz), "#c93b2f");
      box(tx + 0.14, 0.52, tz, 0.22, 0.12, 0.18, "#3e8b52");
      for (const [dx, dz, c] of [
        [-0.62, 0.2, "#2f6ec2"],
        [-0.62, -0.35, "#cc4238"],
        [0.62, 0.2, "#2f6ec2"],
        [0.62, -0.35, "#cc4238"],
      ] as const)
        add(new THREE.CylinderGeometry(0.16, 0.14, 0.26, 8).translate(tx + dx, 0.22, tz + dz), c);
    } else if (code === "tiem_tien_loi") {
      // Dựng bằng HanoiConvenienceStore riêng (có mặt kính, biển 24H, kệ hàng & tủ mát).
    } else if (code === "cho_troi") {
      for (const dx of [-4.2, 4.2]) box(x + dx, 1.7, y - 2.4, 0.22, 3.2, 0.22, "#6a4932");
      box(x, 3.25, y - 2.4, 9.2, 0.55, 0.3, "#b8282a");
      box(x, 3.58, y - 2.4, 9.6, 0.16, 0.48, "#7e3d28");
    } else if (code === "quan_an_vat") {
      box(x + 1.6, 2.32, y + 0.2, 2.8, 0.12, 2.0, "#d87c38", -0.1);
      for (const dx of [0.8, 2.2]) {
        box(x + dx, 0.28, y - 0.1, 0.72, 0.36, 0.72, "#8a5f3b");
        for (const dz of [-0.55, 0.55])
          add(new THREE.CylinderGeometry(0.16, 0.14, 0.26, 8).translate(x + dx, 0.22, y - 0.1 + dz), "#cc4238");
      }
    } else {
      box(x, 0.5, y + 1.35, 2.8, 0.8, 0.65, "#8a5f3b");
      box(x, 2.38, y + 1.15, 3.6, 0.14, 1.3, "#b4593e", -0.2);
      for (const sx of [-1.55, 1.55]) box(x + sx, 1.2, y + 1.55, 0.08, 2.2, 0.08, "#586268");
    }
  }

  // Cây xăng & trạm sạc: khu riêng trên lô xoay theo phố (trục z cục bộ = hướng ra phố)
  for (const lot of HANOI_MAP.lots ?? []) {
    const fuel = FUEL_STATIONS[lot.id];
    if (!fuel) continue;
    matrix.makeRotationY((lot.angle * Math.PI) / 180).setPosition(lot.x, 0, lot.y);
    const W = lot.w,
      D = lot.d,
      top = HANOI_SURFACE.court;
    box(0, top / 2, 0, W, top, D, "#b9b5aa");
    // vạch sơn sân + gờ lối vào
    for (const sx of [-W / 2 + 0.2, W / 2 - 0.2]) box(sx, top + 0.004, 0, 0.12, 0.01, D - 0.4, "#f2efe6");
    if (fuel === "petrol") {
      for (const [cx, cz] of [[-4, -3.1], [4, -3.1], [-4, 2.1], [4, 2.1]] as const) box(cx, top + 2.6, cz, 0.3, 5.2, 0.3, "#e4e1d8");
      box(0, top + 5.3, -0.5, 10.4, 0.36, 7.4, "#f4f2ec");
      box(0, top + 5.05, -0.5, 10.5, 0.28, 7.5, "#c8342b");
      for (const ix of [-2.4, 2.4]) {
        box(ix, top + 0.1, -0.5, 1.1, 0.2, 3.6, "#d3c34a");
        for (const pz of [-1.4, 0.4]) {
          box(ix, top + 0.95, pz, 0.72, 1.5, 0.46, "#c8342b");
          box(ix, top + 1.45, pz + 0.24, 0.5, 0.32, 0.03, "#16212a");
          box(ix + 0.4, top + 0.9, pz, 0.06, 0.7, 0.06, "#1c1c1c");
        }
      }
      // ki-ốt thu ngân cuối sân + biển giá ở mép phố
      box(-W / 2 + 2.3, top + 1.5, -D / 2 + 1.7, 3.6, 3, 2.8, "#ece3cf");
      box(-W / 2 + 2.3, top + 1.3, -D / 2 + 3.12, 2.6, 1.8, 0.05, "#7fb0c4");
      box(-W / 2 + 2.3, top + 3.1, -D / 2 + 1.7, 3.9, 0.2, 3.1, "#c8342b");
      box(W / 2 - 1, top + 2.2, D / 2 - 0.9, 0.16, 4.4, 0.16, "#5d5d58");
      box(W / 2 - 1, top + 3.9, D / 2 - 0.9, 1.3, 1.7, 0.18, "#c8342b");
      box(W / 2 - 1, top + 3.75, D / 2 - 0.8, 1.0, 1.0, 0.02, "#f4f1ea");
    } else {
      for (let k = -1; k <= 1; k++) {
        const bx = k * 3.2;
        box(bx, top + 0.006, -0.6, 2.8, 0.012, 5.2, "#3b8f5a");
        box(bx, top + 0.85, -D / 2 + 0.7, 0.55, 1.7, 0.4, "#2e9c63");
        box(bx, top + 1.3, -D / 2 + 0.92, 0.36, 0.34, 0.03, "#18242c");
        box(bx, top + 1.74, -D / 2 + 0.7, 0.55, 0.08, 0.4, "#9ff0c0");
        box(bx + 0.3, top + 0.7, -D / 2 + 0.85, 0.05, 0.7, 0.05, "#1c1c1c");
      }
      for (const [cx, cz] of [[-5, -3.4], [5, -3.4], [-5, 1.8], [5, 1.8]] as const) box(cx, top + 1.8, cz, 0.22, 3.6, 0.22, "#d9d6cf");
      // mái pin mặt trời nghiêng nhẹ về phía sau
      box(0, top + 3.7, -0.8, 11, 0.14, 6.2, "#27466b");
      box(0, top + 3.6, -0.8, 11.2, 0.08, 6.4, "#cfd5db");
      box(W / 2 - 0.9, top + 1.9, D / 2 - 0.8, 0.14, 3.8, 0.14, "#5d5d58");
      box(W / 2 - 0.9, top + 3.4, D / 2 - 0.8, 1.2, 1.2, 0.16, "#2e9c63");
      box(W / 2 - 0.9, top + 3.4, D / 2 - 0.7, 0.5, 0.8, 0.02, "#fff27a");
    }
  }
  matrix.identity();

  // Lát đoạn ngõ giữa hai mặt tiền hướng tuyến đi bộ.
  matrix.identity();
  for (const [x, z] of [
    [43, -16],
    [44, 25],
    [48, 43],
  ] as const) {
    box(x, 0.57, z, 0.49, 0.12, 1.8, "#75553b");
    for (const offset of [-0.65, 0.65])
      box(x, 0.34, z + offset, 0.39, 0.47, 0.11, "#625f55");
  }

  // Rào chắn vàng-đen tại các giao điểm đường với ranh giới đi bộ của bản đồ (báo rõ hết khu vực).
  const minX = -HANOI_OFFSET.x;
  const maxX = WORLD_CONFIG.width - HANOI_OFFSET.x;
  const minZ = -HANOI_OFFSET.y;
  const maxZ = WORLD_CONFIG.height - HANOI_OFFSET.y;
  const placedBarriers: [number, number][] = [];
  const addBarrier = (x: number, z: number, yaw: number, w: number) => {
    if (placedBarriers.some(([px, pz]) => Math.hypot(px - x, pz - z) < 5)) return;
    placedBarriers.push([x, z]);
    matrix.makeRotationY(yaw).setPosition(x, 0, z);
    const span = Math.min(8, Math.max(2.6, w));
    const stripes = Math.max(3, Math.round(span / 0.6));
    const sw = span / stripes;
    for (let i = 0; i < stripes; i++) {
      box(-span / 2 + (i + 0.5) * sw, 0.92, 0, sw - 0.01, 0.24, 0.08, i % 2 ? "#252629" : "#e6b82e");
    }
    for (const px of [-span / 2 + 0.25, span / 2 - 0.25]) {
      box(px, 0.52, 0, 0.1, 1.04, 0.12, "#4a4e54");
      box(px, 0.08, 0, 0.26, 0.12, 0.42, "#3a3d42");
    }
  };
  for (const road of HANOI_MAP.roads) {
    const w = roadWidth(road.kind);
    for (let i = 1; i < road.line.length; i++) {
      const a = road.line[i - 1]!;
      const b = road.line[i]!;
      const edges: [number, number, number][] = [
        [minX, a.x, b.x],
        [maxX, a.x, b.x],
        [minZ, a.y, b.y],
        [maxZ, a.y, b.y],
      ];
      edges.forEach(([bound, v0, v1], idx) => {
        if ((v0 - bound) * (v1 - bound) > 0 || v0 === v1) return;
        const t = (bound - v0) / (v1 - v0);
        const ix = a.x + (b.x - a.x) * t;
        const iz = a.y + (b.y - a.y) * t;
        if (ix < minX - 1 || ix > maxX + 1 || iz < minZ - 1 || iz > maxZ + 1) return;
        const yaw = idx < 2 ? Math.PI / 2 : 0;
        addBarrier(ix, iz, yaw, w);
      });
    }
  }

  matrix.makeTranslation(TURTLE_TOWER.x, 0, TURTLE_TOWER.y);
  add(
    new THREE.CylinderGeometry(7.1, 7.7, 0.48, 20).translate(0, 0.09, 0),
    "#688252",
  );

  const merged = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return merged;
}

function Sign({
  name,
  width,
  z,
  y,
  back,
}: {
  name: string;
  width: number;
  y: number;
  z: number;
  back?: number;
}) {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 80;
    const context = canvas.getContext("2d")!;
    context.fillStyle = back !== undefined && width > 3 ? "#722e28" : "#47372a";
    context.fillRect(0, 0, 512, 80);
    context.strokeStyle = "#e2c882";
    context.lineWidth = 3;
    context.strokeRect(5, 5, 502, 70);
    context.fillStyle = "#fff0be";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.font = "bold 44px Arial";
    context.fillText(name, 256, 42, 478);
    const result = new THREE.CanvasTexture(canvas);
    result.colorSpace = THREE.SRGBColorSpace;
    return result;
  }, [name, back, width]);
  useDispose(texture, (t) => t.dispose());
  return (back === undefined ? [z] : [z, back]).map((depth, index) => (
    <mesh
      key={depth}
      position={[0, y, depth]}
      rotation-y={index === 0 ? 0 : Math.PI}
    >
      <planeGeometry args={[width, width * 0.155]} />
      <meshBasicMaterial map={texture} />
    </mesh>
  ));
}

interface LandmarkProps {
  name: keyof typeof HANOI_MODELS;
  position: [number, number, number];
  size: [number, number, number] | number;
  rotationY?: number;
  sourceRotationX?: number;
  groundNode?: string;
}

function Landmark({
  name,
  position,
  size,
  rotationY = 0,
  sourceRotationX = 0,
  groundNode,
}: LandmarkProps) {
  const { scene } = useGLTF(HANOI_MODELS[name], false, true);
  const model = useMemo(() => {
    const clone = scene.clone(true);
    clone.rotateX(sourceRotationX);
    clone.traverse((o) => {
      if (o instanceof THREE.Mesh) o.userData.camBlock = true;
    });
    return clone;
  }, [scene, sourceRotationX]);
  const bounds = useMemo(() => new THREE.Box3().setFromObject(model), [model]);
  const ground = useMemo(() => {
    const node = groundNode ? model.getObjectByName(groundNode) : model;
    return new THREE.Box3().setFromObject(node ?? model).min.y;
  }, [model, groundNode]);
  const dimensions = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const scale: [number, number, number] =
    typeof size === "number"
      ? [
          size / Math.max(dimensions.x, 1e-4),
          size / Math.max(dimensions.x, 1e-4),
          size / Math.max(dimensions.x, 1e-4),
        ]
      : [size[0] / dimensions.x, size[1] / dimensions.y, size[2] / dimensions.z];
  return (
    <group name={`hanoi:${name}`} position={position} rotation-y={rotationY}>
      <group scale={scale}>
        <group position={[-center.x, -ground, -center.z]}>
          <primitive object={model} dispose={null} />
        </group>
      </group>
    </group>
  );
}

const BRIDGE_DX = THE_HUC.shore.x - THE_HUC.island.x;
const BRIDGE_DZ = THE_HUC.shore.y - THE_HUC.island.y;

function NearbyStreetTrees() {
  const group = useRef<THREE.Group>(null);
  const groups = useMemo(() => [{ kind: "sau" as const, instances: STREET_TREES }, ...DECOR_TREES], []);
  const [visible, setVisible] = useState<typeof groups>([]);
  const cameraLocal = useMemo(() => new THREE.Vector3(), []);
  const lastCamera = useMemo(() => new THREE.Vector3(Infinity, 0, 0), []);
  useFrame(({ camera }) => {
    if (!group.current) return;
    group.current.worldToLocal(camera.getWorldPosition(cameraLocal));
    if (lastCamera.distanceToSquared(cameraLocal) < 6 ** 2) return;
    lastCamera.copy(cameraLocal);
    setVisible(groups.map(({ kind, instances }) => ({
      kind,
      instances: instances.filter(({ position: [x, y, z] }) =>
        (x - cameraLocal.x) ** 2 + (y - cameraLocal.y) ** 2 + (z - cameraLocal.z) ** 2 < 250 ** 2),
    })));
  });
  return (
    <group ref={group} name="trees" userData={{ hanoiLayer: "trees" }}>
      {visible.map(({ kind, instances }, i) =>
        instances.length > 0 && <StreetTrees key={i} kind={kind} instances={instances} />,
      )}
    </group>
  );
}

export const HanoiDetails = memo(function HanoiDetails({
  nearbyGate,
  night = 0,
  lampLights,
  landmarkRange = LANDMARK_MOUNT_R,
  landmarkShadow = LANDMARK_SHADOW_R,
}: {
  lampLights?: number;
  landmarkRange?: number;
  landmarkShadow?: number;
  nearbyGate?: HanoiGate["id"];
  /** 0 = ngày, 1 = đêm: đèn đường, đèn lồng, biển sáng dần */
  night?: number;
}) {
  const geometry = useMemo(buildDetails, []);
  useDispose(geometry, (g) => g?.dispose());
  return (
    <>
      <ChunkedMesh name="details" geometry={geometry}>
        <meshStandardMaterial vertexColors roughness={0.92} />
      </ChunkedMesh>
      <group name="shops" userData={{ hanoiLayer: "shops" }}>
      {CONVENIENCE_STORES.map((store) => (
        <WalkInConvenienceStore
          key={store.id}
          store={store}
          floorY={HANOI_SURFACE.footway}
          sign={
            <Sign
              name={store.name}
              width={5.2}
              y={store.variant === "old-quarter" ? 2.93 : 3.0}
              z={store.depth / 2 + 0.27}
            />
          }
        />
      ))}
      </group>
      <Suspense fallback={null}>
        <NearbyStreetTrees />
        {CITY_PROPS.map((prop, index) => (
          <Landmark
            key={`${prop.name}-${index}`}
            name={prop.name}
            position={prop.position}
            size={prop.size}
            rotationY={prop.rotationY}
          />
        ))}
        <ThapBut />
        <group name="street life" userData={{ hanoiLayer: "street life" }}>
          <HanoiStreetLife night={night} lampLights={lampLights} />
        </group>
        <HanoiPropsLayer />
        <HanoiLandmarks
          night={night}
          mountRange={landmarkRange}
          shadowRange={landmarkShadow}
        />
        <PolyforkCityAccents />
        <ServiceBuildings />
        <GameHall />
        <HanoiSigns night={night} />
        <HanoiFlags night={night > 0.5} />
        <SidewalkLife />
        <WalkingStreetBarriers />
        <Landmark
          name="thap_rua"
          position={[TURTLE_TOWER.x, 0.33, TURTLE_TOWER.y]}
          size={[5.7, 6.5, 6.7]}
        />
        <Landmark
          name="den_ngoc_son"
          position={[NGOC_SON.x, 0.055, NGOC_SON.y]}
          size={[19, 6.2, 19.2]}
        />
        <Landmark
          name="dinh_tran_ba"
          position={[148.3, 0.055, -249.4]}
          size={[8.4, 6.4, 8.3]}
        />
        <Landmark
          name="dac_nguyet_lau"
          position={[160.3, 0.055, -282.65]}
          size={[8.5, 7, 4.8]}
          rotationY={Math.PI / 2}
        />
        <Landmark
          name="cau_the_huc"
          position={[
            (THE_HUC.island.x + THE_HUC.shore.x) / 2,
            0.055,
            (THE_HUC.island.y + THE_HUC.shore.y) / 2,
          ]}
          size={[Math.hypot(BRIDGE_DX, BRIDGE_DZ), 5.394, 6.8]}
          rotationY={-Math.atan2(BRIDGE_DZ, BRIDGE_DX)}
          sourceRotationX={-Math.PI / 2}
          groundNode="deck_geometry"
        />
      </Suspense>
      {HANOI_GATES.map((gate) => (
        <group
          key={gate.id}
          position={[gate.x, 0, gate.y]}
          rotation-y={THREE.MathUtils.degToRad(gate.angle)}
        >
          <Sign
            name={gate.name.toLocaleUpperCase("vi")}
            width={3.42}
            y={4.02}
            z={GATE_Z + 0.075}
            back={GATE_Z - 0.075}
          />
          <Sign
            name="Về Vườn"
            width={1.72}
            y={2.65}
            z={GATE_Z + 0.328}
            back={GATE_Z - 0.328}
          />
          <HanoiGateShops
            stalls={HANOI_STALLS}
            floorY={HANOI_SURFACE.court}
            stallZ={STALL_Z}
          />
          {HANOI_STALLS.map((stall, vendor) => (
            <group key={stall.name} position-x={stall.x}>
              <Sign
                name={stall.name}
                width={2.02}
                y={HANOI_SURFACE.court + 2.45}
                z={STALL_Z + 0.96}
              />
              {nearbyGate === gate.id && (
                <group position={[0, HANOI_SURFACE.court + 0.13, STALL_Z + 1.85]}>
                  <Character {...SAMPLE_LOOKS[vendor + 1]!} action="idle" />
                </group>
              )}
            </group>
          ))}
        </group>
      ))}
    </>
  );
});

/** Tháp Bút & Đài Nghiên dựng bằng code (thap-but.ts), đặt đúng lối ra cầu Thê Húc. */
const ThapBut = memo(function ThapBut() {
  const geometry = useMemo(() => buildThapButGeometry(), []);
  useDispose(geometry, (g) => g.dispose());
  return (
    <mesh
      geometry={geometry}
      position={[THAP_BUT.tower.x, HANOI_SURFACE.footway, THAP_BUT.tower.y]}
      rotation-y={THAP_BUT.rotY}
      castShadow
      receiveShadow
      userData={{ camBlock: true }}
    >
      <meshStandardMaterial vertexColors roughness={0.88} />
    </mesh>
  );
});

/** Rào vàng–đen chắn các đường xe dẫn vào phố đi bộ; chỉ dựng khi phố đi bộ đang mở (tối T6 → hết CN). */
const WalkingStreetBarriers = memo(function WalkingStreetBarriers() {
  const [open, setOpen] = useState(() => walkingStreetOpen());
  useEffect(() => {
    const id = setInterval(() => setOpen(walkingStreetOpen()), 30_000);
    return () => clearInterval(id);
  }, []);
  const geometry = useMemo(() => {
    if (!open) return null;
    const parts: THREE.BufferGeometry[] = [];
    const m = new THREE.Matrix4();
    const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: string) => {
      const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z).applyMatrix4(m).toNonIndexed();
      const c = new THREE.Color(color);
      const col = new Float32Array(g.getAttribute("position").count * 3);
      for (let i = 0; i < col.length; i += 3) c.toArray(col, i);
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      g.deleteAttribute("uv");
      parts.push(g);
    };
    for (const b of planWalkingStreetBarriers(roadWidth)) {
      m.makeRotationY(b.yaw).setPosition(b.x, HANOI_SURFACE.road, b.y);
      const span = b.w + 0.6;
      const n = Math.max(4, Math.round(span / 0.6));
      for (let i = 0; i < n; i++)
        box(-span / 2 + (i + 0.5) * (span / n), 0.85, 0, span / n - 0.01, 0.26, 0.07, i % 2 ? "#252629" : "#e6b82e");
      for (const px of [-span / 2 + 0.2, span / 2 - 0.2]) {
        box(px, 0.5, 0, 0.09, 1.0, 0.09, "#4a4e54");
        box(px, 0.05, 0, 0.5, 0.1, 0.5, "#3a3d42");
      }
      // biển tròn đỏ viền trắng giữa rào
      box(0, 1.45, 0, 0.7, 0.7, 0.05, "#c8342b");
      box(0, 1.45, 0.03, 0.5, 0.12, 0.02, "#f4f1ea");
      box(0, 0.98, 0, 0.06, 0.5, 0.06, "#4a4e54");
    }
    return parts.length ? mergeGeometries(parts) : null;
  }, [open]);
  useDispose(geometry, (g) => g?.dispose());
  if (!geometry) return null;
  return (
    <mesh geometry={geometry} castShadow>
      <meshStandardMaterial vertexColors roughness={0.7} />
    </mesh>
  );
});

/** Tải công trình GLB dựng đúng tỉ lệ 1:1 theo mét (gốc tâm đáy, +Z mặt tiền), tăng nhẹ phát sáng khi đêm. */
const MeterLandmarkGlb = memo(function MeterLandmarkGlb({
  name,
  position,
  rotationY,
  night = 0,
  castShadow = true,
}: {
  name: keyof typeof HANOI_MODELS;
  position: [number, number, number];
  rotationY: number;
  night?: number;
  castShadow?: boolean;
}) {
  const { scene } = useGLTF(HANOI_MODELS[name], false, true);
  const { model, meshes, emissives } = useMemo(() => {
    const clone = scene.clone(true);
    const meshList: THREE.Mesh[] = [];
    const list: { mat: THREE.MeshStandardMaterial; base: number }[] = [];
    const clonedMats = new Map<THREE.Material, THREE.Material>();
    clone.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.castShadow = castShadow;
      o.receiveShadow = true;
      o.userData.camBlock = true;
      meshList.push(o);
      const src = o.material;
      if (src instanceof THREE.MeshStandardMaterial && src.emissiveIntensity > 0) {
        let copy = clonedMats.get(src) as THREE.MeshStandardMaterial | undefined;
        if (!copy) {
          copy = src.clone();
          clonedMats.set(src, copy);
          list.push({ mat: copy, base: src.emissiveIntensity });
        }
        o.material = copy;
      }
    });
    return { model: clone, meshes: meshList, emissives: list };
  }, [scene]);

  useDispose(emissives, (list) => list.forEach(({ mat }) => mat.dispose()));

  useEffect(() => {
    for (const m of meshes) m.castShadow = castShadow;
  }, [meshes, castShadow]);

  useEffect(() => {
    const boost = 1 + night * 2.2;
    for (const { mat, base } of emissives) mat.emissiveIntensity = base * boost;
  }, [emissives, night]);

  return (
    <primitive
      name={`hanoi:${name}`}
      object={model}
      position={position}
      rotation-y={rotationY}
      dispose={null}
    />
  );
});

const LANDMARK_MOUNT_R = 250;
const LANDMARK_HYSTERESIS = 35;
const LANDMARK_SHADOW_R = 120;
const LANDMARK_OVERVIEW_Y = 160;

interface MeterLandmarkEntry {
  name: keyof typeof HANOI_MODELS;
  position: [number, number, number];
  rotationY: number;
}

const GLB_LANDMARK_IDS = new Set([
  "buu_dien",
  "trang_tien_plaza",
  "nha_tho_lon",
  "bac_bo_phu",
  "nha_bat_giac",
  "mua_roi",
  "den_ba_kieu",
  "trien_lam_trang_tien",
  "apricot_hotel",
  "rap_cong_nhan",
  "dinh_nam_huong",
  "tuong_duc_me",
  "dai_vua_le",
  "cam_tu_quan",
]);

/** Các công trình biểu tượng & tượng đài GLB (16 mục, lazy-mount & shadow theo mức đồ họa) + công trình dựng code còn lại. */
const HanoiLandmarks = memo(function HanoiLandmarks({
  night = 0,
  mountRange = LANDMARK_MOUNT_R,
  shadowRange = LANDMARK_SHADOW_R,
}: {
  night?: number;
  mountRange?: number;
  shadowRange?: number;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const cameraLocal = useMemo(() => new THREE.Vector3(), []);
  const lastCamera = useMemo(() => new THREE.Vector3(Infinity, 0, 0), []);
  // Đổi mức đồ họa Thấp/Trung/Cao buộc cập nhật lại bán kính mount & shadow ngay frame kế tiếp
  useEffect(() => {
    lastCamera.x = Infinity;
  }, [lastCamera, mountRange, shadowRange]);

  const glbEntries = useMemo<MeterLandmarkEntry[]>(() => {
    const mapLandmarks = HANOI_MAP.landmarks ?? [];
    const byMap = (id: string) => mapLandmarks.find((l) => l.id === id);
    const byExtra = (id: string) => EXTRA_LANDMARKS.find((l) => l.id === id);
    const out: MeterLandmarkEntry[] = [
      {
        name: "trang_tien_plaza",
        position: [TRANG_TIEN_PLAZA.x, HANOI_SURFACE.ground, TRANG_TIEN_PLAZA.y],
        rotationY: TRANG_TIEN_PLAZA.rotY,
      },
      {
        name: "thap_hoa_phong",
        position: [240, HANOI_SURFACE.greenery, 213],
        rotationY: 0.15,
      },
      {
        name: "tuong_dai_ly_thai_to",
        position: [364, HANOI_SURFACE.greenery, 85],
        rotationY: -Math.PI / 2,
      },
    ];
    const buuDien = byMap("buu_dien");
    if (buuDien) {
      // Bưu điện Hà Nội trong OSM bị lệch +13° so với tim phố Đinh Tiên Hoàng (-97.12°)
      out.push({
        name: "buu_dien_ha_noi",
        position: [buuDien.x, HANOI_SURFACE.ground, buuDien.y],
        rotationY: (-97.12 * Math.PI) / 180,
      });
    }
    for (const [id, name] of [
      ["nha_tho_lon", "nha_tho_lon"],
      ["mua_roi", "mua_roi_thang_long"],
    ] as const) {
      const l = byMap(id);
      if (l) out.push({ name, position: [l.x, HANOI_SURFACE.ground, l.y], rotationY: (l.angle * Math.PI) / 180 });
    }
    for (const id of [
      "bac_bo_phu",
      "nha_bat_giac",
      "den_ba_kieu",
      "trien_lam_trang_tien",
      "apricot_hotel",
      "rap_cong_nhan",
      "dinh_nam_huong",
      "tuong_duc_me",
      "dai_vua_le",
      "cam_tu_quan",
    ] as const) {
      const l = byExtra(id);
      if (l) out.push({ name: id, position: [l.x, HANOI_SURFACE[l.surface], l.y], rotationY: l.rotY });
    }
    return out;
  }, []);

  // Theo dõi các công trình nằm trong bán kính 250 m (hysteresis 285 m) để tránh tải/đổ bóng cả 16 GLB cùng lúc
  const [visibleGlbs, setVisibleGlbs] = useState<{ entry: MeterLandmarkEntry; shadow: boolean }[]>([]);
  const mountedRef = useRef(new Set<string>());

  useFrame(({ camera }) => {
    if (!groupRef.current) return;
    groupRef.current.worldToLocal(camera.getWorldPosition(cameraLocal));
    if (lastCamera.distanceToSquared(cameraLocal) < 8 ** 2) return;
    lastCamera.copy(cameraLocal);

    const overview = cameraLocal.y > LANDMARK_OVERVIEW_Y;
    const next: { entry: MeterLandmarkEntry; shadow: boolean }[] = [];
    const nextMounted = new Set<string>();
    for (const entry of glbEntries) {
      if (overview) {
        next.push({ entry, shadow: false });
        nextMounted.add(entry.name);
        continue;
      }
      const dx = entry.position[0] - cameraLocal.x;
      const dz = entry.position[2] - cameraLocal.z;
      const dSq = dx * dx + dz * dz;
      const wasMounted = mountedRef.current.has(entry.name);
      const limit = wasMounted ? mountRange + LANDMARK_HYSTERESIS : mountRange;
      if (dSq <= limit * limit) {
        next.push({ entry, shadow: shadowRange > 0 && dSq <= shadowRange * shadowRange });
        nextMounted.add(entry.name);
      }
    }
    mountedRef.current = nextMounted;
    setVisibleGlbs((prev) => {
      if (
        prev.length === next.length &&
        prev.every((p, i) => p.entry.name === next[i]!.entry.name && p.shadow === next[i]!.shadow)
      ) {
        return prev;
      }
      return next;
    });
  });

  const items = useMemo(
    () => [
      ...(HANOI_MAP.landmarks ?? [])
        .filter((l) => LANDMARK_BUILDERS[l.id] && !GLB_LANDMARK_IDS.has(l.id))
        .map((l) => ({
          id: l.id,
          pos: [l.x, HANOI_SURFACE.ground, l.y] as [number, number, number],
          rotY: (l.angle * Math.PI) / 180,
          geometry: LANDMARK_BUILDERS[l.id]!(l.w, l.d),
        })),
      // Các công trình trọng điểm quanh vòng 360° Hồ Gươm (Đợt 1 + 2 + 3, bỏ qua mục đã có GLB)
      ...EXTRA_LANDMARKS.filter((l) => !GLB_LANDMARK_IDS.has(l.id)).map((l) => ({
        id: l.id,
        pos: [l.x, HANOI_SURFACE[l.surface], l.y] as [number, number, number],
        rotY: l.rotY,
        geometry: l.build(),
      })),
    ],
    [],
  );
  useDispose(items, (items) => items.forEach((i) => i.geometry.dispose()));
  return (
    <group ref={groupRef} name="hanoi-landmarks">
      {visibleGlbs.map(({ entry, shadow }) => (
        <Suspense key={entry.name} fallback={null}>
          <MeterLandmarkGlb
            name={entry.name}
            position={entry.position}
            rotationY={entry.rotationY}
            night={night}
            castShadow={shadow}
          />
        </Suspense>
      ))}
      {items.map(({ id, pos, rotY, geometry }) => (
        <mesh
          key={id}
          geometry={geometry}
          position={pos}
          rotation-y={rotY}
          castShadow
          receiveShadow
          userData={{ camBlock: true }}
        >
          <meshStandardMaterial vertexColors roughness={0.85} />
        </mesh>
      ))}
    </group>
  );
});

type PolyforkPose = readonly [x: number, y: number, z: number, rotY: number];

interface PolyforkPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  localMatrix: THREE.Matrix4;
}

/** Vẽ hàng loạt bản sao 1 model Polyfork bằng InstancedMesh (1 draw call / mesh part), bật MeshoptDecoder nội bộ. */
const InstancedPolyfork = memo(function InstancedPolyfork({
  url,
  instances,
  hideNodes,
}: {
  url: string;
  instances: readonly PolyforkPose[];
  hideNodes?: readonly string[];
}) {
  const { scene } = useGLTF(url, false, true);
  const refs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const parts = useMemo<PolyforkPart[]>(() => {
    scene.updateMatrixWorld(true);
    const rootInv = scene.matrixWorld.clone().invert();
    const skip = hideNodes ? new Set(hideNodes) : null;
    const isHidden = (obj: THREE.Object3D): boolean => {
      if (!skip) return false;
      for (let cur: THREE.Object3D | null = obj; cur; cur = cur.parent) {
        if (skip.has(cur.name)) return true;
      }
      return false;
    };
    const out: PolyforkPart[] = [];
    scene.traverse((o) => {
      if (o instanceof THREE.Mesh && !isHidden(o)) {
        out.push({
          geometry: o.geometry,
          material: o.material,
          localMatrix: rootInv.clone().multiply(o.matrixWorld),
        });
      }
    });
    return out;
  }, [scene, hideNodes]);

  useLayoutEffect(() => {
    const world = new THREE.Matrix4();
    const pose = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);
    parts.forEach((part, partIdx) => {
      const mesh = refs.current[partIdx];
      if (!mesh) return;
      mesh.userData.camBlock = true;
      instances.forEach(([x, y, z, rotY], i) => {
        pose.compose(pos.set(x, y, z), quat.setFromAxisAngle(up, rotY), one);
        world.multiplyMatrices(pose, part.localMatrix);
        mesh.setMatrixAt(i, world);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    });
  }, [parts, instances]);

  if (!instances.length) return null;
  return (
    <>
      {parts.map((part, i) => (
        <instancedMesh
          key={i}
          ref={(m) => {
            refs.current[i] = m;
          }}
          args={[part.geometry, part.material, instances.length]}
          dispose={null}
          castShadow
          receiveShadow
          frustumCulled={false}
        />
      ))}
    </>
  );
});

const WALKUP_HIDE = ["fire-escape", "fire-escape-iron", "drop-ladder", "drop-ladder-iron"] as const;

// Vị trí đã kiểm chứng hình học trên HANOI_MAP: không đè nhà OSM, không lấn lòng đường/mặt hồ, chừa sạch NPC & lối đi.
const POLYFORK_MOPEDS: readonly PolyforkPose[] = [
  [-114, HANOI_SURFACE.sidewalk, 122.4, 1.4],
  [-74, HANOI_SURFACE.sidewalk, 114.8, -1.6],
  [268.5, HANOI_SURFACE.sidewalk, 244.5, -0.35],
  [221, HANOI_SURFACE.sidewalk, 328.5, 1.36],
  [348, HANOI_SURFACE.sidewalk, 145, -1.4],
  [-27, HANOI_SURFACE.sidewalk, 349, -0.31],
];

const POLYFORK_BINS: readonly PolyforkPose[] = [
  [-107, HANOI_SURFACE.sidewalk, 121.5, 0.2],
  [-118, HANOI_SURFACE.sidewalk, 123.5, 0.1],
  [-92, HANOI_SURFACE.sidewalk, 118, 0.2],
  [48, HANOI_SURFACE.footway, -14, 1.5],
  [51.5, HANOI_SURFACE.footway, 38, 1.4],
  [116, HANOI_SURFACE.footway, 246, 0],
  [192, HANOI_SURFACE.footway, 256, -0.3],
  [238, HANOI_SURFACE.footway, 168, -1.6],
];

const POLYFORK_BENCHES: readonly PolyforkPose[] = [
  [148, HANOI_SURFACE.footway, 252, 0.1],
  [184, HANOI_SURFACE.footway, 266, -0.25],
  [388.5, HANOI_SURFACE.greenery, 69.5, 0.25],
  [388.5, HANOI_SURFACE.greenery, 106.5, -0.25],
];

// Vòng ngoài Khu 4 & Khu 5 (Tràng Tiền – Lý Thái Tổ – Ngô Quyền – Lê Thạch – Đinh Lễ – Hàng Bài):
// vẽ bằng InstancedMesh để đường chân trời đầy đặn mà giữ draw calls gọn.
const POLYFORK_FRENCH_VILLAS: readonly PolyforkPose[] = [
  [375, HANOI_SURFACE.ground, 130, 2.99],
  [275, HANOI_SURFACE.ground, 125, -1.73],
  [440, HANOI_SURFACE.ground, 290, 1.28],
];

const POLYFORK_WALKUPS: readonly PolyforkPose[] = [
  [465, HANOI_SURFACE.ground, 220, 1.28],
  [500, HANOI_SURFACE.ground, 10, -1.28],
  [500, HANOI_SURFACE.ground, -95, -0.09],
];

const POLYFORK_APARTMENTS: readonly PolyforkPose[] = [
  [465, HANOI_SURFACE.ground, 370, -0.29],
  [395, HANOI_SURFACE.ground, 415, 1.46],
  [225, HANOI_SURFACE.ground, 415, -1.78],
  [470, HANOI_SURFACE.ground, 160, 1.32],
];

const POLYFORK_RESTAURANTS: readonly PolyforkPose[] = [
  [455, HANOI_SURFACE.ground, 250, 1.28],
  [345, HANOI_SURFACE.ground, 255, -0.35],
  [450, HANOI_SURFACE.ground, 155, 2.99],
];

const POLYFORK_CORNER_SHOPS: readonly PolyforkPose[] = [
  [430, HANOI_SURFACE.ground, 410, -1.86],
  [390, HANOI_SURFACE.ground, 285, -0.35],
  [475, HANOI_SURFACE.ground, -90, 0.08],
  [260, HANOI_SURFACE.ground, 220, -1.7],
];

const POLYFORK_THREE_STOREY_SHOPS: readonly PolyforkPose[] = [
  [435, HANOI_SURFACE.ground, 275, 1.28],
  [440, HANOI_SURFACE.ground, 255, 1.28],
  [385, HANOI_SURFACE.ground, 265, -0.35],
  [285, HANOI_SURFACE.ground, 160, -1.73],
];

const PolyforkCityAccents = memo(function PolyforkCityAccents() {
  return (
    <>
      <InstancedPolyfork url={HANOI_MODELS.polyfork_moped} instances={POLYFORK_MOPEDS} />
      <InstancedPolyfork url={HANOI_MODELS.polyfork_litter_bin} instances={POLYFORK_BINS} />
      <InstancedPolyfork url={HANOI_MODELS.polyfork_promenade_bench} instances={POLYFORK_BENCHES} />
      <InstancedPolyfork url={HANOI_MODELS.polyfork_french_villa} instances={POLYFORK_FRENCH_VILLAS} />
      <InstancedPolyfork url={HANOI_MODELS.polyfork_walkup} instances={POLYFORK_WALKUPS} hideNodes={WALKUP_HIDE} />
      <InstancedPolyfork url={HANOI_MODELS.polyfork_apartment_block} instances={POLYFORK_APARTMENTS} />
      <InstancedPolyfork url={HANOI_MODELS.polyfork_restaurant_cafe} instances={POLYFORK_RESTAURANTS} />
      <InstancedPolyfork url={HANOI_MODELS.polyfork_corner_shophouse} instances={POLYFORK_CORNER_SHOPS} />
      <InstancedPolyfork url={HANOI_MODELS.polyfork_three_storey_shophouse} instances={POLYFORK_THREE_STOREY_SHOPS} />
    </>
  );
});
