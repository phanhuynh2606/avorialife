import { LEGACY_CITY } from "@avoria/game-config";
const {
  BUILDINGS,
  distance,
  findCityRoute,
  isPathWalkable,
  isWalkable,
  OBSTACLES,
  ROADS,
  WORLD_CONFIG,
} = LEGACY_CITY;
import { expect, it } from "vitest";
import {
  AVORIA_CITY_PREVIEW,
  CITY_LAYOUT_PREVIEW,
  planPreviewHouses,
  WEST_GATE_HOUSES,
} from "../src/city-layout-preview";

it("assigns each West Gate frontage to a distinct existing residential lot", () => {
  const lots = WEST_GATE_HOUSES.map(({ x, y }) =>
    BUILDINGS.find(({ rect }) => rect.x === x && rect.y === y),
  );
  expect(new Set(lots).size).toBe(WEST_GATE_HOUSES.length);
  expect(lots.every((lot) => lot && !lot.poi)).toBe(true);
  lots.forEach((lot, index) =>
    expect(
      planPreviewHouses(lot!).every(
        ({ frontage }) => frontage === WEST_GATE_HOUSES[index]!.style,
      ),
    ).toBe(true),
  );
});

it("fits all preview house plans to their existing lot frontage and depth", () => {
  const styles = new Set<string>();
  for (const lot of BUILDINGS.filter(({ poi }) => !poi)) {
    const plan = planPreviewHouses(lot);
    const sideFacing = lot.face === "e" || lot.face === "w";
    const width = sideFacing ? lot.rect.h : lot.rect.w;
    const depth = sideFacing ? lot.rect.w : lot.rect.h;
    expect(plan).toEqual(planPreviewHouses(lot));
    expect(plan[0]!.x).toBeCloseTo(-width / 2);
    expect(plan.at(-1)!.x + plan.at(-1)!.width).toBeCloseTo(width / 2);
    for (const house of plan) {
      expect(house.width).toBeGreaterThan(0);
      expect(house.depth).toBeGreaterThan(0);
      expect(house.depth + 2).toBeLessThanOrEqual(depth);
      styles.add(house.frontage);
    }
  }
  expect([...styles].sort()).toEqual(["balcony", "porch", "shutters"]);
});

const destinations = AVORIA_CITY_PREVIEW.common.flatMap(({ pois }) => pois);

it("gives each map pin a distinct code", () => {
  const pins = [
    ...destinations,
    ...AVORIA_CITY_PREVIEW.entrances.flatMap(({ pois }) => pois),
  ];
  expect(new Set(pins.map(({ code }) => code)).size).toBe(pins.length);
});

it.each(AVORIA_CITY_PREVIEW.entrances)(
  "connects $name to the shared destinations on the map",
  ({ spawn, name }) => {
    for (const poi of destinations) {
      const route = findCityRoute(spawn, poi.at);
      expect(
        route.every(
          (to, index) => index === 0 || isPathWalkable(route[index - 1]!, to),
        ),
        `${name} → ${poi.name}`,
      ).toBe(true);
    }
  },
);

it("leaves space for the starter stalls beside their vendors and off the road", () => {
  for (const cluster of CITY_LAYOUT_PREVIEW) {
    const stalls = [[cluster.seedStall, cluster.seedShop]] as const;
    const pairs =
      "produceStall" in cluster
        ? [...stalls, [cluster.produceStall, cluster.produceStand] as const]
        : stalls;
    for (const [stall, vendor] of pairs) {
      expect(distance(stall, vendor), cluster.name).toBeLessThanOrEqual(4);
      for (const rect of [...ROADS, ...OBSTACLES]) {
        const overlaps =
          stall.x + 1.8 > rect.x &&
          stall.x - 1.8 < rect.x + rect.w &&
          stall.y + 1.5 > rect.y &&
          stall.y - 1.5 < rect.y + rect.h;
        expect(overlaps, cluster.name).toBe(false);
      }
    }
  }
});

it("keeps the new entrance courts outside the road and clear of buildings", () => {
  for (const cluster of CITY_LAYOUT_PREVIEW) {
    if (!("court" in cluster)) continue;
    const { court, name } = cluster;
    for (const rect of [...ROADS, ...BUILDINGS.map(({ rect }) => rect)]) {
      const gap = Math.max(
        rect.x - (court.x + court.w),
        court.x - (rect.x + rect.w),
        rect.y - (court.y + court.h),
        court.y - (rect.y + rect.h),
      );
      expect(gap, name).toBeGreaterThanOrEqual(1);
    }
  }
});

it("places each city entrance on a walkable route to its local services", () => {
  for (const {
    name,
    spawn,
    gate,
    seedShop,
    produceStand,
  } of CITY_LAYOUT_PREVIEW) {
    expect(isWalkable(spawn), name).toBe(true);
    for (const point of [gate, seedShop, produceStand]) {
      expect(isWalkable(point), name).toBe(true);
      expect(distance(gate, point), name).toBeLessThan(
        WORLD_CONFIG.dailyMaxDistance,
      );
      const route = findCityRoute(spawn, point);
      expect(
        route.every(
          (to, index) => index === 0 || isPathWalkable(route[index - 1]!, to),
        ),
        name,
      ).toBe(true);
    }
  }
});
