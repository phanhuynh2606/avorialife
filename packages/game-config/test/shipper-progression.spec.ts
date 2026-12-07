import { expect, it } from "vitest";
import { shipperCareerTier, shipperProgressionFields, shipperWeekWindow } from "../src/shipper-progression";
import { z } from "zod";

it("đọc được config cũ và chỉ lên bậc khi đủ số đơn", () => {
  const schema = z.object(shipperProgressionFields);
  const { tiers, regularAfter, minTrips, regularGift } = schema.parse({});
  expect(tiers).toEqual([30, 150, 600, 2_000, 6_000]);
  expect([regularAfter, minTrips, regularGift.every]).toEqual([5, 10, 10]);
  expect(tiers.map((trips) => shipperCareerTier(trips - 1, tiers))).toEqual([0, 1, 2, 3, 4]);
  expect(tiers.map((trips) => shipperCareerTier(trips, tiers))).toEqual([1, 2, 3, 4, 5]);
  expect(schema.safeParse({ tiers: [30, 30, 600, 2_000, 6_000] }).success).toBe(false);
  expect(schema.safeParse({ regularGift: { seedCode: "gold" } }).success).toBe(false);
});

it("đổi tuần lúc 00:00 thứ Hai giờ Việt Nam", () => {
  const boundary = new Date("2026-12-06T17:00:00.000Z");
  expect(shipperWeekWindow(new Date(+boundary - 1)).end).toEqual(boundary);
  expect(shipperWeekWindow(boundary).start).toEqual(boundary);
});
