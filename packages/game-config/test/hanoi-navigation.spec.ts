import { expect, it } from "vitest";
import {
  FISHING_CONFIG,
  LAKE_BOARDWALK_APPROACH,
  POIS,
  SERVICE_BUILDINGS,
  distance,
  findCityNavigationRoute,
  fromHanoiWorld,
  hasReachedCityNavigationTarget,
  hanoiSurfaceAt,
  isNearPoi,
  isPathWalkable,
  isWalkable,
  routeLength,
  serviceBuildingFrame,
  toHanoiWorld,
  type Point,
} from "../src";
import { buildRoadGraph } from "../src/hanoi-road-graph";

const plaza = POIS.find(({ code }) => code === "quang_truong")!;
const market = POIS.find(({ code }) => code === "cho_troi")!;
const salon = POIS.find(({ code }) => code === "tiem_goi_dau")!;
const hangTrong = toHanoiWorld({ x: -44.35, y: -94.78 });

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

it.each([market.at, salon.at, hangTrong])(
  "bám phố quanh Hồ Gươm hai chiều tới %j",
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
      expect(
        samples(route).every(
          (p) =>
            distance(p, from) < 12 ||
            distance(p, to) < 12 ||
            hanoiSurfaceAt(fromHanoiWorld(p)) !== "ground",
        ),
      ).toBe(true);
    }
  },
);

it("terminates the walking route at the salon's interaction area", () => {
  const end = findCityNavigationRoute(plaza.at, salon.at, false, salon.code).at(
    -1,
  )!;
  expect(isNearPoi(end, salon.code)).toBe(true);
  expect(hasReachedCityNavigationTarget(end, salon)).toBe(true);
  const curb = findCityNavigationRoute(plaza.at, salon.at, true, salon.code).at(
    -1,
  )!;
  expect(distance(curb, salon.at)).toBeLessThan(salon.radius);
  expect(hasReachedCityNavigationTarget(curb, salon)).toBe(false);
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
