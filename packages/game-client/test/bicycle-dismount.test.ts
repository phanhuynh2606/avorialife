import { describe, expect, it } from "vitest";
import {
  VEHICLES,
  isPathWalkable,
  isWalkable,
  sweepHanoiVehicle,
  type VehicleCode,
} from "@avoria/game-config";
import {
  bicycleClipShift,
  clearExitPoint,
  bicycleStandX,
  mountFromStand,
  pickDismountSpot,
} from "../src/hooks/use-bicycle-transition";
import { bodyHitsParkedVehicle } from "../src/player-walk";
import { bodyHitsDynamic, setDynamicGroup } from "../src/dynamic-colliders";
import { vehicleDriverDoor } from "../src/vehicles";
import { setBenchSeats } from "../src/hanoi/hanoi-benches";

describe("vehicle dismount", () => {
  const pose = { x: 10, z: 20, yaw: 0 };
  const door = [1.25, -0.5] as const;
  const probeX = 1.5;
  const open = () => true;

  it.each([
    ["Hanoi lake", 434.34, 221.92, Math.PI],
    ["flower shop wall", 73.52224, 496.93574, 0.361134],
  ] as const)("uses the server-walkable side at the %s", (_, x, z, yaw) => {
    const parked = { x, y: z, yaw };
    expect(sweepHanoiVehicle(parked, parked, "sport").hit).toBeNull();
    const offset = vehicleDriverDoor("sport")!.stand;
    const left = pickDismountSpot(
      { x, z, yaw },
      offset,
      bicycleStandX("sport"),
      open,
      open,
    )!;
    expect(isWalkable({ x: left.x, y: left.z })).toBe(false);
    const landing = pickDismountSpot(
      { x, z, yaw },
      offset,
      bicycleStandX("sport"),
    );
    expect(landing?.side).toBe(-1);
    expect(isPathWalkable(parked, { x: landing!.x, y: landing!.z })).toBe(true);
  });

  it("reuses the parked pose when remounting from the opposite door", () => {
    const stand = pickDismountSpot(
      pose,
      door,
      probeX,
      (x) => x < pose.x,
      open,
    )!;
    const parked = {
      vehicle: "sport",
      mount: false,
      bike: pose,
      stand,
      side: stand.side,
    } as const;
    expect(mountFromStand(stand, Math.PI, "sport", door, parked)).toMatchObject(
      {
        bike: pose,
        side: -1,
        mount: true,
      },
    );
    expect(
      mountFromStand({ ...stand, x: 0 }, 0, "sport", door, parked).bike,
    ).not.toEqual(pose);
  });

  it("rejects a landing occupied by a passing car during the clip", () => {
    const free = (x: number, z: number) => !bodyHitsDynamic(x, z, 0.3);
    const spot = pickDismountSpot(pose, door, probeX, free, open)!;
    const car = {
      kind: "box" as const,
      x: 12.4,
      z: 19.5,
      halfL: 1,
      halfD: 2,
      yaw: 0,
      height: 1.5,
    };
    try {
      setDynamicGroup("passing", [car]);
      expect(clearExitPoint(spot.x, spot.z, free)).toBe(false);
      expect(pickDismountSpot(pose, door, probeX, free, open)?.side).toBe(-1);
      setDynamicGroup("passing", [car, { ...car, x: 7.6 }]);
      expect(pickDismountSpot(pose, door, probeX, free, open)).toBeNull();
    } finally {
      setDynamicGroup("passing", []);
    }
  });

  it.each(Object.keys(VEHICLES) as VehicleCode[])(
    "ends outside parked %s on both sides",
    (code) => {
      const car = vehicleDriverDoor(code);
      const offset = car?.stand ?? ([bicycleStandX(code), 0] as const);
      const parked = { ...pose, yaw: Math.PI / 3, code };
      for (const side of [1, -1]) {
        const spot = pickDismountSpot(
          parked,
          offset,
          bicycleStandX(code),
          (x, z) =>
            side *
              ((x - pose.x) * Math.cos(parked.yaw) -
                (z - pose.z) * Math.sin(parked.yaw)) >
            0,
          open,
        );
        expect(spot?.side).toBe(side);
        expect(bodyHitsParkedVehicle(spot!.x, spot!.z, parked)).toBe(false);
      }
      if (!car) {
        expect(0.36 + bicycleClipShift(code, false, 22 / 24)).toBeCloseTo(
          offset[0],
        );
        expect(bicycleClipShift(code, true, 22 / 24)).toBe(0);
      }
    },
  );

  it("avoids benches on either side even on open ground", () => {
    const left = { x: 11.25, z: 19.5, yaw: 0 };
    try {
      setBenchSeats([left]);
      expect(pickDismountSpot(pose, door, probeX, open, open)?.side).toBe(-1);
      setBenchSeats([left, { ...left, x: 8.75 }]);
      expect(pickDismountSpot(pose, door, probeX, open, open)).toBeNull();
    } finally {
      setBenchSeats([]);
    }
  });

  it("prefers the driver door when both sides are clear", () => {
    expect(pickDismountSpot(pose, door, probeX, open, open)).toEqual({
      x: 11.25,
      z: 19.5,
      side: 1,
    });
  });

  it("uses the right side when a wall blocks the left exit", () => {
    expect(pickDismountSpot(pose, door, probeX, (x) => x < 11.5, open)).toEqual(
      {
        x: 8.75,
        z: 19.5,
        side: -1,
      },
    );
  });

  it("checks obstacles between the seat and clear endpoints", () => {
    const clear = (x: number) => Math.abs(x - 10.75) > 0.2;
    expect(pickDismountSpot(pose, door, probeX, clear, open)?.side).toBe(-1);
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
        (_x, z) => z < 20,
        open,
      ),
    ).toEqual({
      x: 9.5,
      z: 18.75,
      side: 1,
    });
  });
});
