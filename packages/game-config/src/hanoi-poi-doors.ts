import { frontFrame, VAN_PHONG_PHUONG_LOT_ID } from "./hanoi-house-footprints";
import { CONVENIENCE_STORES, courtPoint, HANOI_GATES, HANOI_STALLS, HANOI_SURFACE, SERVICE_BUILDINGS, serviceBuildingFrame, serviceLots, STALL_Z } from "./hanoi-layout";
import { HANOI_MAP } from "./hanoi-map";
import { LICENSE_CENTER_CODE, type Point } from "./world";

interface PoiDoorArea {
  entrance: Point;
  at: Point;
  yaw: number;
  halfWidth: number;
  halfDepth: number;
  floorY?: number;
  driveApproach?: Point;
}

const DOOR_AREA_WIDTH = 3;
const DOOR_AREA_DEPTH = 2.5;
const DOOR_AREA_BACK = -0.4;

interface DoorSpace {
  back?: number;
  front?: number;
  along?: number;
  width?: number;
  floorY?: number;
  driveApproachM?: number;
}

function doorArea(entrance: Point, yaw: number, {
  back = DOOR_AREA_BACK,
  front = back + DOOR_AREA_DEPTH,
  along = 0,
  width = DOOR_AREA_WIDTH,
  floorY,
  driveApproachM,
}: DoorSpace = {}): PoiDoorArea {
  const out = (back + front) / 2;
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  return {
    entrance,
    at: { x: entrance.x + sin * out + cos * along, y: entrance.y + cos * out - sin * along },
    yaw, halfWidth: width / 2, halfDepth: (front - back) / 2, floorY,
    ...(driveApproachM !== undefined && {
      driveApproach: { x: entrance.x + sin * driveApproachM, y: entrance.y + cos * driveApproachM },
    }),
  };
}

const shops = CONVENIENCE_STORES.map((store) => doorArea({
  x: store.x + Math.sin(store.rotY) * (store.depth / 2 + 0.75),
  y: store.y + Math.cos(store.rotY) * (store.depth / 2 + 0.75),
}, store.rotY, { back: -0.25, floorY: HANOI_SURFACE.footway + 0.12 }));

function stallAreas(index: 0 | 1): PoiDoorArea[] {
  return HANOI_GATES.map((gate) =>
    doorArea(courtPoint(gate, HANOI_STALLS[index].x, STALL_Z + 1.85), gate.angle * Math.PI / 180),
  );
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

// Tính từ điểm trước cửa. Các lô hẹp cắt theo bó vỉa hoặc dịch ngang để chừa vật cản.
const LANDINGS = {
  tra_da_ba_tu: [-1.8],
  khu_tro_choi: [-1.35],
  showroom_oto: [-3.2, { width: 3.2, floorY: HANOI_SURFACE.sidewalk }],
  thu_y: [-1.2, { along: -0.2 }],
  tiem_may: [0.23, { back: -0.05 }],
  cho_troi: [1, { back: 0.8, floorY: HANOI_SURFACE.ground + 0.125 }],
  nha_van_hoa: [1.25, { width: 3.5 }],
  quan_an_vat: [-0.85, { back: -0.65 }],
  tiem_goi_dau: [-0.92, { back: -0.6, front: 1.65, along: 0.2 }],
  tiem_xe_dap: [-1.22, { back: -0.8, front: 1.35, along: -0.2 }],
  [LICENSE_CENTER_CODE]: [0.64, { back: -0.18, front: 0.74, width: 3.2, driveApproachM: 10.64 }],
} as const satisfies Partial<Record<(typeof SERVICE_BUILDINGS)[number]["code"], readonly [number, DoorSpace?]>>;

export const HANOI_POI_DOORS: ReadonlyMap<string, readonly PoiDoorArea[]> = new Map([
  // Vùng đón xe nằm phía trong quảng trường, trước mép vỉa hè.
  ["quang_truong", [doorArea({ x: serviceLots.quang_truong[0], y: serviceLots.quang_truong[1] }, 0, {
    back: -8, front: 1, width: 14,
  })]],
  ["van_phong_phuong", [doorArea({
      x: WARD_OFFICE_FRAME.center.x + nx * WARD_DOOR_OFFSET,
      y: WARD_OFFICE_FRAME.center.y + ny * WARD_DOOR_OFFSET,
    }, WARD_OFFICE_FRAME.yaw)]],
  ["tiem_hat_giong", stallAreas(0)],
  ["tram_thu_mua", stallAreas(1)],
  ["tiem_tien_loi", shops],
  ...Object.entries(LANDINGS).map(([code, [depth, space]]): [string, PoiDoorArea[]] => {
    const building = SERVICE_BUILDINGS.find((building) => building.code === code)!;
    const { at, yaw } = serviceBuildingFrame(building);
    return [code, [doorArea(at("doorAlong" in building ? building.doorAlong ?? 0 : 0, depth), yaw, space)]];
  }),
]);

export function inPoiDoorArea(p: Point, { at, yaw, halfWidth, halfDepth }: Omit<PoiDoorArea, "entrance">) {
  const dx = p.x - at.x, dy = p.y - at.y;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  return Math.abs(dx * cos - dy * sin) <= halfWidth && Math.abs(dx * sin + dy * cos) <= halfDepth;
}

export function inConvenienceStore(p: Point) {
  return CONVENIENCE_STORES.some((store) => inPoiDoorArea(p, {
    at: store, yaw: store.rotY, halfWidth: store.width / 2, halfDepth: store.depth / 2,
  }));
}
