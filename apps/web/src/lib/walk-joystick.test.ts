import { expect, it } from "vitest";
import { walkJoystick } from "./walk-joystick";

it("ignores jitter, walks toward the drag, and runs when the stick reaches its edge", () => {
  expect(walkJoystick(3, 3)).toMatchObject({ x: 0, z: 0, running: false });
  expect(walkJoystick(0, -20)).toMatchObject({ x: 0, z: -1, running: false });
  const run = walkJoystick(60, 80);
  expect(run).toMatchObject({ x: 0.6, z: 0.8, running: true });
  expect(Math.hypot(run.dx, run.dy)).toBeCloseTo(48);
});
