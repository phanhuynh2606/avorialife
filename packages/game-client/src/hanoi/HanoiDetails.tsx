import { useDispose } from "../hooks/use-dispose";
import { Character, SAMPLE_LOOKS } from "../character";
import { HanoiGateShops, WalkInConvenienceStore } from "./HanoiShops";
import { ServiceBuildings } from "./ServiceBuildings";
import { HanoiModels } from "./HanoiModels";
import { GameHall } from "./GameHall";
import { StreetTrees, type StreetTreeInstance, type TreeKind } from "../trees";
import { planDistrictTrees } from "./street-trees-plan";
import { OSM_PARK_TREES } from "./osm-park-trees";
import { HanoiFlags, HanoiFlagMapContext } from "./street-flags";
import { planSidewalkLife, SidewalkLife } from "./sidewalk-life";
import { memo, Suspense, useContext, useEffect, useMemo, useState } from "react";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { HanoiStreetLife } from "./HanoiStreetLife";

import { HanoiPropsLayer } from "./HanoiPropsLayer";
import { treeBenchObstacle } from "./hanoi-benches";
import { perimeterTreeInstances } from "./HanoiPerimeter";
import {
  HanoiLandmarks,
  LANDMARK_MOUNT_R,
  LANDMARK_SHADOW_R,
} from "./HanoiLandmarks";
import { HanoiSigns } from "./HanoiSigns";
import type { GameBridge } from "../bridge";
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
  HANOI_SERVICES,
  NPC_EXTERIORS,
  SERVICE_BUILDINGS,
  HANOI_STALLS,
  HANOI_SURFACE,
  PARK_TREES,
  hanoiSurfaceAt,
  STALL_Z,
  TURTLE_TOWER,
  FUEL_STATIONS,
  stationRamp,
  stationSolidParts,
  STATION_DRIVEWAY_WIDTH,
  planWalkingStreetBarriers,
  walkingStreetOpen,
  courtPoint,
  perimeterWalls,
  roadWidth,
  serviceBuildingFrame,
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
const HOUSE_CELL_SIZE = 16;
const HOUSE_CLEARANCE = 2.5;
function indexHouseRings() {
  const cells = new Map<string, (typeof HANOI_MAP.buildings[number]["outline"])[]>();
  for (const { glb, hidden3d, outline } of HANOI_MAP.buildings) {
    if (glb || hidden3d) continue;
    const xs = outline.map(({ x }) => x);
    const zs = outline.map(({ y }) => y);
    const minX = Math.floor((Math.min(...xs) - HOUSE_CLEARANCE) / HOUSE_CELL_SIZE);
    const maxX = Math.floor((Math.max(...xs) + HOUSE_CLEARANCE) / HOUSE_CELL_SIZE);
    const minZ = Math.floor((Math.min(...zs) - HOUSE_CLEARANCE) / HOUSE_CELL_SIZE);
    const maxZ = Math.floor((Math.max(...zs) + HOUSE_CLEARANCE) / HOUSE_CELL_SIZE);
    for (let x = minX; x <= maxX; x++) {
      for (let z = minZ; z <= maxZ; z++) {
        const key = `${x}:${z}`;
        const rings = cells.get(key);
        if (rings) rings.push(outline);
        else cells.set(key, [outline]);
      }
    }
  }
  return cells;
}
let houseCells: ReturnType<typeof indexHouseRings> | undefined;

function nearHouse(x: number, z: number) {
  const key = `${Math.floor(x / HOUSE_CELL_SIZE)}:${Math.floor(z / HOUSE_CELL_SIZE)}`;
  const rings = (houseCells ??= indexHouseRings()).get(key);
  if (!rings) return false;
  for (const ring of rings) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i]!,
        b = ring[j]!;
      if (a.y > z !== b.y > z && x < ((b.x - a.x) * (z - a.y)) / (b.y - a.y) + a.x) inside = !inside;
      const dx = b.x - a.x,
        dy = b.y - a.y;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.y) * dy) / (dx * dx + dy * dy || 1)));
      if (Math.hypot(x - a.x - t * dx, z - a.y - t * dy) < HOUSE_CLEARANCE) return true;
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
const planStreetTrees = () => clearTrees([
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

const planDecorTrees = () => mergeTreeGroups([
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

const planTreeGroups = () => [{ kind: "sau" as const, instances: planStreetTrees() }, ...planDecorTrees()];
let treeGroups: ReturnType<typeof planTreeGroups> | undefined;
const getTreeGroups = () => (treeGroups ??= planTreeGroups());

const planBenchTreeObstacles = () => [
  ...getTreeGroups().flatMap(({ kind, instances }) => instances.map((tree) => treeBenchObstacle(kind, tree))),
  ...perimeterWalls(HANOI_MAP.bounds).flatMap(({ center, yaw, length }) => {
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    return perimeterTreeInstances(length).map((tree) => {
      const { x, y, radius } = treeBenchObstacle("sau", tree);
      return { x: center.x + cos * x + sin * y, y: center.y - sin * x + cos * y, radius };
    });
  }),
];

let benchTreeObstacles: ReturnType<typeof planBenchTreeObstacles> | undefined;
export const hanoiBenchTreeObstacles = () => (benchTreeObstacles ??= planBenchTreeObstacles());
const serviceApproachBenchObstacles = NPC_EXTERIORS.flatMap((building) =>
  building.doorWidth
    ? [{ ...serviceBuildingFrame(building).front, radius: building.doorWidth / 2 + .5 }]
    : []);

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

  matrix.identity();
  // lô có công trình img2threejs / GLB riêng không dựng quầy gỗ hộp chung
  const NO_STALL = new Set<string>(["cong_vien", "quang_truong", "van_phong_phuong", ...SERVICE_BUILDINGS.map((b) => b.code)]);
  for (const { code, x, y } of HANOI_SERVICES) {
    if (NO_STALL.has(code) || code in FUEL_STATIONS) continue;
    box(x, 0.08, y, 4.6, 0.04, 3.8, "#cbb27e");
    box(x, 0.5, y + 1.35, 2.8, 0.8, 0.65, "#8a5f3b");
    box(x, 2.38, y + 1.15, 3.6, 0.14, 1.3, "#b4593e", -0.2);
    for (const sx of [-1.55, 1.55]) box(x + sx, 1.2, y + 1.55, 0.08, 2.2, 0.08, "#586268");
  }

  // Cây xăng & trạm sạc: khu riêng trên lô xoay theo phố (trục z cục bộ = hướng ra phố)
  for (const lot of HANOI_MAP.lots ?? []) {
    const fuel = FUEL_STATIONS[lot.id];
    if (!fuel) continue;
    matrix.identity();
    const { from, to } = stationRamp(lot, hanoiSurfaceAt);
    const dx = to.x - from.x, dz = to.y - from.y;
    const length = Math.hypot(dx, dz);
    const ramp = new THREE.BoxGeometry(STATION_DRIVEWAY_WIDTH, 1, length);
    const corners = ramp.getAttribute("position");
    for (let i = 0; i < corners.count; i++) {
      const top = corners.getZ(i) < 0 ? HANOI_SURFACE.court : HANOI_SURFACE.road;
      corners.setY(i, corners.getY(i) > 0 ? top + 0.002 : HANOI_SURFACE.ground);
    }
    ramp.computeVertexNormals();
    add(ramp.rotateY(Math.atan2(dx, dz)).translate((from.x + to.x) / 2, 0, (from.y + to.y) / 2), "#b9b5aa");
    matrix.makeRotationY((lot.angle * Math.PI) / 180).setPosition(lot.x, 0, lot.y);
    const W = lot.w,
      D = lot.d,
      top = HANOI_SURFACE.court;
    box(0, top / 2, 0, W, top, D, "#b9b5aa");
    for (const { x, z, width, depth, height, bottom = 0, color } of stationSolidParts(lot))
      box(x, top + bottom + height / 2, z, width, height, depth, color);
    // vạch sơn sân + gờ lối vào
    for (const sx of [-W / 2 + 0.2, W / 2 - 0.2]) box(sx, top + 0.004, 0, 0.12, 0.01, D - 0.4, "#f2efe6");
    if (fuel === "petrol") {
      box(0, top + 5.3, -0.5, 10.4, 0.36, 7.4, "#f4f2ec");
      box(0, top + 5.05, -0.5, 10.5, 0.28, 7.5, "#c8342b");
      for (const ix of [-2.4, 2.4]) {
        for (const pz of [-1.4, 0.4]) {
          box(ix, top + 1.45, pz + 0.24, 0.5, 0.32, 0.03, "#16212a");
          box(ix + 0.4, top + 0.9, pz, 0.06, 0.7, 0.06, "#1c1c1c");
        }
      }
      // ki-ốt thu ngân cuối sân + biển giá ở mép phố
      box(-W / 2 + 2.3, top + 1.3, -D / 2 + 3.12, 2.6, 1.8, 0.05, "#7fb0c4");
      box(-W / 2 + 2.3, top + 3.1, -D / 2 + 1.7, 3.9, 0.2, 3.1, "#c8342b");
      box(W / 2 - 1, top + 3.9, D / 2 - 0.9, 1.3, 1.7, 0.18, "#c8342b");
      box(W / 2 - 1, top + 3.75, D / 2 - 0.8, 1.0, 1.0, 0.02, "#f4f1ea");
    } else {
      for (let k = -1; k <= 1; k++) {
        const bx = k * 3.2;
        box(bx, top + 0.006, -0.6, 2.8, 0.012, 5.2, "#3b8f5a");
        box(bx, top + 1.3, -D / 2 + 0.92, 0.36, 0.34, 0.03, "#18242c");
        box(bx, top + 1.74, -D / 2 + 0.7, 0.55, 0.08, 0.4, "#9ff0c0");
        box(bx + 0.3, top + 0.7, -D / 2 + 0.85, 0.05, 0.7, 0.05, "#1c1c1c");
      }
      // mái pin mặt trời nghiêng nhẹ về phía sau
      box(0, top + 3.7, -0.8, 11, 0.14, 6.2, "#27466b");
      box(0, top + 3.6, -0.8, 11.2, 0.08, 6.4, "#cfd5db");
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
    canvas.width = 2048;
    canvas.height = 320;
    const context = canvas.getContext("2d")!;
    context.scale(4, 4);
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
    result.anisotropy = 8;
    result.generateMipmaps = true;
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

function NearbyStreetTrees() {
  return (
    <group name="trees" userData={{ hanoiLayer: "trees" }}>
      {getTreeGroups().map(({ kind, instances }, i) =>
        instances.length > 0 && <StreetTrees key={i} kind={kind} instances={instances} maxDistance={250} />,
      )}
    </group>
  );
}

export const HanoiDetails = memo(function HanoiDetails({
  bridge,
  nearbyGate,
  night = 0,
  lampLights,
  landmarkRange = LANDMARK_MOUNT_R,
  landmarkShadow = LANDMARK_SHADOW_R,
  streamLandmarks,
}: {
  bridge?: GameBridge;
  lampLights?: number;
  landmarkRange?: number;
  landmarkShadow?: number;
  streamLandmarks?: boolean;
  nearbyGate?: HanoiGate["id"];
  /** 0 = ngày, 1 = đêm: đèn đường, đèn lồng, biển sáng dần */
  night?: number;
}) {
  const geometry = useMemo(buildDetails, []);
  const map = useContext(HanoiFlagMapContext);
  const sidewalk = useMemo(() => planSidewalkLife(map), [map]);
  const benchObstacles = useMemo(() => [...hanoiBenchTreeObstacles(), ...serviceApproachBenchObstacles], []);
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
          sign={store.variant === "circle-2f" && (
            <Sign
              name={store.name}
              width={5.2}
              y={3}
              z={store.depth / 2 + 0.27}
            />
          )}
        />
      ))}
      </group>
      {/* Dựng các lớp này ngay để Report chuẩn bị shader cùng cảnh nền. */}
      <group name="street life" userData={{ hanoiLayer: "street life" }}>
        <HanoiStreetLife night={night} lampLights={lampLights} />
      </group>
      <HanoiPropsLayer trees={benchObstacles} sidewalk={sidewalk} />
      <HanoiLandmarks
        bridge={bridge}
        night={night}
        mountRange={landmarkRange}
        shadowRange={landmarkShadow}
        streamEnabled={streamLandmarks}
      />
      <ServiceBuildings />
      <GameHall />
      <HanoiSigns night={night} hideNamHuongPlaque />
      <HanoiFlags night={night > 0.5} lowDetail={lampLights === 0 || map.compactOverview} />
      <SidewalkLife placements={sidewalk} showVignettes={lampLights !== 0} />
      <WalkingStreetBarriers />
      <Suspense fallback={null}>
        <NearbyStreetTrees />
      </Suspense>
      <HanoiModels />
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
