import { z } from "zod";
import { POIS, SHOP_SITES, findCityNavigationRoute, findCityRoute } from "./hanoi-world";
import { routeLength, SEED_SHOP_POI, SNACK_SHOP_POI, TEA_SHOP_POI, type VehicleDef } from "./world";
import { FISHING_CONFIG } from "./fishing";
import { DRIVING_LICENSE, DrivingExamConfigSchema, type DrivingLicense } from "./driving-exam";
import { SHIPPER_REVIEW_LINES, type ShipperReviewKey } from "./shipper-content";
import { ShipperIncidentsSchema } from "./shipper-incidents";
import { shipperEconomyFields } from "./shipper-economy";
import { shipperProgressionFields } from "./shipper-progression";

export const SHIPPER_TIRED_MESSAGE = "Bạn mệt rồi, ăn gì đó rồi chạy tiếp";

export const SHIPPER_KIND = {
  AGRI: "AGRI",
  FOOD: "FOOD",
  PASSENGER: "PASSENGER",
} as const;
export const SHIPPER_VEHICLE_TIER = {
  BICYCLE: "bicycle",
  MOTORBIKE: "motorbike",
  CAR: "car",
} as const;
/** Hạng hồ sơ tài xế: Đạp (mặc định) / Máy (bằng A1) / Ô tô (bằng B). */
export const SHIPPER_CLASS = { BIKE: "BIKE", MOTO: "MOTO", CAR: "CAR" } as const;
export type ShipperClass = (typeof SHIPPER_CLASS)[keyof typeof SHIPPER_CLASS];
const CLASS_ORDER: ShipperClass[] = ["BIKE", "MOTO", "CAR"];
/** Bằng lái bắt buộc để nâng lên hạng này. */
export const SHIPPER_CLASS_LICENSE: Record<Exclude<ShipperClass, "BIKE">, DrivingLicense> = { MOTO: DRIVING_LICENSE.A1, CAR: DRIVING_LICENSE.B };
/** Đăng ký nghề ở Văn phòng Phường, nhận đồ nghề ở tiệm xe Chú Bảy. */
export const SHIPPER_REGISTER_POI = "van_phong_phuong";
export const SHIPPER_GEAR_POI = "tiem_xe_dap";
export const SHIPPER_ARRIVAL_SAMPLING = { minMs: 250, maxMs: 1000 } as const;
export const SHIPPER_PRACTICE_STEP = { MOUNT: 0, DRIVE: 1, PARK: 2, APP: 3, COMPLETE: 4 } as const;
export const SHIPPER_MISSION = { M1: 1, M2: 2, M3: 3, M4: 4, M5: 5, COMPLETE: 6 } as const;
export const SHIPPER_MISSION_STREAK = { stars: 4, count: 3 } as const;
// Nút đồ thị cách cửa tiệm Chú Bảy khoảng 80 m theo tuyến xe hiện tại.
export const SHIPPER_PRACTICE_PARK = { x: 87.08, y: 872.12, radius: 2.5 };

/** Hạng tối thiểu để chạy đơn bằng loại xe này (xe điện tính như xe máy). */
export function shipperClassForVehicle(vehicle?: Pick<VehicleDef, "kind">): ShipperClass {
  if (vehicle?.kind === "car") return "CAR";
  return vehicle?.kind === "motorbike" || vehicle?.kind === "ebike" ? "MOTO" : "BIKE";
}
export const shipperClassAtLeast = (have: ShipperClass, need: ShipperClass) =>
  CLASS_ORDER.indexOf(have) >= CLASS_ORDER.indexOf(need);

/** Hệ số cước theo thứ tự đơn trong ngày game (đơn thứ `nth`, đếm từ 1). */
export function shipperFarePct(cfg: Pick<ShipperConfig, "fareTiers">, nth: number): number {
  return [...cfg.fareTiers].reverse().find((t) => nth >= t.fromOrder)?.pct ?? 1;
}

export function shipperDailyXpMilestone(cfg: Pick<ShipperConfig, "dailyXpMilestones">, nth: number) {
  return cfg.dailyXpMilestones.find(({ orders }) => orders === nth);
}

const { AGRI, FOOD, PASSENGER } = SHIPPER_KIND;
const missionRoutes = new Map<ShipperKind, Readonly<{ pickupPoi: string; dropoffPoi: string; kind: ShipperKind; meters: number }>>();
export function shipperMissionRoute(mission: number) {
  const kind = mission === SHIPPER_MISSION.M2 ? FOOD : mission === SHIPPER_MISSION.M5 ? PASSENGER : AGRI;
  const cached = missionRoutes.get(kind);
  if (cached) return cached;
  const pickupPoi = kind === FOOD ? SNACK_SHOP_POI : kind === PASSENGER ? SHIPPER_REGISTER_POI : SEED_SHOP_POI;
  const dropoffPoi = kind === PASSENGER ? FISHING_CONFIG.poi : TEA_SHOP_POI;
  const pickup = POIS.find((p) => p.code === pickupPoi)!;
  const dropoff = POIS.find((p) => p.code === dropoffPoi)!;
  const meters = routeLength(kind === PASSENGER
    ? findCityNavigationRoute(pickup.at, dropoff.at, true, dropoffPoi)
    : findCityRoute(pickup.at, dropoff.at, true));
  const result = { pickupPoi, dropoffPoi, kind, meters };
  missionRoutes.set(kind, result);
  return result;
}
const { BICYCLE, MOTORBIKE, CAR } = SHIPPER_VEHICLE_TIER;
const positiveInt = z.number().int().positive().max(1_000_000);
const routeMeters = z
  .object({ min: positiveInt, max: positiveInt })
  .strict()
  .refine((r) => r.min < r.max, "min phải nhỏ hơn max");
const BIKE_ORDERS = { routeMeters: { min: 80, max: 450 }, maxFeeXu: 60 };
// PO 21/12/2026: mở đơn xe máy/ô tô từ Lv10 (trước 18 ≈ 60 giờ chơi); giá xe là chặn mềm.
const MOTORBIKE_UNLOCK_LEVEL = 10;
const CAR_UNLOCK_LEVEL = 10;
const FARE_TIERS = [{ fromOrder: 1, pct: 1 }, { fromOrder: 11, pct: 0.5 }, { fromOrder: 31, pct: 0.1 }];
const DAILY_XP_MILESTONES = [{ orders: 5, xp: 50 }, { orders: 10, xp: 100 }, { orders: 20, xp: 200 }];
const DISTANCE_FARE = { baseXu: 100, xuPerMeter: 0.5 };
const PIN_WRONG_ATTEMPTS = 3;
const ratio = z.number().min(0).max(1);
export const TrafficSignalSchema = z.object({
  greenSeconds: positiveInt.max(300).default(30),
  yellowSeconds: positiveInt.max(30).default(3),
  allRedSeconds: positiveInt.max(30).default(2),
  redLightSpeedMps: z.number().nonnegative().max(50).default(2),
}).strict();
const reviewLines = z.array(z.string().trim().min(1).max(240)).min(1).max(12);
const ratingWeights = z.object({
  safety: ratio,
  punctuality: ratio,
  comfort: ratio,
  courtesy: ratio,
}).strict().refine(
  (weights) => Math.abs(Object.values(weights).reduce((sum, weight) => sum + weight, 0) - 1) < 1e-9,
  "Tổng trọng số phải bằng 1",
);
const reward = z
  .object({ xu: positiveInt, xp: positiveInt, reputation: positiveInt })
  .strict();
const missionReward = z.object({ xu: positiveInt, xp: positiveInt }).strict();
const poiList = z.array(z.string().refine((code) => POIS.some((p) => p.code === code), "POI không tồn tại")).max(30);
// Tuyến sinh động (FIX-02): điểm đón lấy trong pickupPois (rỗng = mọi POI đã mở), điểm giao là POI đã mở bất kỳ.
// Default để bản config cũ đã publish (chưa có các trường này) vẫn đọc được.
const rule = z
  .object({
    minSeconds: positiveInt,
    xuPerMeter: z.number().positive().max(100),
    baseXu: positiveInt.default(DISTANCE_FARE.baseXu),
    pickupPois: poiList.default([]),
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

const rideRange = z.object({ min: z.number().positive(), max: z.number().positive() }).strict()
  .refine(({ min, max }) => min <= max, "Mốc tối đa phải từ mốc tối thiểu trở lên");

const npcRide = z.object({
  openingXu: z.number().int().min(0).max(100_000).default(100),
  minimumXu: positiveInt.max(100_000).default(150),
  pricePerMeter: z.number().positive().max(100).default(0.5),
  instantMultiplier: z.number().min(1).max(10).default(2),
  freeBelowLevel: positiveInt.max(50).default(16),
  freeTripsPerDay: z.number().int().min(0).max(100).default(3),
  driverDistanceM: rideRange.default({ min: 150, max: 300 }),
  pickupWaitSeconds: rideRange.default({ min: 15, max: 40 }),
  driverSpeedMps: z.number().positive().max(35).default(11),
  // Tài xế dừng cạnh người chơi một lúc rồi mới chạy, để thấy rõ lúc lên xe.
  boardSeconds: z.number().min(0).max(10).default(1.5),
  rideCancelCooldownSeconds: positiveInt.max(3600).default(30),
}).strict().default({});

const shipperFields = z
  .object({
    npcRide,
    unlockLevel: positiveInt.max(50),
    motorbikeUnlockLevel: positiveInt.max(50).default(MOTORBIKE_UNLOCK_LEVEL),
    carUnlockLevel: positiveInt.max(50).default(CAR_UNLOCK_LEVEL),
    bikeOrders: z.object({ routeMeters, maxFeeXu: positiveInt }).strict().default(BIKE_ORDERS),
    vipReputation: positiveInt,
    vipMinRating: z.number().min(1).max(5).default(4.5),
    ratingWindow: positiveInt.max(50).default(50),
    ratingWeights: ratingWeights.default({ safety: 0.4, punctuality: 0.3, comfort: 0.2, courtesy: 0.1 }),
    refuseCourtesyLoss: ratio.default(1 / PIN_WRONG_ATTEMPTS),
    // Mặc định cân bằng chờ PO chốt, có thể điều chỉnh qua bản Published.
    trafficSignals: TrafficSignalSchema.default({}),
    ratingRules: z.object({
      onTimePct: z.number().gt(0).lt(1),
      speedLimitMps: z.number().positive().max(50),
      sidewalkSpeedMps: z.number().nonnegative().max(10),
      brakeMps2: z.number().positive().max(30),
      roughMps2: z.number().positive().max(30),
      // Phanh gấp tới dưới mức này mà đầu xe áp vật cản thì tính là đâm, bản Published cũ chưa có trường này.
      crashStopMps: z.number().nonnegative().max(5).default(0.5),
      collisionCooldownMs: positiveInt.max(10_000),
      starThresholds: z.tuple([ratio, ratio, ratio, ratio]).refine(
        (values) => values.every((value, i) => value > (values[i - 1] ?? 0)),
        "Ngưỡng từ 2 đến 5 sao phải tăng dần",
      ),
    }).strict().default({
      onTimePct: 0.8,
      speedLimitMps: 30 / 3.6,
      sidewalkSpeedMps: 1.5,
      brakeMps2: 6,
      roughMps2: 5,
      crashStopMps: 0.5,
      collisionCooldownMs: 1000,
      starThresholds: [0.45, 0.6, 0.75, 0.9],
    }),
    ratingPenalties: z.object({
      redLight: ratio.default(0.3), crash: ratio, sidewalk: ratio, brake: ratio, rough: ratio, speeding: ratio,
    }).strict().default({ redLight: 0.3, crash: 0.75, sidewalk: 0.15, brake: 0.15, rough: 0.15, speeding: 0.1 }),
    tipByStars: z.tuple([ratio, ratio, ratio, ratio, ratio]).refine(
      (values) => values.every((value, i) => value >= (values[i - 1] ?? 0)),
      "Tỉ lệ boa phải tăng hoặc giữ nguyên theo số sao",
    ).default([0, 0, 0, 0.1, 0.2]),
    reviewLines: z.record(z.string().refine(
      (key): key is ShipperReviewKey => Object.hasOwn(SHIPPER_REVIEW_LINES, key),
      "Loại nhận xét không hợp lệ",
    ), reviewLines).default(SHIPPER_REVIEW_LINES),
    /** @deprecated thay bằng fareTiers; giữ để đọc config đã publish. */
    dailyLimit: positiveInt.optional(),
    /** Cước giảm dần theo số đơn trong ngày game thay cho chặn cứng (đơn thứ fromOrder trở đi nhận pct cước). */
    fareTiers: z
      .array(z.object({ fromOrder: positiveInt, pct: z.number().gt(0).max(1) }).strict())
      .min(1)
      .max(10)
      .refine((t) => t[0]!.fromOrder === 1 && t.every((x, i) => !i || x.fromOrder > t[i - 1]!.fromOrder), "fromOrder phải bắt đầu từ 1 và tăng dần")
      .default(FARE_TIERS),
    dailyXpMilestones: z.array(z.object({ orders: positiveInt, xp: positiveInt }).strict()).max(10)
      .refine((milestones) => milestones.every((m, i) => !i || m.orders > milestones[i - 1]!.orders), "Mốc số đơn phải tăng dần")
      .default(DAILY_XP_MILESTONES),
    /** Phí giấy phép đăng ký nghề ở Văn phòng Phường. */
    registrationFeeXu: z.number().int().min(0).max(1_000_000).default(100),
    /** Phí nâng hạng hồ sơ sau khi có bằng lái. */
    rankUpFeeXu: z
      .object({ MOTO: z.number().int().min(0).max(1_000_000), CAR: z.number().int().min(0).max(1_000_000) })
      .strict()
      .default({ MOTO: 500, CAR: 1500 }),
    drivingExam: DrivingExamConfigSchema,
    boardRefreshSeconds: positiveInt,
    parcel: z.object({
      unlockLevel: positiveInt.default(10),
      openingXu: positiveInt.max(100_000).default(100),
      xuPerMeter: z.number().min(0).max(100).default(0.5),
      feePct: ratio.default(0.1),
      offerSeconds: z.number().int().min(120).max(180).default(150),
      pairDailyLimit: positiveInt.default(3),
      botMinSeconds: positiveInt.max(180).default(60),
      botMaxSeconds: positiveInt.max(600).default(180),
    }).strict().refine((v) => v.botMinSeconds <= v.botMaxSeconds).default({}),
    cancelCooldownSeconds: positiveInt,
    offerLeaseSeconds: positiveInt.max(120).default(15),
    carOrders: z.object({
      carOfferChance: ratio.default(0.4),
      groupShare: ratio.default(0.5),
      groupMultiplier: z.number().min(1).max(10).default(1.5),
      bulkyMultiplier: z.number().min(1).max(10).default(1.8),
      groupSeconds: positiveInt.max(12).default(10),
      minPassengers: positiveInt.min(2).max(4).default(2),
      maxPassengers: positiveInt.min(2).max(4).default(4),
      bulkySteps: positiveInt.max(10).default(2),
      bulkySeconds: positiveInt.max(12).default(5),
      cargoNames: z.array(z.string().trim().min(1).max(64)).min(1).max(20).default(["Tủ", "Nệm", "Thùng lớn"]),
    }).strict().refine((cfg) => cfg.minPassengers <= cfg.maxPassengers, {
      path: ["maxPassengers"], message: "Số khách tối đa phải từ số khách tối thiểu trở lên",
    }).default({}),
    skipBackoffSeconds: positiveInt.max(120).default(5),
    arrivalRadiusM: z.number().positive().max(100).default(25),
    arrivalMaxSpeed: z.number().nonnegative().max(5).default(0.5),
    arrivalHoldSeconds: z.number().positive().max(10).default(2),
    fullHandoffMissions: z.array(z.number().int().min(SHIPPER_MISSION.M1).max(SHIPPER_MISSION.M5))
      .default([SHIPPER_MISSION.M1, SHIPPER_MISSION.M2]),
    arrivalSampleMs: positiveInt.min(SHIPPER_ARRIVAL_SAMPLING.minMs).max(SHIPPER_ARRIVAL_SAMPLING.maxMs).default(500),
    arrivalBufferSize: positiveInt.min(64).max(512).default(240),
    prepSeconds: positiveInt.min(10).max(60).default(10),
    handoffRadiusM: z.number().positive().max(10).default(2.5),
    pinWrongAttempts: positiveInt.max(10).default(PIN_WRONG_ATTEMPTS),
    /** @deprecated Cấu hình cũ trừ sao trực tiếp. */
    pinStarPenalty: positiveInt.max(4).optional(),
    incidentChance: ratio.default(0.25),
    incidents: ShipperIncidentsSchema,
    energyPerOrder: positiveInt.max(100).default(4),
    ...shipperEconomyFields,
    ...shipperProgressionFields,
    timeMultiplier: z.number().min(1).max(10),
    /** @deprecated Chỉ giữ để đọc config đã publish. */
    tipPct: ratio.optional(),
    tipBefore: z.number().gt(0).lt(1).optional(),
    goodsQuantity: positiveInt.max(99),
    gardenOrderShare: z.number().min(0).max(1).default(0.25),
    normal: reward.omit({ xu: true }),
    vip: reward
      .omit({ xu: true })
      .extend({ multiplier: z.number().min(1).max(10) }),
    firstTrip: reward,
    missionRewards: z.object({
      m2: missionReward.default({ xu: 80, xp: 30 }),
      m3: z.object({ xu: positiveInt }).strict().default({ xu: 150 }),
      training: missionReward.default({ xu: 30, xp: 20 }),
      m5: missionReward.default({ xu: 300, xp: 60 }),
    }).strict().default({}),
    rules: z
      .object({
        [AGRI]: rule.extend({ minVehicleTier: z.literal(BICYCLE) }),
        [FOOD]: rule.extend({ minVehicleTier: z.literal(BICYCLE) }),
        [PASSENGER]: rule.extend({ minVehicleTier: z.literal(MOTORBIKE) }),
      })
      .strict(),
    /** Độ dài tuyến chấp nhận được trên đồ thị đường (m). */
    routeMeters: routeMeters.default({ min: 300, max: 1500 }),
    /** Bảo trì đè lên đơn: hủy không bị chờ phạt. */
    maintenanceNoPenalty: z.boolean().default(true),
    /** @deprecated 6 tuyến cố định cũ; giữ để đọc được config đã publish, không còn dùng. */
    routes: z.array(route).optional(),
  })
  .strict();

const validWait = (cfg: { peakOfferWaitSeconds: number; offerWaitSeconds: number }) =>
  cfg.peakOfferWaitSeconds <= cfg.offerWaitSeconds;
const waitError = {
  path: ["peakOfferWaitSeconds"],
  message: "Giờ cao điểm phải có thời gian chờ ngắn hơn hoặc bằng giờ thường",
};

export const ShipperSchema = z.preprocess((input) => {
  if (!input || typeof input !== "object" || !("advancedUnlockLevel" in input)) return input;
  const { advancedUnlockLevel, ...fields } = input;
  return { motorbikeUnlockLevel: advancedUnlockLevel, carUnlockLevel: advancedUnlockLevel, ...fields };
}, shipperFields.refine(validWait, waitError));
export type ShipperConfig = z.infer<typeof ShipperSchema>;
export type ShipperVehicleTier =
  (typeof SHIPPER_VEHICLE_TIER)[keyof typeof SHIPPER_VEHICLE_TIER];

export function shipperVehicleAllowed(
  tier: ShipperVehicleTier,
  vehicle?: Pick<VehicleDef, "kind">,
): boolean {
  if (tier === CAR) return vehicle?.kind === CAR;
  return (
    !!vehicle &&
    (tier === BICYCLE || vehicle.kind === "motorbike" || vehicle.kind === "ebike" || vehicle.kind === "car")
  );
}

const defaults = shipperFields.omit({ drivingExam: true }).refine(validWait, waitError).parse({
  unlockLevel: 5,
  motorbikeUnlockLevel: MOTORBIKE_UNLOCK_LEVEL,
  carUnlockLevel: CAR_UNLOCK_LEVEL,
  bikeOrders: BIKE_ORDERS,
  vipReputation: 100,
  registrationFeeXu: 100,
  rankUpFeeXu: { MOTO: 500, CAR: 1500 },
  boardRefreshSeconds: 600,
  cancelCooldownSeconds: 300,
  timeMultiplier: 1.8,
  goodsQuantity: 1,
  normal: { xp: 35, reputation: 5 },
  vip: { xp: 70, reputation: 15, multiplier: 1.8 },
  firstTrip: { xu: 200, xp: 50, reputation: 20 },
  rules: {
    // nông sản đón ở chợ/trạm thu mua/tiệm hạt giống, đồ ăn ở quán; khách đón ở bất kỳ điểm nào đã mở
    [AGRI]: { ...DISTANCE_FARE, minSeconds: 90, minVehicleTier: BICYCLE, pickupPois: ["cho_troi", "tram_thu_mua", "tiem_hat_giong"] },
    [FOOD]: { ...DISTANCE_FARE, minSeconds: 90, minVehicleTier: BICYCLE, pickupPois: ["quan_an_vat", "tra_da_ba_tu", "tiem_tien_loi"] },
    [PASSENGER]: { ...DISTANCE_FARE, minSeconds: 75, minVehicleTier: MOTORBIKE, pickupPois: [] },
  },
  routeMeters: { min: 300, max: 1500 },
  maintenanceNoPenalty: true,
});

// Defer course collision checks only for the built-in exam.
let exam: ShipperConfig["drivingExam"] | undefined;
export const SHIPPER_CONFIG: ShipperConfig = {
  ...defaults,
  get drivingExam() {
    return (exam ??= DrivingExamConfigSchema.parse(undefined));
  },
  set drivingExam(value) {
    exam = value;
  },
};

export const shipperUnlockLevel = (cfg: ShipperConfig, rank: ShipperClass) =>
  rank === SHIPPER_CLASS.BIKE
    ? cfg.unlockLevel
    : Math.max(cfg.unlockLevel, rank === SHIPPER_CLASS.MOTO ? cfg.motorbikeUnlockLevel : cfg.carUnlockLevel);

export interface ShipperRoute {
  kind: ShipperKind;
  pickupPoi: string;
  dropoffPoi: string;
  baseXu: number;
  meters: number;
}
export type ShipperKind = (typeof SHIPPER_KIND)[keyof typeof SHIPPER_KIND];

// Cổng về vườn là cửa dịch chuyển, không phải chỗ giao nhận
const NOT_STOP = new Set(["cong_xom_vuon", ...SHOP_SITES.map(site => site.code)]);
const ROUTE_TRIES = 24;

/**
 * Sinh tối đa `perKind` tuyến mỗi loại từ POI người chơi đã mở, độ dài đường đi trong routeMeters.
 * ponytail: thử ngẫu nhiên có giới hạn lần; bản đồ thưa quá thì có thể ra ít tuyến hơn, không lặp vô hạn.
 */
export function pickShipperRoutes(
  cfg: ShipperConfig,
  level: number,
  rank: ShipperClass,
  perKind = 2,
  random: () => number = Math.random,
): ShipperRoute[] {
  if (level < shipperUnlockLevel(cfg, rank)) return [];
  const bike = rank === SHIPPER_CLASS.BIKE;
  const limits = bike ? cfg.bikeOrders.routeMeters : cfg.routeMeters;
  const open = POIS.filter((p) => p.minLevel <= level && !p.phase && !NOT_STOP.has(p.code));
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)]!;
  return Object.values(SHIPPER_KIND).flatMap((kind) => {
    const rule = cfg.rules[kind];
    const pickups = rule.pickupPois.length ? open.filter((p) => rule.pickupPois.includes(p.code)) : open;
    const passenger = rule.minVehicleTier === MOTORBIKE;
    if (bike && passenger) return [];
    const found: ShipperRoute[] = [];
    for (let i = 0; i < ROUTE_TRIES && found.length < perKind && pickups.length; i++) {
      const from = pick(pickups);
      const to = pick(open);
      if (to.code === from.code || found.some((r) => r.pickupPoi === from.code && r.dropoffPoi === to.code)) continue;
      const meters = routeLength(findCityRoute(from.at, to.at, passenger));
      if (meters < limits.min || meters > limits.max) continue;
      found.push({ kind, pickupPoi: from.code, dropoffPoi: to.code, baseXu: rule.baseXu, meters });
    }
    return found;
  });
}
