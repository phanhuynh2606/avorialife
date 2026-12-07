import { z } from "zod";

export const SHIPPER_ACTION = {
  ACCEPT: "accept",
  PICKUP: "pickup",
  DELIVER: "deliver",
  CANCEL: "cancel",
  ARRIVE: "arrive",
  SKIP: "skip",
} as const;
export const ShipperActionSchema = z.enum([
  SHIPPER_ACTION.ACCEPT,
  SHIPPER_ACTION.PICKUP,
  SHIPPER_ACTION.DELIVER,
  SHIPPER_ACTION.CANCEL,
  SHIPPER_ACTION.ARRIVE,
  SHIPPER_ACTION.SKIP,
]);
export const ShipperCommandSchema = z
  .object({ orderId: z.string().uuid() })
  .strict();
export type ShipperAction = z.infer<typeof ShipperActionSchema>;
export type ShipperCommand = z.infer<typeof ShipperCommandSchema>;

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
} as const;

export const ShipperOfferSchema = z.object({
  id: z.string().uuid(),
  kind: z.enum(["AGRI", "FOOD", "PASSENGER"]),
  minVehicleTier: z.enum(["bicycle", "motorbike"]),
  vip: z.boolean(),
  mission: z.number().int().min(1).max(5).optional(),
  missionBonus: z.object({ xu: z.number().int().nonnegative(), xp: z.number().int().nonnegative() }).optional(),
  pickupPoi: z.string(),
  dropoffPoi: z.string(),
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

export const ShipperOfferEventSchema = z.object({
  offer: ShipperOfferSchema,
  expiresAt: z.string().datetime(),
  serverNow: z.string().datetime(),
});
export type ShipperOfferEvent = z.infer<typeof ShipperOfferEventSchema>;

export const ShipperShiftCommandSchema = z.object({ receiving: z.boolean() }).strict();
export const ShipperShiftSchema = z.object({
  id: z.string(),
  startedAt: z.string().datetime(),
  endedAt: z.string().datetime().nullable(),
  completedOrders: z.number().int().nonnegative(),
  fareXu: z.number().int().nonnegative(),
  tipXu: z.number().int().nonnegative(),
});
export type ShipperShift = z.infer<typeof ShipperShiftSchema>;

export const ShipperActiveSchema = ShipperOfferSchema.extend({
  deadlineAt: z.string().datetime(),
  promisedAt: z.string().datetime().optional(),
  pickedUp: z.boolean(),
  status: activeStatus.default(SHIPPER_STATUS.ACTIVE),
});
export type ShipperActive = z.infer<typeof ShipperActiveSchema>;

const firstTripSchema = z.object({
  xu: z.number().int(),
  xp: z.number().int(),
  reputation: z.number().int(),
});
export const ShipperBoardSchema = z.object({
  serverNow: z.string().datetime(),
  shift: ShipperShiftSchema.nullable().default(null),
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
  /** Hệ số cước của đơn kế tiếp (cước giảm dần theo số đơn trong ngày). */
  farePct: z.number(),
  fareTiers: z.array(z.object({ fromOrder: z.number().int(), pct: z.number() })),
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
  reputationGained: z.number().int(),
  firstTrip: z.boolean(),
  remainingGold: z.number().int(),
  level: z.number().int(),
  // Biên nhận đã lưu trước khi triển khai chưa có đánh giá.
  stars: z.number().int().min(1).max(5).optional(),
  tipXu: z.number().int().nonnegative().optional(),
  review: z.string().min(1).optional(),
});
export type ShipperDelivery = z.infer<typeof ShipperDeliverySchema>;
