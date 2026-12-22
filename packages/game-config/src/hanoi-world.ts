import {
  POIS as LEGACY_POIS, POI_SERVICE,
  PARK_POI_CODE,
  WORLD_CONFIG as LEGACY_WORLD_CONFIG,
  distance,
  routeLength,
  type Point,
  type PoiDef,
  type VehicleCode,
  type ZoneId,
} from "./world";
import { HANOI_MAP } from "./hanoi-map";
import { hanoiPerimeterBounds } from "./hanoi-perimeter";
import {
  HANOI_GATES, frontage,
  createHanoiMapWalk,
  CONVENIENCE_STORES,
  HANOI_FISHING_ACCESS,
  HANOI_EAST_FISHING_ACCESS,
  serviceLots,
  gateSpawn,
  courtPoint,
  GATE_Z,
  STALL_Z,
  HANOI_STALLS,
  hanoiFootHeight,
  hanoiLakeDeckRoute,
  hanoiSurfaceAt,
  isOnHanoiLakeDeck,
  isOnFishingPlatform,
} from "./hanoi-layout";
import { HANOI_PARK_LANDMARKS } from "./hanoi-landmark-layout";
import { HANOI_WALK_BOUNDS, insideRing } from "./hanoi-walk";
import { buildRoadGraph, withFountainAccess } from "./hanoi-road-graph";
import { HANOI_ROAD_CLOSURES, roadClosureClearance, type HanoiRoadClosure } from "./hanoi-road-closures";
import { hanoiAlleyClearance } from "./hanoi-street-layout";
import { HANOI_VEHICLE_FOOTPRINTS, type VehiclePose } from "./hanoi-vehicle-collision";
import { FISHING_CONFIG } from "./fishing";
import { jobAt } from "./jobs";
import { HANOI_POI_DOORS, inConvenienceStore, inPoiDoorArea } from "./hanoi-poi-doors";
import { LAKE_BOARDWALK_APPROACH } from "./hanoi-lake-boardwalk";

// Keep the original coordinate origin so checkpoints and zone IDs stay valid.
export const HANOI_OFFSET = { x: -HANOI_WALK_BOUNDS.west, y: -HANOI_WALK_BOUNDS.north };
export const toHanoiWorld = (p: Point): Point => ({
  x: p.x + HANOI_OFFSET.x,
  y: p.y + HANOI_OFFSET.y,
});
/** Điểm ngắm cầu vồng ở bờ Hồ Gươm, theo toạ độ thế giới như vị trí người chơi gửi lên. */
export const LAKE_RAINBOW_SPOT = toHanoiWorld(LAKE_BOARDWALK_APPROACH);
export const fromHanoiWorld = (p: Point): Point => ({
  x: p.x - HANOI_OFFSET.x,
  y: p.y - HANOI_OFFSET.y,
});
const bounds = hanoiPerimeterBounds(HANOI_MAP.bounds);
const min = toHanoiWorld({ x: bounds.west, y: bounds.north });
const max = toHanoiWorld({ x: bounds.east, y: bounds.south });
const W = max.x - min.x;
const H = max.y - min.y;
// Ranh 2 zone chạy dọc giữa bản đồ (qua lòng hồ): Tây = phố cổ Hàng Trống, Đông = bờ Đông Hồ Gươm
const SPLIT = Math.round((HANOI_WALK_BOUNDS.east - HANOI_WALK_BOUNDS.west) / 2);
export const WORLD_CONFIG = { ...LEGACY_WORLD_CONFIG, origin: min, width: W, height: H };
export const ZONES = {
  z1_xom_cho: { name: "Hàng Trống", bounds: { x: min.x, y: min.y, w: SPLIT - min.x, h: H } },
  z2_ben_sen: { name: "Hồ Gươm", bounds: { x: SPLIT, y: min.y, w: max.x - SPLIT, h: H } },
};
export const SPAWN_POINT = {
  ...toHanoiWorld(gateSpawn(HANOI_GATES[0])),
  zoneId: "z1_xom_cho" as const,
};
let walk: ReturnType<typeof createHanoiMapWalk> | undefined;
const getWalk = () => (walk ??= createHanoiMapWalk(HANOI_MAP));
export const HANOI_WALK: ReturnType<typeof createHanoiMapWalk> = {
  walkable: (...args) => getWalk().walkable(...args),
  vault: (...args) => getWalk().vault(...args),
  clear: (...args) => getWalk().clear(...args),
  route: (...args) => getWalk().route(...args),
  sweepVehicle: (...args) => getWalk().sweepVehicle(...args),
};
export function zoneAt(p: Point): ZoneId | null {
  if (
    !Number.isFinite(p.x) ||
    !Number.isFinite(p.y) ||
    p.x < min.x ||
    p.y < min.y ||
    p.x > max.x ||
    p.y > max.y
  )
    return null;
  return p.x < SPLIT ? "z1_xom_cho" : "z2_ben_sen";
}

export const isWalkable = (p: Point) =>
  zoneAt(p) !== null && HANOI_WALK.walkable(fromHanoiWorld(p));
export const isPathWalkable = (a: Point, b: Point) =>
  isWalkable(a) &&
  isWalkable(b) &&
  HANOI_WALK.clear(fromHanoiWorld(a), fromHanoiWorld(b));
export function findCityVault(from: Point, forward: Point) {
  const zone = zoneAt(from);
  if (zone === null) return null;
  const plan = HANOI_WALK.vault(fromHanoiWorld(from), forward);
  if (!plan) return null;
  const landing = toHanoiWorld(plan.landing);
  if (zoneAt(landing) !== zone) return null;
  const support = plan.support && { ...toHanoiWorld(plan.support), height: plan.support.height };
  return { ...plan, landing, support };
}

export function isCityVaultLanding(from: Point, to: Point) {
  const plan = findCityVault(from, { x: to.x - from.x, y: to.y - from.y });
  // The same padded obstacle corridor must produce the requested safe landing.
  return !!plan && Math.hypot(plan.landing.x - to.x, plan.landing.y - to.y) < 0.02;
}
export function sweepHanoiVehicle(from: VehiclePose, to: VehiclePose, code: VehicleCode) {
  const footprint = HANOI_VEHICLE_FOOTPRINTS[code] ?? HANOI_VEHICLE_FOOTPRINTS.bicycle!;
  const result = HANOI_WALK.sweepVehicle(
    { ...fromHanoiWorld(from), yaw: from.yaw },
    { ...fromHanoiWorld(to), yaw: to.yaw },
    footprint,
  );
  return { pose: { ...toHanoiWorld(result.pose), yaw: result.pose.yaw }, hit: result.hit };
}
let roadGraph: ReturnType<typeof buildRoadGraph> | undefined;
const getRoadGraph = () => (roadGraph ??= buildRoadGraph(withFountainAccess(HANOI_MAP.roads), getWalk().clear));
export const HANOI_ROAD_GRAPH: ReturnType<typeof buildRoadGraph> = {
  get nodes() { return getRoadGraph().nodes; },
  get adj() { return getRoadGraph().adj; },
  nearest: (...args) => getRoadGraph().nearest(...args),
  route: (...args) => getRoadGraph().route(...args),
};
let alleyClearance: ReturnType<typeof hanoiAlleyClearance> | undefined;

// Đoạn nối từ chỗ bấm ra tim đường khi lái xe chỉ dò trong ~150 m; xa hơn coi như xe không tới, khỏi quét cả bản đồ
const DRIVE_CONNECTOR_MARGIN = 150;

type SegmentClear = (a: Point, b: Point) => boolean;

/** Chỉ đường bám tim phố: ra phố gần nhất, đi theo đồ thị đường, rồi vào đích; đoạn nào bị chắn thì đi vòng bằng lưới. */
function hanoiRoute(from: Point, to: Point, driving = false, allowed?: SegmentClear): Point[] {
  if (driving) {
    const alley = (alleyClearance ??= hanoiAlleyClearance(HANOI_MAP.roads));
    const alleyClear = (a: Point, b: Point) => alley(a, b) && (!allowed || allowed(a, b));
    const clear = (a: Point, b: Point) => alleyClear(a, b) && HANOI_WALK.clear(a, b);
    if (!alleyClear(from, from) || !alleyClear(to, to)) return [];
    const route = HANOI_ROAD_GRAPH.route(from, to, clear, true, undefined, allowed);
    if (route.length < 2) return [];
    if (route.some((p, i) => i > 0 && !alleyClear(route[i - 1]!, p))) return [];
    const start = HANOI_WALK.route(from, route[0]!, alleyClear, DRIVE_CONNECTOR_MARGIN);
    const end = HANOI_WALK.route(route.at(-1)!, to, alleyClear, DRIVE_CONNECTOR_MARGIN);
    if (start.length < 2 || end.length < 2) return [];
    const path = [...start.slice(0, -1), ...route, ...end.slice(1)];
    return path.filter((p, i) => i === 0 || Math.hypot(p.x - path[i - 1]!.x, p.y - path[i - 1]!.y) > 1e-7);
  }
  const clear = (a: Point, b: Point) => (!allowed || allowed(a, b)) && HANOI_WALK.clear(a, b);
  if (clear(from, to)) return [from, to];
  if (isOnHanoiLakeDeck(from) || isOnHanoiLakeDeck(to)) {
    const route = HANOI_WALK.route(from, to, allowed);
    if (route.length) return route;
  }
  const road = HANOI_ROAD_GRAPH.route(from, to, clear, false, undefined, allowed);
  if (road.length < 2) return HANOI_WALK.route(from, to, allowed);
  const out: Point[] = [from];
  for (const p of [...road, to]) {
    const last = out.at(-1)!;
    if (Math.hypot(p.x - last.x, p.y - last.y) < 0.05) continue;
    if (clear(last, p)) out.push(p);
    else {
      const detour = HANOI_WALK.route(last, p, allowed);
      if (detour.length < 2) return HANOI_WALK.route(from, to, allowed);
      out.push(...detour.slice(1));
    }
  }
  return out;
}

export const findCityRoute = (a: Point, b: Point, driving = false): Point[] =>
  isWalkable(a) && isWalkable(b)
    ? hanoiRoute(fromHanoiWorld(a), fromHanoiWorld(b), driving).map(toHanoiWorld)
    : [];

// Đủ nối các POI trong sân vào phố gần nhất, kể cả sân rộng gần Quán Trà Đá Bà Tư.
const NAV_CONNECTOR_LIMIT = 60;
const NAV_SURFACE_SAMPLE_STEP = 0.5;
const NAV_DRIVING_ARRIVAL_RADIUS = 3;
const NAV_WALK_MAX_DETOUR_RATIO = 1.2;

function nearestPoiDoor(to: Point, poiCode: string) {
  return poiDoorAreas(poiCode)?.reduce((nearest, candidate) =>
    Math.hypot(candidate.at.x - to.x, candidate.at.y - to.y) <
    Math.hypot(nearest.at.x - to.x, nearest.at.y - to.y) ? candidate : nearest);
}

const CURB_INSET_M = 0.9;

/** Điểm đỗ phía cửa POI, trên phần đường ô tô của mạng phố. */
export function cityCurbStop(at: Point, poiCode?: string): Point | undefined {
  if (!isWalkable(at)) return;
  const door = poiCode === undefined ? undefined : nearestPoiDoor(at, poiCode);
  const entrance = fromHanoiWorld(door?.at ?? at);
  const eastDeck = poiCode === FISHING_CONFIG.eastPoi;
  const frontage = eastDeck ? HANOI_EAST_FISHING_ACCESS.arrival
    : isOnHanoiLakeDeck(entrance) ? LAKE_BOARDWALK_APPROACH : entrance;
  const anchor = door?.driveApproach ? fromHanoiWorld(door.driveApproach) : frontage;
  const open = roadClosureClearance(HANOI_ROAD_CLOSURES);
  let stop: Point | undefined;
  HANOI_ROAD_GRAPH.nearest(anchor, (_, center) => {
    if (hanoiSurfaceAt(center) !== "road") return false;
    // Bờ Đông có hàng cây chắn đường thẳng từ chòi, lấy điểm bên đường cùng bờ.
    if (!eastDeck && !HANOI_WALK.clear(frontage, center)) return false;
    const meters = distance(center, frontage);
    const towardDoor = (offset: number) => ({
      x: center.x + (frontage.x - center.x) * offset / meters,
      y: center.y + (frontage.y - center.y) * offset / meters,
    });
    // Đi từ tim đường về phía cửa và lùi vào lòng đường để chừa khoảng trống sát bó vỉa.
    let edge = 0;
    while (edge + NAV_SURFACE_SAMPLE_STEP <= meters &&
      hanoiSurfaceAt(towardDoor(edge + NAV_SURFACE_SAMPLE_STEP)) === "road") {
      edge += NAV_SURFACE_SAMPLE_STEP;
    }
    const candidate = edge > CURB_INSET_M ? towardDoor(edge - CURB_INSET_M) : center;
    if (!open(center, candidate) || !isWalkable(toHanoiWorld(candidate))) return false;
    stop = toHanoiWorld(candidate);
    return true;
  }, true, NAV_CONNECTOR_LIMIT, open);
  return stop;
}

export function hasReachedCityNavigationTarget(
  pos: Point,
  target: PoiDef,
  driving = false,
  route: readonly Point[] = [],
) {
  const door = nearestPoiDoor(target.at, target.code);
  if (driving) {
    if (door?.driveApproach) return inPoiDoorArea(pos, door) && isWalkable(pos);
    const stop = route.at(-1) ?? door?.at ?? target.at;
    return Math.hypot(pos.x - stop.x, pos.y - stop.y) <= NAV_DRIVING_ARRIVAL_RADIUS &&
      isPathWalkable(pos, stop);
  }
  if (door) return inPoiDoorArea(pos, door) && isWalkable(pos);
  if (isOnHanoiLakeDeck(fromHanoiWorld(target.at))) return isNearPoi(pos, target.code);
  return Math.hypot(pos.x - target.at.x, pos.y - target.at.y) <= Math.max(target.radius, 5);
}

/** Tuyến hiển thị trên bản đồ và mũi tên 3D, theo mạng đường Hà Nội. */
export function findCityNavigationRoute(
  from: Point,
  to: Point,
  driving = false,
  poiCode?: string,
  closures: readonly HanoiRoadClosure[] = HANOI_ROAD_CLOSURES,
): Point[] {
  const door = poiCode === undefined ? undefined : nearestPoiDoor(to, poiCode);
  const destination = door?.at ?? to;
  if (!isWalkable(from) || !isWalkable(destination)) return [];
  const start = fromHanoiWorld(from);
  const end = fromHanoiWorld(destination);
  const allowed = closures.length ? roadClosureClearance(closures) : undefined;
  if (allowed && (!allowed(start, start) || !allowed(end, end))) return [];
  if (from.x === destination.x && from.y === destination.y) return [from];
  if (driving && door?.driveApproach) {
    const approach = door.driveApproach;
    const streetEnd = fromHanoiWorld(approach);
    const approachOpen = !allowed || allowed(streetEnd, end);
    if ((!allowed || allowed(start, end)) && distance(from, approach) < 1e-7) return [from, destination];
    const yaw = Math.atan2(destination.x - from.x, destination.y - from.y);
    if (distance(from, destination) <= distance(approach, destination) &&
        (!allowed || allowed(start, end)) &&
        hanoiSurfaceAt(start) !== "road" &&
        !sweepHanoiVehicle({ ...from, yaw }, { ...destination, yaw }, "car").hit) {
      return [from, destination];
    }
    if (!approachOpen) return [];
    const road = hanoiNavigationRoute(start, streetEnd, true, allowed);
    const curb = road.at(-1);
    return curb && (!allowed || allowed(curb, end)) ? [...road.map(toHanoiWorld), destination] : [];
  }
  const roadRoute = hanoiNavigationRoute(start, end, driving, allowed);
  // Giữ chỉ đường ở những vị trí chưa nối được vào mạng phố.
  const route = (roadRoute.length ? roadRoute : hanoiRoute(start, end, driving, allowed)).map(toHanoiWorld);
  if (driving) return route;

  // Đường chim bay là cận dưới, nên chỉ dò lưới khi tuyến phố có thể vòng quá xa.
  const meters = routeLength(route);
  if (route.length && meters <= distance(start, end) * NAV_WALK_MAX_DETOUR_RATIO) return route;
  const grid = HANOI_WALK.route(start, end, allowed);
  return grid.length && (!route.length || meters > routeLength(grid) * NAV_WALK_MAX_DETOUR_RATIO)
    ? grid.map(toHanoiWorld)
    : route;
}

function hanoiNavigationRoute(start: Point, end: Point, driving: boolean, allowed?: SegmentClear): Point[] {
  const startOnDeck = isOnHanoiLakeDeck(start);
  const endOnDeck = isOnHanoiLakeDeck(end);
  const deckRoute = (a: Point, b: Point) => {
    const route = hanoiLakeDeckRoute(a, b, HANOI_WALK);
    return route.every((p, i) => i === 0 || !allowed || allowed(route[i - 1]!, p)) ? route : [];
  };
  if (!driving && startOnDeck && endOnDeck) {
    if ((!allowed || allowed(start, end)) && isSurfaceConnection(start, end, isOnHanoiLakeDeck) && HANOI_WALK.clear(start, end)) return [start, end];
    return deckRoute(start, end);
  }
  const streetStart = startOnDeck ? LAKE_BOARDWALK_APPROACH : start;
  const streetEnd = endOnDeck ? LAKE_BOARDWALK_APPROACH : end;
  const onSurface = driving
    ? (p: Point) => hanoiSurfaceAt(p) === "road"
    : (p: Point) => hanoiSurfaceAt(p) !== "ground";

  function connect(a: Point, b: Point) {
    return (!onSurface(a) || isSurfaceConnection(a, b, onSurface)) && HANOI_WALK.clear(a, b);
  }

  const road = HANOI_ROAD_GRAPH.route(streetStart, streetEnd, connect, driving, NAV_CONNECTOR_LIMIT, allowed);
  if (road.length < 2) return [];

  // Xe dừng ở lòng đường. Chuyển sang đi bộ để dẫn tiếp trên cầu gỗ hoặc tới cửa.
  const first = driving ? (onSurface(start) && !startOnDeck ? [start] : [])
    : startOnDeck ? deckRoute(start, streetStart) : [start];
  const last = driving ? (onSurface(end) && !endOnDeck ? [end] : [])
    : endOnDeck ? deckRoute(streetEnd, end) : [end];
  if (!driving && (!first.length || !last.length)) return [];
  const path = [...first, ...road, ...last];
  return path.filter((p, i) => i === 0 || Math.hypot(p.x - path[i - 1]!.x, p.y - path[i - 1]!.y) > 1e-7);
}

function isSurfaceConnection(from: Point, to: Point, onSurface: (point: Point) => boolean) {
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / NAV_SURFACE_SAMPLE_STEP));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    if (!onSurface({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t })) return false;
  }
  return true;
}
export const hanoiWorldHeight = (x: number, y: number) =>
  hanoiFootHeight(fromHanoiWorld({ x, y }));
export const HANOI_PORTALS = HANOI_GATES.map((g) => ({
  id: g.id,
  at: toHanoiWorld(courtPoint(g, 0, GATE_Z)),
  streetStop: toHanoiWorld(gateSpawn(g)),
}));
export const HANOI_SHOPS = HANOI_GATES.flatMap((g) => [
  {
    code: "tiem_hat_giong",
    gate: g.id,
    at: toHanoiWorld(courtPoint(g, HANOI_STALLS[0].x, STALL_Z + 1.85)),
  },
  {
    code: "tram_thu_mua",
    gate: g.id,
    at: toHanoiWorld(courtPoint(g, HANOI_STALLS[1].x, STALL_Z + 1.85)),
  },
]);
const poiDoors = new Map([...HANOI_POI_DOORS].map(([code, areas]) =>
  [code, areas.map((area) => ({
    ...area, at: toHanoiWorld(area.at), entrance: toHanoiWorld(area.entrance),
    ...(area.driveApproach && { driveApproach: toHanoiWorld(area.driveApproach) }),
  }))],
));
export const poiDoorAreas = (code: string) => poiDoors.get(code);

export const POIS: PoiDef[] = LEGACY_POIS.map((p) => {
  let at: Point;
  if (p.code === "cong_xom_vuon") at = HANOI_PORTALS[0]!.at;
  else if (p.code === FISHING_CONFIG.poi) at = toHanoiWorld(HANOI_FISHING_ACCESS.keeper);
  else if (p.code === FISHING_CONFIG.eastPoi) at = toHanoiWorld(HANOI_EAST_FISHING_ACCESS.entry);
  else {
    const shop = HANOI_SHOPS.find((s) => s.code === p.code);
    const lot = serviceLots[p.code as keyof typeof serviceLots];
    if (!shop && !lot) throw new Error(`Missing Hanoi placement: ${p.code}`);
    at = shop ? shop.at : toHanoiWorld({ x: lot![0], y: lot![1] });
  }
  const doors = poiDoorAreas(p.code);
  if (doors && !doors.some((door) => inPoiDoorArea(at, door))) at = doors[0]!.at;
  const radius = p.code === FISHING_CONFIG.poi ? HANOI_FISHING_ACCESS.range
    : p.code === FISHING_CONFIG.eastPoi ? HANOI_EAST_FISHING_ACCESS.range
    : p.radius;
  return { ...p, at, radius, zoneId: at.x < SPLIT ? "z1_xom_cho" : "z2_ben_sen" };
});

// Stable slot order is saved on weekly leases. Append new sites only.
export const SHOP_SITES = [
  696, 751, 2140, 700, 1145, 1150, 705, 1767, 723, 702, 758, 1117,
  713, 1875, 1121, 716, 768, 1942, 720, 2151, 711, 1050, 733, 1759,
  739, 1775, 714, 1887, 1045, 2150, 1714, 747, 1043, 3244, 1743, 2152
].map((id, index) => {
  const slot = index + 1;
  const { front, yaw } = frontage(id, 0, 1.6);
  const at = toHanoiWorld(front);
  const street = HANOI_MAP.buildings.find(b => b.id === id)!.street;
  const code = "player_shop_" + slot;
  const name = "Lô " + slot + " · " + street;
  POIS.push({ code, name, zoneId: at.x < SPLIT ? "z1_xom_cho" : "z2_ben_sen", at, radius: 2, minLevel: 1, services: [POI_SERVICE.PLAYER_SHOP] });
  return { code, name, slot, at, yaw };
});

const pavilion = HANOI_PARK_LANDMARKS.nha_bat_giac;
export const LY_THAI_TO_PARK: PoiDef = {
  code: "vuon_hoa_ly_thai_to",
  name: "Vườn hoa Lý Thái Tổ",
  zoneId: "z2_ben_sen",
  // Đích đi bộ ở sân trước chân bậc Nhà Bát Giác.
  at: toHanoiWorld({ x: pavilion.x, y: pavilion.y + 10 }),
  radius: 5,
  minLevel: 1,
};
export const CITY_MAP_POIS = [...POIS, LY_THAI_TO_PARK];
// Phố cổ dựng thẳng trên bản đồ (old-quarter-lab.tsx), không còn cổng vào khu Hàng Hành riêng
export const HANOI_SERVICES = POIS.filter((p) => p.code in serviceLots).map(
  (p) => ({ code: p.code, name: p.name, ...fromHanoiWorld(p.at) }),
);
const fishingStations = [...HANOI_FISHING_ACCESS.stations, ...HANOI_FISHING_ACCESS.standingSpots].map(toHanoiWorld);
const eastFishingStations = HANOI_EAST_FISHING_ACCESS.stations.map(toHanoiWorld);

export function poiLocations(poi: PoiDef): Point[] {
  if (poi.code === "cong_xom_vuon") return HANOI_PORTALS.map((v) => v.at);
  if (poi.code === "tiem_tien_loi") {
    return [poi.at, ...CONVENIENCE_STORES.map((s) => toHanoiWorld({ x: s.x, y: s.y }))];
  }
  if (poi.code === FISHING_CONFIG.poi) return [poi.at, ...fishingStations];
  if (poi.code === FISHING_CONFIG.eastPoi) return [poi.at, ...eastFishingStations];
  if (HANOI_SHOPS.some((v) => v.code === poi.code)) {
    return HANOI_SHOPS.filter((v) => v.code === poi.code).map((v) => v.at);
  }
  return [poi.at];
}
export function isNearPoi(p: Point, code: string): boolean {
  const poi = POIS.find((v) => v.code === code);
  if (!poi || !isWalkable(p)) return false;
  return inPoiRange(p, poi, poiLocations(poi));
}

// POI ghế đá ở vỉa hè, dùng điểm trong công viên Bến Sen để nhận diện ranh OSM.
const PARK_ANCHORS = [{ x: 170, y: 269 }, HANOI_PARK_LANDMARKS.nha_bat_giac];
function inParkPolygon(point: Point, { outline, holes }: (typeof HANOI_MAP.greenery)[number]) {
  return insideRing(point, outline) && !holes?.some((hole) => insideRing(point, hole));
}
export const HANOI_PARK_AREAS = HANOI_MAP.greenery.filter(
  (area) => area.kind === "park" && PARK_ANCHORS.some((point) => inParkPolygon(point, area)),
);

/** Vùng mini-game công viên theo tọa độ người chơi ngoài phố. */
export function inParkArea(pos: Point): boolean {
  return parkAreaIndex(pos) !== -1;
}

/** Hai công viên dùng chung sảnh nhưng lời mời cần gặp nhau trong cùng một khu. */
export function parkAreaIndex(pos: Point): number {
  const point = fromHanoiWorld(pos);
  const index = HANOI_PARK_AREAS.findIndex((area) => inParkPolygon(point, area));
  return index !== -1 && hanoiSurfaceAt(point) !== "road" ? index : -1;
}
function inPoiRange(p: Point, poi: PoiDef, locations: readonly Point[]) {
  if (poi.code === FISHING_CONFIG.poi || poi.code === FISHING_CONFIG.eastPoi)
    return isOnFishingPlatform(fromHanoiWorld(p), poi.code);
  const doors = poiDoorAreas(poi.code);
  if (doors) {
    return doors.some((door) => inPoiDoorArea(p, door)) ||
      (poi.code === "tiem_tien_loi" && inConvenienceStore(fromHanoiWorld(p)));
  }
  return locations.some(
    (at) =>
      Math.abs(p.x - at.x) <= poi.radius && Math.abs(p.y - at.y) <= poi.radius,
  );
}
export function isAtExactPoi(p: Point, code: string): boolean {
  const poi = POIS.find((v) => v.code === code);
  return (
    !!poi &&
    isWalkable(p) &&
    Math.abs(p.x - poi.at.x) <= poi.radius &&
    Math.abs(p.y - poi.at.y) <= poi.radius
  );
}
export function isCityPoiInteractive(poi: PoiDef): boolean {
  return poi.code !== "cong_xom_vuon" && Boolean(poi.services?.length || jobAt(poi.code));
}

/** Điểm phố gần nhất mà người chơi đang đứng trong vùng tương tác (khớp phím E ngoài phố). */
export function nearestCityPoi(p: Point): PoiDef | null {
  if (!isWalkable(p)) return null;
  let best: PoiDef | null = null;
  let bestDistance = Infinity;
  for (const poi of POIS) {
    if (!isCityPoiInteractive(poi)) continue;
    const spots = poiLocations(poi);
    if (!inPoiRange(p, poi, spots)) continue;
    const distance = Math.min(...spots.map((at) => Math.hypot(at.x - p.x, at.y - p.y)));
    if (distance < bestDistance) {
      bestDistance = distance;
      best = poi;
    }
  }
  return best;
}

/** Phím E ưu tiên dịch vụ tại chỗ, kể cả khi cửa nằm trong công viên. */
export function cityPoiShortcut(nearest: PoiDef | null, inPark: boolean) {
  if (inPark && (!nearest || nearest.code === PARK_POI_CODE)) {
    return { code: PARK_POI_CODE, minigame: true as const };
  }
  return nearest ? { code: nearest.code } : null;
}
export function isOnRoad(p: Point): boolean {
  const q = fromHanoiWorld(p);
  return HANOI_MAP.roads.some((r) =>
    r.line.some((b, i) => {
      const a = r.line[i - 1];
      if (!a) return false;
      const dx = b.x - a.x,
        dy = b.y - a.y,
        length = dx * dx + dy * dy;
      const t = Math.max(
        0,
        Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / (length || 1)),
      );
      return Math.hypot(q.x - a.x - t * dx, q.y - a.y - t * dy) < 4;
    }),
  );
}
export { HANOI_WALK_BOUNDS };
