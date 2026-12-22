import {
  DRIVING_B_RAMP,
  DRIVING_DRILLS,
  DRIVING_YARDS,
  drivingGroundWalkable,
  type Point,
} from "@avoria/game-config";
import { expect, it } from "vitest";
import { keepOnRamp } from "../src/hanoi/vehicle-motion";
import { paintBike } from "../src/interior/driving-course-lines";

const side = (a: Point, b: Point, p: Point) =>
  (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
const crosses = (a: Point, b: Point, c: Point, d: Point) =>
  side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;

it("never paints a line across the A1 riding route", () => {
  const route = DRIVING_DRILLS.A1.checkpoints;
  const crossed: string[] = [];
  paintBike((from, to) => {
    for (let i = 1; i < route.length; i++)
      if (crosses(route[i - 1]!, route[i]!, from, to))
        crossed.push(`${i - 1}→${i}`);
  });
  expect(crossed).toEqual([]);
});

it("closes the A1 lane borders except at the start and finish", () => {
  const ends = new Map<string, number>();
  const key = ({ x, y }: Point) => `${Math.round(x * 4)},${Math.round(y * 4)}`;
  const points: Point[] = [];
  paintBike((from, to) => points.push(from, to));
  for (const p of points) ends.set(key(p), (ends.get(key(p)) ?? 0) + 1);
  const loose = points.filter(
    (p) =>
      points.filter((q) => Math.hypot(p.x - q.x, p.y - q.y) < 0.3).length < 2,
  );
  // Two borders open at the start gate, two at the finish.
  expect(loose).toHaveLength(4);
});

it("keeps a car on the B ramp and out of its side wall", () => {
  const code = DRIVING_YARDS.B.code;
  const { x, y, halfWidth } = DRIVING_B_RAMP;
  // Steer off the ramp at a steady angle: the curb must hold the car in the lane.
  let pose = { x: x - 15, y, yaw: Math.PI / 2 - 0.4 };
  for (let i = 0; i < 200; i++) {
    pose = keepOnRamp(
      pose,
      { ...pose, x: pose.x + Math.sin(pose.yaw) * 0.1, y: pose.y + Math.cos(pose.yaw) * 0.1 },
      "car",
    );
    expect(drivingGroundWalkable(pose, "car", code)).toBe(true);
    expect(Math.abs(pose.y - y)).toBeLessThan(halfWidth);
  }
  expect(pose.x).toBeGreaterThan(x);
  // From the grass the ramp body is solid, while the lane and its foot stay open.
  expect(drivingGroundWalkable({ x, y: y + halfWidth + 1 }, "car", code)).toBe(false);
  expect(drivingGroundWalkable({ x, y: y + halfWidth + 4 }, "car", code)).toBe(true);
  expect(drivingGroundWalkable({ x, y: y + 1 }, "car", code)).toBe(true);
  expect(drivingGroundWalkable({ x: x - 19.5, y: y + 2.5 }, "car", code)).toBe(true);
});
