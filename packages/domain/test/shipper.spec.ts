import { describe, expect, it } from "vitest";
import { SHIPPER_CAR_KIND, ShipperOfferSchema } from "@avoria/contracts";
import { DEFAULT_GAMEPLAY_CONFIG, SHIPPER_CLASS, SHIPPER_CONFIG, SHIPPER_KIND, SHIPPER_MISSION, pickShipperRoutes, shipperMissionRoute } from "@avoria/game-config";
import {
  isShipperGardenOrder,
  makeShipperCarOffer,
  shipperDeadlineSeconds,
  shipperDistance,
  shipperExpired,
  shipperRank,
  shipperRewardXu,
  shipperStoppedAt,
  shipperMissionAllowed,
  shipperMissionDelivery,
} from "../src/shipper";

it("chỉ sinh đơn riêng trên ô tô đúng hạng và dùng tỉ lệ, cước và XP từ cấu hình", () => {
  const cfg = SHIPPER_CONFIG;
  const { car, motorbike } = DEFAULT_GAMEPLAY_CONFIG.vehicles;
  let seed = 42;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const routes = pickShipperRoutes(cfg, car.unlockLevel, SHIPPER_CLASS.CAR, 2, random);
  const offers = routes.map((route) => ShipperOfferSchema.parse({
    ...route, distanceM: route.meters, id: "806f269d-891c-4058-85bf-c25cccf45a4f",
    minVehicleTier: "motorbike", vip: true, item: null,
    durationSeconds: 90, rewardXu: 1, xp: 70, reputation: 1,
  }));
  expect(makeShipperCarOffer(cfg, SHIPPER_CLASS.MOTO, car, offers, () => 0)).toBeUndefined();
  expect(makeShipperCarOffer(cfg, SHIPPER_CLASS.CAR, motorbike, offers, () => 0)).toBeUndefined();
  const generate = (draw: number) => {
    const rolls = [draw, draw];
    return makeShipperCarOffer(cfg, SHIPPER_CLASS.CAR, car, offers, () => rolls.shift() ?? 0.9);
  };
  expect(generate(cfg.carOrders.carOfferChance)).toBeUndefined();
  const group = generate(0)!;
  expect(group).toMatchObject({ kind: SHIPPER_CAR_KIND.GROUP, vip: false, xp: cfg.normal.xp,
    carOrder: { passengers: cfg.carOrders.maxPassengers, multiplier: cfg.carOrders.groupMultiplier } });
  expect(group.rewardXu).toBe(Math.round((100 + Math.round(group.distanceM * 0.5)) * 1.5));
  const bulkyCfg = { ...cfg, carOrders: { ...cfg.carOrders, carOfferChance: 1, groupShare: 0 } };
  const bulky = makeShipperCarOffer(bulkyCfg, SHIPPER_CLASS.CAR, car, offers, () => 0.99)!;
  expect(bulky).toMatchObject({ kind: SHIPPER_CAR_KIND.BULKY, item: null, xp: cfg.normal.xp,
    carOrder: { cargo: cfg.carOrders.cargoNames.at(-1), multiplier: cfg.carOrders.bulkyMultiplier } });
  expect(bulky.rewardXu).toBe(Math.round((100 + Math.round(bulky.distanceM * 0.5)) * 1.8));
});

it("buộc luyện ba chuyến liên tiếp và chỉ mở đơn thường sau M4", () => {
  const { M3, M4, M5 } = SHIPPER_MISSION;
  expect(shipperMissionDelivery(M3, 2, M3, 3)).toEqual({ step: M3, streak: 0 });
  expect(shipperMissionDelivery(M3, 2, M3, 4)).toEqual({ step: M4, streak: 3 });
  expect(shipperMissionDelivery(M4, 3, M4, 5)).toEqual({ step: M4, streak: 3 });
  expect(shipperMissionAllowed(M4, undefined, SHIPPER_CLASS.BIKE)).toBe(false);
  expect(shipperMissionAllowed(M5, undefined, SHIPPER_CLASS.BIKE)).toBe(true);
  expect(shipperMissionAllowed(M5, M5, SHIPPER_CLASS.BIKE)).toBe(false);
  expect(shipperMissionAllowed(M5, M5, SHIPPER_CLASS.MOTO)).toBe(true);
  expect(shipperMissionRoute(M5).meters).toBeGreaterThan(0);
});

describe("Dừng xe tại điểm Shipper", () => {
  const cfg = SHIPPER_CONFIG;
  const point = { x: 10, y: 20 };
  const cityVisit = "chuyen-vao-pho";
  const now = 10_000;
  const intervals = Math.ceil((cfg.arrivalHoldSeconds * 1000) / cfg.arrivalSampleMs);
  const step = (cfg.arrivalMaxSpeed * cfg.arrivalSampleMs) / 1000;
  const samples = Array.from({ length: intervals + 1 }, (_, i) => ({
    ...point,
    at: now - i * cfg.arrivalSampleMs,
    cityVisit,
    meters: (intervals - i) * step,
  }));
  const stopped = (path: typeof samples) =>
    shipperStoppedAt(path, point, cityVisit, 0, now, cfg);

  it("lướt qua không dừng bị từ chối", () => {
    expect(stopped(samples.map((p, i) => ({
      ...p, x: p.x - i * step * 2, meters: p.meters * 2,
    })))).toBe(false);
  });

  it("chấp nhận dừng đủ lâu trong vùng ở tốc độ cho phép", () => {
    expect(stopped(samples)).toBe(true);
  });

  it("từ chối khi thời gian dừng chưa đủ", () => {
    expect(stopped(samples.slice(0, -1))).toBe(false);
  });

  it("từ chối dù dừng đủ lâu nếu ở ngoài vùng", () => {
    expect(stopped(samples.map((p) => ({ ...p, x: p.x + cfg.arrivalRadiusM + 1 })))).toBe(false);
  });

  it("từ chối quãng đường âm, giảm dần hoặc NaN và vị trí nhảy cóc", () => {
    expect(stopped(samples.map((p) => ({ ...p, meters: p.meters - 10 })))).toBe(false);
    const [latest, ...earlier] = samples;
    expect(stopped([{ ...latest!, meters: 0 }, ...earlier])).toBe(false);
    expect(stopped([{ ...latest!, meters: NaN }, ...earlier])).toBe(false);
    expect(stopped([{ ...latest!, x: point.x + step * 2 }, ...earlier])).toBe(false);
  });
});

describe("Shipper", () => {
  it("chọn nguồn hàng theo tỉ lệ, kể cả khi tắt hoặc bật cho mọi đơn", () => {
    expect(isShipperGardenOrder(0.249, SHIPPER_CONFIG)).toBe(true);
    expect(isShipperGardenOrder(0.25, SHIPPER_CONFIG)).toBe(false);
    expect(isShipperGardenOrder(0, { gardenOrderShare: 0 })).toBe(false);
    expect(isShipperGardenOrder(0.999, { gardenOrderShare: 1 })).toBe(true);
  });

  it("đo chiều dài tuyến đường và tính thời hạn theo tốc độ từng loại xe", () => {
    expect(
      shipperDistance([
        { x: 0, y: 0 },
        { x: 3, y: 4 },
        { x: 3, y: 7 },
      ]),
    ).toBe(8);
    expect(
      shipperDeadlineSeconds(
        100,
        5,
        SHIPPER_CONFIG.rules.AGRI,
        SHIPPER_CONFIG.timeMultiplier,
      ),
    ).toBe(90);
    expect(
      shipperDeadlineSeconds(
        300,
        5,
        SHIPPER_CONFIG.rules.FOOD,
        SHIPPER_CONFIG.timeMultiplier,
      ),
    ).toBe(108);
    expect(
      shipperDeadlineSeconds(
        300,
        10,
        SHIPPER_CONFIG.rules.PASSENGER,
        SHIPPER_CONFIG.timeMultiplier,
      ),
    ).toBe(75);
    expect(
      shipperDeadlineSeconds(
        500,
        10,
        SHIPPER_CONFIG.rules[SHIPPER_KIND.PASSENGER],
        SHIPPER_CONFIG.timeMultiplier,
      ),
    ).toBe(90);
  });

  it("mở VIP khi đạt cả ngưỡng uy tín và sao trung bình", () => {
    expect(shipperRank(99, 5, SHIPPER_CONFIG)).toBe("NORMAL");
    expect(shipperRank(100, null, SHIPPER_CONFIG)).toBe("NORMAL");
    expect(shipperRank(100, 4.49, SHIPPER_CONFIG)).toBe("NORMAL");
    expect(shipperRank(100, 4.5, SHIPPER_CONFIG)).toBe("VIP");
  });

  it("hoàn giá hàng và áp hệ số VIP lên cước", () => {
    const quote = {
      baseXu: 80,
      distanceM: 101,
      xuPerMeter: 0.6,
      goodsXu: 20,
      multiplier: 1.8,
    };
    expect(shipperRewardXu(quote)).toBe(274);
  });

  it("hoàn đúng giá hàng dù áp dụng hệ số VIP", () => {
    const fee = {
      baseXu: 80,
      distanceM: 100,
      xuPerMeter: 0.6,
      multiplier: 1.8,
    };
    const withGoods = shipperRewardXu({ ...fee, goodsXu: 1_000 });
    const withoutGoods = shipperRewardXu({ ...fee, goodsXu: 0 });
    expect(withGoods - withoutGoods).toBe(1_000);
  });

  it("từ chối tại chính thời điểm hết hạn", () => {
    expect(shipperExpired(999, 1000)).toBe(false);
    expect(shipperExpired(1000, 1000)).toBe(true);
  });
});
