import {
  HANOI_MAP,
  HANOI_SURFACE,
  HANOI_WALK,
  hanoiSurfaceAt,
  indexHanoiStreets,
  isPedestrianPath,
  planStreetLife,
  roadWidth,
} from "@avoria/game-config";
import { describe, expect, it } from "vitest";
import { frontFrame, houseStyle } from "../src/hanoi/hanoi-houses";
import { planDistrictSigns } from "../src/hanoi/district-signs";
import { planSidewalkLife } from "../src/hanoi/sidewalk-life";
import { CITY_PROPS } from "../src/hanoi/city-prop-placements";

it("reuses street placements for the same map and sidewalk height", () => {
  const map = { ...HANOI_MAP, buildings: [], roads: [] };
  const layout = planStreetLife(0.22, map);
  expect(planStreetLife(0.22, map)).toBe(layout);
  expect(planStreetLife(0.22, { ...map })).not.toBe(layout);
  expect(planStreetLife(0.15, map)).not.toBe(layout);
});

it("blocks the bases of rendered utility poles and lamps", () => {
  const { poles, lamps } = planStreetLife(HANOI_SURFACE.sidewalk);
  for (const placements of [poles, lamps]) {
    expect(placements.length).toBeGreaterThan(0);
    const passableBases = placements.filter(({ x, z }) => HANOI_WALK.walkable({ x, y: z }));
    expect(passableBases).toHaveLength(0);
    expect(placements.some(({ x, z }) => HANOI_WALK.walkable({ x, y: z + 0.9 }))).toBe(true);
  }
});

it("keeps the Hàng Đào fruit stall and canopy off the carriageway", () => {
  const stalls = CITY_PROPS.filter(({ name, position }) => name === "sap_hoa_qua" && position[2] < -480);
  expect(stalls.length).toBeGreaterThan(0);
  for (const { position: [x, , y], size, rotationY = 0 } of stalls) {
    const cos = Math.cos(rotationY);
    const sin = Math.sin(rotationY);
    // The canopy is 0.51 times the model width, including the overhang.
    const corners = ([[-0.5, -0.255], [0.5, -0.255], [0.5, 0.255], [-0.5, 0.255]] as const)
      .map(([u, v]) => ({ x: x + size * (u * cos + v * sin), y: y + size * (-u * sin + v * cos) }));
    for (const [i, corner] of corners.entries()) {
      expect(hanoiSurfaceAt(corner)).toBe("sidewalk");
      expect(HANOI_WALK.clear(corner, corners[(i + 1) % corners.length]!)).toBe(true);
    }
  }
});

describe("planSidewalkLife", () => {
  const placements = planSidewalkLife();

  it("plans every prop and puts more parked motorbikes in the Old Quarter", () => {
    expect(new Set(placements.map(({ kind }) => kind))).toEqual(
      new Set(["motorbike", "bicycle", "tea", "vendor", "cart", "bin", "cabinet"]),
    );
    const shopfrontProps = placements.filter(({ kind }) => kind === "tea" || kind === "vendor");
    for (const bike of placements.filter(({ kind }) => kind === "bicycle")) {
      expect(shopfrontProps.some((prop) => prop.yaw === bike.yaw &&
        Math.hypot(prop.x - bike.x, prop.z - bike.z) < 2.2)).toBe(true);
    }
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
        poles.some((p) => Math.hypot(p.x - cabinet.x, p.z - cabinet.z) < 1.05),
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
    const segments = roads.flatMap(({ line, kind }) => line.slice(1).map((b, i) => {
      const a = line[i]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      return { a, dx, dy, squared: dx * dx + dy * dy, clear: roadWidth(kind) / 2 + 0.4 };
    }));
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
            segments.every(({ a, dx, dy, squared, clear }) => {
                const t = squared
                  ? Math.min(
                      1,
                      Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / squared),
                    )
                  : 0;
                return (
                  Math.hypot(x - a.x - t * dx, y - a.y - t * dy) >= clear - 1e-6
                );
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

  it("keeps street-life props and lamps on sidewalks and clear of ngo/ngach mouths", () => {
    // Bản đồ mô phỏng có thêm ngõ -23015 và gỡ 2 lô mở miệng #1049, #1115 như tại /lab/hanoi.
    const plannedMap = {
      ...HANOI_MAP,
      buildings: HANOI_MAP.buildings.filter((b) => b.id !== 1049 && b.id !== 1115),
      roads: [
        ...HANOI_MAP.roads,
        {
          id: -23015,
          kind: "ngo" as const,
          line: [
            { x: 25.57, y: -498.11 },
            { x: -1.23, y: -491.18 },
            { x: 1.28, y: -458.54 },
            { x: 0.9, y: -453.56 },
          ],
        },
      ],
    };
    const surface = indexHanoiStreets(plannedMap.roads);
    const alleySegs = plannedMap.roads.flatMap((r) => {
      if ((r.kind !== "ngo" && r.kind !== "ngach") || r.line.length < 2) return [];
      const half = roadWidth(r.kind) / 2;
      return r.line.slice(1).map((b, i) => ({ a: r.line[i]!, b, half }));
    });
    const distToAlley = (x: number, y: number) =>
      Math.min(
        ...alleySegs.map(({ a, b, half }) => {
          const dx = b.x - a.x,
            dy = b.y - a.y,
            sq = dx * dx + dy * dy || 1;
          const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / sq));
          return Math.hypot(x - a.x - dx * t, y - a.y - dy * t) - half;
        }),
      );

    const street = planStreetLife(HANOI_SURFACE.sidewalk, plannedMap);
    for (const lamp of street.lamps) {
      expect(surface({ x: lamp.x, y: lamp.z })).toBe("sidewalk");
      expect(distToAlley(lamp.x, lamp.z)).toBeGreaterThanOrEqual(0.45 - 1e-6);
    }
    for (const pole of street.poles) {
      expect(surface({ x: pole.x, y: pole.z })).toBe("sidewalk");
      expect(distToAlley(pole.x, pole.z)).toBeGreaterThanOrEqual(0.45 - 1e-6);
    }
    for (const table of street.tables) {
      expect(surface({ x: table.x, y: table.z })).toBe("sidewalk");
      expect(distToAlley(table.x, table.z)).toBeGreaterThanOrEqual(0.45 - 1e-6);
    }
    for (const stool of street.stools) {
      expect(surface({ x: stool.x, y: stool.z })).toBe("sidewalk");
      expect(distToAlley(stool.x, stool.z)).toBeGreaterThanOrEqual(0.3 - 1e-6);
    }
    // Đảm bảo cột đèn Phố Hàng Đào không biến mất mà đã dịch lên vỉa hè cạnh miệng ngõ (25.57, -498.11)
    expect(
      street.lamps.some(
        (l) =>
          Math.hypot(l.x - 25.57, l.z - -498.11) < 8 &&
          surface({ x: l.x, y: l.z }) === "sidewalk" &&
          distToAlley(l.x, l.z) >= 0.45 - 1e-6,
      ),
    ).toBe(true);
    // Không còn biển hiệu lơ lửng của nhà #1049 đã mở miệng ngõ Hàng Gai
    const signs = planDistrictSigns(plannedMap);
    expect(
      signs.every((s) => Math.hypot(s.x - 1.33, s.z - -460.2) > 2.0),
    ).toBe(true);
  });
});
