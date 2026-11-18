import { bridgeFootHeight } from "./hanoi-bridge";
import { HANOI_MAP } from "./hanoi-map";
import { indexHanoiStreets } from "./hanoi-street-layout";
export { THE_HUC } from "./hanoi-bridge";
import type { Point, Polygon } from "./hanoi-walk";

export const HANOI_GATES = [
  {
    id: "hang-trong",
    name: "Cổng Hàng Trống",
    x: -77,
    y: 88,
    angle: -90,
    entrance: { x: -86.3, y: 89.3 },
  },
  {
    id: "north",
    name: "Cổng Bắc",
    x: -84,
    y: -138,
    angle: -240,
    entrance: { x: -68.8, y: -146.8 },
  },
  {
    id: "east",
    name: "Cổng Đông Hồ",
    x: 230,
    y: 250,
    angle: -280,
    entrance: { x: 241.5, y: 252 },
  },
  {
    id: "south",
    name: "Cổng Nam",
    x: -32,
    y: 324,
    angle: -20,
    entrance: { x: -35, y: 332 },
  },
] as const;

export type HanoiGate = (typeof HANOI_GATES)[number];

export const COURT_WIDTH = 14.2;
export const COURT_DEPTH = 11.2;
export const HANOI_SURFACE = {
  ground: 0.02,
  greenery: 0.037,
  road: 0.04,
  sidewalk: 0.13,
  footway: 0.075,
  entrance: 0.098,
  court: 0.13,
  guide: 0.163,
} as const;
export const GATE_Z = -4.3;
export const STALL_Z = -2.5;
export const HANOI_STALLS = [
  { x: -4.8, name: "Mua giống", color: "#456b52" },
  { x: 4.8, name: "Thu mua nông sản", color: "#ac752f" },
] as const;
export const COURT_PLANTERS = [-5.15, 5.15].map((x) => ({
  x,
  z: 4,
  width: 2.25,
  depth: 1.55,
}));

// Các điểm trồng nằm trong vườn hoa và dải cây xanh trên ô dữ liệu.
export const PARK_TREES = (
  [
    [-180, 77],
    [-177, 95],
    [-168, 107],
    [-162, 77],
    [-150, 83],
    [177, 268],
    [182, 280],
    [194, 268],
    [206, 274],
    [212, 262],
    [212, 286],
    [218, 256],
    [224, 262],
    [229, 237],
    [217, 255],
    [236, -260],
    [242, -248],
    [248, -236],
    [242, -206],
    [248, -188],
  ] as const
).map(([x, y]) => ({ x, y }));

export function courtPoint(gate: HanoiGate, x: number, z: number): Point {
  const angle = (gate.angle * Math.PI) / 180;
  return {
    x: gate.x + x * Math.cos(angle) + z * Math.sin(angle),
    y: gate.y - x * Math.sin(angle) + z * Math.cos(angle),
  };
}

function courtRect(
  gate: HanoiGate,
  id: number,
  x: number,
  z: number,
  width: number,
  depth: number,
): Polygon {
  return {
    id,
    outline: [
      courtPoint(gate, x - width / 2, z - depth / 2),
      courtPoint(gate, x + width / 2, z - depth / 2),
      courtPoint(gate, x + width / 2, z + depth / 2),
      courtPoint(gate, x - width / 2, z + depth / 2),
      courtPoint(gate, x - width / 2, z - depth / 2),
    ],
  };
}

export const gateCourt = (gate: HanoiGate) =>
  courtRect(gate, 0, 0, 0, COURT_WIDTH, COURT_DEPTH);

export const gateSpawn = (gate: HanoiGate) => courtPoint(gate, 0, 2.8);

const authoredPaths = [
  [-68.86, 117.84, -35.74, 105.66, 1.525],
  [50.3, -48, 46.65, -9, 1.775],
  [46.65, -9, 45.75, 12, 1.775],
  [45.75, 12, 46.3, 20, 1.775],
  [46.3, 20, 50.15, 34, 1.775],
  [50.15, 34, 53.05, 52, 1.775],
] as const;

const streetSurface = indexHanoiStreets(HANOI_MAP.roads);

export function hanoiFootHeight({ x, y }: Point) {
  const bridgeHeight = bridgeFootHeight({ x, y });
  if (bridgeHeight !== undefined) return bridgeHeight;
  const onCourt = HANOI_GATES.some((gate) => {
    const angle = (gate.angle * Math.PI) / 180;
    const dx = x - gate.x;
    const dz = y - gate.y;
    return (
      Math.abs(dx * Math.cos(angle) - dz * Math.sin(angle)) <=
        COURT_WIDTH / 2 &&
      Math.abs(dx * Math.sin(angle) + dz * Math.cos(angle)) <= COURT_DEPTH / 2
    );
  });
  if (onCourt) return HANOI_SURFACE.court;
  for (const gate of HANOI_GATES) {
    const front = courtPoint(gate, 0, COURT_DEPTH / 2),
      to = gate.entrance;
    const dx = to.x - front.x,
      dy = to.y - front.y;
    const t = Math.max(
      0,
      Math.min(
        1,
        ((x - front.x) * dx + (y - front.y) * dy) / (dx * dx + dy * dy || 1),
      ),
    );
    if (Math.hypot(x - front.x - dx * t, y - front.y - dy * t) <= 1.95)
      return HANOI_SURFACE.entrance;
  }
  // The promenade and sample alley are authored footpaths outside the simplified tile roads.
  for (const [ax, ay, bx, by, radius] of authoredPaths) {
    const dx = bx - ax,
      dy = by - ay;
    const t = Math.max(
      0,
      Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)),
    );
    if (Math.hypot(x - ax - dx * t, y - ay - dy * t) <= radius)
      return HANOI_SURFACE.footway;
  }
  return HANOI_SURFACE[streetSurface({ x, y })];
}

export const COURT_OBSTACLES = HANOI_GATES.flatMap((gate, index) =>
  [
    ...[-2.08, 2.08].map((x) => ({ x, z: GATE_Z, width: 0.54, depth: 0.65 })),
    ...HANOI_STALLS.map(({ x }) => ({
      x,
      z: STALL_Z,
      width: 2.95,
      depth: 1.85,
    })),
    ...COURT_PLANTERS,
  ].map(({ x, z, width, depth }, i) =>
    courtRect(gate, -1 - index * 6 - i, x, z, width, depth),
  ),
);

export const TREE_OBSTACLES: Polygon[] = PARK_TREES.map(({ x, y }, index) => ({
  id: -25 - index,
  outline: [
    { x: x - 0.26, y: y - 0.26 },
    { x: x + 0.26, y: y - 0.26 },
    { x: x + 0.26, y: y + 0.26 },
    { x: x - 0.26, y: y + 0.26 },
    { x: x - 0.26, y: y - 0.26 },
  ],
}));

export const TURTLE_TOWER = { x: 134.3, y: 42.1, name: "Tháp Rùa" };
export const NGOC_SON = { x: 144, y: -275, name: "Đền Ngọc Sơn" };

// Lô dự kiến của công trình game. Tên địa danh thật và điểm dịch vụ giữ nhãn riêng.
export const serviceLots = {
  tiem_tien_loi: [-102, 124],
  tra_da_ba_tu: [-116, 123.5],
  cho_troi: [-24, -142],
  thu_y: [-10, -148],
  nha_van_hoa: [-125.5, 123.5],
  quang_truong: [122, 254],
  tiem_may: [-11, -135],
  tiem_xe_dap: [-25, -155],
  van_phong_phuong: [-144, 120],
  khu_tro_choi: [101, 243],
  quan_an_vat: [106, 255],
  cong_vien: [140, 247],
  khu_cau_ca: [40, 11],
  ben_tau: [42, 17],
} as const satisfies Partial<Record<string, readonly [number, number]>>;
