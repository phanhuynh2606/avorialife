import { SHIPPER_DRIVING_FAULT, type ShipperDrivingFaults } from "@avoria/contracts";
import {
  rateShipperDelivery,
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
  const drivingFaults: ShipperDrivingFaults = {};
  for (const fault of Object.values(SHIPPER_DRIVING_FAULT)) {
    const count = Number(counts[fault]);
    if (Number.isSafeInteger(count) && count > 0) drivingFaults[fault] = count;
  }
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
    drivingFaults,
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
    drivingFaults,
    tipXu: Math.max(
      0,
      shipperRatingTip(fareXu, farePct, rating.stars, cfg) +
        Math.round((incident?.tipDelta ?? 0) * farePct),
    ),
  };
}
