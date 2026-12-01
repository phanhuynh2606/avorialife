import { describe, expect, it } from "vitest";
import { SHIPPER_CONFIG, SHIPPER_KIND } from "@avoria/game-config";
import {
  shipperDeadlineSeconds,
  shipperDistance,
  shipperExpired,
  shipperRank,
  shipperRewardXu,
} from "../src/shipper";

describe("Shipper", () => {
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

  it("mở VIP đúng ngưỡng, hoàn giá hàng và tính thưởng VIP/boa", () => {
    expect(shipperRank(99, 100)).toBe("NORMAL");
    expect(shipperRank(100, 100)).toBe("VIP");
    const quote = {
      baseXu: 80,
      distanceM: 101,
      xuPerMeter: 0.6,
      goodsXu: 20,
      multiplier: 1.8,
      tipPct: 0.2,
      tipBefore: 0.5,
    };
    expect(shipperRewardXu(quote)).toBe(274);
    expect(shipperRewardXu(quote, 44_999, 90_000)).toBe(325);
    expect(shipperRewardXu(quote, 45_000, 90_000)).toBe(274);
  });

  it("hoàn đúng giá hàng dù áp dụng cả VIP và tiền boa", () => {
    const fee = {
      baseXu: 80,
      distanceM: 100,
      xuPerMeter: 0.6,
      multiplier: 1.8,
      tipPct: 0.2,
      tipBefore: 0.5,
    };
    const withGoods = shipperRewardXu(
      { ...fee, goodsXu: 1_000 },
      10_000,
      90_000,
    );
    const withoutGoods = shipperRewardXu(
      { ...fee, goodsXu: 0 },
      10_000,
      90_000,
    );
    expect(withGoods - withoutGoods).toBe(1_000);
  });

  it("từ chối tại chính thời điểm hết hạn", () => {
    expect(shipperExpired(999, 1000)).toBe(false);
    expect(shipperExpired(1000, 1000)).toBe(true);
  });
});
