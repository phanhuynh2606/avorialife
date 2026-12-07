import { describe, expect, it } from "vitest";
import {
  shipperClassForVehicle,
  shipperFarePct,
  CONFIG_DOMAINS,
  DEFAULT_GAMEPLAY_CONFIG,
  parseConfigPayload,
  POIS,
  SHIPPER_CONFIG,
  SHIPPER_CLASS,
  SHIPPER_KIND,
  ShipperSchema,
  pickShipperRoutes,
  shipperVehicleAllowed,
  shipperUnlockLevel,
  VEHICLES,
} from "../src";

describe("config Shipper", () => {
  it("đăng ký config và giữ các mốc đã duyệt", () => {
    expect(CONFIG_DOMAINS).toContain("shipper");
    expect(
      parseConfigPayload("shipper", DEFAULT_GAMEPLAY_CONFIG.shipper),
    ).toEqual(SHIPPER_CONFIG);
    expect(SHIPPER_CONFIG).toMatchObject({
      unlockLevel: 5,
      advancedUnlockLevel: 18,
      vipReputation: 100,
      registrationFeeXu: 100,
      cancelCooldownSeconds: 300,
      gardenOrderShare: 0.25,
    });
  });

  it("hạng Đạp mở cấp 5 và chỉ sinh tuyến giao hàng ngắn", () => {
    expect(shipperUnlockLevel(SHIPPER_CONFIG, SHIPPER_CLASS.BIKE)).toBe(5);
    expect(shipperUnlockLevel(SHIPPER_CONFIG, SHIPPER_CLASS.MOTO)).toBe(18);
    expect(shipperUnlockLevel(SHIPPER_CONFIG, SHIPPER_CLASS.CAR)).toBe(18);
    let seed = 17;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    expect(pickShipperRoutes(SHIPPER_CONFIG, 4, SHIPPER_CLASS.BIKE, 2, random)).toEqual([]);
    expect(pickShipperRoutes(SHIPPER_CONFIG, 17, SHIPPER_CLASS.MOTO, 2, random)).toEqual([]);
    const routes = pickShipperRoutes(SHIPPER_CONFIG, 5, SHIPPER_CLASS.BIKE, 2, random);
    expect(routes.some(({ kind }) => kind === SHIPPER_KIND.AGRI)).toBe(true);
    const { min, max } = SHIPPER_CONFIG.bikeOrders.routeMeters;
    for (const { kind, meters } of routes) {
      expect(kind).not.toBe(SHIPPER_KIND.PASSENGER);
      expect(meters).toBeGreaterThanOrEqual(min);
      expect(meters).toBeLessThanOrEqual(max);
    }
  });

  it("cước giảm dần theo thứ tự đơn trong ngày và hạng xe theo loại xe", () => {
    expect(shipperFarePct(SHIPPER_CONFIG, 1)).toBe(1);
    expect(shipperFarePct(SHIPPER_CONFIG, 15)).toBe(1);
    expect(shipperFarePct(SHIPPER_CONFIG, 16)).toBe(0.5);
    expect(shipperFarePct(SHIPPER_CONFIG, 31)).toBe(0.2);
    expect(shipperClassForVehicle(VEHICLES.bicycle!)).toBe("BIKE");
    expect(shipperClassForVehicle(VEHICLES.ebike!)).toBe("MOTO");
    expect(shipperClassForVehicle(VEHICLES.car!)).toBe("CAR");
    // Config cũ đã publish còn dailyLimit, chưa có fareTiers vẫn đọc được
    const { fareTiers: _f, registrationFeeXu: _r, rankUpFeeXu: _u, gardenOrderShare: _g, ...old } = SHIPPER_CONFIG;
    expect(parseConfigPayload("shipper", { ...old, dailyLimit: 15 })).toMatchObject({
      fareTiers: SHIPPER_CONFIG.fareTiers,
      gardenOrderShare: SHIPPER_CONFIG.gardenOrderShare,
    });
  });

  it("phân loại phương tiện bằng thuộc tính xe", () => {
    expect(shipperVehicleAllowed("bicycle", VEHICLES.bicycle!)).toBe(true);
    expect(shipperVehicleAllowed("motorbike", VEHICLES.bicycle!)).toBe(false);
    expect(shipperVehicleAllowed("motorbike", VEHICLES.ebike!)).toBe(true);
    expect(shipperVehicleAllowed("motorbike", VEHICLES.motorbike!)).toBe(true);
    expect(shipperVehicleAllowed("motorbike", VEHICLES.car!)).toBe(true);
  });

  it("sinh tuyến từ POI đã mở, đúng loại điểm đón và trong khoảng độ dài", () => {
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const routes = pickShipperRoutes(SHIPPER_CONFIG, 18, SHIPPER_CLASS.MOTO, 2, random);
    const open = new Set(POIS.filter((p) => p.minLevel <= 18).map((p) => p.code));
    for (const kind of Object.values(SHIPPER_KIND))
      expect(routes.filter((r) => r.kind === kind).length, kind).toBeGreaterThan(0);
    for (const r of routes) {
      expect(open.has(r.pickupPoi) && open.has(r.dropoffPoi)).toBe(true);
      expect(r.pickupPoi).not.toBe(r.dropoffPoi);
      const pool = SHIPPER_CONFIG.rules[r.kind].pickupPois;
      if (pool.length) expect(pool).toContain(r.pickupPoi);
      expect(r.meters).toBeGreaterThanOrEqual(SHIPPER_CONFIG.routeMeters.min);
      expect(r.meters).toBeLessThanOrEqual(SHIPPER_CONFIG.routeMeters.max);
    }
    // showroom ô tô mở ở cấp 25 nên không được ra ở cấp 18
    expect(routes.some((r) => r.dropoffPoi === "showroom_oto" || r.pickupPoi === "showroom_oto")).toBe(false);
  });

  it("đọc được config cũ đã publish (còn 6 tuyến cố định, thiếu trường mới)", () => {
    const { routeMeters: _m, maintenanceNoPenalty: _n, missionRewards: _q,
      incidentChance: _chance, incidents: _incidents, ...old } = SHIPPER_CONFIG;
    const legacy = {
      ...old,
      rules: Object.fromEntries(
        Object.entries(old.rules).map(([k, { baseXu: _b, pickupPois: _p, ...r }]) => [k, r]),
      ),
      routes: [{ code: "x", kind: "AGRI", pickupPoi: "cho_troi", dropoffPoi: "quan_an_vat", baseXu: 80 }],
    };
    const parsed = ShipperSchema.parse(legacy);
    expect(parsed.routeMeters).toEqual({ min: 300, max: 1500 });
    expect(parsed.rules.AGRI.pickupPois).toEqual([]);
    expect(parsed.missionRewards).toEqual(SHIPPER_CONFIG.missionRewards);
    expect(parsed.incidentChance).toBe(SHIPPER_CONFIG.incidentChance);
    expect(parsed.incidents).toEqual(SHIPPER_CONFIG.incidents);
  });
});
