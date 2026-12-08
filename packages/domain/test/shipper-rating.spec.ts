import {
  serviceLots,
  SHIPPER_CONFIG,
  SHIPPER_REVIEW_LINES,
  ShipperSchema,
} from "@avoria/game-config";
import { expect, it } from "vitest";
import {
  rateShipperDelivery,
  SHIPPER_DRIVING_FAULT,
  shipperDrivingFaults,
  shipperPromisedAt,
  shipperRatingTip,
} from "../src/shipper-rating";

function rateTrip(meters: number[], completedAt: number) {
  const samples = meters.map((distance, i) => ({
    at: i * SHIPPER_CONFIG.arrivalSampleMs,
    x: 0,
    y: 0,
    meters: distance,
    cityVisit: "city",
    vehicle: "bicycle",
  }));
  const faults = new Map<string, number>();
  for (let i = 1; i < samples.length; i++) {
    for (const fault of shipperDrivingFaults(
      samples.slice(Math.max(0, i - 2), i + 1).reverse(),
      SHIPPER_CONFIG,
    )) {
      faults.set(fault, (faults.get(fault) ?? 0) + 1);
    }
  }
  return rateShipperDelivery(
    Object.fromEntries(faults),
    completedAt <= shipperPromisedAt(0, 90_000, SHIPPER_CONFIG),
    SHIPPER_CONFIG,
    () => 0,
  );
}

it("chấm 5 sao khi chạy êm đúng giờ; phanh gấp nhiều lần và trễ hẹn làm tụt sao", () => {
  expect(rateTrip([0, 1, 2, 3, 4, 5, 6, 7], 72_000)).toEqual({
    stars: 5,
    review: SHIPPER_REVIEW_LINES.perfect[0],
  });
  const roughTrip = rateTrip([0, 5, 5, 10, 10, 15, 15], 85_000);
  expect(roughTrip.stars).toBeLessThanOrEqual(3);
  expect(SHIPPER_REVIEW_LINES.rough).toContain(roughTrip.review);
  expect(SHIPPER_REVIEW_LINES.late).toContain(
    rateTrip([0, 1, 2, 3], 85_000).review,
  );
});

it("nhận xét va chạm khi va chạm là lỗi nặng nhất; phản ánh tốc độ khi chỉ chạy quá nhanh", () => {
  const crash = rateShipperDelivery(
    { [SHIPPER_DRIVING_FAULT.CRASH]: 2 },
    false,
    SHIPPER_CONFIG,
    () => 0,
  );
  const speeding = rateTrip([0, 5, 10, 15], 72_000);
  expect(SHIPPER_REVIEW_LINES.crash).toContain(crash.review);
  expect(SHIPPER_REVIEW_LINES.speeding).toContain(speeding.review);
});

it("boa theo sao chỉ nhân lên cước và giảm theo bậc cước", () => {
  expect(
    [1, 2, 3, 4, 5].map((stars) =>
      shipperRatingTip(140, 0.5, stars, SHIPPER_CONFIG),
    ),
  ).toEqual([0, 0, 0, 7, 14]);
});

it("tính sai mã theo tỷ lệ và áp cấu hình từ chối trước khi quy ra sao", () => {
  const cfg = {
    ...SHIPPER_CONFIG,
    refuseCourtesyLoss: 0.6,
    ratingRules: {
      ...SHIPPER_CONFIG.ratingRules,
      starThresholds: [0.45, 0.6, 0.75, 0.95] as [
        number,
        number,
        number,
        number,
      ],
    },
  };
  const rate = (wrongPinShare: number, refusedIncident = false) =>
    rateShipperDelivery({}, true, cfg, () => 0, {
      wrongPinShare,
      refusedIncident,
      bonusStars: 0,
    });
  expect(rate(1 / 3)).toMatchObject({
    stars: 5,
    review: SHIPPER_REVIEW_LINES.wrong_code[0],
  });
  expect(rate(1)).toMatchObject({
    stars: 4,
    review: SHIPPER_REVIEW_LINES.wrong_code[0],
  });
  expect(rate(0, true)).toMatchObject({
    stars: 4,
    review: SHIPPER_REVIEW_LINES.incident_declined[0],
  });
  expect(rate(1, true)).toEqual(rate(1));
  const crash = rateShipperDelivery(
    { [SHIPPER_DRIVING_FAULT.CRASH]: 1 },
    true,
    cfg,
    () => 0,
    { wrongPinShare: 1, refusedIncident: false, bonusStars: 0 },
  );
  expect(SHIPPER_REVIEW_LINES.crash).toContain(crash.review);
});

it("tính lỗi chạy lên vỉa hè, bỏ qua đi chậm và không nối mẫu giữa hai lượt vào phố", () => {
  const [x, y] = serviceLots.quan_an_vat;
  const from = {
    x,
    y,
    at: 0,
    meters: 0,
    cityVisit: "city",
    vehicle: "bicycle",
  };
  const to = { ...from, at: 500, meters: 1 };
  expect(shipperDrivingFaults([to, from], SHIPPER_CONFIG)).toEqual([
    SHIPPER_DRIVING_FAULT.SIDEWALK,
  ]);
  expect(
    shipperDrivingFaults([{ ...to, meters: 0.5 }, from], SHIPPER_CONFIG),
  ).toEqual([]);
  expect(
    shipperDrivingFaults(
      [{ ...to, cityVisit: "reconnected" }, from],
      SHIPPER_CONFIG,
    ),
  ).toEqual([]);
});

it("config cũ có bộ sao mặc định, đồng thời từ chối tổng trọng số sai", () => {
  const {
    ratingRules,
    ratingWeights,
    ratingPenalties,
    ratingWindow,
    tipByStars,
    vipMinRating,
    reviewLines,
    ...legacy
  } = SHIPPER_CONFIG;
  const updated = ShipperSchema.parse({
    ...legacy,
    tipPct: 0.2,
    tipBefore: 0.5,
  });
  expect(updated).toMatchObject({
    ratingRules,
    ratingWeights,
    ratingPenalties,
    ratingWindow,
    tipByStars,
    vipMinRating,
    reviewLines,
  });
  expect(
    ShipperSchema.safeParse({
      ...legacy,
      ratingWeights: { ...ratingWeights, safety: 0.8 },
    }).success,
  ).toBe(false);
});

it("dừng sững áp vật cản tính là va chạm, phanh gấp giữa đường vẫn là phanh", () => {
  // Vết QA 09/12: xe 5,5 m/s lao vào mặt tiền cạnh Trạm Sạc Hàng Trống rồi đứng yên, biên nhận chỉ ghi phanh gấp.
  const stopAt = (x: number, y: number) => {
    const dir = { x: 0.61, y: -0.79 };
    const sample = (back: number, meters: number, at: number) => ({
      at, x: x - dir.x * back, y: y - dir.y * back, meters, cityVisit: "city", vehicle: "bicycle",
    });
    const ms = SHIPPER_CONFIG.arrivalSampleMs;
    return shipperDrivingFaults([sample(0, 2.77, 2 * ms), sample(0.02, 2.75, ms), sample(2.77, 0, 0)], SHIPPER_CONFIG);
  };
  expect(stopAt(130.7, 637.18)).toContain(SHIPPER_DRIVING_FAULT.CRASH);
  expect(stopAt(130.7, 637.18)).not.toContain(SHIPPER_DRIVING_FAULT.BRAKE);
  expect(stopAt(122.2, 647.37)).toContain(SHIPPER_DRIVING_FAULT.BRAKE);
  expect(stopAt(122.2, 647.37)).not.toContain(SHIPPER_DRIVING_FAULT.CRASH);
});
