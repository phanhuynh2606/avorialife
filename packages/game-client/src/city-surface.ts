import { hanoiWorldHeight } from "@avoria/game-config";
import {
  AVORIA_ROAD_NETWORK,
  CITY_PARK,
  CITY_SPACES,
  PIER,
  LEGACY_CITY_POIS as POIS,
  ROADS,
  type Rect,
} from "@avoria/game-config";

/** Render heights shared with cityBuildings; never sent as authoritative map coordinates. */
export const CITY_SURFACE = {
  sidewalk: 0.18,
  road: 0.04,
  marking: 0.045,
  grass: 0.05,
  parkPath: 0.07,
  square: 0.07,
  pier: 0.39,
  court: 0.025,
  market: 0.025,
  garden: 0.035,
  promenade: 0.03,
} as const;

/** Subtract road interiors so raised sidewalk slabs cannot bury the asphalt at crossings. */
function subtractRect(a: Rect, b: Rect): Rect[] {
  const x0 = Math.max(a.x, b.x),
    y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.w, b.x + b.w),
    y1 = Math.min(a.y + a.h, b.y + b.h);
  if (x0 >= x1 || y0 >= y1) return [a];
  return [
    { x: a.x, y: a.y, w: a.w, h: y0 - a.y },
    { x: a.x, y: y1, w: a.w, h: a.y + a.h - y1 },
    { x: a.x, y: y0, w: x0 - a.x, h: y1 - y0 },
    { x: x1, y: y0, w: a.x + a.w - x1, h: y1 - y0 },
  ].filter((r) => r.w > 0 && r.h > 0);
}

export const CITY_SIDEWALKS: Rect[] = AVORIA_ROAD_NETWORK.corridors.flatMap(
  ({ sidewalkBounds }) =>
    ROADS.reduce<Rect[]>(
      (parts, cut) => parts.flatMap((part) => subtractRect(part, cut)),
      [sidewalkBounds],
    ),
);
const park = POIS.find((p) => p.code === "cong_vien")!.at;
const square = POIS.find((p) => p.code === "quang_truong")!.at;

export function legacyCitySurfaceHeight(x: number, z: number): number {
  if (
    ROADS.some((r) => x >= r.x && x <= r.x + r.w && z >= r.y && z <= r.y + r.h)
  )
    return CITY_SURFACE.road;
  let height = 0;
  for (const space of CITY_SPACES) {
    const r = space.rect;
    if (x >= r.x && x <= r.x + r.w && z >= r.y && z <= r.y + r.h)
      height = Math.max(height, CITY_SURFACE[space.kind]);
  }
  if (
    x >= CITY_PARK.x &&
    x <= CITY_PARK.x + CITY_PARK.w &&
    z >= CITY_PARK.y &&
    z <= CITY_PARK.y + CITY_PARK.h
  )
    height = Math.max(height, CITY_SURFACE.grass);
  const parkRadius = Math.hypot(x - park.x, z - park.y);
  if (parkRadius >= 9 && parkRadius <= 11)
    height = Math.max(height, CITY_SURFACE.parkPath);
  if (Math.hypot(x - square.x, z - square.y) <= 20)
    height = Math.max(height, CITY_SURFACE.square);
  for (const { sidewalkBounds: road } of AVORIA_ROAD_NETWORK.corridors) {
    if (
      x >= road.x &&
      x <= road.x + road.w &&
      z >= road.y &&
      z <= road.y + road.h
    )
      height = Math.max(height, CITY_SURFACE.sidewalk);
  }
  if (x >= PIER.x && x <= PIER.x + PIER.w && z >= PIER.y && z <= 163)
    height = Math.max(height, CITY_SURFACE.pier);
  return height;
}

// Trong nhà (showroom…) sàn phẳng y = 0; phòng bật cờ khi gắn, tắt khi gỡ
// shortcut: cờ dùng chung cả module, đổi sang context nếu sau này vẽ phố và phòng cùng lúc
// Trong nhà: sàn phẳng (true) hoặc hàm độ cao (cầu thang Cung Giải Trí)
let indoor: boolean | ((x: number, y: number) => number) = false;
export const setIndoorFloor = (on: boolean | ((x: number, y: number) => number)) => {
  indoor = on;
};
export const citySurfaceHeight = (x: number, y: number) =>
  typeof indoor === "function" ? indoor(x, y) : indoor ? 0 : hanoiWorldHeight(x, y);
