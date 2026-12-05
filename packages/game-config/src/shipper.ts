import { z } from "zod";
import { POIS, findCityRoute } from "./hanoi-world";
import { routeLength, type VehicleDef } from "./world";

export const SHIPPER_KIND = {
  AGRI: "AGRI",
  FOOD: "FOOD",
  PASSENGER: "PASSENGER",
} as const;
export const SHIPPER_VEHICLE_TIER = {
  BICYCLE: "bicycle",
  MOTORBIKE: "motorbike",
} as const;
/** Hạng hồ sơ tài xế: Đạp (mặc định) / Máy (bằng A1) / Ô tô (bằng B). */
export const SHIPPER_CLASS = { BIKE: "BIKE", MOTO: "MOTO", CAR: "CAR" } as const;
export type ShipperClass = (typeof SHIPPER_CLASS)[keyof typeof SHIPPER_CLASS];
export const DRIVING_LICENSE = { A1: "A1", B: "B" } as const;
export type DrivingLicense = (typeof DRIVING_LICENSE)[keyof typeof DRIVING_LICENSE];
const CLASS_ORDER: ShipperClass[] = ["BIKE", "MOTO", "CAR"];
/** Bằng lái bắt buộc để nâng lên hạng này. */
export const SHIPPER_CLASS_LICENSE: Record<Exclude<ShipperClass, "BIKE">, DrivingLicense> = { MOTO: "A1", CAR: "B" };
/** Đăng ký nghề ở Văn phòng Phường, nhận đồ nghề ở tiệm xe Chú Bảy. */
export const SHIPPER_REGISTER_POI = "van_phong_phuong";
export const SHIPPER_GEAR_POI = "tiem_xe_dap";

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

const { AGRI, FOOD, PASSENGER } = SHIPPER_KIND;
const { BICYCLE, MOTORBIKE } = SHIPPER_VEHICLE_TIER;
const positiveInt = z.number().int().positive().max(1_000_000);
const routeMeters = z
  .object({ min: positiveInt, max: positiveInt })
  .strict()
  .refine((r) => r.min < r.max, "min phải nhỏ hơn max");
const BIKE_ORDERS = { routeMeters: { min: 80, max: 450 }, maxFeeXu: 60 };
const ADVANCED_UNLOCK_LEVEL = 18;
const reward = z
  .object({ xu: positiveInt, xp: positiveInt, reputation: positiveInt })
  .strict();
const poiList = z.array(z.string().refine((code) => POIS.some((p) => p.code === code), "POI không tồn tại")).max(30);
// Tuyến sinh động (FIX-02): điểm đón lấy trong pickupPois (rỗng = mọi POI đã mở), điểm giao là POI đã mở bất kỳ.
// Default để bản config cũ đã publish (chưa có các trường này) vẫn đọc được.
const rule = z
  .object({
    minSeconds: positiveInt,
    xuPerMeter: z.number().positive().max(100),
    baseXu: positiveInt.default(100),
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

export const ShipperSchema = z
  .object({
    unlockLevel: positiveInt.max(50),
    advancedUnlockLevel: positiveInt.max(50).default(ADVANCED_UNLOCK_LEVEL),
    bikeOrders: z.object({ routeMeters, maxFeeXu: positiveInt }).strict().default(BIKE_ORDERS),
    vipReputation: positiveInt,
    /** @deprecated thay bằng fareTiers; giữ để đọc config đã publish. */
    dailyLimit: positiveInt.optional(),
    /** Cước giảm dần theo số đơn trong ngày game thay cho chặn cứng (đơn thứ fromOrder trở đi nhận pct cước). */
    fareTiers: z
      .array(z.object({ fromOrder: positiveInt, pct: z.number().gt(0).max(1) }).strict())
      .min(1)
      .max(10)
      .refine((t) => t[0]!.fromOrder === 1 && t.every((x, i) => !i || x.fromOrder > t[i - 1]!.fromOrder), "fromOrder phải bắt đầu từ 1 và tăng dần")
      .default([{ fromOrder: 1, pct: 1 }, { fromOrder: 16, pct: 0.5 }, { fromOrder: 31, pct: 0.2 }]),
    /** Phí giấy phép đăng ký nghề ở Văn phòng Phường. */
    registrationFeeXu: z.number().int().min(0).max(1_000_000).default(300),
    /** Phí nâng hạng hồ sơ sau khi có bằng lái. */
    rankUpFeeXu: z
      .object({ MOTO: z.number().int().min(0).max(1_000_000), CAR: z.number().int().min(0).max(1_000_000) })
      .strict()
      .default({ MOTO: 500, CAR: 1500 }),
    boardRefreshSeconds: positiveInt,
    cancelCooldownSeconds: positiveInt,
    offerLeaseSeconds: positiveInt.max(120).default(15),
    skipBackoffSeconds: positiveInt.max(120).default(5),
    arrivalRadiusM: z.number().positive().max(100).default(25),
    arrivalMaxSpeed: z.number().nonnegative().max(5).default(0.5),
    arrivalHoldSeconds: z.number().positive().max(10).default(2),
    arrivalSampleMs: positiveInt.min(250).max(1000).default(500),
    arrivalBufferSize: positiveInt.min(64).max(512).default(240),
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
    /** Độ dài tuyến chấp nhận được trên đồ thị đường (m). */
    routeMeters: routeMeters.default({ min: 300, max: 1500 }),
    /** Bảo trì đè lên đơn: hủy không bị chờ phạt. */
    maintenanceNoPenalty: z.boolean().default(true),
    /** @deprecated 6 tuyến cố định cũ; giữ để đọc được config đã publish, không còn dùng. */
    routes: z.array(route).optional(),
  })
  .strict();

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

export const SHIPPER_CONFIG = ShipperSchema.parse({
  unlockLevel: 5,
  advancedUnlockLevel: ADVANCED_UNLOCK_LEVEL,
  bikeOrders: BIKE_ORDERS,
  vipReputation: 100,
  fareTiers: [{ fromOrder: 1, pct: 1 }, { fromOrder: 16, pct: 0.5 }, { fromOrder: 31, pct: 0.2 }],
  registrationFeeXu: 100,
  rankUpFeeXu: { MOTO: 500, CAR: 1500 },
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
    // nông sản đón ở chợ/trạm thu mua/tiệm hạt giống, đồ ăn ở quán; khách đón ở bất kỳ điểm nào đã mở
    [AGRI]: { minSeconds: 90, xuPerMeter: 0.6, minVehicleTier: BICYCLE, baseXu: 100, pickupPois: ["cho_troi", "tram_thu_mua", "tiem_hat_giong"] },
    [FOOD]: { minSeconds: 90, xuPerMeter: 0.6, minVehicleTier: BICYCLE, baseXu: 140, pickupPois: ["quan_an_vat", "tra_da_ba_tu", "tiem_tien_loi"] },
    [PASSENGER]: { minSeconds: 75, xuPerMeter: 1, minVehicleTier: MOTORBIKE, baseXu: 180, pickupPois: [] },
  },
  routeMeters: { min: 300, max: 1500 },
  maintenanceNoPenalty: true,
});

export const shipperUnlockLevel = (cfg: ShipperConfig, rank: ShipperClass) =>
  rank === SHIPPER_CLASS.BIKE ? cfg.unlockLevel : Math.max(cfg.unlockLevel, cfg.advancedUnlockLevel);

export interface ShipperRoute {
  kind: ShipperKind;
  pickupPoi: string;
  dropoffPoi: string;
  baseXu: number;
  meters: number;
}
export type ShipperKind = (typeof SHIPPER_KIND)[keyof typeof SHIPPER_KIND];

// Cổng về vườn là cửa dịch chuyển, không phải chỗ giao nhận
const NOT_STOP = new Set(["cong_xom_vuon"]);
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
