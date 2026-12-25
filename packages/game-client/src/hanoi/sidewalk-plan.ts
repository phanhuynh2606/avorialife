// Ảnh thật đối chiếu dáng xe, hàng quán và nhịp vỉa hè quanh Hồ Gươm:
// https://commons.wikimedia.org/wiki/File:Hanoi_1212-0497.jpg
// https://e.vnexpress.net/news/news/to-street-vendors-in-vietnam-s-biggest-cities-sidewalk-is-a-lifeline-3741263.html
// https://e.vnexpress.net/photo/arts/exhibition-shows-hanoi-street-vendors-from-a-bygone-era-4515459.html
// https://oceanconservancy.org/wp-content/uploads/2022/04/61fabd658bbbdb69f2b29cbd_Hanoi-Report-2022-01-27-REDUCED.pdf
// https://commons.wikimedia.org/wiki/Category:Tr%C3%A0ng_Ti%E1%BB%81n_Street,_Hanoi

import {
  HANOI_GATES,
  HANOI_MAP,
  HANOI_OFFSET,
  HANOI_SURFACE,
  HANOI_WALK,
  PLAYER_COLLISION_RADIUS,
  SIDEWALK_WIDTH,
  CITY_MAP_POIS,
  HANOI_VEHICLE_FOOTPRINTS,
  cityCurbStop,
  createHanoiWalk,
  fromHanoiWorld,
  hanoiSurfaceAt,
  indexHanoiStreets,
  isPedestrianPath,
  planStreetLife,
  poiDoorAreas,
  roadWidth,
  type HanoiMap,
  type HanoiPoint as Point,
} from "@avoria/game-config";
import { CATHEDRAL_FACADE } from "./facade-cathedral";
import { CITY_PROP_BOXES } from "./city-prop-placements";
import { FRENCH_FACADE } from "./facade-french";
import { DISTRICT_TREE_PIT_WIDTH, planDistrictTrees } from "./street-trees-plan";
import {
  HANOI_DISTRICT,
  frontFrame,
  hanoiDistrict,
  houseHash,
  houseStyle,
  isNhaOngLot,
  isOpenShop,
  planHanoiFacade,
  type HanoiDistrict,
} from "./hanoi-houses";

// Dồn vật dụng về một mép để giữ một dải đi bộ liên tục qua mỗi cụm.
const CURB_GAP = 0.42;
export const WALK_WIDTH = 1.2;
export const CAFE_HALF = { tables: 0.36, stools: 0.2 } as const;
const JUNCTION_GAP = 8;
const ENTRY_HALF_WIDTH = 0.72;
const SAMPLE_STEP = 0.2;
// HANOI_WALK đã đệm 0,36 m quanh tường; kiểm tra mép dải đi bộ vào trong 0,30 m.
const WALK_EDGE_INSET = 0.3;
const PARKED_BIKE_STEP = 2.04;
/** Chân từng món vỉa hè (dài × sâu, m): hình chữ nhật chặn người và xe, cũng dùng cho đồ rong dựng cùng model ở HanoiPropsLayer. */
export const PROP_FEET = {
  motorbike: { length: 1.86, depth: 0.72 },
  bicycle: { length: 1.92, depth: 0.62 },
  tea: { length: 1.66, depth: 0.58 },
  vendor: { length: 2.06, depth: 0.74 },
  cart: { length: 1.49, depth: 0.84 },
  bin: { length: 0.61, depth: 0.65 },
  cabinet: { length: 0.66, depth: 0.45 },
} as const;
/** Chiều cao đỉnh từng món vỉa hè (m, khớp sidewalk-life.tsx & street-props.ts): dưới 1,6 m thì nhảy/lộn qua được. */
export const PROP_HEIGHT: Record<keyof typeof PROP_FEET, number> = {
  motorbike: 1.14,
  bicycle: 1.05,
  tea: 0.54,
  vendor: 1.27,
  cart: 2.15,
  bin: 0.91,
  cabinet: 0.93,
};
const MOTORBIKE_DENSITY: Record<HanoiDistrict, number> = {
  [HANOI_DISTRICT.OLD_QUARTER]: 0.83,
  [HANOI_DISTRICT.CATHEDRAL]: 0.29,
  [HANOI_DISTRICT.LAKESIDE]: 0.15,
  [HANOI_DISTRICT.TRANG_TIEN]: 0.085,
  [HANOI_DISTRICT.FRENCH_EAST]: 0.065,
};
export const BIKE_PAINT = ["#973337", "#346c65", "#e7dfcd", "#334451"] as const;
/** Quán cóc, hàng gánh và xe đạp hoa: chỉ vẽ ở mức đồ hoạ có đèn gần (lampLights > 0), món không vẽ thì cũng không chặn. */
export const isVignette = (kind: PropKind) => kind === "tea" || kind === "vendor" || kind === "bicycle";

export type PropKind = keyof typeof PROP_FEET;
type Side = -1 | 1;
interface Footprint extends Point {
  ux: number;
  uy: number;
  length: number;
  depth: number;
}
interface Segment {
  a: Point;
  b: Point;
  ux: number;
  uy: number;
  length: number;
  half: number;
  name?: string;
}

export interface SidewalkPlacement {
  kind: PropKind;
  district: HanoiDistrict;
  x: number;
  y: number;
  z: number;
  yaw: number;
  walkSide: Side;
  length: number;
  depth: number;
  variant: number;
}

// Vùng đứng trước cửa POI, nới thêm nửa bề rộng ô tô: người vào cửa và xe đỗ sát bó vỉa đều không chạm đồ.
const POI_DOOR_PAD = HANOI_VEHICLE_FOOTPRINTS.car![0];
const [halfCar, rear, front] = HANOI_VEHICLE_FOOTPRINTS.car!;
const TURN_RADIUS = Math.hypot(halfCar, Math.max(rear, front));
// cityCurbStop khởi tạo mạng đường Hà Nội. Tránh dựng mạng khi chỉ nạp vườn.
let cachedCurbStops: Point[] | undefined;
function getCurbStops() {
  return (cachedCurbStops ??= CITY_MAP_POIS.flatMap(({ at, code }) => {
    const stop = cityCurbStop(at, code);
    return stop ? [fromHanoiWorld(stop)] : [];
  }));
}
const POI_DOORS: Footprint[] = CITY_MAP_POIS.flatMap((poi) =>
  (poiDoorAreas(poi.code) ?? []).map(({ at, yaw, halfWidth, halfDepth }) => ({
    ...fromHanoiWorld(at),
    ux: Math.cos(yaw),
    uy: -Math.sin(yaw),
    length: (halfWidth + POI_DOOR_PAD) * 2,
    depth: (halfDepth + POI_DOOR_PAD) * 2,
  })),
);

function project(p: Point, segment: Segment) {
  return (p.x - segment.a.x) * segment.ux + (p.y - segment.a.y) * segment.uy;
}

function pointAt(
  a: Point,
  ux: number,
  uy: number,
  along: number,
  across: number,
): Point {
  return {
    x: a.x + ux * along - uy * across,
    y: a.y + uy * along + ux * across,
  };
}

function distanceToSegment(p: Point, segment: Segment) {
  const t = Math.min(segment.length, Math.max(0, project(p, segment)));
  return Math.hypot(
    p.x - segment.a.x - segment.ux * t,
    p.y - segment.a.y - segment.uy * t,
  );
}

function someSample(rect: Footprint, invalid: (p: Point) => boolean) {
  const columns = Math.ceil(rect.length / SAMPLE_STEP);
  const rows = Math.ceil(rect.depth / SAMPLE_STEP);
  for (let i = 0; i <= columns; i++) {
    for (let j = 0; j <= rows; j++) {
      if (
        invalid(
          pointAt(
            rect,
            rect.ux,
            rect.uy,
            (i / columns - 0.5) * rect.length,
            (j / rows - 0.5) * rect.depth,
          ),
        )
      )
        return true;
    }
  }
  return false;
}

function overlaps(a: Footprint, b: Footprint) {
  if (
    Math.abs(a.x - b.x) > (a.length + a.depth + b.length + b.depth) / 2 ||
    Math.abs(a.y - b.y) > (a.length + a.depth + b.length + b.depth) / 2
  )
    return false;
  const separation = (rect: Footprint, other: Footprint) => {
    const x = other.x - rect.x;
    const y = other.y - rect.y;
    const dot = Math.abs(rect.ux * other.ux + rect.uy * other.uy);
    const cross = Math.abs(rect.ux * other.uy - rect.uy * other.ux);
    return (
      Math.abs(x * rect.ux + y * rect.uy) * 2 >=
        rect.length + dot * other.length + cross * other.depth ||
      Math.abs(y * rect.ux - x * rect.uy) * 2 >=
        rect.depth + cross * other.length + dot * other.depth
    );
  };
  return !separation(a, b) && !separation(b, a);
}

function distanceToFootprint(p: Point, rect: Footprint) {
  const dx = p.x - rect.x;
  const dy = p.y - rect.y;
  return Math.hypot(
    Math.max(0, Math.abs(dx * rect.ux + dy * rect.uy) - rect.length / 2),
    Math.max(0, Math.abs(dy * rect.ux - dx * rect.uy) - rect.depth / 2),
  );
}

export function planSidewalkLife(map: HanoiMap = HANOI_MAP): SidewalkPlacement[] {
  const surfaceAt = map === HANOI_MAP ? hanoiSurfaceAt : indexHanoiStreets(map.roads);
  const walkCheck = map === HANOI_MAP
    ? HANOI_WALK
    : createHanoiWalk(map.buildings, map.water, map.plots, map.bounds);
  const roads: Segment[] = [];
  const nodes = new Map<string, { point: Point; degree: number }>();
  for (const road of map.roads) {
    if (isPedestrianPath(road.kind)) continue;
    road.line.forEach((point, i) => {
      const key = `${Math.round(point.x)}:${Math.round(point.y)}`;
      const degree = i > 0 && i < road.line.length - 1 ? 2 : 1;
      nodes.set(key, { point, degree: (nodes.get(key)?.degree ?? 0) + degree });
      const a = road.line[i - 1];
      if (!a) return;
      const length = Math.hypot(point.x - a.x, point.y - a.y);
      if (length < 0.01) return;
      roads.push({
        a,
        b: point,
        length,
        half: roadWidth(road.kind) / 2,
        ux: (point.x - a.x) / length,
        uy: (point.y - a.y) / length,
        name: road.name,
      });
    });
  }
  const junctions = [...nodes.values()]
    .filter(({ degree }) => degree >= 3)
    .map(({ point }) => point);
  const byName = new Map<string, Segment[]>();
  for (const road of roads) {
    if (!road.name) continue;
    const segments = byName.get(road.name) ?? [];
    segments.push(road);
    byName.set(road.name, segments);
  }

  const frontages = map.buildings.flatMap((house) => {
    if (
      house.front === undefined ||
      house.hidden3d ||
      house.back ||
      house.glb ||
      !house.street
    )
      return [];
    const edge = frontFrame(house);
    if (edge.len < 1.4) return [];
    const mid = { x: (edge.a.x + edge.b.x) / 2, y: (edge.a.y + edge.b.y) / 2 };
    const segments = (byName.get(house.street) ?? []).filter(
      (segment) =>
        Math.abs(edge.ux * segment.ux + edge.uy * segment.uy) >= 0.93 &&
        (segment.a.x - mid.x) * edge.nx + (segment.a.y - mid.y) * edge.ny > 0,
    );
    const road = segments.reduce<Segment | undefined>(
      (best, segment) =>
        !best || distanceToSegment(mid, segment) < distanceToSegment(mid, best)
          ? segment
          : best,
      undefined,
    );
    if (
      !road ||
      distanceToSegment(mid, road) > road.half + SIDEWALK_WIDTH + 1.4
    )
      return [];
    const side = Math.sign(
      (mid.y - road.a.y) * road.ux - (mid.x - road.a.x) * road.uy,
    ) as Side;
    return [{ house, edge, mid, road, side, district: hanoiDistrict(house) }];
  });

  // Dữ liệu OSM ghi cạnh mặt tiền. Chừa lối vào rộng 1,44 m ở tâm từng nhịp.
  const entries: Footprint[] = map.buildings.flatMap((house) => {
    if (house.front === undefined || house.hidden3d || house.glb || house.back)
      return [];
    const edge = frontFrame(house);
    if (edge.len < 1.4) return [];
    const { kind, height } = houseStyle(house);
    const width = edge.len - 0.42;
    let bays = planHanoiFacade(height, width, kind).bays;
    if (kind === "villa" || kind === "tube" || isNhaOngLot(house)) bays = 1;
    else if (kind === "cathedral")
      bays = Math.round(width / CATHEDRAL_FACADE.bay);
    else if (kind === "french") bays = Math.round(width / FRENCH_FACADE.bay);
    else if (kind === "lakeside") bays = Math.min(12, Math.round(width / 3.1));
    else if (isOpenShop(house)) bays = 1;
    bays = Math.max(1, bays);
    return Array.from({ length: bays }, (_, i) => ({
      ...pointAt(
        edge.a,
        edge.ux,
        edge.uy,
        0.21 + (width * (i + 0.5)) / bays,
        -1.85,
      ),
      ux: edge.ux,
      uy: edge.uy,
      length: ENTRY_HALF_WIDTH * 2,
      depth: 3.7,
    }));
  });
  const reserved = [...entries, ...POI_DOORS];
  const curbStops = getCurbStops();
  const { poles, lamps, tables, stools } = planStreetLife(
    HANOI_SURFACE.sidewalk,
    map,
  );
  const fixtures: Footprint[] = [...poles, ...lamps].map(({ x, z }) => ({
    x,
    y: z,
    ux: 1,
    uy: 0,
    length: 0.34,
    depth: 0.34,
  }));
  if (map.cityId === HANOI_MAP.cityId) {
    for (const { x, z, yaw, halfL, halfD } of CITY_PROP_BOXES)
      fixtures.push({
        x: x - HANOI_OFFSET.x, y: z - HANOI_OFFSET.y, ux: Math.cos(yaw), uy: -Math.sin(yaw),
        length: 2 * halfL, depth: 2 * halfD,
      });
    for (const { x, z } of planDistrictTrees())
      fixtures.push({ x, y: z, ux: 1, uy: 0, length: DISTRICT_TREE_PIT_WIDTH, depth: DISTRICT_TREE_PIT_WIDTH });
  }
  // Giữ khe đủ một người giữa bàn ghế và sạp để không bị kẹt sau sạp sát tường.
  for (const [items, half] of [
    [tables, CAFE_HALF.tables],
    [stools, CAFE_HALF.stools],
  ] as const) {
    const size = 2 * (half + 2 * PLAYER_COLLISION_RADIUS);
    for (const { x, z, yaw } of items)
      fixtures.push({
        x,
        y: z,
        ux: Math.cos(yaw),
        uy: -Math.sin(yaw),
        length: size,
        depth: size,
      });
  }
  const occupied: { prop: Footprint; walk: Footprint }[] = [];
  const placements: SidewalkPlacement[] = [];

  function place(
    kind: PropKind,
    road: Segment,
    side: Side,
    along: number,
    district: HanoiDistrict,
    variant = 0,
  ) {
    const { length, depth } = PROP_FEET[kind];
    const atWall = kind === "cabinet";
    if (depth + WALK_WIDTH + (atWall ? 0.07 : CURB_GAP) > SIDEWALK_WIDTH) return false;
    const offset = atWall
      ? SIDEWALK_WIDTH - depth / 2 - 0.07
      : CURB_GAP + depth / 2;
    if (along < length / 2 || along > road.length - length / 2) return false;
    const center = pointAt(
      road.a,
      road.ux,
      road.uy,
      along,
      side * (road.half + offset),
    );
    const prop: Footprint = {
      ...center,
      ux: road.ux,
      uy: road.uy,
      length,
      depth,
    };
    const walkSide: Side = atWall ? (side === 1 ? -1 : 1) : side;
    const walk = {
      ...prop,
      ...pointAt(
        prop,
        prop.ux,
        prop.uy,
        0,
        walkSide * ((depth + WALK_WIDTH) / 2),
      ),
      depth: WALK_WIDTH,
    };
    const radius = Math.hypot(length, depth) / 2;
    if (
      junctions.some(
        (j) => Math.hypot(j.x - prop.x, j.y - prop.y) < JUNCTION_GAP + radius,
      ) ||
      HANOI_GATES.some(
        (g) => Math.hypot(g.x - prop.x, g.y - prop.y) < 3 + radius,
      ) ||
      reserved.some((entry) => overlaps(entry, prop)) ||
      curbStops.some((stop) => distanceToFootprint(stop, prop) < TURN_RADIUS) ||
      fixtures.some(
        (fixture) => overlaps(fixture, prop) || overlaps(fixture, walk),
      ) ||
      occupied.some(
        (other) =>
          overlaps(other.prop, prop) ||
          overlaps(other.walk, prop) ||
          overlaps(other.prop, walk),
      )
    ) {
      return false;
    }

    const localRoads = roads.filter(({ a, b, half }) => {
      const reach = half + CURB_GAP + radius;
      return (
        prop.x >= Math.min(a.x, b.x) - reach &&
        prop.x <= Math.max(a.x, b.x) + reach &&
        prop.y >= Math.min(a.y, b.y) - reach &&
        prop.y <= Math.max(a.y, b.y) + reach
      );
    });
    const corners = [-1, 1].flatMap((a) =>
      [-1, 1].map((b) =>
        pointAt(prop, prop.ux, prop.uy, (a * length) / 2, (b * depth) / 2),
      ),
    );
    // Khoảng cách nhỏ nhất giữa đoạn tim đường và mép footprint, kể cả góc props.
    const nearRoad = localRoads.some((r) => {
      const gap = r.half + 0.4;
      const center = pointAt(r.a, r.ux, r.uy, r.length / 2, 0);
      return (
        overlaps(prop, { ...r, ...center, depth: gap * 2 }) ||
        distanceToFootprint(r.a, prop) < gap ||
        distanceToFootprint(r.b, prop) < gap ||
        corners.some((corner) => distanceToSegment(corner, r) < gap)
      );
    });
    const invalidSurface = (p: Point) =>
      surfaceAt(p) !== "sidewalk" || !walkCheck.walkable(p);
    if (
      nearRoad ||
      someSample(walk, (p) => surfaceAt(p) !== "sidewalk") ||
      someSample(
        { ...walk, depth: WALK_WIDTH - WALK_EDGE_INSET * 2 },
        (p) => !walkCheck.walkable(p),
      ) ||
      someSample(prop, invalidSurface)
    )
      return false;

    occupied.push({ prop, walk });
    placements.push({
      kind,
      district,
      x: prop.x,
      y: HANOI_SURFACE.sidewalk,
      z: prop.y,
      yaw: -Math.atan2(road.uy, road.ux),
      walkSide,
      length,
      depth,
      variant,
    });
    return true;
  }

  const busy = (district: HanoiDistrict) =>
    district === HANOI_DISTRICT.OLD_QUARTER ||
    district === HANOI_DISTRICT.CATHEDRAL;

  // Quán và hàng rong xuất hiện theo cụm, xe máy chiếm các khoảng trống còn lại.
  for (const { house, road, side, mid, edge, district } of frontages) {
    const selected = houseHash(house, 23);
    const kind =
      selected < (busy(district) ? 0.19 : 0.03)
        ? "tea"
        : selected < (busy(district) ? 0.29 : 0.05)
          ? "vendor"
          : selected < (busy(district) ? 0.38 : 0.07)
            ? "cart"
            : selected > 0.92
              ? "bin"
              : undefined;
    if (!kind) continue;
    const along = project(mid, road);
    for (const shift of [edge.len * 0.48, -edge.len * 0.48]) {
      const slot = along + shift;
      if (!place(kind, road, side, slot, district)) continue;
      // Dùng cùng phép thử footprint để xe dựng cạnh hàng quán vẫn chừa lối đi.
      if ((kind === "tea" || kind === "vendor") && houseHash(house, 57) < 0.45) {
        place("bicycle", road, side, slot + Math.sign(shift) * 2.15, district);
      }
      break;
    }
  }

  for (const { house, road, side, mid, edge, district } of frontages) {
    if (houseHash(house, 12) >= MOTORBIKE_DENSITY[district]) continue;
    const along = project(mid, road);
    for (const shift of [edge.len * 0.5, -edge.len * 0.5]) {
      const variant = Math.floor(
        houseHash(house, shift > 0 ? 41 : 42) * BIKE_PAINT.length,
      );
      const slot = along + shift;
      if (!place("motorbike", road, side, slot, district, variant)) continue;
      if (district !== HANOI_DISTRICT.OLD_QUARTER) break;
      const nextVariant = (variant + 1) % BIKE_PAINT.length;
      if (
        !place(
          "motorbike",
          road,
          side,
          slot + PARKED_BIKE_STEP,
          district,
          nextVariant,
        )
      ) {
        place(
          "motorbike",
          road,
          side,
          slot - PARKED_BIKE_STEP,
          district,
          nextVariant,
        );
      }
    }
  }

  // Dãy OSM gộp thiếu cạnh front. Tìm chỗ dọc bó vỉa, vẫn kiểm tra cửa và lối đi bằng place.
  for (const road of roads) {
    if (!road.name || !["Phố Tràng Tiền", "Phố Lê Thái Tổ", "Phố Hàng Đào", "Phố Hàng Gai", "Phố Đinh Tiên Hoàng"].includes(road.name)) continue;
    for (const side of [-1, 1] as const) {
      for (let along = 4; along < road.length - 2; along += 3) {
        const p = pointAt(road.a, road.ux, road.uy, along, side * (road.half + SIDEWALK_WIDTH + 2));
        // Tính cả cửa hàng lùi sau lối lát và quầy mở sâu vào tầng trệt.
        if (walkCheck.walkable(p) &&
          walkCheck.walkable(pointAt(road.a, road.ux, road.uy, along, side * (road.half + SIDEWALK_WIDTH + 5)))) continue;
        const district = hanoiDistrict({ id: 0, outline: [p], street: road.name });
        const slot = Math.floor(along / 3);
        const kind = slot % 5 === 0 ? "tea" : slot % 7 === 0 ? "vendor" : "motorbike";
        const paint = kind === "motorbike" ? slot % BIKE_PAINT.length : 0;
        if (!place(kind, road, side, along, district, paint)) continue;
        if (kind === "motorbike")
          place(kind, road, side, along + PARKED_BIKE_STEP, district, (slot + 1) % BIKE_PAINT.length);
        along += 9;
      }
    }
  }

  // Tủ điện nhỏ đặt ngay cạnh cột hiện có, cùng phía mép trong.
  for (const [i, pole] of poles.entries()) {
    if (i % 3 !== 0) continue;
    const p = { x: pole.x, y: pole.z };
    const road = roads.find(
      (r) =>
        r.name &&
        project(p, r) >= 0 &&
        project(p, r) <= r.length &&
        Math.abs(distanceToSegment(p, r) - r.half - (SIDEWALK_WIDTH - 0.35)) <
          0.02,
    );
    if (!road) continue;
    const side = Math.sign(
      (p.y - road.a.y) * road.ux - (p.x - road.a.x) * road.uy,
    ) as Side;
    const district = hanoiDistrict({ id: 0, outline: [p], street: road.name });
    const along = project(p, road);
    if (!place("cabinet", road, side, along + 0.92, district)) {
      place("cabinet", road, side, along - 0.92, district);
    }
  }
  return placements;
}

