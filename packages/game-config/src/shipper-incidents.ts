import { z } from "zod";

export const SHIPPER_INCIDENT = {
  EXTRA_STOP: "EXTRA_STOP",
  BULKY: "BULKY",
  LATE_CUSTOMER: "LATE_CUSTOMER",
  SLOW_KITCHEN: "SLOW_KITCHEN",
  CHANGE_DROPOFF: "CHANGE_DROPOFF",
  RAIN_COVER: "RAIN_COVER",
  NO_SHOW: "NO_SHOW",
  CARSICK: "CARSICK",
} as const;
export type ShipperIncidentCode =
  (typeof SHIPPER_INCIDENT)[keyof typeof SHIPPER_INCIDENT];
const kinds = z.enum(["AGRI", "FOOD", "PASSENGER"]);
const goods = ["AGRI", "FOOD"] as const;
const money = z.number().int().min(0).max(10_000);
const seconds = z.number().int().min(1).max(600);
const stars = z.number().int().min(0).max(4);
const chance = z.number().min(0).max(1);
const common = z.object({
  kinds: z
    .array(kinds)
    .min(1)
    .max(3)
    .default([...goods]),
  weight: z.number().min(0).max(100).default(1),
});

export const ShipperIncidentsSchema = z
  .object({
    EXTRA_STOP: common
      .extend({
        accept: z
          .object({ bonusXu: money.default(15), bonusStars: stars.default(1) })
          .strict()
          .default({}),
        refuse: z
          .object({ tipLossXu: money.default(3) })
          .strict()
          .default({}),
      })
      .strict()
      .default({}),
    BULKY: common
      .extend({
        accept: z
          .object({
            bonusXu: money.default(10),
            speedMps: z.number().min(1).max(15).default(4),
            extraSeconds: seconds.default(30),
          })
          .strict()
          .default({}),
      })
      .strict()
      .default({}),
    LATE_CUSTOMER: common
      .extend({
        accept: z
          .object({
            waitSeconds: seconds.max(180).default(90),
            maxSeconds: seconds.max(180).default(180),
            waitXuPerMin: money.default(8),
            absentChance: chance.default(0.15),
          })
          .strict()
          .refine((v) => v.waitSeconds <= v.maxSeconds)
          .default({}),
      })
      .strict()
      .default({}),
    SLOW_KITCHEN: common
      .extend({
        kinds: z.array(kinds).min(1).max(3).default(["FOOD"]),
        accept: z
          .object({
            waitSeconds: seconds.default(15),
            extraSeconds: seconds.default(30),
            bonusXu: money.default(8),
          })
          .strict()
          .refine((v) => v.extraSeconds >= v.waitSeconds)
          .default({}),
      })
      .strict()
      .default({}),
    CHANGE_DROPOFF: common
      .extend({
        refuse: z
          .object({ starLoss: stars.default(1) })
          .strict()
          .default({}),
      })
      .strict()
      .default({}),
    RAIN_COVER: common
      .extend({
        accept: z
          .object({ tipBonusXu: money.default(5) })
          .strict()
          .default({}),
        refuse: z
          .object({ tipLossXu: money.default(5) })
          .strict()
          .default({}),
      })
      .strict()
      .default({}),
    NO_SHOW: common
      .extend({
        accept: z
          .object({
            noShowWaitSeconds: seconds.min(2).default(20),
            compensationPct: chance.default(0.5),
          })
          .strict()
          .default({}),
      })
      .strict()
      .default({}),
    CARSICK: common
      .extend({
        kinds: z.array(kinds).min(1).max(3).default(["PASSENGER"]),
        accept: z
          .object({
            restSeconds: seconds.max(15).default(15),
            bonusStars: stars.default(1),
            tipBonusXu: money.default(5),
          })
          .strict()
          .default({}),
        refuse: z
          .object({ starLoss: stars.default(1) })
          .strict()
          .default({}),
      })
      .strict()
      .default({}),
  })
  .strict()
  .default({});

export const SHIPPER_WAIT_GRACE_SECONDS = 60;
export const SHIPPER_NO_SHOW_CALLS = 2;
