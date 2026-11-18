import { describe, expect, it } from "vitest";
import { HANOI_MAP } from "../src/hanoi-map";
import {
  indexHanoiStreets,
  planHanoiStreets,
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
    for (const ring of [...actual.sidewalks, ...actual.curbs]) {
      const center = ring.reduce(
        (p, q) => ({ x: p.x + q.x / ring.length, y: p.y + q.y / ring.length }),
        { x: 0, y: 0 },
      );
      expect(classify(center), JSON.stringify(center)).not.toBe("road");
    }
  });
});
