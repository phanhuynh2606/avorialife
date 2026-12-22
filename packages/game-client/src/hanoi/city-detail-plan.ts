import {
  HANOI_MAP, HANOI_SURFACE, HANOI_GATES, GATE_Z, COURT_PLANTERS, PARK_TREES, HANOI_FLOWER_BEDS,
  NPC_EXTERIORS, courtPoint, hanoiSurfaceAt, perimeterWalls, planHanoiMapStreets, HANOI_WELCOME_ARCHES,
  serviceBuildingFrame, serviceLots, type HanoiMap,
} from "@avoria/game-config";
import type { StreetTreeInstance, TreeKind } from "../trees";
import { planDistrictSigns } from "./district-signs";
import { planDistrictTrees } from "./street-trees-plan";
import { OSM_PARK_TREES } from "./osm-park-trees";
import { treeBenchObstacle } from "./hanoi-benches";
import { perimeterTreeInstances } from "./perimeter-trees";
import { planSidewalkLife } from "./sidewalk-plan";
import { medianHedgeAxis } from "./hanoi-median-shrubs";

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
  pts: readonly (readonly [x: number, z: number, height?: number])[],
  defaultHeight: number,
  base: number,
  step = 0.08,
): StreetTreeInstance[] =>
  clearTrees(
    pts.map(([x, z, y = defaultHeight], i) => ({
      position: [x, y, z],
      scale: base + (i % 4) * step,
      rotationY: i * 1.9,
    })),
  );

/** Cây đúng phong cảnh Hà Nội & Hồ Gươm: Liễu rủ ven hồ, Phượng vĩ đỏ, Bằng lăng tím, Đa cổ thụ, Hoa giấy phố cổ. */
/** Hướng cành vươn ra hồ, chừa lối dạo phía đất liền. */
function lakeLocVung() {
  const lake = [...HANOI_MAP.water].sort((a, b) => b.outline.length - a.outline.length)[0];
  if (!lake) return [];
  const ring = lake.outline;
  const c = ring.reduce((s, p) => ({ x: s.x + p.x / ring.length, y: s.y + p.y / ring.length }), { x: 0, y: 0 });
  const out: StreetTreeInstance[] = [];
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
      const x = m.x + ((m.x - c.x) / d) * 1.6, z = m.y + ((m.y - c.y) / d) * 1.6;
      if (hanoiSurfaceAt({ x, y: z }) === "ground" &&
          !OSM_PARK_TREES.some(row => row.points.some(([tx, tz]) => Math.hypot(x - tx, z - tz) < 5)))
        out.push({ position: [x, HANOI_SURFACE.greenery, z], scale: 1.05 + 0.12 * Math.sin(next), rotationY: Math.atan2(c.x - x, c.y - z) });
      next += 32;
    }
    walked += len;
  }
  return clearTrees(out);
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
  ...(["sau", "flamboyant", "bang"] as const).map((kind, index) => ({
    kind,
    instances: HANOI_FLOWER_BEDS.filter((_, i) => i % 3 === index).map<StreetTreeInstance>(({ x, y }, i) => ({
      position: [x, 0.36, y], scale: 0.95 + ((i + index) % 3) * 0.17, rotationY: x * 1.3,
    })),
  })),
  { kind: "locvung", instances: lakeLocVung() },
  // 297 gốc cây thật lọc từ 742 node natural=tree trên OSM quanh Hồ Gươm & Vườn hoa Lý Thái Tổ
  ...OSM_PARK_TREES.map(({ kind, points }) => {
    const instances = toTrees(points, HANOI_SURFACE.greenery, kind === "banyan" ? 0.85 : 1.1, 0.07);
    if (kind === "locvung" || kind === "willow") {
      for (const tree of instances) {
        const [x, , z] = tree.position;
        tree.rotationY = Math.atan2(144 - x, -54 - z);
      }
    }
    return { kind, instances };
  }),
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
        [
          serviceLots.tra_da_ba_tu[0] - 2.2,
          serviceLots.tra_da_ba_tu[1] - 0.5,
          HANOI_SURFACE.greenery,
        ],
        [serviceLots.tra_da_ba_tu[0] + 2.2, serviceLots.tra_da_ba_tu[1] - 0.5],
        [65, -422],
        [80, -415],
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

// Dải phân cách Hà Nội: hàng cây thân gỗ nhỏ mọc giữa bụi cắt tỉa, cách quãng để tán không chạm nhau.
const MEDIAN_TREE_STEP = 16;
const MEDIAN_TREE_MIN_WIDTH = 0.8;
// Mặt bồn cây = mặt hè + thành bồn 0,12 m (MEDIAN_PLANTER_HEIGHT trong build-hanoi-meshes).
const MEDIAN_SOIL = HANOI_SURFACE.sidewalk + 0.12;
const planMedianTrees = () =>
  planHanoiMapStreets(HANOI_MAP).medianHedges.flatMap((ring, r) => {
    const axis = medianHedgeAxis(ring);
    const count = Math.floor(axis.length / MEDIAN_TREE_STEP);
    if (!count || Math.abs(axis.width) < MEDIAN_TREE_MIN_WIDTH) return [];
    return Array.from({ length: count }, (_, i) => axis.at(((i + 0.5) * axis.length) / count, axis.width / 2))
      .filter((p) => !underWelcomeArch(p))
      .map((p, i): StreetTreeInstance => ({
        position: [p.x, MEDIAN_SOIL, p.y], scale: 0.56 + ((r + i) % 3) * 0.05, rotationY: (r * 7 + i) * 1.9,
      }));
  });

// Tán cây không mọc xuyên dầm cổng chào bắc ngang đại lộ.
const ARCH_TREE_CLEAR = 1.5;
const underWelcomeArch = (p: { x: number; y: number }) =>
  HANOI_WELCOME_ARCHES.some(({ x, y, rotY, span }) => {
    const dx = p.x - x, dy = p.y - y;
    const along = dx * Math.sin(rotY) + dy * Math.cos(rotY);
    const lateral = dx * Math.cos(rotY) - dy * Math.sin(rotY);
    return Math.abs(along) < 2 + ARCH_TREE_CLEAR && Math.abs(lateral) < span / 2 + ARCH_TREE_CLEAR;
  });

// Bụi tròn trồng tách lẻ một hàng giữa bồn, cách quãng để nhẹ cảnh và thấy rõ từng bụi.
const SHRUB_STEP = 2.2;
const planMedianShrubs = () =>
  planHanoiMapStreets(HANOI_MAP).medianHedges.flatMap((ring, r) => {
    const axis = medianHedgeAxis(ring);
    const count = Math.floor(axis.length / SHRUB_STEP);
    return Array.from({ length: count }, (_, i) => axis.at((i + 0.5) * (axis.length / count), axis.width / 2))
      // Đầu bồn vát nhọn: bỏ bụi mà tâm sát mép để lá không chìa ra làn xe.
      .filter((p) => axis.clearance(p) > 0.25)
      .map((p, i): StreetTreeInstance => {
        const fit = Math.min(1.1, (2 * axis.clearance(p)) / 0.9);
        return { position: [p.x, MEDIAN_SOIL, p.y], scale: fit * (0.85 + ((r + i * 3) % 4) * 0.06), rotationY: (r * 5 + i) * 2.3 };
      });
  });

const planTreeGroups = () => [
  { kind: "sau" as const, instances: [...planStreetTrees(), ...planMedianTrees()] },
  ...planDecorTrees(),
];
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

export function buildCityDetailPlan(map: HanoiMap = HANOI_MAP) {
  return {
    districtSigns: planDistrictSigns(map),
    medianShrubs: planMedianShrubs(),
    sidewalk: planSidewalkLife(map),
    treeGroups: getTreeGroups(),
    benchObstacles: [...hanoiBenchTreeObstacles(), ...serviceApproachBenchObstacles],
  };
}
