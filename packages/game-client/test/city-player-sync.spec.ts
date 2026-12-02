import { Vector3 } from "three/webgpu";
import { expect, it } from "vitest";
import {
  correctedRideSpeed,
  setCityCorrectionOffset,
} from "../src/hooks/use-city-player-sync";
import { MOVEMENT_CORRECTION_REASON } from "@avoria/contracts";

it("keeps momentum after a short timing correction and brakes for physical corrections", () => {
  const { SPEED, TURN, COLLISION } = MOVEMENT_CORRECTION_REASON;
  expect(correctedRideSpeed(10, true, SPEED, true)).toBe(10);
  expect(correctedRideSpeed(-3, true, SPEED, true)).toBe(-3);
  expect(correctedRideSpeed(10, true, SPEED, false)).toBe(0);
  expect(correctedRideSpeed(10, true, COLLISION, true)).toBe(0);
  expect(correctedRideSpeed(10, true, TURN, true)).toBe(0);
  expect(correctedRideSpeed(10, false, SPEED, true)).toBe(0);
  expect(correctedRideSpeed(10, true, undefined, true)).toBe(0);
});

it("keeps the rendered vehicle continuous for a small authoritative correction", () => {
  const offset = new Vector3(0.2, 0, 0);
  const before = new Vector3(10, 0, 20);
  const corrected = new Vector3(9.4, 0, 20.4);
  setCityCorrectionOffset(offset, before, corrected.x, corrected.z, true);

  expect(corrected.clone().add(offset).x).toBeCloseTo(10.2);
  expect(corrected.clone().add(offset).z).toBeCloseTo(20);
});

it("snaps large or cumulative offsets and clears offsets when dismounting", () => {
  const before = new Vector3(10, 0, 20);
  const offset = new Vector3(1, 0, 0);
  setCityCorrectionOffset(offset, before, 9, 20, true);
  expect(offset.lengthSq()).toBe(0);
  setCityCorrectionOffset(offset, before, 7, 20, true);
  expect(offset.lengthSq()).toBe(0);
  offset.set(0.3, 0, 0);
  setCityCorrectionOffset(offset, before, 9.9, 20, false);
  expect(offset.lengthSq()).toBe(0);
});
