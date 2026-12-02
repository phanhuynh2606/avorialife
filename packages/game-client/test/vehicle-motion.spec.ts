import { expect, it } from "vitest";
import { sweepHanoiVehicle, toHanoiWorld } from "@avoria/game-config";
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
