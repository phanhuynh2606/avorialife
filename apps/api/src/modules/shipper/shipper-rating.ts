import {
  rateShipperDelivery,
  SHIPPER_DRIVING_FAULT,
  shipperPromisedAt,
  shipperRatingKey,
  shipperRatingTip,
} from "@avoria/domain";
import type { ShipperConfig } from "@avoria/game-config";
import type { RedisTokenService } from "../auth/services/redis-token.service";

export async function shipperDeliveryRating(
  redis: Pick<RedisTokenService, "readHash">,
  order: { id: string; acceptedAt: Date; deadlineAt: Date },
  completedAt: Date,
  fareXu: number,
  farePct: number,
  cfg: ShipperConfig,
) {
  const counts = await redis.readHash(shipperRatingKey(order.id));
  const faults = Object.fromEntries(
    Object.values(SHIPPER_DRIVING_FAULT).map((fault) => {
      const count = Number(counts[fault]);
      return [fault, Number.isSafeInteger(count) && count > 0 ? count : 0];
    }),
  );
  const promisedAt = shipperPromisedAt(
    +order.acceptedAt,
    +order.deadlineAt,
    cfg,
  );
  const rating = rateShipperDelivery(faults, +completedAt <= promisedAt, cfg);
  return {
    ...rating,
    tipXu: shipperRatingTip(fareXu, farePct, rating.stars, cfg),
  };
}
