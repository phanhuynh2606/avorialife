import { z } from "zod";

export const RIDE_DESTINATION = {
  PIN: "pin",
  POI: "poi",
  HOME: "home",
} as const;
export const RIDE_MODE = { DRIVER: "driver", INSTANT: "instant" } as const;
export const RIDE_PHASE = {
  PICKUP: "pickup",
  RIDING: "riding",
  DONE: "done",
  CANCELLED: "cancelled",
} as const;

export const RideDestinationSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal(RIDE_DESTINATION.PIN),
      x: z.number().finite(),
      y: z.number().finite(),
    })
    .strict(),
  z
    .object({
      kind: z.literal(RIDE_DESTINATION.POI),
      code: z.string().min(1).max(64),
    })
    .strict(),
  z.object({ kind: z.literal(RIDE_DESTINATION.HOME) }).strict(),
]);
export const RideBookSchema = z
  .object({
    quoteId: z.string().uuid(),
    mode: z.enum([RIDE_MODE.DRIVER, RIDE_MODE.INSTANT]),
  })
  .strict();
export const RideCancelSchema = z.string().uuid();

export type RideDestination = z.infer<typeof RideDestinationSchema>;
export type RideMode = z.infer<typeof RideBookSchema>["mode"];
export interface RidePose {
  x: number;
  y: number;
  yaw: number;
}
export interface RideQuote {
  id: string;
  meters: number;
  driverXu: number;
  instantXu: number;
  freeRemaining: number;
  pickupSeconds: number | null;
}
export type RideState = {
  passengerVehicle?: string;
  id: string;
  phase: (typeof RIDE_PHASE)[keyof typeof RIDE_PHASE];
  pose?: RidePose;
  route?: { x: number; y: number }[];
  /** Pha đón: còn bao lâu tài xế tới, tính từ lúc server gửi. */
  pickupInMs?: number;
  home?: boolean;
  balanceXu?: number;
  freeTrip?: boolean;
  chargedXu?: number;
  refund?: { freeTrip: true } | { xu: number };
};
export type RideDriver = { id: string; pose: RidePose | null };
export type RideReply<T> =
  { ok: true; value: T } | { ok: false; error: string };
