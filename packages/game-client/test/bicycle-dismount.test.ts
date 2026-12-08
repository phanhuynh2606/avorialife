import { describe, expect, it } from "vitest";
import { pickDismountSpot } from "../src/hooks/use-bicycle-transition";

describe("vehicle dismount", () => {
  const pose = { x: 10, z: 20, yaw: 0 };
  const door = [1.25, -0.5] as const;
  const probeX = 1.5;

  it("prefers the driver door when both sides are clear", () => {
    expect(pickDismountSpot(pose, door, probeX, () => true)).toEqual({
      x: 11.25,
      z: 19.5,
      side: 1,
    });
  });

  it("uses the right side when a wall blocks the left exit", () => {
    expect(
      pickDismountSpot(pose, door, probeX, (_stand, probe) => probe.x === 8.5),
    ).toEqual({
      x: 8.75,
      z: 19.5,
      side: -1,
    });
  });

  it("returns null when both exits are blocked", () => {
    expect(pickDismountSpot(pose, door, probeX, () => false)).toBeNull();
  });

  it("rotates the door offset with the vehicle", () => {
    expect(
      pickDismountSpot(
        { ...pose, yaw: Math.PI / 2 },
        door,
        probeX,
        (_stand, probe) => probe.x === 9.5 && probe.z === 18.5,
      ),
    ).toEqual({
      x: 9.5,
      z: 18.75,
      side: 1,
    });
  });
});
