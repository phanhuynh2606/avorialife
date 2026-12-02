import { expect, it } from "vitest";
import { courtPoint, FUEL_STATIONS, HANOI_MAP, HANOI_SURFACE, hanoiSurfaceAt, hanoiWorldHeight, stationRamp, stationSolidParts, STATION_DRIVEWAY_WIDTH, sweepHanoiVehicle, toHanoiWorld } from "@avoria/game-config";
import { moveCityVehicle } from "../src/hanoi/vehicle-motion";

it("identifies a curb on an otherwise clear motorcycle path", () => {
  const from = { x: 425, y: 853, yaw: Math.PI / 2 };
  const to = { ...from, x: from.x + 0.5 };
  expect(moveCityVehicle(from, to, "motorbike", false).speedScale).toBe(1);
  expect(moveCityVehicle(from, to, "motorbike", true)).toMatchObject({
    pose: from,
    speedScale: 0,
    blockedBy: "curb",
  });
});

it.each((HANOI_MAP.lots ?? []).filter(({ id }) => id in FUEL_STATIONS))(
  "keeps the driveway open and the visible station fixtures solid at $id",
  (lot) => {
    const yaw = lot.angle * Math.PI / 180;
    const at = (x: number, z: number) => ({ ...toHanoiWorld(courtPoint(lot, x, z)), yaw });
    const from = at(0, lot.d / 2 + 3.5);
    const to = at(0, lot.d / 2 - 1);
    expect(moveCityVehicle(from, to, "car", true)).toEqual({ pose: to, speedScale: 1, blockedBy: undefined });
    const ramp = stationRamp(lot, hanoiSurfaceAt);
    for (const side of [-0.5, 0, 0.5]) {
      const offset = side * STATION_DRIVEWAY_WIDTH;
      const edge = { x: ramp.to.x + Math.cos(yaw) * offset, y: ramp.to.y - Math.sin(yaw) * offset };
      expect(hanoiSurfaceAt(edge)).not.toBe("road");
      expect(hanoiSurfaceAt({ x: edge.x + Math.sin(yaw) * 0.02, y: edge.y + Math.cos(yaw) * 0.02 })).toBe("road");
    }
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const { x, y } = toHanoiWorld({ x: ramp.from.x + (ramp.to.x - ramp.from.x) * t, y: ramp.from.y + (ramp.to.y - ramp.from.y) * t });
      expect(hanoiWorldHeight(x, y)).toBeCloseTo(HANOI_SURFACE.court + (HANOI_SURFACE.road - HANOI_SURFACE.court) * t);
    }
    const [post] = stationSolidParts(lot);
    expect(post).toBeDefined();
    const fixture = at(post!.x, post!.z);
    expect(sweepHanoiVehicle(fixture, fixture, "car").hit).not.toBeNull();
  },
);

it("stops at a post on direct impact and retains tangential motion on a scrape", () => {
  const from = { ...toHanoiWorld({ x: -57.9811, y: -101.8745 }), yaw: Math.PI };
  const to = { ...from, y: from.y - 1.5 };
  const direct = moveCityVehicle(from, to, "car", false);
  expect(direct.pose.y).toBeCloseTo(423.19, 2);
  expect(direct.blockedBy).toBe("obstacle");
  expect(direct.speedScale).toBeLessThan(0.01);

  const scrape = moveCityVehicle(from, { ...to, x: to.x + 0.45 }, "car", false);
  expect(scrape.pose.x).toBeGreaterThan(from.x + 0.3);
  expect(scrape.speedScale).toBeGreaterThan(0.1);
  expect(scrape.speedScale).toBeLessThan(0.95);
  expect(sweepHanoiVehicle(scrape.pose, scrape.pose, "car").hit).toBeNull();
});
