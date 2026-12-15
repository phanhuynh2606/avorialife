import { BadRequestException } from "@nestjs/common";
import { randomInt } from "node:crypto";
import { SHIPPER_CAR_KIND, SHIPPER_STATUS, type ShipperActive, type ShipperOffer } from "@avoria/contracts";
import {
  createShipperHandoff,
  shipperHandoffView,
  ShipperHandoffStateSchema,
  type ShipperHandoffState,
} from "@avoria/domain";
import { cityCurbStop, isPathWalkable, POIS, SHIPPER_KIND, SHIPPER_VEHICLE_TIER, type ShipperConfig } from "@avoria/game-config";
import type { RedisTokenService } from "../auth/services/redis-token.service";
import { assertStopped, getCityVisit, readShipperPath } from "./shipper-shift";

export const shipperNeedsCurb = (offer: ShipperOffer) =>
  offer.kind === SHIPPER_KIND.PASSENGER || offer.minVehicleTier === SHIPPER_VEHICLE_TIER.CAR;

export function newShipperHandoff(cfg: ShipperConfig, offer: ShipperOffer) {
  const labels = new Set<string>();
  while (labels.size < 3)
    labels.add(
      randomInt(36 ** 4)
        .toString(36)
        .toUpperCase()
        .padStart(4, "0"),
    );
  const bags = [...labels];
  const state = createShipperHandoff(cfg, {
    bags,
    ticket: bags[randomInt(bags.length)]!,
    defect: randomInt(offer.item?.quantity ?? 1),
    pin: String(randomInt(10_000)).padStart(4, "0"),
  });
  const { groupSeconds, bulkySeconds, bulkySteps } = cfg.carOrders;
  const car = offer.kind === SHIPPER_CAR_KIND.GROUP ? { count: 0, total: 1, seconds: groupSeconds }
    : offer.kind === SHIPPER_CAR_KIND.BULKY ? { count: 0, total: bulkySteps, seconds: bulkySeconds } : undefined;
  return { ...state, full: offer.mission !== undefined && cfg.fullHandoffMissions.includes(offer.mission), ...(car && { car }) };
}

export function shipperDeliveryParking(offer: ShipperOffer, dropoff: boolean) {
  return dropoff && !shipperNeedsCurb(offer)
    ? POIS.find((p) => p.code === offer.dropoffPoi)?.shipperDoor?.parking
    : undefined;
}

export function shipperPassengerDropoff(offer: ShipperOffer, dropoff: boolean) {
  if (!dropoff || offer.kind !== SHIPPER_KIND.PASSENGER) return;
  const poi = POIS.find(({ code }) => code === offer.dropoffPoi);
  return poi && cityCurbStop(poi.at, poi.code);
}

export function shipperArrivalView(
  offer: ShipperOffer,
  status: ShipperActive["status"],
  pickedUp: boolean,
  handoffEnabled: boolean,
  waypoint: string | null,
  cfg: ShipperConfig,
): ShipperActive["arrival"] {
  if (!waypoint && (status === SHIPPER_STATUS.AT_PICKUP || status === SHIPPER_STATUS.AT_DROPOFF)) return;
  const dropoff = pickedUp && status !== SHIPPER_STATUS.RETURNING;
  const poi = waypoint ?? (dropoff ? offer.dropoffPoi : offer.pickupPoi);
  const parking = !waypoint
    ? shipperPassengerDropoff(offer, dropoff) ?? (handoffEnabled ? shipperDeliveryParking(offer, dropoff) : undefined)
    : undefined;
  const stop = !waypoint && (dropoff ? offer.parcelStops?.dropoff : offer.parcelStops?.pickup);
  const point = parking || stop || POIS.find((entry) => entry.code === poi)?.at;
  if (!point) return;
  return {
    ...point, poi,
    radius: parking ? cfg.handoffRadiusM : cfg.arrivalRadiusM,
    // Vòng trên máy khách cần chờ cả mẫu đầu sau khi dừng và mẫu cuối đủ thời gian.
    holdSeconds: (cfg.arrivalHoldSeconds * 1000 + 2 * cfg.arrivalSampleMs) / 1000,
    maxSpeed: cfg.arrivalMaxSpeed,
    requiresVehicle: !waypoint && handoffEnabled && (!!parking || shipperNeedsCurb(offer)),
  };
}

export function activeShipperHandoff(
  raw: unknown,
  offer: ShipperOffer,
  status: string,
  cfg: ShipperConfig,
) {
  if (
    raw == null ||
    (status !== SHIPPER_STATUS.AT_PICKUP &&
      status !== SHIPPER_STATUS.AT_DROPOFF)
  )
    return null;
  const dropoff = status === SHIPPER_STATUS.AT_DROPOFF;
  const view = shipperHandoffView(
    ShipperHandoffStateSchema.parse(raw),
    offer,
    dropoff,
    !!shipperDeliveryParking(offer, dropoff),
  );
  return view.door ? { ...view, doorRadius: cfg.handoffRadiusM } : view;
}

export async function assertShipperHandoffPosition(
  redis: RedisTokenService,
  playerId: string,
  orderId: string,
  offer: ShipperOffer,
  dropoff: boolean,
  at: Date | undefined,
  cfg: ShipperConfig,
  vehicle: string | null,
  carStop?: { handoff: ShipperHandoffState; since: Date },
) {
  const door = !!shipperDeliveryParking(offer, dropoff);
  const curb = shipperPassengerDropoff(offer, dropoff);
  const point = curb ?? (dropoff ? offer.parcelStops?.dropoff : offer.parcelStops?.pickup) ?? POIS.find(
    (p) => p.code === (dropoff ? offer.dropoffPoi : offer.pickupPoi),
  )?.at;
  const visit = await getCityVisit(redis, playerId);
  if (carStop?.handoff.car) {
    if (!vehicle || visit?.vehicle !== vehicle)
      throw new BadRequestException("Hãy ngồi trên ô tô đang chọn và dừng đúng điểm.");
    const { handoff, since } = carStop;
    const car = carStop.handoff.car;
    const holdSeconds = handoff.readyAt === null ? cfg.arrivalHoldSeconds : car.seconds;
    const started = handoff.readyAt === null ? since : new Date(handoff.readyAt - holdSeconds * 1000);
    return assertStopped(redis, playerId, orderId, dropoff ? offer.dropoffPoi : offer.pickupPoi,
      started, at, { ...cfg, arrivalHoldSeconds: holdSeconds }, undefined, vehicle);
  }
  if (
    !dropoff &&
    offer.kind === SHIPPER_KIND.PASSENGER &&
    (!vehicle || visit?.vehicle !== vehicle)
  )
    throw new BadRequestException(
      "Hãy ngồi trên xe đang chọn trước khi đón khách.",
    );
  if (point && visit && (!door || !visit.vehicle)) {
    const [latest] = await readShipperPath(redis, orderId, visit.cityVisit);
    const now = at?.getTime() ?? Date.now();
    const radius = door || curb ? cfg.handoffRadiusM : cfg.arrivalRadiusM;
    if (
      latest &&
      latest.cityVisit === visit.cityVisit &&
      latest.at <= now &&
      now - latest.at <= cfg.arrivalSampleMs * 2 &&
      Math.hypot(latest.x - point.x, latest.y - point.y) <= radius &&
      (!door || isPathWalkable(latest, point))
    )
      return;
  }
  throw new BadRequestException(
    door
      ? "Hãy xuống xe và đi bộ tới đúng cửa giao hàng."
      : "Hãy ở trong vùng lấy hoặc giao hàng.",
  );
}
