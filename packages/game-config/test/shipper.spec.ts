import { describe, expect, it } from "vitest";
import {
  CONFIG_DOMAINS,
  DEFAULT_GAMEPLAY_CONFIG,
  findCityRoute,
  parseConfigPayload,
  POIS,
  SHIPPER_CONFIG,
  SHIPPER_KIND,
  shipperVehicleAllowed,
  VEHICLES,
} from "../src";

describe("config Shipper", () => {
  it("đăng ký config và giữ các mốc đã duyệt", () => {
    expect(CONFIG_DOMAINS).toContain("shipper");
    expect(
      parseConfigPayload("shipper", DEFAULT_GAMEPLAY_CONFIG.shipper),
    ).toEqual(SHIPPER_CONFIG);
    expect(SHIPPER_CONFIG).toMatchObject({
      unlockLevel: 18,
      vipReputation: 100,
      dailyLimit: 15,
      cancelCooldownSeconds: 300,
    });
  });

  it("phân loại phương tiện bằng thuộc tính xe", () => {
    expect(shipperVehicleAllowed("bicycle", VEHICLES.bicycle!)).toBe(true);
    expect(shipperVehicleAllowed("motorbike", VEHICLES.bicycle!)).toBe(false);
    expect(shipperVehicleAllowed("motorbike", VEHICLES.ebike!)).toBe(false);
    expect(shipperVehicleAllowed("motorbike", VEHICLES.motorbike!)).toBe(true);
    expect(shipperVehicleAllowed("motorbike", VEHICLES.car!)).toBe(true);
  });

  it("dùng các POI Hà Nội có tuyến đi được", () => {
    for (const route of SHIPPER_CONFIG.routes) {
      const from = POIS.find((p) => p.code === route.pickupPoi)!;
      const to = POIS.find((p) => p.code === route.dropoffPoi)!;
      expect(
        findCityRoute(from.at, to.at, route.kind === SHIPPER_KIND.PASSENGER)
          .length,
        route.code,
      ).toBeGreaterThan(1);
    }
  });
});
