import { afterEach, expect, it, vi } from "vitest";
import {
  DEFAULT_DRIVING,
  bindDriveKey,
  createDrivePadReader,
  driveInput,
  driveKey,
  mapGamepad,
} from "../src/hanoi/drive-input";

function pad(x: number, gas: number, brake: number) {
  const buttons = [1, 1, 0, 1, 0, 0, brake, gas].map((value) => ({
    value,
    pressed: value > 0.5,
    touched: false,
  }));
  return { axes: [x], buttons, mapping: "standard", connected: true };
}

afterEach(() => vi.unstubAllGlobals());

it("maps left stick and analog triggers through the dead zone into driveInput", () => {
  const idle = mapGamepad(pad(0.1, 0.1, 0.05), 0.1);
  expect(Math.abs(idle.turn)).toBe(0);
  expect(idle.throttle).toBe(0);
  const input = mapGamepad(pad(-0.6, 0.6, 0), 0.2);
  expect(input.turn).toBeCloseTo(0.5);
  expect(
    driveInput(new Set(), 0, 0, 0, 10, true, 0.05, input).throttle,
  ).toBeCloseTo(0.5);
  expect(mapGamepad(pad(1, 0, 1), 0.2)).toMatchObject({
    turn: -1,
    throttle: -1,
  });
});

it("brakes progressively with LT but keeps full braking for touch and keyboard", () => {
  const speed = (pressure: number, keys: string[] = []) =>
    driveInput(
      new Set(keys),
      10,
      0,
      0,
      12,
      true,
      0.05,
      mapGamepad(pad(0, 0, pressure), 0),
    ).velocity;
  expect(speed(0.5)).toBeLessThan(speed(0));
  expect(speed(0.5)).toBeGreaterThan(speed(1));
  expect(speed(0.5, ["KeyS"])).toBe(speed(1));
  expect(
    driveInput(new Set(), 10, 0, 0, 12, true, 0.05, { throttle: -1, turn: 0 })
      .velocity,
  ).toBe(speed(1));
});

it("fires view and horn once, holds rear, and clears on disconnect", () => {
  const getGamepads = vi.fn(() => [pad(0, 0, 0)]);
  vi.stubGlobal("navigator", { getGamepads });
  vi.stubGlobal("document", { hasFocus: () => true });
  const read = createDrivePadReader();
  expect(read(true)).toMatchObject({ view: true, horn: true, rear: true });
  expect(read(true)).toMatchObject({ view: false, horn: false, rear: true });
  getGamepads.mockReturnValueOnce([]);
  expect(read(true)).toBeUndefined();
  expect(read(true)?.view).toBe(true);
  expect(read(false)).toBeUndefined();
});

it("replaces old keys, swaps collisions and keeps arrows and defaults", () => {
  const keys = bindDriveKey(DEFAULT_DRIVING.keys, "KeyW", "KeyI");
  expect(driveKey("KeyI", keys)).toBe("KeyW");
  expect(driveKey("KeyW", keys)).toBe("");
  const swapped = bindDriveKey(keys, "KeyB", "Space");
  expect(driveKey("Space", swapped)).toBe("KeyB");
  expect(driveKey("KeyB", swapped)).toBe("Space");
  expect(driveKey("ArrowUp", swapped)).toBe("ArrowUp");
  for (const code of Object.keys(DEFAULT_DRIVING.keys))
    expect(driveKey(code)).toBe(code);
});
