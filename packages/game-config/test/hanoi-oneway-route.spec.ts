import { describe, expect, it } from "vitest";
import { HANOI_MAP } from "../src/hanoi-map";
import { buildRoadGraph } from "../src/hanoi-road-graph";
import { HanoiRoadClosuresSchema, roadClosureClearance } from "../src/hanoi-road-closures";
import {
  HANOI_DIVIDED_ROADS,
  HANOI_LAKESIDE_STREETS,
  hanoiOneway,
  isHanoiAlley,
  isPedestrianPath,
} from "../src/hanoi-roads";
import { hanoiAlleyClearance } from "../src/hanoi-street-layout";
import { findCityRoute, HANOI_WALK, toHanoiWorld } from "../src/hanoi-world";

const west = { x: 0, y: 0 };
const east = { x: 100, y: 0 };
const halfway = { x: 50, y: 0 };
const south = { x: 50, y: 30 };
const retained = {
  id: 1,
  kind: "secondary",
  name: "Phố Đinh Tiên Hoàng",
  oneway: 1,
  line: [west, east],
} as const;

it("bỏ cạnh bị đóng và chọn đường vòng", () => {
  const area = { west: 49, east: 51, north: -1, south: 1 };
  expect(HanoiRoadClosuresSchema.safeParse([{ ...area, east: 49 }]).success).toBe(false);
  const clear = roadClosureClearance(HanoiRoadClosuresSchema.parse([area]));
  const road = { ...retained, line: [west, east] };
  const graph = buildRoadGraph([road, { id: 2, kind: "minor", line: [west, south, east] }]);
  expect(graph.route(west, east, undefined, true)).toEqual([west, east]);
  expect(graph.route(west, east, undefined, true, 10, clear)).toContain(south);
  expect(buildRoadGraph([road]).route(west, east, undefined, true, 10, clear)).toEqual([]);
});

describe("Chỉ đường theo chiều phố một chiều", () => {
  it("chỉ giữ đường một chiều trên hai nhánh của dải phân cách", () => {
    const divided = HANOI_DIVIDED_ROADS.flatMap(({ forward, reverse }) => [
      ...forward,
      ...reverse,
    ]);
    expect(
      HANOI_MAP.roads
        .filter(hanoiOneway)
        .map(({ id }) => id)
        .sort(),
    ).toEqual(divided.sort());
    const single = HANOI_MAP.roads.filter(
      (road) =>
        HANOI_LAKESIDE_STREETS.has(road.name ?? "") &&
        !isPedestrianPath(road.kind) &&
        !hanoiOneway(road),
    );
    expect(single.some(({ oneway }) => oneway)).toBe(true);
    for (const road of single) {
      const graph = buildRoadGraph([road]);
      const a = road.line[0]!,
        b = road.line.at(-1)!;
      for (const [from, to] of [
        [a, b],
        [b, a],
      ] as const) {
        const end = graph.route(from, to, undefined, true).at(-1);
        expect(end?.x).toBeCloseTo(to.x);
        expect(end?.y).toBeCloseTo(to.y);
      }
    }
  });

  it("chặn chỉ đường ngược chiều cả khi bắt đầu hoặc kết thúc giữa một cạnh", () => {
    const road = {
      ...retained,
      id: HANOI_DIVIDED_ROADS[0].forward[0],
      line: [...retained.line],
    };
    const graph = buildRoadGraph([road]);
    expect(graph.route(west, halfway, undefined, true)).toEqual([
      west,
      halfway,
    ]);
    expect(graph.route(east, halfway, undefined, true)).toEqual([]);
    expect(graph.route(halfway, west, undefined, true)).toEqual([]);
    expect(graph.route(east, halfway)).toEqual([east, halfway]);

    const loop = buildRoadGraph([
      road,
      { id: 2, kind: "minor", line: [east, south, west] },
    ]);
    expect(loop.route(east, halfway, undefined, true)).toContain(south);
    const reversed = buildRoadGraph([
      { ...road, id: HANOI_DIVIDED_ROADS[0].reverse[0] },
    ]);
    expect(reversed.route(west, halfway, undefined, true)).toEqual([]);
    expect(reversed.route(halfway, west, undefined, true)).toEqual([
      halfway,
      west,
    ]);
  });

  it.each(HANOI_DIVIDED_ROADS)(
    "routes both carriageways on the right of the median ($forward)",
    ({ forward, reverse }) => {
      const road = (id: number) =>
        HANOI_MAP.roads.find((item) => item.id === id)!;
      const [outbound, inbound] = [road(forward[0]), road(reverse[0])];
      const [a, b] = [outbound.line[0]!, outbound.line.at(-1)!];
      const [c, d] = [inbound.line[0]!, inbound.line.at(-1)!];
      expect(
        (b.x - a.x) * (d.x - c.x) + (b.y - a.y) * (d.y - c.y),
      ).toBeGreaterThan(0);
      const offsetX = c.x + d.x - a.x - b.x;
      const offsetY = c.y + d.y - a.y - b.y;
      expect((b.x - a.x) * offsetY - (b.y - a.y) * offsetX).toBeLessThan(0);

      for (const [ids, way] of [
        [forward, 1],
        [reverse, -1],
      ] as const) {
        for (const id of ids) {
          const carriageway = road(id);
          const graph = buildRoadGraph([carriageway]);
          const [start, end] = [carriageway.line[0]!, carriageway.line.at(-1)!];
          const [from, to] = way === 1 ? [start, end] : [end, start];
          const legal = graph.route(from, to, undefined, true);
          expect(legal[0]).toEqual(from);
          expect(legal.at(-1)).toEqual(to);
          expect(graph.route(to, from, undefined, true)).toEqual([]);
        }
      }
    },
  );

  it("cho phép chỉ đường hai chiều trên phố đã bỏ hạn chế", () => {
    const graph = buildRoadGraph([
      { ...retained, name: "Phố Ngô Quyền", line: [...retained.line] },
    ]);
    expect(graph.route(east, west, undefined, true)).toEqual([east, west]);
    expect(graph.adj.flat().some(({ against }) => against)).toBe(false);
  });

  it("chỉ đường đi bộ nhưng không chỉ đường lái xe vào giữa ngõ thật hoặc ngõ sinh thêm", () => {
    const clear = hanoiAlleyClearance(HANOI_MAP.roads);
    for (const generated of [false, true]) {
      const segment = HANOI_MAP.roads
        .filter(
          (road) => isHanoiAlley(road.kind) && !!road.generated === generated,
        )
        .flatMap((road) =>
          road.line.slice(1).map((b, i) => [road.line[i]!, b] as const),
        )
        .map(([a, b]) =>
          [0.4, 0.6].map((t) => ({
            x: a.x + (b.x - a.x) * t,
            y: a.y + (b.y - a.y) * t,
          })),
        )
        .find(
          ([a, b]) =>
            !clear(a!, a!) && !clear(b!, b!) && HANOI_WALK.clear(a!, b!),
        );
      expect(segment).toBeDefined();
      const [a, b] = segment!.map(toHanoiWorld);
      expect(findCityRoute(a!, b!)).toEqual([a, b]);
      expect(findCityRoute(a!, b!, true)).toEqual([]);
    }
  });
});
