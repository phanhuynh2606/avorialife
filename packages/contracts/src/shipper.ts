import { z } from "zod";

export const SHIPPER_ACTION = {
  ACCEPT: "accept",
  PICKUP: "pickup",
  DELIVER: "deliver",
  CANCEL: "cancel",
} as const;
export const ShipperActionSchema = z.enum([
  SHIPPER_ACTION.ACCEPT,
  SHIPPER_ACTION.PICKUP,
  SHIPPER_ACTION.DELIVER,
  SHIPPER_ACTION.CANCEL,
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
} as const;
export const ShipperProfileOpSchema = z.enum(["register", "gear", "rank", "pause", "resume"]);
export type ShipperProfileOp = z.infer<typeof ShipperProfileOpSchema>;
export const ShipperRankUpSchema = z.object({ vehicleClass: z.enum(["MOTO", "CAR"]) }).strict();
export type ShipperRankUp = z.infer<typeof ShipperRankUpSchema>;

export const ShipperOfferSchema = z.object({
  id: z.string().uuid(),
  kind: z.enum(["AGRI", "FOOD", "PASSENGER"]),
  minVehicleTier: z.enum(["bicycle", "motorbike"]),
  vip: z.boolean(),
  pickupPoi: z.string(),
  dropoffPoi: z.string(),
  distanceM: z.number().finite().positive(),
  durationSeconds: z.number().int().positive(),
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
  fastRewardXu: z.number().int().positive(),
  tipBefore: z.number().gt(0).lt(1),
  xp: z.number().int().positive(),
  reputation: z.number().int().positive(),
});
export type ShipperOffer = z.infer<typeof ShipperOfferSchema>;

export const ShipperActiveSchema = ShipperOfferSchema.extend({
  deadlineAt: z.string().datetime(),
  pickedUp: z.boolean(),
});
export type ShipperActive = z.infer<typeof ShipperActiveSchema>;

const firstTripSchema = z.object({
  xu: z.number().int(),
  xp: z.number().int(),
  reputation: z.number().int(),
});
export const ShipperBoardSchema = z.object({
  serverNow: z.string().datetime(),
  unlockLevel: z.number().int(),
  advancedUnlockLevel: z.number().int().optional(),
  unlocked: z.boolean(),
  hasVehicle: z.boolean(),
  canCarryPassenger: z.boolean(),
  reputation: z.number().int(),
  vipReputation: z.number().int(),
  rank: z.enum(["NORMAL", "VIP"]),
  completedToday: z.number().int(),
  /** Hệ số cước của đơn kế tiếp (cước giảm dần theo số đơn trong ngày). */
  farePct: z.number(),
  fareTiers: z.array(z.object({ fromOrder: z.number().int(), pct: z.number() })),
  /** Hồ sơ nghề: chưa đăng ký / chưa nhận đồ nghề / tạm nghỉ thì không nhận đơn. */
  registered: z.boolean(),
  gearIssued: z.boolean(),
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
});
export type ShipperDelivery = z.infer<typeof ShipperDeliverySchema>;
