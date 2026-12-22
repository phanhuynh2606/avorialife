import { describe, expect, it } from "vitest";
import {
  HANOI_MAP,
  HANOI_DIVIDED_ROADS,
  ROAD_MARKING,
  planRoadMarkings,
  type HanoiPoint,
} from "../src";

const street = (id: number, from: number, to: number, oneway?: 1 | -1) => ({
  id,
  kind: "secondary",
  name: "Phố Đinh Tiên Hoàng",
  oneway,
  line: [
    { x: from, y: 0 },
    { x: to, y: 0 },
  ],
});
const branch = (id: number, x: number) => ({
  id,
  kind: "minor",
  line: [
    { x, y: 0 },
    { x, y: 55 },
  ],
});

function horizontalArrows(rings: HanoiPoint[][]) {
  return rings
    .filter((ring) => ring.length === 3)
    .flatMap(([left, tip, right]) => {
      const baseX = (left!.x + right!.x) / 2;
      const dx = tip!.x - baseX;
      if (Math.abs(dx) < 1) return [];
      return [
        {
          x: Math.round((tip!.x - 1.8 * Math.sign(dx)) * 10) / 10,
          y: tip!.y,
          direction: Math.sign(dx),
        },
      ];
    })
    .sort((a, b) => a.x - b.x || a.y - b.y);
}

describe("Vạch kẻ đường Hà Nội", () => {
  it("vẽ vạch tim đứt và vạch qua đường trong bản đồ", () => {
    const { yellow, zebras } = planRoadMarkings(HANOI_MAP.roads);
    expect(yellow.length).toBeGreaterThan(300);
    expect(zebras.length).toBeGreaterThan(40);
    for (const [a, b] of yellow)
      expect(Math.hypot(b!.x - a!.x, b!.y - a!.y)).toBeLessThanOrEqual(
        ROAD_MARKING.dash + 0.001,
      );
  });

  it("phủ vạch tim đứt trên cả phố hẹp và phố rộng, giữ pha khi mảnh OSM nối nhau", () => {
    for (const kind of ["minor", "primary", "service"]) {
      const { yellow, dashes } = planRoadMarkings([
        { ...street(1, 0, 7), kind },
        { ...street(2, 7, 18), kind },
      ]);
      expect(yellow.map(([a, b]) => [a!.x, b!.x])).toEqual([
        [0, 2.5],
        [6, 7],
        [7, 8.5],
        [12, 14.5],
      ]);
      expect(horizontalArrows(dashes)).toEqual([]);
    }
  });

  it("không kẻ vạch hoặc mũi tên trên ngõ, ngách hay lối đi bộ", () => {
    const roads = ["ngo", "ngach", "path"].map((kind, id) => ({
      ...street(id, 0, 150, 1),
      kind,
      generated: true,
    }));
    expect(planRoadMarkings(roads)).toEqual({
      dashes: [],
      yellow: [],
      zebras: [],
      majorJunctions: [],
    });
  });

  it("selects major intersections and leaves minor junctions unpainted", () => {
    const roads = [street(1, -50, 0), street(2, 0, 50), branch(3, 0)];
    expect(planRoadMarkings(roads).majorJunctions).toEqual([{ x: 0, y: 0 }]);
    expect(
      planRoadMarkings(roads.map((road) => ({ ...road, kind: "minor" })))
        .majorJunctions,
    ).toEqual([]);
  });

  it.each([1, -1] as const)(
    "repeats arrows in both lanes along a one-way street, direction %s",
    (way) => {
      const { forward, reverse } = HANOI_DIVIDED_ROADS[1];
      const ids = way === 1 ? forward : reverse;
      const main = [
        street(ids[0], -90, 0),
        street(ids[1], 0, 145),
        street(ids[2], 145, 210),
      ];
      const marks = planRoadMarkings([...main, branch(5, 0), branch(6, 145)]);
      const arrows = horizontalArrows(marks.dashes);
      expect(arrows.length).toBeGreaterThan(16);
      expect(arrows.every(({ direction }) => direction === way)).toBe(true);
      expect(arrows.filter(({ y }) => y === -2).map(({ x }) => x)).toEqual(
        arrows.filter(({ y }) => y === 2).map(({ x }) => x),
      );
      expect(
        arrows.every(
          ({ x }) => Math.min(Math.abs(x), Math.abs(x - 145)) > 12.4,
        ),
      ).toBe(true);
      expect(marks.yellow.every((ring) => ring.every((p) => p.y > 0))).toBe(
        true,
      );
      expect(planRoadMarkings(main).yellow).toEqual([]);
    },
  );

  it("repeats opposing arrows on the right-hand lanes of junction approaches and open streets", () => {
    const main = {
      ...street(1, -90, 90, 1),
      line: [
        { x: -90, y: 0 },
        { x: 0, y: 0 },
        { x: 90, y: 0 },
      ],
    };
    const marks = planRoadMarkings([main, branch(2, 0)]);
    const arrows = horizontalArrows(marks.dashes);
    const stations = arrows.filter(({ y }) => y === 2.5).map(({ x }) => x);
    expect(stations.filter((x) => x < -12.4)).toHaveLength(3);
    expect(stations.filter((x) => x > 12.4)).toHaveLength(3);
    expect(arrows).toEqual(
      stations.flatMap((x) => [
        { x, y: -2.5, direction: -1 },
        { x, y: 2.5, direction: 1 },
      ]),
    );
    expect(marks.yellow.some(([a]) => a!.x < -15)).toBe(true);
    expect(marks.yellow.some(([a]) => a!.x > 15)).toBe(true);
    expect(
      marks.yellow
        .filter((ring) => Math.abs(ring[0]!.y) < 0.2)
        .every((ring) => ring.every((p) => Math.abs(p.x) >= 10.6)),
    ).toBe(true);
    const openStreet = horizontalArrows(
      planRoadMarkings([street(3, 0, 100)]).dashes,
    );
    expect(openStreet).toHaveLength(8);
    expect(
      openStreet
        .filter(({ direction }) => direction === 1)
        .every(({ y }) => y === 2.5),
    ).toBe(true);
    expect(
      openStreet
        .filter(({ direction }) => direction === -1)
        .every(({ y }) => y === -2.5),
    ).toBe(true);
  });
});
