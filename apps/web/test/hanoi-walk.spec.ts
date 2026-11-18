import { describe, expect, it } from "vitest";
import city from "../public/maps/hanoi-preview.json";
import { houseStyle } from "../src/app/lab/hanoi/hanoi-houses";
import {
  COURT_OBSTACLES,
  COURT_PLANTERS,
  HANOI_GATES,
  HANOI_SERVICES,
  HANOI_STALLS,
  HANOI_SURFACE,
  STALL_Z,
  THE_HUC,
  TREE_OBSTACLES,
  courtPoint,
  gateCourt,
  gateSpawn,
  hanoiFootHeight,
} from "../src/app/lab/hanoi/hanoi-layout";
import {
  createHanoiWalk,
  HANOI_LAKE,
  HANOI_START,
} from "../src/app/lab/hanoi/hanoi-walk";

const walk = createHanoiWalk([...city.buildings, ...city.water]);
const layoutWalk = createHanoiWalk([
  ...city.buildings,
  ...city.water,
  ...COURT_OBSTACLES,
  ...TREE_OBSTACLES,
]);

describe("Hanoi walking preview", () => {
  it("leads from the starting street to the lake without crossing buildings or water", () => {
    expect(walk.clear(HANOI_START, HANOI_LAKE)).toBe(false);
    const route = walk.route(HANOI_START, HANOI_LAKE);
    expect(route[0]).toEqual(HANOI_START);
    expect(route.at(-1)).toEqual(HANOI_LAKE);
    expect(
      route.every((point, i) => i === 0 || walk.clear(route[i - 1]!, point)),
    ).toBe(true);
  });

  it("blocks the lake, walls and leaving the pilot area", () => {
    const inLake = { x: 49.5, y: 0 };
    expect(createHanoiWalk([]).walkable(inLake)).toBe(true);
    expect(walk.walkable(inLake)).toBe(false);
    const wall = city.buildings.find(({ id }) => id === 338)!.outline[0]!;
    expect(walk.walkable(wall)).toBe(false);
    expect(walk.walkable({ x: -200, y: 0 })).toBe(false);
  });

  it.each(HANOI_GATES)(
    "connects $name to both starter stalls and Hồ Gươm",
    (gate) => {
      const spawn = gateSpawn(gate);
      expect(gateCourt(gate).outline.every(walk.walkable)).toBe(true);
      expect(hanoiFootHeight(spawn)).toBe(HANOI_SURFACE.court);
      expect(layoutWalk.clear(spawn, gate.entrance)).toBe(true);
      for (const planter of COURT_PLANTERS)
        expect(
          layoutWalk.walkable(courtPoint(gate, planter.x, planter.z)),
        ).toBe(false);
      for (const stall of HANOI_STALLS) {
        expect(layoutWalk.walkable(courtPoint(gate, stall.x, STALL_Z))).toBe(
          false,
        );
        expect(
          layoutWalk.clear(spawn, courtPoint(gate, stall.x, STALL_Z + 2.2)),
        ).toBe(true);
      }
      const route = layoutWalk.route(spawn, HANOI_LAKE);
      expect(route.at(-1)).toEqual(HANOI_LAKE);
      expect(
        route.every((point, i) => !i || layoutWalk.clear(route[i - 1]!, point)),
      ).toBe(true);
    },
  );

  it("keeps drawing layers separated and loads real blocks beyond the playable extract", () => {
    expect(HANOI_SURFACE.road).toBeLessThan(HANOI_SURFACE.entrance);
    expect(HANOI_SURFACE.entrance).toBeLessThan(HANOI_SURFACE.court);
    expect(HANOI_SURFACE.court).toBeLessThan(HANOI_SURFACE.guide);
    expect(city.context.bounds.east).toBeGreaterThan(city.bounds.east + 200);
    expect(city.context.buildings[0]?.id).toBe(city.buildings.length);
    expect(city.context.greenery.length).toBeGreaterThan(0);
  });

  it.each(HANOI_SERVICES)("connects $name to the Hàng Trống gate", (lot) => {
    const from = gateSpawn(HANOI_GATES[0]);
    expect(layoutWalk.route(from, lot).at(-1)).toEqual(lot);
  });

  it("leads to the mainland entrance of Thê Húc bridge and keeps the lake blocked", () => {
    const bridge = city.roads.find(({ id }) => id === 464)!;
    const approach = city.roads.find(({ id }) => id === 192)!;
    expect(bridge.line.at(-1)).toEqual(THE_HUC.island);
    expect(approach.line).toEqual([THE_HUC.shore, bridge.line[0]]);
    const from = gateSpawn(HANOI_GATES[1]);
    expect(layoutWalk.route(from, THE_HUC.viewpoint).at(-1)).toEqual(
      THE_HUC.viewpoint,
    );
    expect(layoutWalk.walkable({ x: 185, y: -280 })).toBe(false);
  });

  it("uses distinct colors, heights and frontage types for neighboring sample buildings", () => {
    const profiles = [405, 406, 452, 453].map((id) =>
      houseStyle(city.buildings.find((house) => house.id === id)!),
    );
    expect(new Set(profiles.map(({ wall }) => wall)).size).toBe(4);
    expect(new Set(profiles.map(({ height }) => height)).size).toBe(4);
    expect(new Set(profiles.map(({ kind }) => kind)).size).toBe(4);
  });
});
