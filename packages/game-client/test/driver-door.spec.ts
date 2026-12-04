import { describe, expect, it } from "vitest";
import { driverDoorAngle, driverDoorStand } from "../src/vehicles";

describe("cửa lái ô tô theo clip", () => {
  it("đóng lúc đầu/cuối clip, mở hết 57° ở giữa", () => {
    const open = (-57 * Math.PI) / 180;
    for (const enter of [true, false]) {
      expect(driverDoorAngle(enter, 0)).toBeCloseTo(0);
      expect(driverDoorAngle(enter, 0.8)).toBeCloseTo(open);
      expect(driverDoorAngle(enter, 1.8)).toBeCloseTo(0);
    }
  });
  it("chỉ xe đã tách cửa mới có chỗ đứng cạnh cửa", () => {
    expect(driverDoorStand("car")).toEqual([1.32, -0.64]);
    expect(driverDoorStand("sedan_ev")).toBeNull();
  });
});
