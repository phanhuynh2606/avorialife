import { describe, expect, it } from "vitest";
import { HANOI_MAP } from "../src/hanoi-map";
import {
  hanoiAlleyClearance,
  indexHanoiStreets,
  planHanoiStreets,
  planRoadMarkings,
} from "../src/hanoi-street-layout";

const roads = [
  {
    id: 1,
    kind: "residential",
    line: [
      { x: -20, y: 0 },
      { x: 20, y: 0 },
    ],
  },
  {
    id: 2,
    kind: "residential",
    line: [
      { x: 0, y: -20 },
      { x: 0, y: 20 },
    ],
  },
  {
    id: 3,
    kind: "footway",
    line: [
      { x: 10, y: -10 },
      { x: 10, y: 10 },
    ],
  },
];
describe("Hanoi street surfaces", () => {
  const plan = planHanoiStreets(roads);
  const surface = indexHanoiStreets(roads);
  it("renders one top face at a duplicate street, curb, junction and crossing", () => {
    const layout = planHanoiStreets([...roads, { ...roads[0]!, id: 4 }]);
    function covers(ring: typeof roads[number]["line"], x: number, y: number) {
      return ring.every((a, i) => {
        const b = ring[(i + 1) % ring.length]!;
        return (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) >= -1e-8;
      });
    }
    for (const [x, y, expected] of [
      [5.17, 0.31, "roads"],
      [5.17, 2.61, "curbs"],
      [5.17, 3.21, "sidewalks"],
      [3.41, 3.57, "sidewalks"],
      [10.13, 2.61, "sidewalks"],
    ] as const) {
      const faces = (["roads", "curbs", "sidewalks"] as const).flatMap((layer) =>
        layout[layer].filter((ring) => covers(ring, x, y)).map(() => layer),
      );
      expect(faces).toEqual([expected]);
    }
  });
  it("keeps raised sidewalks and curb fragments out of both intersecting carriageways", () => {
    for (const ring of [...plan.sidewalks, ...plan.curbs]) {
      const center = ring.reduce(
        (p, q) => ({ x: p.x + q.x / ring.length, y: p.y + q.y / ring.length }),
        { x: 0, y: 0 },
      );
      expect(surface(center)).not.toBe("road");
      expect(
        ring.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)),
      ).toBe(true);
    }
    expect(surface({ x: 0, y: 0 })).toBe("road");
    expect(surface({ x: 5, y: 2.8 })).toBe("sidewalk");
  });
  it("leaves curb openings at pedestrian crossings", () => {
    for (const ring of plan.curbs) {
      const center = ring.reduce(
        (p, q) => ({ x: p.x + q.x / ring.length, y: p.y + q.y / ring.length }),
        { x: 0, y: 0 },
      );
      expect(Math.abs(center.x - 10) < 0.89 && Math.abs(center.y) < 10).toBe(
        false,
      );
    }
    expect(surface({ x: 10, y: 8 })).toBe("footway");
    expect(surface({ x: 15, y: 8 })).toBe("ground");
  });
  it("keeps the real Hanoi sidewalk fragments clear of all carriageways", () => {
    const actual = planHanoiStreets(HANOI_MAP.roads);
    const classify = indexHanoiStreets(HANOI_MAP.roads);
    expect(actual.medianCurbs.length).toBeGreaterThan(0);
    for (const ring of [...actual.sidewalks, ...actual.curbs, ...actual.medianCurbs]) {
      const center = ring.reduce(
        (p, q) => ({ x: p.x + q.x / ring.length, y: p.y + q.y / ring.length }),
        { x: 0, y: 0 },
      );
      expect(classify(center), JSON.stringify(center)).not.toBe("road");
    }
  });

  it("raises inner edges of paired carriageways and leaves openings for pedestrians", () => {
    const paired = [
      { id: 674, kind: "secondary", name: "Phố Lê Thái Tổ", line: [{ x: 0, y: 6 }, { x: 60, y: 6 }] },
      { id: 677, kind: "secondary", name: "Phố Lê Thái Tổ", line: [{ x: 0, y: -6 }, { x: 60, y: -6 }] },
      { id: 1, kind: "footway", line: [{ x: 30, y: -16 }, { x: 30, y: 16 }] },
    ];
    const { medianCurbs, medianCurbPaint, medianHedges } = planHanoiStreets(paired);
    expect(medianCurbs.length).toBeGreaterThan(4);
    expect(medianHedges).toHaveLength(2);
    for (const { outline, red } of medianCurbPaint) {
      const x = outline.reduce((sum, p) => sum + p.x / outline.length, 0);
      const block = Math.floor(x / 0.85);
      expect(red).toBe(block % 2 === 0);
      expect(outline.every((p) => p.x >= block * 0.85 - 1e-7 &&
        p.x <= (block + 1) * 0.85 + 1e-7)).toBe(true);
    }
    for (const ring of [...medianHedges, ...medianCurbPaint.map(({ outline }) => outline)]) {
      expect(ring.every(({ x }) => Math.abs(x - 30) >= 0.9 - 1e-8)).toBe(true);
    }
    const surface = indexHanoiStreets(paired);
    expect(surface({ x: 20, y: 0 })).toBe("sidewalk");
    for (const ring of medianCurbs) {
      expect(ring.every(({ y }) => Math.abs(y) >= 1.7 && Math.abs(y) <= 2)).toBe(true);
      expect(ring.every(({ x }) => x <= 29.1 || x >= 30.9)).toBe(true);
    }
  });

  it("continues striped curb faces around a tapered median nose", () => {
    const pair = [674, 677].map((id, i) => ({
      id, kind: "secondary",
      line: [{ x: 0, y: 0 }, { x: 14, y: i ? -6 : 6 },
        { x: 45, y: i ? -6 : 6 }, { x: 60, y: 0 }],
    }));
    const { medianCurbPaint } = planHanoiStreets(pair);
    const covers = (x: number) => medianCurbPaint.some(({ outline }) => {
      const sides = outline.map((a, i) => {
        const b = outline[(i + 1) % outline.length]!;
        return (b.x - a.x) * -a.y - (b.y - a.y) * (x - a.x);
      });
      return sides.every((d) => d >= -1e-7) || sides.every((d) => d <= 1e-7);
    });
    expect(indexHanoiStreets(pair)({ x: 10, y: 0 })).toBe("road");
    expect(covers(10)).toBe(false);
    expect([10.25, 10.4, 10.55, 10.7].every(covers)).toBe(true);
  });

  it("keeps planted medians off crosswalks on both main divided streets", () => {
    const { medianHedges } = planHanoiStreets(HANOI_MAP.roads);
    const { zebras } = planRoadMarkings(HANOI_MAP.roads);
    const inside = (p: (typeof zebras)[number][number], ring: (typeof zebras)[number]) => {
      const sides = ring.map((a, i) => {
        const b = ring[(i + 1) % ring.length]!;
        return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
      });
      return sides.every((d) => d >= 0) || sides.every((d) => d <= 0);
    };
    expect(medianHedges.some((ring) => ring[0]!.y < -350)).toBe(true);
    expect(medianHedges.some((ring) => ring[0]!.y > 50)).toBe(true);
    const crosswalks = zebras.flat();
    expect(medianHedges.some((hedge) => crosswalks.some((p) => inside(p, hedge)))).toBe(false);
  });

  it("paves both alley widths with two edges, including generated alleys", () => {
    const alleyRoads = [...roads, {
      id: 4, kind: "ngo", generated: true,
      line: [{ x: -10, y: 0 }, { x: -10, y: 20 }],
    }, {
      id: 5, kind: "ngach",
      line: [{ x: -10, y: 20 }, { x: -20, y: 20 }],
    }];
    const layout = planHanoiStreets(alleyRoads);
    const alleySurface = indexHanoiStreets(alleyRoads);
    expect(layout.alleyEdges).toHaveLength(4);
    expect(layout.alleys.length).toBeGreaterThan(2);
    expect(alleySurface({ x: -10, y: 0 })).toBe("road");
    expect(alleySurface({ x: -10, y: 4 })).toBe("footway");
    expect(alleySurface({ x: -15, y: 20.9 })).toBe("footway");
    expect(alleySurface({ x: -15, y: 21.1 })).toBe("ground");
    const clear = hanoiAlleyClearance(alleyRoads);
    expect(clear({ x: -12, y: 0 }, { x: -8, y: 0 })).toBe(true);
    expect(clear({ x: -12, y: 8 }, { x: -8, y: 8 })).toBe(false);
    expect(clear({ x: -15, y: 20 }, { x: -15, y: 20 })).toBe(false);
  });

  it("keeps the alley layer within the geometry budget", () => {
    const { alleys, alleyEdges } = planHanoiStreets(HANOI_MAP.roads);
    const triangles = [...alleys, ...alleyEdges].reduce((n, ring) => n + ring.length - 2, 0);
    expect(triangles).toBeGreaterThan(0);
    expect(triangles).toBeLessThanOrEqual(30_000);
  });
});
