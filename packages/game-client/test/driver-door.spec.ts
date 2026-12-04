import { describe, expect, it } from "vitest";
import { VEHICLES, type VehicleCode } from "@avoria/game-config";
import { driverDoorAngle, driverSeatBlend, vehicleDriverDoor } from "../src/vehicles";
import { doorWristClearance } from "../src/rider-rig";

describe("cửa lái ô tô theo clip", () => {
  it("đóng lúc đầu/cuối clip, mở hết 57° ở giữa", () => {
    const open = (-57 * Math.PI) / 180;
    for (const enter of [true, false]) {
      expect(driverDoorAngle(enter, 0)).toBeCloseTo(0);
      expect(driverDoorAngle(enter, 0.8)).toBeCloseTo(open);
      expect(driverDoorAngle(enter, 1.8)).toBeCloseTo(0);
    }
  });
  it("configures a driver door for every car and no two-wheeler", () => {
    expect(vehicleDriverDoor("car")?.stand).toEqual([1.32, -0.64]);
    for (const code of Object.keys(VEHICLES) as VehicleCode[]) {
      expect(vehicleDriverDoor(code) !== null, code).toBe(VEHICLES[code].kind === "car");
    }
  });

  it("places the shared clip at the correct standing and seated endpoints", () => {
    expect(driverSeatBlend(true, 0)).toBe(0);
    expect(driverSeatBlend(true, 1.8)).toBe(1);
    expect(driverSeatBlend(false, 0)).toBe(1);
    expect(driverSeatBlend(false, 1.8)).toBe(0);
  });

  it("keeps the classic door clear of the trailing shoe and closes by the last frame", () => {
    const door = vehicleDriverDoor("classic")!;
    expect(driverDoorAngle(true, 1.6, door)).toBeCloseTo(-85 * Math.PI / 180);
    expect(driverDoorAngle(false, 0.2, door)).toBeCloseTo(-85 * Math.PI / 180);
    expect(driverDoorAngle(true, 1.8, door)).toBeCloseTo(0);
  });

  it("keeps the wrist on the cabin side only near the open panel", () => {
    const open = -85 * Math.PI / 180;
    expect(doorWristClearance(open, -0.017, -0.008, -0.366)).toBeCloseTo(0.123);
    expect(doorWristClearance(0, -0.017, -0.008, -0.366)).toBe(0);
    expect(doorWristClearance(open, -0.017, 0.32, -0.366)).toBe(0);
    expect(doorWristClearance(open, -0.20, -0.008, -0.366)).toBe(0);
  });
});
