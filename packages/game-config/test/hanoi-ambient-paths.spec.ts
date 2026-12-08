import { expect, it } from "vitest";
import { planHanoiAmbientPaths } from "../src/hanoi-ambient-paths";
import { planHanoiMapStreets } from "../src/hanoi-layout";
import { HANOI_MAP, type HanoiMap } from "../src/hanoi-map";
import { buildRoadGraph } from "../src/hanoi-road-graph";
import { HANOI_DIVIDED_ROADS } from "../src/hanoi-roads";
import { indexHanoiSurfaceLines } from "../src/hanoi-street-layout";

it("giữ xe bên phải và theo chiều của nhánh một chiều", () => {
  const west = { x: 0, y: 0 },
    east = { x: 60, y: 0 };
  const map: HanoiMap = {
    bounds: { west: -10, east: 70, north: -10, south: 70 },
    roads: [
      {
        id: HANOI_DIVIDED_ROADS[0].forward[0],
        kind: "secondary",
        line: [west, east],
      },
      {
        id: 1,
        kind: "secondary",
        line: [east, { x: 60, y: 60 }, { x: 0, y: 60 }, west],
      },
    ],
    buildings: [],
    greenery: [],
    water: [],
  };
  const { vehicles } = planHanoiAmbientPaths(map);
  const branches = vehicles.filter(
    ({ a, b }) => a.y === b.y && Math.abs(a.y) < 5,
  );
  expect(branches).toHaveLength(1);
  expect(branches[0]!.a.x).toBeLessThan(branches[0]!.b.x);
  expect(branches[0]!.a.y).toBeGreaterThan(0);
  expect(branches[0]!.links.length).toBeGreaterThan(0);
});

it("giữ toàn bộ làn và đoạn nối trên đúng mặt phố của bản đồ thật", () => {
  const { vehicles, walkers } = planHanoiAmbientPaths(HANOI_MAP);
  const streets = planHanoiMapStreets(HANOI_MAP);
  const graph = buildRoadGraph(HANOI_MAP.roads);
  expect(vehicles.filter(({ links }) => links.length).length).toBeGreaterThan(
    100,
  );
  expect(walkers.length).toBeGreaterThan(100);
  for (const { from, end } of vehicles) {
    expect(
      graph.adj[from]!.some(
        (edge) => edge.to === end && !edge.against && !edge.pedestrian,
      ),
    ).toBe(true);
  }
  for (const [paths, rings] of [
    [vehicles, streets.roads],
    [walkers, streets.sidewalks],
  ] as const) {
    const spans = indexHanoiSurfaceLines(rings);
    for (const path of paths) {
      for (const segment of [
        path,
        ...path.links.flatMap(({ turn }) => (turn ? [turn] : [])),
      ]) {
        const [span] = spans(segment.a, segment.b);
        expect(span?.[0]).toBeCloseTo(0, 6);
        expect(span?.[1]).toBeCloseTo(1, 6);
      }
    }
  }
}, 15_000);
