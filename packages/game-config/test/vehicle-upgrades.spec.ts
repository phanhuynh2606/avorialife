import { describe, expect, it } from "vitest";
import { VEHICLES, VEHICLE_UPGRADES_CONFIG, parseConfigPayload, upgradePrice, upgradedVehicle, upgradeGroupsFor } from "../src";

describe("nâng cấp chỉ số xe", () => {
  const muscle = VEHICLES.muscle!;

  it("giá mỗi cấp theo % giá xe, làm tròn lên, có sàn cho xe giá 0", () => {
    expect(upgradePrice(muscle, "engine", 1)).toEqual({ GOLD: 10000, requiredLevel: 16 });
    expect(upgradePrice(muscle, "engine", 3)).toEqual({ GOLD: 16000, requiredLevel: 45 });
    expect(upgradePrice({ ...muscle, priceXu: 10001 }, "engine", 1)?.GOLD).toBe(550);
    expect(upgradePrice(VEHICLES.ebike!, "engine", 3)?.GOLD).toBe(500);
    expect(upgradePrice(muscle, "engine", 4)).toBeNull();
    expect(upgradePrice(VEHICLES.classic!, "brakes", 2)).toEqual({ GOLD: 140000, requiredLevel: 30 });
    expect(upgradePrice(VEHICLES.bicycle!, "tires", 1)).toEqual({ GOLD: 500, requiredLevel: 16 });
  });

  it("nhóm không hợp xe thì không bán", () => {
    expect(upgradeGroupsFor(VEHICLES.bicycle!)).toEqual(["tires", "brakes"]);
    expect(upgradeGroupsFor(muscle)).not.toContain("charge");
    expect(upgradePrice(muscle, "charge", 1)).toBeNull();
  });

  it("chỉ số cộng dồn theo cấp, cấp lạ coi như 0", () => {
    const full = upgradedVehicle(muscle, { engine: 3, fuel: 3, tires: 3, brakes: 3, charge: 3 });
    expect(full.speed).toBeCloseTo(14 * 1.24);
    expect(full.rangeM).toBe(Math.round(6500 * 1.75));
    expect(full.accelMul).toBeCloseTo(1.6);
    expect(full.slipMul).toBeCloseTo(0.7);
    expect(full.curbLossMul).toBeCloseTo(0.55);
    expect(full.brakeDistanceMul).toBeCloseTo(0.64);
    expect(full.chargeSeconds).toBeUndefined();
    expect(upgradedVehicle(VEHICLES.car!, { charge: 3 }).chargeSeconds).toBe(45);
    const junk = upgradedVehicle(muscle, { engine: 9, fuel: -2 });
    expect(junk.speed).toBeCloseTo(14 * 1.24);
    expect(junk.rangeM).toBe(6500);
  });

  it("cấu hình mặc định qua được schema Admin", () => {
    expect(parseConfigPayload("vehicleUpgrades", VEHICLE_UPGRADES_CONFIG)).toEqual(VEHICLE_UPGRADES_CONFIG);
  });
});
