import { describe, expect, it } from "vitest";
import {
  FUEL_STATIONS,
  TURTLE_TOWER,
  HANOI_OFFSET,
  inWalkingStreetZone,
  rideSpeedAt,
  WORLD_CONFIG,
  serviceLots,
  walkingStreetOpen,
} from "../src";

describe("Phố đi bộ Hồ Gươm", () => {
  it("mở tối thứ Sáu 19:00 tới hết Chủ nhật theo giờ UTC+7", () => {
    expect(walkingStreetOpen(new Date("2026-11-20T11:59:00Z"))).toBe(false); // T6 18:59
    expect(walkingStreetOpen(new Date("2026-11-20T12:00:00Z"))).toBe(true); // T6 19:00
    expect(walkingStreetOpen(new Date("2026-11-21T05:00:00Z"))).toBe(true); // T7
    expect(walkingStreetOpen(new Date("2026-11-22T16:59:00Z"))).toBe(true); // CN 23:59
    expect(walkingStreetOpen(new Date("2026-11-22T17:00:00Z"))).toBe(false); // T2 00:00
  });

  it("gồm lòng hồ và Đinh Tiên Hoàng, không gồm phía Tây Hàng Trống", () => {
    expect(inWalkingStreetZone(TURTLE_TOWER)).toBe(true);
    expect(inWalkingStreetZone({ x: 268, y: -40 })).toBe(true);
    expect(inWalkingStreetZone({ x: -140, y: 100 })).toBe(false);
  });

  it("xe máy vào phố đi bộ giờ mở chỉ dắt bộ, ngoài giờ chạy bình thường", () => {
    const onLake = { x: TURTLE_TOWER.x + HANOI_OFFSET.x, y: TURTLE_TOWER.y + HANOI_OFFSET.y };
    const sat = new Date("2026-11-21T05:00:00Z");
    const mon = new Date("2026-11-23T05:00:00Z");
    expect(rideSpeedAt("motorbike", 1000, onLake, sat)).toBe(WORLD_CONFIG.walkSpeed);
    expect(rideSpeedAt("motorbike", 1000, onLake, mon)).toBe(10);
  });

  it("cửa hàng xe, cây xăng và trạm sạc luôn ngoài vùng cấm xe", () => {
    const lots = serviceLots as Record<string, readonly [number, number]>;
    for (const code of ["tiem_xe_dap", ...Object.keys(FUEL_STATIONS)]) {
      const [x, y] = lots[code]!;
      expect(inWalkingStreetZone({ x, y }), code).toBe(false);
    }
  });
});
