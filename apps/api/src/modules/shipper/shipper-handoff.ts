import { BadRequestException } from "@nestjs/common";
import { randomInt } from "node:crypto";
import { SHIPPER_STATUS, type ShipperOffer } from "@avoria/contracts";
import {
  createShipperHandoff,
  shipperHandoffView,
  ShipperHandoffStateSchema,
} from "@avoria/domain";
import { isPathWalkable, POIS, SHIPPER_KIND, type ShipperConfig } from "@avoria/game-config";
import type { RedisTokenService } from "../auth/services/redis-token.service";
import { getCityVisit, readShipperPath } from "./shipper-shift";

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
  return createShipperHandoff(cfg, {
    bags,
    ticket: bags[randomInt(bags.length)]!,
    defect: randomInt(offer.item?.quantity ?? 1),
    pin: String(randomInt(10_000)).padStart(4, "0"),
  });
}

export function shipperDeliveryParking(offer: ShipperOffer, dropoff: boolean) {
  return dropoff && offer.kind !== SHIPPER_KIND.PASSENGER
    ? POIS.find((p) => p.code === offer.dropoffPoi)?.shipperDoor?.parking
    : undefined;
}

export function activeShipperHandoff(
  raw: unknown,
  offer: ShipperOffer,
  status: string,
) {
  if (
    raw == null ||
    (status !== SHIPPER_STATUS.AT_PICKUP &&
      status !== SHIPPER_STATUS.AT_DROPOFF)
  )
    return null;
  const dropoff = status === SHIPPER_STATUS.AT_DROPOFF;
  return shipperHandoffView(
    ShipperHandoffStateSchema.parse(raw),
    offer,
    dropoff,
    !!shipperDeliveryParking(offer, dropoff),
  );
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
) {
  const door = !!shipperDeliveryParking(offer, dropoff);
  const point = POIS.find(
    (p) => p.code === (dropoff ? offer.dropoffPoi : offer.pickupPoi),
  )?.at;
  const visit = await getCityVisit(redis, playerId);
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
    const radius = door ? cfg.handoffRadiusM : cfg.arrivalRadiusM;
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
