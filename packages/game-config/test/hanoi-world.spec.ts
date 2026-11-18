import { describe, expect, it } from "vitest";
import {
  HANOI_MAP,
  HANOI_GATES,
  HANOI_PORTALS,
  HANOI_SHOPS,
  HANOI_WALK,
  POIS,
  SPAWN_POINT,
  WORLD_CONFIG,
  THE_HUC,
  findCityRoute,
  isWalkable,
  isPathWalkable,
  isNearPoi,
  zoneAt,
  toHanoiWorld,
  fromHanoiWorld,
  hanoiWorldHeight,
  gateSpawn,
  courtPoint,
  GATE_Z,
} from "../src";
import snapshot from "../../../apps/web/public/maps/hanoi-preview.json";

describe("Hanoi main city", () => {
  it("uses the exact lab snapshot and reversible world coordinates", () => {
    expect(HANOI_MAP).toEqual(snapshot);
    expect(fromHanoiWorld(toHanoiWorld(THE_HUC.shore))).toEqual(THE_HUC.shore);
    expect(zoneAt(SPAWN_POINT)).toBe(SPAWN_POINT.zoneId);
    expect(isWalkable(SPAWN_POINT)).toBe(true);
    expect(zoneAt({ x: NaN, y: 2 })).toBeNull();
    expect(isPathWalkable(SPAWN_POINT, { x: NaN, y: 2 })).toBe(false);
    expect(findCityRoute(SPAWN_POINT, { x: Infinity, y: 2 })).toEqual([]);
    expect(isWalkable({ x: WORLD_CONFIG.width + 1, y: 20 })).toBe(false);
  });
  it("keeps all four return portals and shop approaches reachable", () => {
    for (const gate of HANOI_GATES) {
      const from = toHanoiWorld(gateSpawn(gate));
      const portal = HANOI_PORTALS.find((p) => p.id === gate.id)!;
      expect(portal.at).toEqual(toHanoiWorld(courtPoint(gate, 0, GATE_Z)));
      for (const to of [
        portal.at,
        ...HANOI_SHOPS.filter((s) => s.gate === gate.id).map((s) => s.at),
      ]) {
        const route = findCityRoute(from, to);
        expect(
          route.length,
          `${gate.id}: ${JSON.stringify(to)}`,
        ).toBeGreaterThan(1);
        for (let i = 1; i < route.length; i++)
          expect(isPathWalkable(route[i - 1]!, route[i]!)).toBe(true);
      }
      for (const shop of HANOI_SHOPS.filter((s) => s.gate === gate.id))
        expect(isNearPoi(shop.at, shop.code)).toBe(true);
    }
  });
  it("exposes every existing service at a walkable point with the matching zone", () => {
    for (const poi of POIS) {
      expect(isWalkable(poi.at), poi.code).toBe(true);
      expect(zoneAt(poi.at), poi.code).toBe(poi.zoneId);
      expect(isNearPoi(poi.at, poi.code), poi.code).toBe(true);
    }
  });
  it("uses the same bridge collision and foot height for server and local/remote avatars", () => {
    const a = toHanoiWorld(THE_HUC.shore),
      b = toHanoiWorld(THE_HUC.island);
    expect(isPathWalkable(a, b)).toBe(true);
    const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    expect(hanoiWorldHeight(middle.x, middle.y)).toBeGreaterThan(1);
    expect(isWalkable(toHanoiWorld({ x: 130, y: 0 }))).toBe(false);
    expect(HANOI_WALK.walkable(fromHanoiWorld(a))).toBe(isWalkable(a));
  });
});
