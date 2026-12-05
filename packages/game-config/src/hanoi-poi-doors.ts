import { frontFrame, VAN_PHONG_PHUONG_LOT_ID } from "./hanoi-house-footprints";
import { CONVENIENCE_STORES, courtPoint, HANOI_GATES, HANOI_STALLS, HANOI_SURFACE, SERVICE_BUILDINGS, serviceBuildingFrame, STALL_Z } from "./hanoi-layout";
import { HANOI_MAP } from "./hanoi-map";
import type { Point } from "./world";

interface PoiDoorArea {
  at: Point;
  yaw: number;
  halfWidth: number;
  halfDepth: number;
  floorY?: number;
}

const shops = CONVENIENCE_STORES.map((store) => ({
  at: {
    x: store.x + Math.sin(store.rotY) * (store.depth / 2 + 0.75),
    y: store.y + Math.cos(store.rotY) * (store.depth / 2 + 0.75),
  },
  yaw: store.rotY,
  halfWidth: 0.85,
  halfDepth: 0.3,
  floorY: HANOI_SURFACE.footway + 0.12,
}));

function stallAreas(index: 0 | 1): PoiDoorArea[] {
  return HANOI_GATES.map((gate) => ({
    at: courtPoint(gate, HANOI_STALLS[index].x, STALL_Z + 1.85),
    yaw: gate.angle * Math.PI / 180,
    halfWidth: 1.2,
    halfDepth: 0.43,
  }));
}

const ward = HANOI_MAP.buildings.find(({ id }) => id === VAN_PHONG_PHUONG_LOT_ID)!;
const { a, b, ux, uy, nx, ny } = frontFrame(ward);
const midpoint = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
const along = ward.outline.map(({ x, y }) => (x - midpoint.x) * ux + (y - midpoint.y) * uy);
const depth = ward.outline.map(({ x, y }) => (x - midpoint.x) * nx + (y - midpoint.y) * ny);
const centerAlong = (Math.min(...along) + Math.max(...along)) / 2;
const centerDepth = (Math.min(...depth) + Math.max(...depth)) / 2;
export const WARD_OFFICE_FRAME = {
  center: { x: midpoint.x + centerAlong * ux + centerDepth * nx, y: midpoint.y + centerAlong * uy + centerDepth * ny },
  yaw: Math.atan2(nx, ny),
};
// Mẫu cũ sâu 6,4 m và cửa nằm giữa mặt tiền, lệch tâm cạnh lô OSM.
const WARD_DOOR_OFFSET = 6.4 / 2 + 1.4;

// Độ lùi tâm, hai nửa cạnh và cao độ sàn nếu mô hình có nền riêng.
const LANDINGS = {
  tra_da_ba_tu: [-1.8, 1.15, 0.65],
  khu_tro_choi: [-1.35, 1.5, 0.7],
  showroom_oto: [-3.2, 1.6, 0.8, HANOI_SURFACE.sidewalk],
  thu_y: [-1.2, 1.05, 0.65],
  tiem_may: [0.23, 0.75, 0.45],
  cho_troi: [1, 0.85, 0.85, HANOI_SURFACE.ground + 0.125],
  nha_van_hoa: [1.25, 1.75, 0.75],
  quan_an_vat: [-0.85, 1.1, 0.62],
  tiem_goi_dau: [-0.92, 0.85, 0.58],
  tiem_xe_dap: [-1.22, 1.05, 0.68],
} as const satisfies Partial<Record<(typeof SERVICE_BUILDINGS)[number]["code"], readonly [number, number, number, number?]>>;

export const HANOI_POI_DOORS: ReadonlyMap<string, readonly PoiDoorArea[]> = new Map([
  ["van_phong_phuong", [{
    at: {
      x: WARD_OFFICE_FRAME.center.x + nx * WARD_DOOR_OFFSET,
      y: WARD_OFFICE_FRAME.center.y + ny * WARD_DOOR_OFFSET,
    },
    yaw: WARD_OFFICE_FRAME.yaw,
    halfWidth: 1,
    halfDepth: 0.65,
  }]],
  ["tiem_hat_giong", stallAreas(0)],
  ["tram_thu_mua", stallAreas(1)],
  ["tiem_tien_loi", shops],
  ...Object.entries(LANDINGS).map(([code, [depth, halfWidth, halfDepth, floorY]]): [string, PoiDoorArea[]] => {
    const { at, yaw } = serviceBuildingFrame(SERVICE_BUILDINGS.find((building) => building.code === code)!);
    return [code, [{ at: at(0, depth), yaw, halfWidth, halfDepth, floorY }]];
  }),
]);

export function inPoiDoorArea(p: Point, { at, yaw, halfWidth, halfDepth }: PoiDoorArea) {
  const dx = p.x - at.x, dy = p.y - at.y;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  return Math.abs(dx * cos - dy * sin) <= halfWidth && Math.abs(dx * sin + dy * cos) <= halfDepth;
}

export function inConvenienceStore(p: Point) {
  return CONVENIENCE_STORES.some((store) => inPoiDoorArea(p, {
    at: store, yaw: store.rotY, halfWidth: store.width / 2, halfDepth: store.depth / 2,
  }));
}
