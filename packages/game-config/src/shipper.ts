import { z } from "zod";
import { POIS } from "./hanoi-world";
import type { VehicleDef } from "./world";

export const SHIPPER_KIND = {
  AGRI: "AGRI",
  FOOD: "FOOD",
  PASSENGER: "PASSENGER",
} as const;
export const SHIPPER_VEHICLE_TIER = {
  BICYCLE: "bicycle",
  MOTORBIKE: "motorbike",
} as const;
const { AGRI, FOOD, PASSENGER } = SHIPPER_KIND;
const { BICYCLE, MOTORBIKE } = SHIPPER_VEHICLE_TIER;
const positiveInt = z.number().int().positive().max(1_000_000);
const reward = z
  .object({ xu: positiveInt, xp: positiveInt, reputation: positiveInt })
  .strict();
const rule = z
  .object({
    minSeconds: positiveInt,
    xuPerMeter: z.number().positive().max(100),
  })
  .strict();
const poi = z
  .string()
  .refine((code) => POIS.some((p) => p.code === code), "POI không tồn tại");
const route = z
  .object({
    code: z.string().min(1).max(64),
    kind: z.enum([AGRI, FOOD, PASSENGER]),
    pickupPoi: poi,
    dropoffPoi: poi,
    baseXu: positiveInt,
  })
  .strict()
  .refine(
    (r) => r.pickupPoi !== r.dropoffPoi,
    "Điểm đón và giao phải khác nhau",
  );

export const ShipperSchema = z
  .object({
    unlockLevel: positiveInt.max(50),
    vipReputation: positiveInt,
    dailyLimit: positiveInt,
    boardRefreshSeconds: positiveInt,
    cancelCooldownSeconds: positiveInt,
    timeMultiplier: z.number().min(1).max(10),
    tipPct: z.number().min(0).max(1),
    tipBefore: z.number().gt(0).lt(1),
    goodsQuantity: positiveInt.max(99),
    normal: reward.omit({ xu: true }),
    vip: reward
      .omit({ xu: true })
      .extend({ multiplier: z.number().min(1).max(10) }),
    firstTrip: reward,
    rules: z
      .object({
        [AGRI]: rule.extend({ minVehicleTier: z.literal(BICYCLE) }),
        [FOOD]: rule.extend({ minVehicleTier: z.literal(BICYCLE) }),
        [PASSENGER]: rule.extend({ minVehicleTier: z.literal(MOTORBIKE) }),
      })
      .strict(),
    routes: z.array(route).length(6),
  })
  .strict()
  .refine(
    (cfg) =>
      new Set(cfg.routes.map((r) => r.code)).size === cfg.routes.length &&
      Object.values(SHIPPER_KIND).every(
        (kind) => cfg.routes.filter((r) => r.kind === kind).length === 2,
      ),
    {
      path: ["routes"],
      message: "Cần hai tuyến mỗi loại và mã tuyến duy nhất",
    },
  );

export type ShipperConfig = z.infer<typeof ShipperSchema>;
export type ShipperVehicleTier =
  (typeof SHIPPER_VEHICLE_TIER)[keyof typeof SHIPPER_VEHICLE_TIER];

export function shipperVehicleAllowed(
  tier: ShipperVehicleTier,
  vehicle?: Pick<VehicleDef, "kind">,
): boolean {
  return (
    !!vehicle &&
    (tier === BICYCLE || vehicle.kind === "motorbike" || vehicle.kind === "car")
  );
}

export const SHIPPER_CONFIG: ShipperConfig = {
  unlockLevel: 18,
  vipReputation: 100,
  dailyLimit: 15,
  boardRefreshSeconds: 600,
  cancelCooldownSeconds: 300,
  timeMultiplier: 1.8,
  tipPct: 0.2,
  tipBefore: 0.5,
  goodsQuantity: 1,
  normal: { xp: 35, reputation: 5 },
  vip: { xp: 70, reputation: 15, multiplier: 1.8 },
  firstTrip: { xu: 200, xp: 50, reputation: 20 },
  rules: {
    [AGRI]: { minSeconds: 90, xuPerMeter: 0.6, minVehicleTier: BICYCLE },
    [FOOD]: { minSeconds: 90, xuPerMeter: 0.6, minVehicleTier: BICYCLE },
    [PASSENGER]: { minSeconds: 75, xuPerMeter: 1, minVehicleTier: MOTORBIKE },
  },
  routes: [
    {
      code: "market-food",
      kind: AGRI,
      pickupPoi: "cho_troi",
      dropoffPoi: "quan_an_vat",
      baseXu: 80,
    },
    {
      code: "market-tea",
      kind: AGRI,
      pickupPoi: "cho_troi",
      dropoffPoi: "tra_da_ba_tu",
      baseXu: 100,
    },
    {
      code: "food-square",
      kind: FOOD,
      pickupPoi: "quan_an_vat",
      dropoffPoi: "quang_truong",
      baseXu: 120,
    },
    {
      code: "tea-culture",
      kind: FOOD,
      pickupPoi: "tra_da_ba_tu",
      dropoffPoi: "nha_van_hoa",
      baseXu: 160,
    },
    {
      code: "square-showroom",
      kind: PASSENGER,
      pickupPoi: "quang_truong",
      dropoffPoi: "showroom_oto",
      baseXu: 150,
    },
    {
      code: "culture-station",
      kind: PASSENGER,
      pickupPoi: "nha_van_hoa",
      dropoffPoi: "cay_xang_2",
      baseXu: 220,
    },
  ],
};
