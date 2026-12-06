import { describe, expect, it } from "vitest";
import { SHIPPER_CONFIG, SHIPPER_KIND } from "@avoria/game-config";
import {
  isShipperGardenOrder,
  shipperDeadlineSeconds,
  shipperDistance,
  shipperExpired,
  shipperRank,
  shipperRewardXu,
} from "../src/shipper";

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
