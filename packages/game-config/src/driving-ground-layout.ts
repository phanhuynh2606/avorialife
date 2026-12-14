import type { Point, Rect } from "./world";
import { PLAYER_COLLISION_RADIUS } from "./player-vault";

export const DRIVING_GROUND = {
  code: "bai_sat_hach",
  kind: "driving_ground",
  name: "Trung tâm sát hạch",
  w: 267,
  d: 142,
  door: { x: 162, y: 137, r: 1.6 },
  arrival: { x: 162, y: 134.5, yaw: Math.PI },
} as const;

export const DRIVING_COURSE_LAYOUT = { FACILITY: 2 } as const;
export const DRIVING_PRECINCTS = {
  reception: {
    x: 117,
    y: 112,
    w: 95,
    h: 26,
    gate: { x: 162, y: 138, width: 10.88 },
  },
  A1: {
    x: 102,
    y: 35,
    w: 53,
    h: 52,
    gate: { x: 108, y: 87, width: 8 },
    offset: { x: 100, y: 30 },
  },
  B: {
    x: 175,
    y: 8,
    w: 91,
    h: 100,
    gate: { x: 186, y: 108, width: 8 },
    offset: { x: 132, y: 0 },
  },
} as const;

export const DRIVING_STATIONS = {
  A1: {
    theory: { x: 153, y: 122, r: 1.7 },
    pickup: { x: 108, y: 80, r: 2.8 },
    return: { x: 148, y: 80, r: 3 },
  },
  B: {
    theory: { x: 171, y: 122, r: 1.7 },
    pickup: { x: 186, y: 104, r: 2.8 },
    return: { x: 180, y: 103.3, r: 2.35 },
  },
} as const;

export function atDrivingStation(point: Point, station: Point & { r: number }) {
  return Math.hypot(point.x - station.x, point.y - station.y) <= station.r;
}

export function drivingCoursePrecinct({ x, y }: Point) {
  return (["A1", "B"] as const).find((license) => {
    const area = DRIVING_PRECINCTS[license];
    return (
      x >= area.x && x <= area.x + area.w && y >= area.y && y <= area.y + area.h
    );
  });
}

export const DRIVING_LOBBY_BUILDING = { x: 145, y: 117, w: 34, h: 15 };
export const DRIVING_LOBBY_WALLS: readonly Rect[] = [
  { x: 145, y: 117, w: 0.28, h: 15 },
  { x: 178.72, y: 117, w: 0.28, h: 15 },
  { x: 145, y: 117, w: 15, h: 0.28 },
  { x: 164, y: 117, w: 15, h: 0.28 },
  { x: 145, y: 131.72, w: 15, h: 0.28 },
  { x: 164, y: 131.72, w: 15, h: 0.28 },
  { x: 145, y: 125.8, w: 4, h: 0.22 },
  { x: 155, y: 125.8, w: 5, h: 0.22 },
  { x: 164, y: 125.8, w: 5, h: 0.22 },
  { x: 175, y: 125.8, w: 4, h: 0.22 },
];

export const DRIVING_RECEPTION_PAVING: readonly Rect[] = [
  { x: 157, y: 132, w: 10, h: 6 },
  { x: 155, y: 112.2, w: 14, h: 4.8 },
  { x: 147, y: 133, w: 30, h: 2 },
];

export const DRIVING_FORMER_B_ISLANDS = [
  { x: 181.5, y: 24, w: 8.6, h: 20.5, radius: 2.3 },
  { x: 188, y: 55.5, w: 11.8, h: 20.5, radius: 3.2 },
  { x: 214, y: 72, w: 17, h: 19, radius: 2.4 },
  { x: 242, y: 83, w: 10, h: 9, radius: 2.4 },
  { x: 218, y: 24, w: 16, h: 7.3, radius: 2.9 },
  { x: 220, y: 50.5, w: 32, h: 7.5, radius: 3.2 },
] as const;

// Contours inside the ring road, including letter-course and parking cutouts.
export const DRIVING_B_ISLANDS = [
  [
    [213.0, 28.45],
    [213.88, 28.08],
    [214.25, 27.2],
    [214.21, 21.68],
    [213.88, 21.12],
    [213.32, 20.79],
    [190.79, 20.75],
    [189.9, 21.12],
    [185.12, 25.9],
    [184.79, 26.46],
    [184.75, 51.0],
    [185.12, 51.88],
    [186.0, 52.25],
    [213.0, 52.25],
    [213.88, 51.88],
    [214.25, 51.0],
    [214.25, 36.8],
    [213.88, 35.92],
    [213.0, 35.55],
    [208.8, 35.55],
    [207.92, 35.92],
    [207.55, 36.8],
    [207.55, 40.97],
    [207.3, 42.31],
    [206.51, 43.51],
    [205.36, 44.28],
    [203.36, 44.49],
    [202.03, 43.95],
    [200.74, 42.4],
    [200.45, 40.97],
    [200.45, 31.95],
    [200.72, 30.64],
    [201.49, 29.49],
    [202.64, 28.72],
    [203.95, 28.45],
  ],
  [
    [222.25, 31.75],
    [221.78, 32.46],
    [221.79, 33.96],
    [222.11, 34.52],
    [222.65, 34.85],
    [225.03, 34.45],
    [231.97, 34.45],
    [233.93, 35.02],
    [241.1, 42.08],
    [241.66, 42.41],
    [246.01, 42.45],
    [246.64, 42.28],
    [250.08, 38.9],
    [250.41, 38.34],
    [250.45, 34.99],
    [250.28, 34.36],
    [245.9, 29.92],
    [245.34, 29.59],
    [225.6, 29.55],
    [224.85, 29.8],
  ],
  [
    [221.75, 51.0],
    [222.12, 51.88],
    [223.0, 52.25],
    [254.0, 52.25],
    [254.88, 51.88],
    [255.21, 51.32],
    [255.25, 46.79],
    [254.88, 45.9],
    [254.32, 45.58],
    [253.68, 45.58],
    [250.01, 48.92],
    [248.69, 49.48],
    [239.31, 49.48],
    [237.53, 48.54],
    [230.64, 41.72],
    [226.99, 41.55],
    [226.1, 41.92],
    [221.92, 46.16],
    [221.75, 46.79],
  ],
  [
    [203.37, 88.3],
    [199.2, 92.59],
    [199.28, 93.58],
    [199.74, 94.07],
    [200.38, 94.25],
    [213.0, 94.25],
    [213.62, 94.08],
    [214.08, 93.62],
    [214.25, 93.0],
    [214.25, 61.0],
    [214.08, 60.38],
    [213.62, 59.92],
    [213.0, 59.75],
    [194.8, 59.75],
    [194.17, 59.92],
    [193.72, 60.38],
    [193.59, 61.52],
    [194.17, 62.28],
    [194.8, 62.45],
    [201.74, 62.53],
    [203.51, 63.49],
    [204.48, 65.31],
    [204.55, 82.97],
    [204.24, 86.64],
  ],
  [
    [223.0, 59.75],
    [222.12, 60.12],
    [221.75, 61.0],
    [221.75, 93.0],
    [222.12, 93.88],
    [223.0, 94.25],
    [249.21, 94.25],
    [250.1, 93.88],
    [254.88, 89.1],
    [255.21, 88.54],
    [255.25, 82.8],
    [254.88, 81.92],
    [254.0, 81.55],
    [238.95, 81.55],
    [237.03, 80.95],
    [236.05, 79.97],
    [235.52, 78.69],
    [235.45, 71.8],
    [235.28, 71.17],
    [234.83, 70.72],
    [234.2, 70.55],
    [227.31, 70.48],
    [225.49, 69.51],
    [224.74, 68.4],
    [224.51, 67.64],
    [224.41, 60.68],
    [223.83, 59.92],
  ],
  [
    [255.25, 61.0],
    [254.88, 60.12],
    [254.0, 59.75],
    [232.8, 59.75],
    [232.17, 59.92],
    [231.72, 60.38],
    [231.55, 62.2],
    [231.92, 63.08],
    [232.48, 63.41],
    [239.64, 63.51],
    [240.4, 63.74],
    [241.51, 64.49],
    [242.48, 66.31],
    [242.55, 73.2],
    [242.72, 73.83],
    [243.17, 74.28],
    [243.8, 74.45],
    [254.0, 74.45],
    [254.88, 74.08],
    [255.25, 73.2],
  ],
  [
    [188.03, 68.95],
    [186.31, 67.44],
    [185.67, 67.45],
    [184.92, 68.03],
    [184.75, 68.65],
    [184.75, 85.27],
    [184.94, 85.92],
    [185.44, 86.38],
    [186.1, 86.51],
    [196.24, 86.03],
    [197.45, 84.82],
    [197.61, 84.17],
    [197.45, 82.97],
    [197.45, 70.8],
    [197.28, 70.17],
    [196.83, 69.72],
    [196.2, 69.55],
    [189.31, 69.48],
  ],
] as const;

export const DRIVING_B_ROADS = [
  [
    [181, 90],
    [181, 25],
    [182.1, 21],
    [185, 18.1],
    [189, 17],
    [251, 17],
    [255, 18.1],
    [257.9, 21],
    [259, 25],
    [259, 90],
    [257.9, 94],
    [255, 96.9],
    [251, 98],
    [189, 98],
    [185, 96.9],
    [182.1, 94],
    [181, 90],
  ],
  [
    [181, 56],
    [259, 56],
  ],
  [
    [218, 17],
    [218, 98],
  ],
] as const;

// Separate branch after the finish. It joins the west bend upstream of the start.
export const DRIVING_B_EXIT_ROAD = [
  [201, 83],
  [201, 86],
  [197.5, 89.5],
  [190, 89.5],
  [184, 90],
  [181, 94],
  [DRIVING_STATIONS.B.return.x, DRIVING_STATIONS.B.return.y],
] as const;

const bIslandBounds = DRIVING_B_ISLANDS.map((outline) => ({
  outline,
  x0: Math.min(...outline.map(([x]) => x)),
  x1: Math.max(...outline.map(([x]) => x)),
  y0: Math.min(...outline.map(([, y]) => y)),
  y1: Math.max(...outline.map(([, y]) => y)),
}));

export function drivingBIslandBlocks({ x, y }: Point, radius: number) {
  return bIslandBounds.some(({ outline, x0, x1, y0, y1 }) => {
    if (
      x < x0 - radius ||
      x > x1 + radius ||
      y < y0 - radius ||
      y > y1 + radius
    )
      return false;
    let inside = false;
    for (const [i, [ax, ay]] of outline.entries()) {
      const [bx, by] = outline[(i + 1) % outline.length]!;
      const dx = bx - ax;
      const dy = by - ay;
      const along = Math.max(
        0,
        Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)),
      );
      const distanceSquared =
        (x - ax - along * dx) ** 2 + (y - ay - along * dy) ** 2;
      if (distanceSquared < radius ** 2) return true;
      if (ay > y !== by > y && x < ax + (dx * (y - ay)) / dy) inside = !inside;
    }
    return inside;
  });
}

export const DRIVING_A1_ISLANDS = [
  { x: 109.2, y: 61.2, w: 11.6, h: 11.6, radius: 5.8 },
  { x: 109.2, y: 45.2, w: 11.6, h: 11.6, radius: 5.8 },
] as const;

export const DRIVING_LOBBY_EXIT = { x: 162, y: 114, r: 1.7 };
export const DRIVING_CHECK_IN = { x: 159, y: 129, r: 2.4 };
export const DRIVING_COUNTER = { x: 156.5, y: 127.6, w: 4.59, h: 1.06 };
export const LOBBY_BENCHES = [-1, 1].map((side) => ({
  x: 162 + side * 4.3,
  z: 114.7,
  yaw: 0,
}));

function yardBench({
  gate,
}: typeof DRIVING_PRECINCTS.A1 | typeof DRIVING_PRECINCTS.B) {
  return { x: gate.x + 9, z: gate.y - 4.7, yaw: 0 };
}

export const YARD_BENCHES = {
  A1: [yardBench(DRIVING_PRECINCTS.A1)],
  B: [yardBench(DRIVING_PRECINCTS.B)],
} as const;

// park-bench.glb quay về +Z. Chừa mép trước cho điểm đứng cách tâm ghế 0,5 m.
export function waitingBenchSolid({ x, z }: { x: number; z: number }): Rect {
  return {
    x: x - 0.905,
    y: z - 0.405,
    w: 1.81,
    h: 0.81 - PLAYER_COLLISION_RADIUS,
  };
}

export function theoryDesks(theory: Point) {
  return [-1, 1].flatMap((side) =>
    [-1, 1].map((row) => ({
      x: theory.x + side * 3.35,
      z: theory.y + row * 1.48,
    })),
  );
}

export const DRIVING_LOBBY_FURNITURE: Rect[] = [
  {
    x: DRIVING_COUNTER.x - DRIVING_COUNTER.w / 2,
    y: DRIVING_COUNTER.y - DRIVING_COUNTER.h / 2,
    w: DRIVING_COUNTER.w,
    h: DRIVING_COUNTER.h,
  },
  ...LOBBY_BENCHES.map(waitingBenchSolid),
  ...Object.values(DRIVING_STATIONS).flatMap(({ theory }) => [
    // Tâm ghế chính là đích tương tác để ngồi thi.
    { x: theory.x - 0.76, y: theory.y - 1.95, w: 1.52, h: 0.8 },
    ...theoryDesks(theory).flatMap(({ x, z }) => [
      { x: x - 0.82, y: z - 0.75, w: 1.64, h: 0.8 },
      { x: x - 0.235, y: z + 0.235, w: 0.47, h: 0.49 },
    ]),
  ]),
];
export const DRIVING_YARDS = {
  A1: {
    code: "bai_sat_hach_a1",
    name: "Sân sát hạch A1",
    door: { x: 108, y: 85, r: 1.8 },
    spawn: { x: 108, y: 82.5 },
  },
  B: {
    code: "bai_sat_hach_b_v2",
    name: "Sân sát hạch B",
    door: { x: 186, y: 107, r: 1.8 },
    spawn: { x: 186, y: 105 },
  },
} as const;
export const DRIVING_FORMER_B_RETURN = { x: 205, y: 104, r: 3 } as const;

export const DRIVING_FORMER_B = {
  ...DRIVING_YARDS.B,
  code: "bai_sat_hach_b",
} as const;

export function drivingCourseYard(point: Point, layout?: number) {
  const license = drivingCoursePrecinct(point);
  if (license === "B" && layout !== DRIVING_COURSE_LAYOUT.FACILITY)
    return DRIVING_FORMER_B;
  return license && DRIVING_YARDS[license];
}

export const DRIVING_LEGACY = {
  code: "bai_sat_hach_cu",
  name: "Sân sát hạch",
  door: { x: 8, y: 104, r: 2 },
  bounds: { x: 0, y: 0, w: 90, h: 110 },
} as const;

export const DRIVING_B_RAMP = {
  x: 224,
  y: 98,
  length: 15,
  climb: 6,
  grade: 0.1,
  halfWidth: 3.35,
} as const;

export function drivingRampHeight(x: number, y: number) {
  const ramp = DRIVING_B_RAMP;
  if (Math.abs(y - ramp.y) >= ramp.halfWidth) return 0;
  const run = ramp.length / 2 - Math.abs(x - ramp.x);
  return Math.max(0, Math.min(ramp.climb, run)) * ramp.grade;
}

const FENCE_DEPTH = 0.24;
export function drivingFences(
  room: (typeof DRIVING_PRECINCTS)[keyof typeof DRIVING_PRECINCTS],
) {
  const { x, y, w, h, gate } = room;
  const right = x + w;
  const beginGate = gate.x - gate.width / 2;
  const endGate = gate.x + gate.width / 2;
  const horizontal = (start: number, end: number, z: number): Rect => ({
    x: start,
    y: z - FENCE_DEPTH / 2,
    w: end - start,
    h: FENCE_DEPTH,
  });
  return [
    { x: x - FENCE_DEPTH / 2, y, w: FENCE_DEPTH, h },
    { x: right - FENCE_DEPTH / 2, y, w: FENCE_DEPTH, h },
    horizontal(x, beginGate, gate.y),
    horizontal(endGate, right, gate.y),
    ...(room === DRIVING_PRECINCTS.reception
      ? [horizontal(x, 158, y), horizontal(166, right, y)]
      : [horizontal(x, right, y)]),
  ];
}

export const DRIVING_GROUND_SOLIDS: readonly Rect[] = [
  ...Object.values(DRIVING_PRECINCTS).flatMap(drivingFences),
  ...DRIVING_FORMER_B_ISLANDS,
];
