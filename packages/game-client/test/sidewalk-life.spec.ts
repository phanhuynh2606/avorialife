import {
  HANOI_MAP,
  HANOI_SURFACE,
  HANOI_WALK,
  hanoiSurfaceAt,
  isPedestrianPath,
  roadWidth,
} from "@avoria/game-config";
import { describe, expect, it } from "vitest";
import { frontFrame, houseStyle } from "../src/hanoi/hanoi-houses";
import { planSidewalkLife } from "../src/hanoi/sidewalk-life";
import { planStreetLife } from "../src/hanoi/street-life";

describe("planSidewalkLife", () => {
  const placements = planSidewalkLife();

  it("plans every prop and puts more parked motorbikes in the Old Quarter", () => {
    expect(new Set(placements.map(({ kind }) => kind))).toEqual(
      new Set(["motorbike", "tea", "vendor", "cart", "bin", "cabinet"]),
    );
    const motorbikes = placements.filter(({ kind }) => kind === "motorbike");
    const oldQuarter = motorbikes.filter(
      ({ district }) => district === "old_quarter",
    );
    expect(
      oldQuarter.some((a) =>
        oldQuarter.some((b) => {
          if (a === b || a.yaw !== b.yaw) return false;
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          return (
            Math.abs(dx * Math.sin(a.yaw) + dz * Math.cos(a.yaw)) < 0.01 &&
            Math.hypot(dx, dz) < 2.5
          );
        }),
      ),
    ).toBe(true);
    expect(
      motorbikes.filter(({ district }) => district === "old_quarter").length,
    ).toBeGreaterThan(
      motorbikes.filter(({ district }) => district === "french_east").length,
    );
    expect(planSidewalkLife()).toEqual(placements);
  });

  it("places cabinets beside existing poles and keeps central tube-house entrances clear", () => {
    const { poles } = planStreetLife(HANOI_SURFACE.sidewalk);
    const cabinets = placements.filter(({ kind }) => kind === "cabinet");
    for (const cabinet of cabinets) {
      expect(
        poles.some((p) => Math.hypot(p.x - cabinet.x, p.z - cabinet.z) < 0.8),
      ).toBe(true);
    }

    const houses = HANOI_MAP.buildings.filter(
      (h) =>
        h.front !== undefined &&
        !h.hidden3d &&
        !h.back &&
        !h.glb &&
        houseStyle(h).kind === "tube",
    );
    expect(houses.length).toBeGreaterThan(0);
    for (const house of houses) {
      const { a, b, nx, ny } = frontFrame(house);
      const x = (a.x + b.x) / 2;
      const z = (a.y + b.y) / 2;
      for (const p of placements) {
        if (Math.hypot(p.x - x, p.z - z) > 5) continue;
        const c = Math.cos(p.yaw);
        const s = Math.sin(p.yaw);
        for (let d = 0; d <= 3.7; d += 0.2) {
          const dx = x + nx * d - p.x;
          const dz = z + ny * d - p.z;
          expect(
            Math.abs(dx * c - dz * s) >= p.length / 2 ||
              Math.abs(dx * s + dz * c) >= p.depth / 2,
          ).toBe(true);
        }
      }
    }
  });

  it("keeps the whole prop off the carriageway and a 1.2 m walkable strip beside it", () => {
    const roads = HANOI_MAP.roads.filter(({ kind }) => !isPedestrianPath(kind));
    const nodes = new Map<string, { x: number; y: number; degree: number }>();
    for (const { line } of roads) {
      line.forEach((p, index) => {
        const key = `${Math.round(p.x)}:${Math.round(p.y)}`;
        nodes.set(key, {
          ...p,
          degree:
            (nodes.get(key)?.degree ?? 0) +
            (index > 0 && index < line.length - 1 ? 2 : 1),
        });
      });
    }
    const junctions = [...nodes.values()].filter(({ degree }) => degree >= 3);
    for (const p of placements) {
      const c = Math.cos(p.yaw);
      const s = Math.sin(p.yaw);
      for (let i = 0; i <= 8; i++) {
        const along = (i / 8 - 0.5) * p.length;
        for (const across of [-p.depth / 2, 0, p.depth / 2]) {
          const x = p.x + along * c + across * s;
          const y = p.z - along * s + across * c;
          expect(hanoiSurfaceAt({ x, y })).toBe("sidewalk");
          expect(HANOI_WALK.walkable({ x, y })).toBe(true);
          expect(
            junctions.every((j) => Math.hypot(x - j.x, y - j.y) >= 8),
          ).toBe(true);
          expect(
            roads.every(({ line, kind }) => {
              const clear = roadWidth(kind) / 2 + 0.4;
              return line.slice(1).every((b, k) => {
                const a = line[k]!;
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const squared = dx * dx + dy * dy;
                const t = squared
                  ? Math.min(
                      1,
                      Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / squared),
                    )
                  : 0;
                return (
                  Math.hypot(x - a.x - t * dx, y - a.y - t * dy) >= clear - 1e-6
                );
              });
            }),
          ).toBe(true);
        }
        for (const clearance of [0.01, 0.3, 0.6, 0.9, 1.2]) {
          const across = p.walkSide * (p.depth / 2 + clearance);
          const x = p.x + along * c + across * s;
          const y = p.z - along * s + across * c;
          expect(hanoiSurfaceAt({ x, y })).toBe("sidewalk");
          if (clearance >= 0.3 && clearance <= 0.9) {
            expect(HANOI_WALK.walkable({ x, y })).toBe(true);
          }
          expect(
            placements.every((other) => {
              const dx = x - other.x;
              const dz = y - other.z;
              const cos = Math.cos(other.yaw);
              const sin = Math.sin(other.yaw);
              return (
                Math.abs(dx * cos - dz * sin) >= other.length / 2 ||
                Math.abs(dx * sin + dz * cos) >= other.depth / 2
              );
            }),
          ).toBe(true);
        }
      }
    }
  });
});
