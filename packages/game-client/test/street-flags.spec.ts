import {
  HANOI_MAP,
  HANOI_SURFACE,
  hanoiSurfaceAt,
  isPedestrianPath,
  LICENSE_CENTER_POI,
  NPC_EXTERIORS,
  planStreetLife,
  serviceBuildingFrame,
} from "@avoria/game-config";
import { expect, it } from "vitest";
import { HANOI_DISTRICT, hanoiDistrict } from "../src/hanoi/hanoi-houses";
import { planFlags } from "../src/hanoi/street-flags";

it("mounts four alternating flags on each eligible boulevard lamp", () => {
  const { lamps, festiveLamps } = planStreetLife(HANOI_SURFACE.sidewalk);
  const { lampFlags } = planFlags();
  const center = serviceBuildingFrame(
    NPC_EXTERIORS.find(({ code }) => code === LICENSE_CENTER_POI.code)!,
  ).front;
  const nearest = festiveLamps.reduce((a, b) =>
    Math.hypot(a.x - center.x, a.z - center.y) <
    Math.hypot(b.x - center.x, b.z - center.y) ? a : b,
  );
  expect(lamps).toContain(nearest);
  const flaggedLamps = festiveLamps.filter((lamp) => lamp !== nearest);
  expect(lampFlags).toHaveLength(flaggedLamps.length);
  expect(lampFlags.length).toBeGreaterThan(10);
  expect(lampFlags.length).toBeLessThan(lamps.length);
  for (const [i, cluster] of lampFlags.entries()) {
    const lamp = flaggedLamps[i]!;
    expect(lamps).toContain(lamp);
    expect(cluster.map(({ kind }) => kind)).toEqual([
      "national",
      "party",
      "national",
      "party",
    ]);
    expect(hanoiSurfaceAt({ x: lamp.x, y: lamp.z })).toBe("sidewalk");
    for (const [j, flag] of cluster.entries()) {
      expect(flag.anchor).toEqual({ x: lamp.x, y: lamp.z });
      expect(flag.height - lamp.y).toBeGreaterThan(2.5);
      const adjacent = cluster[(j + 1) % 4]!.outward;
      expect(
        flag.outward.x * adjacent.x + flag.outward.y * adjacent.y,
      ).toBeCloseTo(0);
    }
  }
});

it("replans facade flags from the displayed map when houses are removed or moved", () => {
  const [first, second] = planFlags().facades.filter(
    ({ kind }) => kind === "national",
  );
  const shift = 0.1;
  const changed = planFlags({
    ...HANOI_MAP,
    buildings: HANOI_MAP.buildings
      .filter(({ id }) => id !== first!.buildingId)
      .map((house) =>
        house.id === second!.buildingId
          ? {
              ...house,
              outline: house.outline.map(({ x, y }) => ({ x: x + shift, y })),
            }
          : house,
      ),
  });
  expect(
    changed.facades.some(({ buildingId }) => buildingId === first!.buildingId),
  ).toBe(false);
  expect(
    changed.facades.find(({ buildingId }) => buildingId === second!.buildingId)
      ?.anchor.x,
  ).toBeCloseTo(second!.anchor.x + shift, 5);
});

it("plans deterministic holiday flags with denser townhouse frontage and a civic pair", () => {
  const plan = planFlags();
  expect(planFlags()).toEqual(plan);
  expect(plan.facades.length).toBeGreaterThan(0);
  expect(plan.spans.length).toBeGreaterThan(0);

  const density = (district: string) => {
    const available = HANOI_MAP.buildings.filter(
      (house) =>
        house.front !== undefined &&
        !house.hidden3d &&
        !house.fill &&
        hanoiDistrict(house) === district,
    );
    expect(available.length).toBeGreaterThan(0);
    return (
      plan.facades.filter((flag) => flag.district === district).length /
      available.length
    );
  };
  expect(density(HANOI_DISTRICT.OLD_QUARTER)).toBeGreaterThan(
    2 * density(HANOI_DISTRICT.FRENCH_EAST),
  );

  const partyFlags = plan.facades.filter((flag) => flag.kind === "party");
  expect(partyFlags.length).toBeGreaterThan(0);
  for (const party of partyFlags) {
    expect(
      plan.facades.some(
        (flag) =>
          flag.kind === "national" &&
          flag.buildingId === party.buildingId &&
          flag.height === party.height &&
          flag.scale === party.scale &&
          Math.hypot(
            flag.anchor.x - party.anchor.x,
            flag.anchor.y - party.anchor.y,
          ) < 3,
      ),
    ).toBe(true);
  }
});

it("keeps sidewalks, doorways and intersections clear using only elevated wall anchors", () => {
  const { facades, spans } = planFlags();
  const degree = new Map<string, number>();
  for (const road of HANOI_MAP.roads) {
    if (
      isPedestrianPath(road.kind) ||
      road.kind === "service" ||
      road.line.length < 2
    )
      continue;
    road.line.forEach(({ x, y }, index) => {
      const key = `${Math.round(x)}:${Math.round(y)}`;
      degree.set(
        key,
        (degree.get(key) ?? 0) +
          (index === 0 || index === road.line.length - 1 ? 1 : 2),
      );
    });
  }
  const junctions = [...degree]
    .filter(([, count]) => count >= 3)
    .map(([key]) => key.split(":").map(Number));

  for (const flag of facades) {
    expect(flag.bottom - HANOI_SURFACE.sidewalk).toBeGreaterThanOrEqual(2.4);
    expect(
      junctions.every(
        ([x = 0, y = 0]) =>
          Math.hypot(flag.anchor.x - x, flag.anchor.y - y) >= 8,
      ),
    ).toBe(true);
  }
  for (const span of spans) {
    expect(hanoiSurfaceAt(span.center)).toBe("road");
    expect(span.bottom - HANOI_SURFACE.road).toBeGreaterThanOrEqual(5);
    for (const side of [0, 1] as const) {
      const start = span.sidewalkStarts[side];
      const end = span.sidewalkEnds[side];
      expect(Math.hypot(end.x - start.x, end.y - start.y)).toBeCloseTo(1.2);
      for (const t of [-1 / 3, 0, 1 / 3, 2 / 3, 1]) {
        expect(
          hanoiSurfaceAt({
            x: start.x + t * (end.x - start.x),
            y: start.y + t * (end.y - start.y),
          }),
        ).toBe("sidewalk");
      }
    }
    const { a, b } = span;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    for (const [x = 0, y = 0] of junctions) {
      const t = Math.max(
        0,
        Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)),
      );
      expect(
        Math.hypot(a.x + t * dx - x, a.y + t * dy - y),
      ).toBeGreaterThanOrEqual(8);
    }
  }
});
