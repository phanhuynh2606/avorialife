import {
  HANOI_PORTALS,
  routeLength,
  type Point,
  type ShipperConfig,
} from "@avoria/game-config";
import { npcRideRoute } from "./npc-ride";

export function shipperParcelRoute(
  pickup: Point,
  cfg: ShipperConfig,
  botSpeedMps: number,
) {
  // Các nhà riêng dùng chung cổng phố, chọn cổng có tuyến xe ngắn nhất.
  const best = HANOI_PORTALS.map(({ streetStop: dropoff }) => ({
    dropoff,
    distanceM: routeLength(npcRideRoute(pickup, dropoff)),
  }))
    .filter(({ distanceM }) => distanceM > 0)
    .sort((a, b) => a.distanceM - b.distanceM)[0];
  if (!best) return null;
  const { parcel } = cfg;
  const fareXu = Math.round(
    parcel.openingXu + best.distanceM * parcel.xuPerMeter,
  );
  const feeXu = Math.round(fareXu * parcel.feePct);
  const botSeconds = Math.max(
    parcel.botMinSeconds,
    Math.min(parcel.botMaxSeconds, Math.ceil(best.distanceM / botSpeedMps)),
  );
  return { ...best, fareXu, feeXu, botTravelMs: botSeconds * 1000 };
}
