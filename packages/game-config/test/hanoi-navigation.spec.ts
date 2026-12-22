import { expect, it } from "vitest";
import {
  EVENT_DEFINITIONS,
  FISHING_CONFIG,
  HANOI_DISCOVERIES,
  HANOI_FLOWER_BEDS,
  HANOI_MAP,
  HANOI_WALK,
  LAKE_BOARDWALK_APPROACH,
  POIS,
  SERVICE_BUILDINGS,
  SPAWN_POINT,
  distance,
  findCityNavigationRoute,
  findCityRoute,
  fromHanoiWorld,
  hasReachedCityNavigationTarget,
  hanoiSurfaceAt,
  isNearPoi,
  isPathWalkable,
  isWalkable,
  poiDoorAreas,
  routeLength,
  serviceBuildingFrame,
  toHanoiWorld,
  type Point,
} from "../src";
import { buildRoadGraph } from "../src/hanoi-road-graph";
import { roadClosureClearance } from "../src/hanoi-road-closures";

const plaza = POIS.find(({ code }) => code === "quang_truong")!;
const market = POIS.find(({ code }) => code === "cho_troi")!;
const salon = POIS.find(({ code }) => code === "tiem_goi_dau")!;
const hangTrong = toHanoiWorld({ x: -44.35, y: -94.78 });

it("chặn bồn hoa nhưng giữ đường từ Hàng Gai tới từng bồn và điểm khám phá", () => {
  const start = { x: 35, y: -438 };
  for (const bed of HANOI_FLOWER_BEDS) {
    expect(HANOI_WALK.walkable(bed)).toBe(false);
    for (const dx of [-bed.halfWidth, bed.halfWidth])
      for (const dy of [-bed.halfDepth, bed.halfDepth])
        expect(hanoiSurfaceAt({ x: bed.x + dx, y: bed.y + dy })).toBe("ground");
    const end = { x: bed.x, y: bed.y + bed.halfDepth + 1 };
    expect(HANOI_WALK.route(start, end).at(-1)).toEqual(end);
  }
  for (const code of ["discovery_hanoi_square", "discovery_hanoi_cam_tu"]) {
    const stop = HANOI_DISCOVERIES.find(p => p.code === code)!;
    const end = fromHanoiWorld(stop.at);
    expect(HANOI_WALK.route(start, end).at(-1)).toEqual(end);
  }
});

it("loang từ lòng Đinh Tiên Hoàng tới mười mặt tiền và xuyên ngõ vào sân sau", () => {
  const queue = [{ x: 297, y: -172 }];
  const seen = new Set(["297,-172"]);
  for (const p of queue) {
    for (const [x, y] of [[p.x + 1, p.y], [p.x - 1, p.y], [p.x, p.y + 1], [p.x, p.y - 1]] as const) {
      if (x < 296 || x > 341 || y < -206 || y > -138 || seen.has(`${x},${y}`)) continue;
      if (!HANOI_WALK.clear(p, { x, y })) continue;
      seen.add(`${x},${y}`);
      queue.push({ x, y });
    }
  }
  expect(seen.has("340,-172")).toBe(true);
  const houses = HANOI_MAP.buildings.filter(({ id }) => id <= -25200 && id >= -25209);
  expect(houses).toHaveLength(10);
  for (const { outline } of houses) {
    for (const corner of outline) expect(hanoiSurfaceAt(corner)).toBe("ground");
    const x = Math.round((outline[0]!.x + outline[1]!.x) / 2);
    const y = Math.round((outline[0]!.y + outline[1]!.y) / 2);
    expect(seen.has(`${x - 1},${y}`)).toBe(true);
    expect(HANOI_WALK.walkable({ x: x + 5, y })).toBe(false);
  }
});

function samples(route: Point[]) {
  return route.slice(1).flatMap((b, i) => {
    const a = route[i]!;
    const count = Math.max(1, Math.ceil(distance(a, b) * 2));
    return Array.from({ length: count + 1 }, (_, j) => {
      const t = j / count;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    });
  });
}

it("bo góc cạnh điểm đón và dẫn xe hai chiều theo cung phía bắc", () => {
  const north = toHanoiWorld({ x: 51, y: -425 });
  const east = toHanoiWorld({ x: 73, y: -403 });
  const pickup = poiDoorAreas(plaza.code)![0]!;
  expect(hanoiSurfaceAt({ x: 67, y: -409 })).toBe("road");
  const discovery = HANOI_DISCOVERIES.find(stop => stop.code === "discovery_hanoi_square")!;
  expect(hanoiSurfaceAt(fromHanoiWorld(discovery.at))).not.toBe("road");
  expect(isWalkable(discovery.at)).toBe(true);
  const visit = EVENT_DEFINITIONS.khai_truong.quests.find(quest => quest.code === "visit_square");
  expect(visit?.detail).toBe(plaza.code);
  expect(isNearPoi(pickup.at, plaza.code)).toBe(true);
  expect(isNearPoi(plaza.at, plaza.code)).toBe(true);
  for (const route of [
    findCityNavigationRoute(north, pickup.at, true, plaza.code),
    findCityNavigationRoute(east, north, true),
  ]) {
    expect(route.length).toBeGreaterThan(3);
    expect(routeLength(route)).toBeLessThan(40);
    expect(samples(route).every(p => hanoiSurfaceAt(fromHanoiWorld(p)) === "road")).toBe(true);
  }
});

it("follows the lakeside street when a straight chord leaves the paved surface", () => {
  const from = toHanoiWorld({ x: 39.82, y: -100.91 });
  const to = toHanoiWorld({ x: 16.97, y: 39.55 });
  expect(isPathWalkable(from, to)).toBe(true);
  const route = findCityNavigationRoute(from, to);
  expect(route.length).toBeGreaterThan(2);
  expect(
    samples(route).every((p) => hanoiSurfaceAt(fromHanoiWorld(p)) !== "ground"),
  ).toBe(true);
});

it.each([false, true])("đi vòng vùng đóng và giữ đích (lái xe: %s)", (driving) => {
  const from = toHanoiWorld({ x: 39.82, y: -100.91 });
  const to = toHanoiWorld({ x: 16.97, y: 39.55 });
  const original = findCityNavigationRoute(from, to, driving).map(fromHanoiWorld);
  const mid = original[Math.floor(original.length / 2)]!;
  const closures = [{ west: mid.x - 3, east: mid.x + 3, north: mid.y - 3, south: mid.y + 3 }];
  const clear = roadClosureClearance(closures);
  expect(original.every((p, i) => i === 0 || clear(original[i - 1]!, p))).toBe(false);
  const detour = findCityNavigationRoute(from, to, driving, undefined, closures);
  expect(detour[0]).toEqual(from);
  expect(detour.at(-1)).toEqual(to);
  const local = detour.map(fromHanoiWorld);
  expect(local.every((p, i) => i === 0 || clear(local[i - 1]!, p))).toBe(true);
  expect(findCityNavigationRoute(from, toHanoiWorld(mid), driving, undefined, closures)).toEqual([]);
});

it.each([market.at, salon.at, hangTrong])(
  "tìm tuyến đi bộ ngắn và hợp lệ hai chiều quanh Hồ Gươm tới %j",
  (target) => {
    for (const [from, to] of [
      [plaza.at, target],
      [target, plaza.at],
    ] as const) {
      const route = findCityNavigationRoute(from, to);
      expect(route[0]).toEqual(from);
      expect(route.at(-1)).toEqual(to);
      expect(routeLength(route)).toBeLessThan(distance(from, to) * 1.8);
      expect(
        route.every((p, i) => i === 0 || isPathWalkable(route[i - 1]!, p)),
      ).toBe(true);
      const grid = HANOI_WALK.route(fromHanoiWorld(from), fromHanoiWorld(to));
      expect(grid.length).toBeGreaterThan(1);
      expect(routeLength(route)).toBeLessThanOrEqual(routeLength(grid) * 1.2);
    }
  },
);

it("terminates the walking route at the salon's interaction area", () => {
  const end = findCityNavigationRoute(plaza.at, salon.at, false, salon.code).at(
    -1,
  )!;
  expect(isNearPoi(end, salon.code)).toBe(true);
  expect(hasReachedCityNavigationTarget(end, salon)).toBe(true);
  const road = findCityNavigationRoute(plaza.at, salon.at, true, salon.code);
  const curb = road.at(-1)!;
  expect(distance(curb, salon.at)).toBeLessThan(salon.radius);
  expect(hasReachedCityNavigationTarget(curb, salon)).toBe(false);
  expect(hasReachedCityNavigationTarget(curb, salon, true, road)).toBe(true);
  const previous = road.at(-2)!;
  const step = Math.min(0.5, 1 / distance(previous, curb));
  const near = {
    x: curb.x + (previous.x - curb.x) * step,
    y: curb.y + (previous.y - curb.y) * step,
  };
  expect(hasReachedCityNavigationTarget(near, salon, true, road)).toBe(true);
  expect(hasReachedCityNavigationTarget(plaza.at, salon, true, road)).toBe(
    false,
  );
});

it.each([
  { start: { x: 17.52, y: 57.39 }, drivingMeters: 683.9015 },
  { start: { x: -148.02, y: 327.73 }, drivingMeters: 39.2523 },
])(
  "avoids walking detours to the bicycle shop from $start",
  ({ start, drivingMeters }) => {
    const shop = POIS.find(({ code }) => code === "tiem_xe_dap")!;
    const door = poiDoorAreas(shop.code)![0]!.at;
    const from = toHanoiWorld(start);
    const grid = HANOI_WALK.route(start, fromHanoiWorld(door));
    expect(grid.length).toBeGreaterThan(1);

    const walking = findCityNavigationRoute(from, shop.at, false, shop.code);
    expect(walking[0]).toEqual(from);
    expect(walking.at(-1)).toEqual(door);
    expect(hasReachedCityNavigationTarget(door, shop)).toBe(true);
    expect(
      walking.every((p, i) => i === 0 || isPathWalkable(walking[i - 1]!, p)),
    ).toBe(true);
    expect(routeLength(walking)).toBeLessThanOrEqual(routeLength(grid) * 1.2);

    const driving = findCityNavigationRoute(from, shop.at, true, shop.code);
    expect(routeLength(driving)).toBeCloseTo(drivingMeters);
  },
);

it.each([SPAWN_POINT, plaza.at])("connects every POI from %j", (from) => {
  for (const poi of POIS) {
    for (const driving of [false, true]) {
      const route = findCityNavigationRoute(from, poi.at, driving, poi.code);
      const context = `${poi.code}, driving=${driving}`;
      expect(route.length, context).toBeGreaterThan(0);
      expect(
        route.every((p, i) =>
          i ? isPathWalkable(route[i - 1]!, p) : isWalkable(p),
        ),
        context,
      ).toBe(true);
      if (!driving && poiDoorAreas(poi.code))
        expect(isNearPoi(route.at(-1)!, poi.code), context).toBe(true);
      // POI không có vùng cửa như quảng trường, cây xăng và bến câu dùng vị trí trên bản đồ.
      if (!driving && !poiDoorAreas(poi.code))
        expect(route.at(-1), context).toEqual(poi.at);
    }
  }
});

it("uses a shorter walking route and keeps the vehicle fallback when the street graph cannot connect", () => {
  const start = { x: -180, y: -445 };
  const from = toHanoiWorld(start);
  const walking = findCityNavigationRoute(from, salon.at);
  expect(walking).toEqual(
    HANOI_WALK.route(start, fromHanoiWorld(salon.at)).map(toHanoiWorld),
  );
  expect(walking.length).toBeGreaterThan(1);
  const driving = findCityNavigationRoute(from, salon.at, true);
  expect(driving).toEqual(findCityRoute(from, salon.at, true));
  expect(driving.length).toBeGreaterThan(1);
  for (const route of [walking, driving]) {
    expect(
      route.every((p, i) => i === 0 || isPathWalkable(route[i - 1]!, p)),
    ).toBe(true);
  }
});

it.each([market.at, salon.at, hangTrong])(
  "giữ toàn bộ tuyến xe trên lòng đường tới %j",
  (target) => {
    for (const [from, to] of [
      [plaza.at, target],
      [target, plaza.at],
    ] as const) {
      const route = findCityNavigationRoute(from, to, true);
      expect(route.length).toBeGreaterThan(2);
      expect(routeLength(route)).toBeLessThan(distance(from, to) * 1.8);
      expect(
        route.every((p, i) => i === 0 || isPathWalkable(route[i - 1]!, p)),
      ).toBe(true);
      expect(
        samples(route).every(
          (p) => hanoiSurfaceAt(fromHanoiWorld(p)) === "road",
        ),
      ).toBe(true);
      expect(distance(route[0]!, from)).toBeLessThan(12);
      expect(distance(route.at(-1)!, to)).toBeLessThan(12);
    }
  },
);

it("keeps the salon door walkable and its solid volume blocked", () => {
  const building = SERVICE_BUILDINGS.find(({ code }) => code === salon.code)!;
  const { at } = serviceBuildingFrame(building);
  expect(isWalkable(salon.at)).toBe(true);
  expect(isWalkable(toHanoiWorld(at(0, building.d / 2)))).toBe(false);
});

it("routes pedestrians along the boardwalk and stops vehicles on the street", () => {
  const pier = POIS.find(({ code }) => code === FISHING_CONFIG.eastPoi)!;
  const walking = findCityNavigationRoute(plaza.at, pier.at, false, pier.code);
  expect(walking).toContainEqual(toHanoiWorld(LAKE_BOARDWALK_APPROACH));
  expect(walking.at(-1)).toEqual(pier.at);
  expect(
    walking.every((p, i) => i === 0 || isPathWalkable(walking[i - 1]!, p)),
  ).toBe(true);
  const driving = findCityNavigationRoute(plaza.at, pier.at, true, pier.code);
  expect(driving.length).toBeGreaterThan(2);
  expect(
    samples(driving).every((p) => hanoiSurfaceAt(fromHanoiWorld(p)) === "road"),
  ).toBe(true);
});

it("skips a dead-end alley on the way through a junction", () => {
  const from = { x: 0, y: 0 },
    junction = { x: 30, y: 0 },
    to = { x: 60, y: 0 };
  const graph = buildRoadGraph([
    { id: 1, kind: "secondary", line: [from, junction, to] },
    { id: 2, kind: "ngo", line: [junction, { x: 30, y: 20 }] },
  ]);
  const route = graph.route(from, to, undefined, false, 60);
  expect(route).toContainEqual(junction);
  expect(route.every(({ y }) => y === 0)).toBe(true);
});
