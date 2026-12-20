import { expect, it } from "vitest";
import { Group, Vector3 } from "three/webgpu";
import { bodyLean, LEVEL_BODY, separateCarBody } from "../src/vehicles/body-lean";

it("lifts the nose under power, dives on braking and rolls away from a turn", () => {
  const launched = bodyLean(6, 0, 0.3, LEVEL_BODY, false);
  expect(launched.pitch).toBeLessThan(0);
  const braking = bodyLean(-12, 8, 0.3, launched, false);
  expect(braking.pitch).toBeGreaterThan(0);
  expect(braking.roll).toBeGreaterThan(0);
  expect(bodyLean(0, -8, 0.3, braking, false).roll).toBeLessThan(0);
  expect(bodyLean(10, 10, 0, braking, true)).toEqual(LEVEL_BODY);
  const parked = bodyLean(0, 0, 1, braking, false);
  expect(parked.pitch).toBeCloseTo(0, 5);
  expect(parked.roll).toBeCloseTo(0, 5);
});

it("stays finite and within pitch and roll limits after spikes or stalls", () => {
  let state = LEVEL_BODY;
  for (const dt of [0, 0.001, 1 / 60, 0.2, 60, 1e30, Infinity, NaN]) {
    state = bodyLean(1e6, -1e6, dt, state, false);
    expect(Object.values(state).every(Number.isFinite)).toBe(true);
    expect(Math.abs(state.pitch)).toBeLessThanOrEqual(2.5 * Math.PI / 180);
    expect(Math.abs(state.roll)).toBeLessThanOrEqual(3 * Math.PI / 180);
  }
});

it("gives the same response at 30 and 120 FPS", () => {
  const simulate = (fps: number) => {
    let state = LEVEL_BODY;
    for (let i = 0; i < fps / 5; i++) state = bodyLean(5, 6, 1 / fps, state, false);
    return state;
  };
  const fast = simulate(120);
  const slow = simulate(30);
  expect(fast.pitch).toBeCloseTo(slow.pitch, 10);
  expect(fast.roll).toBeCloseTo(slow.roll, 10);
});

it("leaves nested steering pivots, wheels and first-person hood level", () => {
  const root = new Group();
  const model = new Group();
  const hood = new Group();
  const steer = new Group();
  const wheel = new Group();
  const door = new Group();
  root.position.y = -0.2;
  model.position.z = 1;
  steer.name = "steer_f_l";
  wheel.position.set(1, 0.6, 1);
  root.add(model, hood);
  model.add(steer, door);
  steer.add(wheel);
  const before = wheel.getWorldPosition(new Vector3());
  const shell = separateCarBody(root, [wheel], 0.4, hood);
  root.add(shell);
  shell.rotation.set(0.04, 0, -0.05);
  expect(wheel.parent).toBe(steer);
  expect(wheel.getWorldPosition(new Vector3()).distanceTo(before)).toBeLessThan(1e-6);
  expect(hood.parent).toBe(root);
  expect(shell.getObjectById(door.id)).toBe(door);
});
