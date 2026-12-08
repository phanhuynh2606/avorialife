import type { Point, Rect } from "./world";

export const DRIVING_GROUND = {
  code: "bai_sat_hach",
  kind: "driving_ground",
  name: "Trung tâm sát hạch",
  w: 267,
  d: 142,
  door: { x: 162, y: 135, r: 2 },
  arrival: { x: 162, y: 130, yaw: Math.PI },
} as const;

export const DRIVING_RECEPTION_OFFSET = { x: 117, y: 29 } as const;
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
    return: { x: 205, y: 104, r: 3 },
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

export const DRIVING_RECEPTION_PAVING: readonly Rect[] = [
  { x: 123, y: 124, w: 77, h: 10 },
  { x: 124, y: 113, w: 23, h: 16 },
];

export const DRIVING_B_ISLANDS = [
  { x: 181.5, y: 24, w: 8.6, h: 20.5, radius: 2.3 },
  { x: 188, y: 55.5, w: 11.8, h: 20.5, radius: 3.2 },
  { x: 214, y: 72, w: 17, h: 19, radius: 2.4 },
  { x: 242, y: 83, w: 10, h: 9, radius: 2.4 },
  { x: 218, y: 24, w: 16, h: 7.3, radius: 2.9 },
  { x: 220, y: 50.5, w: 32, h: 7.5, radius: 3.2 },
] as const;

export const DRIVING_A1_ISLANDS = [
  { x: 113.3, y: 60.5, w: 5.4, h: 5.4, radius: 2.7 },
  { x: 114.3, y: 45.3, w: 5.4, h: 5.4, radius: 2.7 },
] as const;

export const DRIVING_LOBBY_EXIT = { x: 162, y: 114, r: 1.7 };
export const DRIVING_CHECK_IN = { x: 159, y: 129, r: 2.4 };
export const DRIVING_YARDS = {
  A1: {
    code: "bai_sat_hach_a1",
    name: "Sân sát hạch A1",
    door: { x: 108, y: 85, r: 1.8 },
    spawn: { x: 108, y: 82.5 },
  },
  B: {
    code: "bai_sat_hach_b",
    name: "Sân sát hạch B",
    door: { x: 186, y: 107, r: 1.8 },
    spawn: { x: 186, y: 105 },
  },
} as const;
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

export const DRIVING_GROUND_OBSTACLES = {
  office: { x: 125, y: 114, w: 20, h: 10 },
  tower: { x: 151, y: 112, w: 4, h: 4 },
  booth: { x: 164, y: 130, w: 3, h: 3 },
  parkedCars: { x: 184, y: 128, w: 16, h: 6 },
} as const;

export const DRIVING_GROUND_SOLIDS: readonly Rect[] = [
  ...Object.values(DRIVING_GROUND_OBSTACLES),
  ...Object.values(DRIVING_PRECINCTS).flatMap(drivingFences),
  ...DRIVING_B_ISLANDS,
];
