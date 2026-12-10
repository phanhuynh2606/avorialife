import { readFileSync } from "node:fs";
import {
  HANOI_MAP,
  HANOI_SURFACE,
  HANOI_VEHICLE_FOOTPRINTS,
  HANOI_WALK,
  HANOI_WELCOME_ARCH,
  HANOI_WELCOME_ARCHES,
  HANOI_WELCOME_ARCH_PIERS,
  createHanoiMapWalk,
  createHanoiWalk,
  hanoiCarriagewayWidth,
  hanoiAccess,
  hanoiSurfaceAt,
  isPedestrianPath,
  planRoadMarkings,
  planStreetLife,
} from "@avoria/game-config";
import { expect, it } from "vitest";
import { hanoiBenchTreeObstacles } from "../src/hanoi/city-detail-plan";
import { cityStreets } from "../src/hanoi/HanoiGeometry";
import { buildMedianShrubs } from "../src/hanoi/hanoi-median-shrubs";
import { planDistrictTrees } from "../src/hanoi/street-trees-plan";

it("lands arch piers on clear sidewalks and leaves the boulevard lanes open", () => {
  const baseWalk = createHanoiWalk(HANOI_MAP.buildings, HANOI_MAP.water);
  const zebras = planRoadMarkings(HANOI_MAP.roads).zebras.flat();
  const roadNodes = new Map<string, { x: number; y: number; arms: number }>();
  for (const { kind, line } of HANOI_MAP.roads) {
    if (isPedestrianPath(kind)) continue;
    for (const [i, p] of line.entries()) {
      const key = `${Math.round(p.x)}:${Math.round(p.y)}`;
      const arms = i > 0 && i < line.length - 1 ? 2 : 1;
      roadNodes.set(key, {
        ...p,
        arms: (roadNodes.get(key)?.arms ?? 0) + arms,
      });
    }
  }
  const junctions = [...roadNodes.values()].filter(({ arms }) => arms >= 3);
  const trees = [
    ...hanoiBenchTreeObstacles(),
    ...planDistrictTrees().map(({ x, z }) => ({ x, y: z, radius: 0.8 })),
  ];
  const car = HANOI_VEHICLE_FOOTPRINTS.suv;
  const clearance =
    HANOI_SURFACE.sidewalk + HANOI_WELCOME_ARCH.beamBottom - HANOI_SURFACE.road;
  expect(clearance).toBeGreaterThanOrEqual(5.2);
  expect(HANOI_WELCOME_ARCHES).toHaveLength(6);
  expect(
    new Set(HANOI_WELCOME_ARCHES.map(({ subtitle }) => subtitle)).size,
  ).toBe(6);

  for (const [i, arch] of HANOI_WELCOME_ARCHES.entries()) {
    const cos = Math.cos(arch.rotY),
      sin = Math.sin(arch.rotY);
    const lateral = (p: { x: number; y: number }) =>
      (p.x - arch.x) * cos - (p.y - arch.y) * sin;
    const along = (p: { x: number; y: number }) =>
      (p.x - arch.x) * sin + (p.y - arch.y) * cos;
    const at = (u: number, v: number) => ({
      x: arch.x + u * cos + v * sin,
      y: arch.y - u * sin + v * cos,
      yaw: arch.rotY,
    });

    for (const { outline } of HANOI_WELCOME_ARCH_PIERS[i]!) {
      for (const p of outline) {
        expect(hanoiSurfaceAt(p), arch.street).toBe("sidewalk");
        expect(baseWalk.walkable(p), arch.street).toBe(true);
      }
      const [a, , b] = outline;
      const pier = {
        x: (a!.x + b!.x) / 2,
        y: (a!.y + b!.y) / 2,
        yaw: arch.rotY,
      };
      expect(HANOI_WALK.walkable(pier), arch.street).toBe(false);
      expect(
        HANOI_WALK.sweepVehicle(pier, pier, car).hit,
        arch.street,
      ).not.toBeNull();
    }
    expect(
      zebras.some(
        (p) =>
          Math.abs(along(p)) < 2 && Math.abs(lateral(p)) <= arch.span / 2 + 1,
      ),
    ).toBe(false);
    expect(
      junctions.every(
        (p) =>
          Math.hypot(
            along(p),
            Math.max(0, Math.abs(lateral(p)) - arch.span / 2),
          ) >= 6,
      ),
      arch.subtitle,
    ).toBe(true);
    expect(
      trees.some(
        (tree) =>
          Math.abs(along(tree)) < 2 + tree.radius &&
          Math.abs(lateral(tree)) < arch.span / 2 + tree.radius,
      ),
    ).toBe(false);

    const lanes = HANOI_MAP.roads
      .filter(
        (road) => road.name === arch.street && !isPedestrianPath(road.kind),
      )
      .flatMap((road) =>
        road.line.slice(1).flatMap((b, j) => {
          const a = road.line[j]!;
          const t = -along(a) / (along(b) - along(a));
          if (t < 0 || t > 1 || !Number.isFinite(t)) return [];
          const u = lateral(a) + (lateral(b) - lateral(a)) * t;
          return Math.abs(u) < arch.span / 2
            ? [{ u, width: hanoiCarriagewayWidth(road) }]
            : [];
        }),
      );
    expect(lanes.length, arch.street).toBeGreaterThan(0);
    for (const { u, width } of lanes) {
      expect(Math.abs(u) + width / 2, arch.street).toBeLessThan(
        (0.5 -
          HANOI_WELCOME_ARCH.pierHalfWidth /
            (2 * HANOI_WELCOME_ARCH.pierOffset)) *
          arch.span,
      );
      expect(hanoiSurfaceAt(at(u, 0)), arch.street).toBe("road");
      expect(
        HANOI_WALK.sweepVehicle(at(u, -4), at(u, 4), car).hit,
        arch.street,
      ).toBeNull();
    }
  }
});

it("preserves pedestrian routes and building entrances near the piers", () => {
  const withoutArches = createHanoiMapWalk({ ...HANOI_MAP, cityId: undefined });
  const paths = [
    ...HANOI_MAP.roads.filter(({ kind }) => isPedestrianPath(kind)),
    ...Object.entries(hanoiAccess.fronts).map(([id, access]) => ({
      id,
      line: access.approach,
    })),
    ...Object.entries(hanoiAccess.rearFronts).map(([id, access]) => ({
      id,
      line: access.approach,
    })),
  ];
  for (const { id, line } of paths) {
    for (const [i, end] of line.slice(1).entries()) {
      const start = line[i]!;
      if (withoutArches.clear(start, end)) {
        expect(
          HANOI_WALK.clear(start, end),
          `pedestrian route ${id}:${i}`,
        ).toBe(true);
      }
    }
  }
});

it("keeps the civic model small and uses the Hanoi Meshopt and Basis loaders", () => {
  const glb = readFileSync(
    new URL(
      "../../../apps/web/public/models/city/cong_chao_ha_noi.glb",
      import.meta.url,
    ),
  );
  expect(glb.toString("ascii", 0, 4)).toBe("glTF");
  expect(glb.length).toBeLessThan(100_000);
  const document = JSON.parse(
    glb.toString("utf8", 20, 20 + glb.readUInt32LE(12)),
  );
  expect(document.extensionsUsed).toEqual(
    expect.arrayContaining(["EXT_meshopt_compression", "KHR_texture_basisu"]),
  );
  const primitives = document.meshes.flatMap(
    (mesh: { primitives: { indices: number }[] }) => mesh.primitives,
  );
  expect(primitives).toHaveLength(2);
  expect(document.materials).toHaveLength(2);
  expect(document.materials).toContainEqual(
    expect.objectContaining({ name: "Civic banner" }),
  );
  expect(
    primitives.reduce(
      (sum: number, { indices }: { indices: number }) =>
        sum + document.accessors[indices].count / 3,
      0,
    ),
  ).toBeLessThanOrEqual(700);
});

it("opens the median planting strip around its lamp bases", () => {
  const { medianHedges } = cityStreets(HANOI_MAP);
  const { festiveLamps } = planStreetLife(HANOI_SURFACE.sidewalk);
  expect(medianHedges.length).toBeGreaterThan(5);
  for (const { x, z } of festiveLamps) {
    for (const ring of medianHedges) {
      const sides = ring.map((a, i) => {
        const b = ring[(i + 1) % ring.length]!;
        return (b.x - a.x) * (z - a.y) - (b.y - a.y) * (x - a.x);
      });
      expect(sides.some((d) => d > 0) && sides.some((d) => d < 0)).toBe(true);
    }
  }
});

it("keeps the low foliage within the planter and varies its height and color", () => {
  const shrubs = buildMedianShrubs(
    [
      [
        { x: 0, y: 0 },
        { x: 5, y: 0 },
        { x: 5, y: 1.4 },
        { x: 0, y: 1.4 },
      ],
    ],
    0.34,
  );
  const heights = new Set<number>();
  const greens = new Set<number>();
  expect(shrubs.length).toBeGreaterThan(10);
  for (const shrub of shrubs) {
    shrub.computeBoundingBox();
    const box = shrub.boundingBox!;
    expect(box.min.x).toBeGreaterThanOrEqual(0);
    expect(box.max.x).toBeLessThanOrEqual(5);
    expect(box.min.z).toBeGreaterThanOrEqual(0);
    expect(box.max.z).toBeLessThanOrEqual(1.4);
    heights.add(box.max.y);
    greens.add(shrub.getAttribute("color").getY(0));
    shrub.dispose();
  }
  expect(heights.size).toBeGreaterThan(4);
  expect(greens.size).toBeGreaterThan(1);
});
