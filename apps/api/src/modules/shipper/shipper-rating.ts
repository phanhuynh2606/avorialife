import {
  rateShipperDelivery,
  SHIPPER_DRIVING_FAULT,
  shipperPromisedAt,
  shipperRatingKey,
  shipperRatingTip,
  type ShipperHandoffState,
  type ShipperIncidentState,
} from "@avoria/domain";
import { SHIPPER_INCIDENT, type ShipperConfig } from "@avoria/game-config";
import type { RedisTokenService } from "../auth/services/redis-token.service";

export async function shipperDeliveryRating(
  redis: Pick<RedisTokenService, "readHash">,
  order: { id: string; acceptedAt: Date; deadlineAt: Date },
  completedAt: Date,
  fareXu: number,
  farePct: number,
  cfg: ShipperConfig,
  handoff: ShipperHandoffState | null,
  incident: ShipperIncidentState | null,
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
  // Tuyến thay thế không tìm được từng được lưu là accepted=false.
  const failedReroute =
    incident &&
    !incident.route &&
    (incident.code === SHIPPER_INCIDENT.EXTRA_STOP ||
      incident.code === SHIPPER_INCIDENT.CHANGE_DROPOFF);
  const rating = rateShipperDelivery(
    faults,
    +completedAt <= promisedAt,
    cfg,
    undefined,
    {
      wrongPinShare: handoff ? handoff.wrongPins / handoff.pinLimit : 0,
      refusedIncident: incident?.accepted === false && !failedReroute,
      bonusStars: Math.max(0, incident?.starDelta ?? 0),
    },
  );
  return {
    ...rating,
    tipXu: Math.max(
      0,
      shipperRatingTip(fareXu, farePct, rating.stars, cfg) +
        Math.round((incident?.tipDelta ?? 0) * farePct),
    ),
  };
}
