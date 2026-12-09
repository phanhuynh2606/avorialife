import { z } from "zod";

export const SHIPPER_ACTION = {
  ACCEPT: "accept",
  PICKUP: "pickup",
  DELIVER: "deliver",
  CANCEL: "cancel",
  ARRIVE: "arrive",
  SKIP: "skip",
  HANDOFF: "handoff",
  INCIDENT: "incident",
} as const;
export const ShipperActionSchema = z.enum([
  SHIPPER_ACTION.ACCEPT,
  SHIPPER_ACTION.PICKUP,
  SHIPPER_ACTION.DELIVER,
  SHIPPER_ACTION.CANCEL,
  SHIPPER_ACTION.ARRIVE,
  SHIPPER_ACTION.SKIP,
  SHIPPER_ACTION.HANDOFF,
  SHIPPER_ACTION.INCIDENT,
]);
export const SHIPPER_INCIDENT_ACTION = { ACCEPT: "accept", REFUSE: "refuse", CONTINUE: "continue" } as const;
export const ShipperIncidentActionSchema = z.nativeEnum(SHIPPER_INCIDENT_ACTION);
export type ShipperIncidentAction = z.infer<typeof ShipperIncidentActionSchema>;
export const SHIPPER_HANDOFF = {
  INSPECT: "inspect",
  REPLACE: "replace",
  STRAP: "strap",
  MATCH: "match",
  PACK_CUP: "pack_cup",
  PACK_FOOD: "pack_food",
  CALL: "call",
  GIVE: "give",
  TAKE: "take",
  PIN: "pin",
  LOAN_HELMET: "loan_helmet",
  RETURN_HELMET: "return_helmet",
  LEAVE_HELMET: "leave_helmet",
  LOAD_BULKY: "load_bulky",
  UNLOAD_BULKY: "unload_bulky",
  CAR_READY: "car_ready",
  EXIT_GROUP: "exit_group",
} as const;
const H = SHIPPER_HANDOFF;
const handoffStep = z.nativeEnum(H);
const pinCode = z.string().regex(/^\d{4}$/);
export const ShipperHandoffInputSchema = z.discriminatedUnion("step", [
  z.object({ step: z.literal(H.INSPECT), index: z.number().int().min(0).max(98) }).strict(),
  z.object({ step: z.literal(H.MATCH), index: z.number().int().min(0).max(2) }).strict(),
  z.object({ step: z.enum([H.LOAD_BULKY, H.UNLOAD_BULKY]), index: z.number().int().nonnegative() }).strict(),
  z.object({ step: z.literal(H.PIN), pin: pinCode }).strict(),
  z.object({ step: z.enum([H.REPLACE, H.STRAP, H.PACK_CUP, H.PACK_FOOD, H.CALL, H.GIVE, H.TAKE,
    H.LOAN_HELMET, H.RETURN_HELMET, H.LEAVE_HELMET, H.CAR_READY, H.EXIT_GROUP]) }).strict(),
]);
export type ShipperHandoffInput = z.infer<typeof ShipperHandoffInputSchema>;
export type ShipperAction = z.infer<typeof ShipperActionSchema>;

export const ShipperClassSchema = z.enum(["BIKE", "MOTO", "CAR"]);
/** Thao tác hồ sơ nghề: đăng ký (Văn phòng Phường), nhận đồ nghề (tiệm xe), nâng hạng, tạm nghỉ/quay lại. */
export const SHIPPER_PROFILE_OP = {
  REGISTER: "register",
  GEAR: "gear",
  RANK: "rank",
  PAUSE: "pause",
  RESUME: "resume",
  PRACTICE: "practice",
} as const;
export const ShipperProfileOpSchema = z.nativeEnum(SHIPPER_PROFILE_OP);
export type ShipperProfileOp = z.infer<typeof ShipperProfileOpSchema>;
export const ShipperRankUpSchema = z.object({ vehicleClass: z.enum(["MOTO", "CAR"]) }).strict();
export type ShipperRankUp = z.infer<typeof ShipperRankUpSchema>;

export const SHIPPER_GOODS_SOURCE = {
  MERCHANT: "MERCHANT",
  GARDEN: "GARDEN",
  PARCEL: "PARCEL",
} as const;

export const SHIPPER_PARCEL_STOP = { PICKUP: "crab:parcel-pickup", DROPOFF: "crab:parcel-dropoff" } as const;
export const SHIPPER_PARCEL_STOP_NAMES: Readonly<Record<string, string>> = {
  [SHIPPER_PARCEL_STOP.PICKUP]: "Điểm lấy quà",
  [SHIPPER_PARCEL_STOP.DROPOFF]: "Cổng về vườn",
};
const ParcelPointSchema = z.object({ x: z.number().finite(), y: z.number().finite() });
export const ShipperParcelRequestSchema = z.object({
  recipientId: z.string().uuid(),
  itemCode: z.string().min(1).max(100),
}).strict();
export type ShipperParcelRequest = z.infer<typeof ShipperParcelRequestSchema>;
export const ShipperParcelPlaceSchema = ShipperParcelRequestSchema.extend({
  maxTotalXu: z.number().int().positive(),
});
export type ShipperParcelPlace = z.infer<typeof ShipperParcelPlaceSchema>;
export const ShipperParcelIdSchema = z.string().uuid();
export interface ShipperParcelQuote {
  distanceM: number;
  fareXu: number;
  feeXu: number;
}
export interface ShipperParcelView extends ShipperParcelQuote {
  id: string;
  itemName: string;
  recipientName: string;
  offerUntil: string;
  claimed: boolean;
  canCancel: boolean;
  cancelled: boolean;
  delivered: boolean;
}
export interface ShipperParcelBoard {
  unlockLevel: number;
  eligible: boolean;
  items: { code: string; name: string }[];
  friends: { id: string; name: string }[];
  sent: ShipperParcelView[];
}

export const SHIPPER_CAR_KIND = { GROUP: "GROUP", BULKY: "BULKY" } as const;

export const ShipperOfferSchema = z.object({
  customer: z.object({ code: z.string(), name: z.string(), greeting: z.string().optional() }).optional(),
  id: z.string().uuid(),
  kind: z.enum(["AGRI", "FOOD", "PASSENGER", SHIPPER_CAR_KIND.GROUP, SHIPPER_CAR_KIND.BULKY]),
  minVehicleTier: z.enum(["bicycle", "motorbike", "car"]),
  carOrder: z.object({
    multiplier: z.number().min(1),
    passengers: z.number().int().positive().optional(),
    cargo: z.string().optional(),
  }).optional(),
  vip: z.boolean(),
  mission: z.number().int().min(1).max(5).optional(),
  missionBonus: z.object({ xu: z.number().int().nonnegative(), xp: z.number().int().nonnegative() }).optional(),
  pickupPoi: z.string(),
  dropoffPoi: z.string(),
  parcelStops: z.object({ pickup: ParcelPointSchema, dropoff: ParcelPointSchema }).optional(),
  distanceM: z.number().finite().positive(),
  durationSeconds: z.number().int().positive(),
  // Đơn đã lưu trước đây dùng hàng của người chơi.
  goodsSource: z.nativeEnum(SHIPPER_GOODS_SOURCE).default(SHIPPER_GOODS_SOURCE.GARDEN),
  item: z
    .object({
      code: z.string(),
      name: z.string(),
      quantity: z.number().int().positive(),
    })
    .nullable(),
  rewardXu: z.number().int().positive(),
  /** Phần tiền hoàn giá hàng trong rewardXu: không giảm theo cước giảm dần. Default cho đơn đã lưu trước đó. */
  goodsXu: z.number().int().min(0).default(0),
  xp: z.number().int().positive(),
  reputation: z.number().int().positive(),
});
export type ShipperOffer = z.infer<typeof ShipperOfferSchema>;

export const SHIPPER_STATUS = {
  OFFERED: "OFFERED",
  ACTIVE: "ACTIVE",
  AT_PICKUP: "AT_PICKUP",
  CARRYING: "CARRYING",
  AT_DROPOFF: "AT_DROPOFF",
  RETURNING: "RETURNING",
  COMPLETED: "COMPLETED",
  CANCELLED: "CANCELLED",
  EXPIRED: "EXPIRED",
  FAILED: "FAILED",
} as const;

export const SHIPPER_RUNNING = [
  SHIPPER_STATUS.ACTIVE,
  SHIPPER_STATUS.AT_PICKUP,
  SHIPPER_STATUS.CARRYING,
  SHIPPER_STATUS.AT_DROPOFF,
  SHIPPER_STATUS.RETURNING,
] as const;
const activeStatus = z.enum(SHIPPER_RUNNING);
export type ShipperRunningStatus = z.infer<typeof activeStatus>;

export const ShipperCommandSchema = z.object({
  orderId: z.string().uuid(),
  handoff: ShipperHandoffInputSchema.optional(),
  incident: ShipperIncidentActionSchema.optional(),
  arrival: z.object({ status: activeStatus, waypoint: z.string().max(80).nullable() }).strict().optional(),
}).strict();
export type ShipperCommand = z.infer<typeof ShipperCommandSchema>;

export const ShipperOfferEventSchema = z.object({
  offer: ShipperOfferSchema,
  fareXu: z.number().int().nonnegative().optional(),
  expiresAt: z.string().datetime(),
  serverNow: z.string().datetime(),
});
export type ShipperOfferEvent = z.infer<typeof ShipperOfferEventSchema>;

export const ShipperShiftCommandSchema = z.object({ receiving: z.boolean() }).strict();
export const SHIPPER_DRIVING_FAULT = {
  CRASH: "crash",
  SIDEWALK: "sidewalk",
  BRAKE: "brake",
  ROUGH: "rough",
  SPEEDING: "speeding",
} as const;
const ShipperDrivingFaultSchema = z.nativeEnum(SHIPPER_DRIVING_FAULT);
export type ShipperDrivingFault = z.infer<typeof ShipperDrivingFaultSchema>;
export const ShipperDrivingFaultsSchema = z.record(ShipperDrivingFaultSchema, z.number().int().positive());
export type ShipperDrivingFaults = z.infer<typeof ShipperDrivingFaultsSchema>;

export const ShipperShiftSchema = z.object({
  id: z.string(),
  startedAt: z.string().datetime(),
  endedAt: z.string().datetime().nullable(),
  completedOrders: z.number().int().nonnegative(),
  fareXu: z.number().int().nonnegative(),
  tipXu: z.number().int().nonnegative(),
  bonusXu: z.number().int().nonnegative().optional(),
  compensationXu: z.number().int().nonnegative().optional(),
  platformFeeXu: z.number().int().nonnegative().optional(),
  fuelXu: z.number().int().nonnegative().optional(),
  distanceM: z.number().int().nonnegative().optional(),
  netXu: z.number().int().optional(),
  averageStars: z.number().min(1).max(5).nullable().optional(),
  recordedDeliveries: z.number().int().nonnegative().optional(),
  drivingFaults: ShipperDrivingFaultsSchema.optional(),
});
export type ShipperShift = z.infer<typeof ShipperShiftSchema>;

export const ShipperActiveSchema = ShipperOfferSchema.extend({
  fareMultiplier: z.number().min(1).optional(),
  fareQuoteXu: z.number().int().nonnegative().optional(),
  platformFeePct: z.number().min(0).max(1).optional(),
  deadlineAt: z.string().datetime(),
  expiresAt: z.string().datetime().nullable().optional(),
  promisedAt: z.string().datetime().optional(),
  pickedUp: z.boolean(),
  status: activeStatus.default(SHIPPER_STATUS.ACTIVE),
  handoffEnabled: z.boolean().optional(),
  arrival: z.object({
    x: z.number(), y: z.number(), poi: z.string(), radius: z.number().positive(),
    holdSeconds: z.number().positive(), maxSpeed: z.number().nonnegative(), requiresVehicle: z.boolean(),
  }).optional(),
  incident: z.object({
    title: z.string(),
    line: z.string(),
    actions: z.array(z.object({ action: ShipperIncidentActionSchema, label: z.string(), effect: z.string() })),
    readyAt: z.number().nullable(),
    waypoint: z.string().nullable(),
    speedMps: z.number().positive().nullable(),
  }).nullable().optional(),
  handoff: z.object({
    actions: z.array(handoffStep),
    door: z.boolean(),
    doorRadius: z.number().positive().optional(),
    readyAt: z.number().optional(),
    prepSeconds: z.number().optional(),
    inspected: z.number().int().optional(),
    quantity: z.number().int().optional(),
    choices: z.array(z.string()).length(3).optional(),
    ticket: z.string().optional(),
    called: z.boolean().optional(),
    pin: pinCode.optional(),
    wrongPins: z.number().int().optional(),
    callback: z.boolean().optional(),
    carProgress: z.object({
      count: z.number().int().nonnegative(),
      total: z.number().int().positive(),
      seconds: z.number().int().positive(),
    }).optional(),
  }).nullable().optional(),
});

export const SHIPPER_CUSTOMER_REFUSAL = "CUSTOMER_REFUSED";
export const SHIPPER_REFUSAL_MESSAGE = "Khách từ chối nhận vì giao trễ.";
export const ShipperRefusalReceiptSchema = z.object({
  orderId: z.string().uuid(),
  endReason: z.literal(SHIPPER_CUSTOMER_REFUSAL),
});

export const ShipperIncidentReceiptSchema = z.object({
  orderId: z.string().uuid(),
  compensationXu: z.number().int().nonnegative(),
  bonusXu: z.number().int().nonnegative().optional(),
  retainedMeal: z.string().nullable(),
});
export type ShipperActive = z.infer<typeof ShipperActiveSchema>;

const firstTripSchema = z.object({
  xu: z.number().int(),
  xp: z.number().int(),
  reputation: z.number().int(),
});
export const ShipperWeeklyLeaderboardSchema = z.object({
  weekStart: z.string().datetime(),
  weekEnd: z.string().datetime(),
  minTrips: z.number().int().positive(),
  qualifyingStars: z.number().int().positive(),
  entries: z.array(z.object({
    rank: z.number().int().positive(), name: z.string(), trips: z.number().int().positive(),
  })),
});
export type ShipperWeeklyLeaderboard = z.infer<typeof ShipperWeeklyLeaderboardSchema>;

const shipperDailyXpMilestoneSchema = z.object({
  orders: z.number().int().positive(),
  xp: z.number().int().positive(),
});

export const ShipperBoardSchema = z.object({
  career: z.object({
    completed: z.number().int().nonnegative(),
    tier: z.number().int().min(0).max(5),
    tiers: z.tuple([z.number(), z.number(), z.number(), z.number(), z.number()]),
    regularAfter: z.number().int().positive(),
    customers: z.array(z.object({ code: z.string(), name: z.string(), deliveries: z.number().int().positive() })),
  }).optional(),
  serverNow: z.string().datetime(),
  shift: ShipperShiftSchema.nullable().default(null),
  tired: z.boolean().optional(),
  shiftHistory: ShipperShiftSchema.array().optional(),
  demand: z.object({
    multiplier: z.number().min(1),
    peak: z.boolean(),
    rain: z.boolean(),
    night: z.boolean(),
    nextChangeAt: z.number(),
    platformFeePct: z.number().min(0).max(1),
    peakMinutes: z.array(z.object({ startMinute: z.number(), endMinute: z.number() })),
    nightMinutes: z.object({ startMinute: z.number(), endMinute: z.number() }),
    rainStartsAt: z.number().nullable(),
    rainEndsAt: z.number().nullable(),
  }).optional(),
  unlockLevel: z.number().int(),
  advancedUnlockLevel: z.number().int().optional(),
  unlocked: z.boolean(),
  hasVehicle: z.boolean(),
  canCarryPassenger: z.boolean(),
  reputation: z.number().int(),
  vipReputation: z.number().int(),
  averageRating: z.number().min(1).max(5).nullable(),
  vipMinRating: z.number().min(1).max(5),
  rank: z.enum(["NORMAL", "VIP"]),
  completedToday: z.number().int(),
  dailyXu: z.object({
    earned: z.number().int().nonnegative(),
    cap: z.number().int().nonnegative(),
  }).optional(),
  /** Hệ số cước của đơn kế tiếp (cước giảm dần theo số đơn trong ngày). */
  farePct: z.number(),
  fareTiers: z.array(z.object({ fromOrder: z.number().int(), pct: z.number() })),
  dailyXpMilestones: z.array(shipperDailyXpMilestoneSchema).optional(),
  /** Hồ sơ nghề: chưa đăng ký / chưa nhận đồ nghề / tạm nghỉ thì không nhận đơn. */
  registered: z.boolean(),
  gearIssued: z.boolean(),
  practice: z.object({
    step: z.number().int().min(0).max(4),
    holdSeconds: z.number().positive(),
    maxSpeed: z.number().nonnegative(),
  }).optional(),
  onboarding: z.object({
    mission: z.number().int().min(1).max(6),
    streak: z.number().int().min(0).max(3),
    canDrivePassengerMission: z.boolean(),
    cargoBoxSkin: z.string().nullable(),
  }).optional(),
  paused: z.boolean(),
  vehicleClass: ShipperClassSchema,
  /** Hạng cần cho xe đang chọn; cao hơn vehicleClass thì không chạy đơn được. */
  requiredClass: ShipperClassSchema,
  licenses: z.array(z.string()),
  registrationFeeXu: z.number().int(),
  rankUpFeeXu: z.object({ MOTO: z.number().int(), CAR: z.number().int() }),
  firstTripCompleted: z.boolean(),
  firstTripReward: firstTripSchema,
  cooldownUntil: z.string().datetime().nullable(),
  refreshAt: z.string().datetime().nullable(),
  offers: z.array(ShipperOfferSchema),
  active: ShipperActiveSchema.nullable(),
});
export type ShipperBoard = z.infer<typeof ShipperBoardSchema>;

export const ShipperDeliverySchema = z.object({
  orderId: z.string().uuid(),
  rewardXu: z.number().int(),
  xpGained: z.number().int(),
  dailyXpMilestone: shipperDailyXpMilestoneSchema.optional(),
  reputationGained: z.number().int(),
  firstTrip: z.boolean(),
  remainingGold: z.number().int(),
  level: z.number().int(),
  // Biên nhận đã lưu trước khi triển khai chưa có đánh giá.
  stars: z.number().int().min(1).max(5).optional(),
  tipXu: z.number().int().nonnegative().optional(),
  fareXu: z.number().int().nonnegative().optional(),
  bonusXu: z.number().int().nonnegative().optional(),
  platformFeeXu: z.number().int().nonnegative().optional(),
  review: z.string().min(1).optional(),
  drivingFaults: ShipperDrivingFaultsSchema.optional(),
});
export type ShipperDelivery = z.infer<typeof ShipperDeliverySchema>;
