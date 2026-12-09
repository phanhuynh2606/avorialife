import { SHIPPER_CAR_KIND, SHIPPER_GOODS_SOURCE, SHIPPER_STATUS, type ShipperOffer } from "@avoria/contracts";
import { findCityNavigationRoute, POIS, routeLength, SHIPPER_CLASS, SHIPPER_KIND, SHIPPER_MISSION, SHIPPER_MISSION_STREAK, SHIPPER_VEHICLE_TIER, shipperVehicleAllowed, type Point, type ShipperClass, type ShipperConfig, type VehicleDef } from "@avoria/game-config";

export const shipperDistance = (route: readonly Point[]): number =>
  routeLength(route);

export function shipperDeadlineSeconds(
  distanceM: number,
  speedMps: number,
  rule: { minSeconds: number },
  timeMultiplier: number,
): number {
  return Math.max(
    rule.minSeconds,
    Math.ceil((distanceM / speedMps) * timeMultiplier),
  );
}

export const SHIPPER_RANK = { NORMAL: "NORMAL", VIP: "VIP" } as const;
export const shipperRank = (
  reputation: number,
  averageRating: number | null,
  cfg: Pick<ShipperConfig, "vipReputation" | "vipMinRating">,
) => reputation >= cfg.vipReputation && averageRating !== null && averageRating >= cfg.vipMinRating
  ? SHIPPER_RANK.VIP
  : SHIPPER_RANK.NORMAL;

export const shipperExpired = (nowMs: number, deadlineMs: number): boolean =>
  nowMs >= deadlineMs;

/** Keep accepting stop samples after the delivery deadline, up to one order duration. */
export function shipperOrderExpiresAt(order: {
  deadlineAt: Date; acceptedAt: Date; pickedUpAt: Date | null; status: string;
}) {
  const deadline = +order.deadlineAt;
  if (!order.pickedUpAt || order.status === SHIPPER_STATUS.RETURNING) return deadline;
  return deadline + (deadline - +order.acceptedAt);
}

export const isShipperGardenOrder = (
  draw: number,
  cfg: Pick<ShipperConfig, "gardenOrderShare">,
): boolean => draw < cfg.gardenOrderShare;

export interface ShipperQuote {
  baseXu: number;
  distanceM: number;
  xuPerMeter: number;
  goodsXu: number;
  multiplier: number;
}

export function shipperRewardXu(quote: ShipperQuote): number {
  const deliveryFee =
    quote.baseXu + Math.round(quote.distanceM * quote.xuPerMeter);
  return (
    quote.goodsXu +
    Math.round(deliveryFee * quote.multiplier)
  );
}

export function shipperCarEligible(rank: string | undefined, vehicle?: VehicleDef) {
  return rank === SHIPPER_CLASS.CAR && shipperVehicleAllowed(SHIPPER_VEHICLE_TIER.CAR, vehicle);
}

export function makeShipperCarOffer(
  cfg: ShipperConfig,
  rank: string,
  vehicle: VehicleDef,
  candidates: readonly ShipperOffer[],
  random: () => number,
): ShipperOffer | undefined {
  const car = cfg.carOrders;
  if (!shipperCarEligible(rank, vehicle) || random() >= car.carOfferChance) return undefined;
  const group = random() < car.groupShare;
  const multiplier = group ? car.groupMultiplier : car.bulkyMultiplier;
  for (const source of candidates) {
    const from = POIS.find(({ code }) => code === source.pickupPoi);
    const to = POIS.find(({ code }) => code === source.dropoffPoi);
    if (!from || !to) continue;
    const route = findCityNavigationRoute(from.at, to.at, true, to.code);
    const meters = routeLength(route);
    if (meters < cfg.routeMeters.min || meters > cfg.routeMeters.max) continue;
    const end = route.at(-1)!;
    if (Math.hypot(end.x - to.at.x, end.y - to.at.y) > cfg.arrivalRadiusM) continue;
    const rule = cfg.rules[group ? SHIPPER_KIND.PASSENGER : SHIPPER_KIND.AGRI];
    const serviceSeconds = group ? car.groupSeconds : car.bulkySteps * car.bulkySeconds * 2;
    const carOrder = group
      ? { multiplier, passengers: car.minPassengers + Math.floor(random() * (car.maxPassengers - car.minPassengers + 1)) }
      : { multiplier, cargo: car.cargoNames[Math.floor(random() * car.cargoNames.length)]! };
    return {
      ...source, ...cfg.normal, carOrder,
      kind: group ? SHIPPER_CAR_KIND.GROUP : SHIPPER_CAR_KIND.BULKY,
      minVehicleTier: SHIPPER_VEHICLE_TIER.CAR,
      distanceM: meters,
      durationSeconds: shipperDeadlineSeconds(meters, vehicle.speed, rule, cfg.timeMultiplier) + serviceSeconds,
      item: null, goodsSource: SHIPPER_GOODS_SOURCE.MERCHANT, goodsXu: 0, vip: false,
      rewardXu: shipperRewardXu({ ...rule, distanceM: meters, goodsXu: 0, multiplier }),
    };
  }
  return undefined;
}

export interface ShipperPathSample {
  at: number;
  x: number;
  y: number;
  meters: number;
  cityVisit: string;
  vehicle?: string | null;
}

export const shipperPathKey = (orderId: string) => "shipper:path:" + orderId;
export const shipperMotionKey = (orderId: string) => "shipper:motion:" + orderId;
export const shipperPracticeId = (playerId: string) => "practice:" + playerId;

export function shipperMissionAllowed(step: number, mission: number | undefined, rank: ShipperClass) {
  if (mission === undefined) return step >= SHIPPER_MISSION.M5;
  return mission === step && (mission === SHIPPER_MISSION.M5 ? rank === SHIPPER_CLASS.MOTO : rank === SHIPPER_CLASS.BIKE);
}

export function shipperMissionDelivery(step: number, streak: number, mission: number | undefined, stars: number) {
  if (mission !== step || mission == null || mission === SHIPPER_MISSION.M4)
    return { step, streak };
  if (mission === SHIPPER_MISSION.M3) {
    const next = stars >= SHIPPER_MISSION_STREAK.stars ? streak + 1 : 0;
    if (next < SHIPPER_MISSION_STREAK.count) return { step, streak: next };
    return { step: SHIPPER_MISSION.M4, streak: SHIPPER_MISSION_STREAK.count };
  }
  return { step: step + 1, streak };
}

export function shipperStoppedAt(
  samples: readonly ShipperPathSample[],
  point: { x: number; y: number },
  cityVisit: string,
  since: number,
  now: number,
  cfg: Pick<ShipperConfig, "arrivalRadiusM" | "arrivalMaxSpeed" | "arrivalHoldSeconds" | "arrivalSampleMs">,
): boolean {
  const maxGap = cfg.arrivalSampleMs * 2;
  const inside = (p: ShipperPathSample) =>
    p.at >= since &&
    p.cityVisit === cityVisit &&
    Number.isFinite(p.meters) &&
    p.meters >= 0 &&
    Math.hypot(p.x - point.x, p.y - point.y) <= cfg.arrivalRadiusM;
  const [latest] = samples;
  if (!latest || latest.at > now || now - latest.at > maxGap || !inside(latest)) return false;

  for (let i = 1; i < samples.length; i++) {
    const previous = samples[i]!;
    const next = samples[i - 1]!;
    const elapsed = next.at - previous.at;
    const distance = next.meters - previous.meters;
    const displacement = Math.hypot(next.x - previous.x, next.y - previous.y);
    if (!inside(previous) || elapsed <= 0 || elapsed > maxGap ||
        distance < 0 || Math.max(distance, displacement) * 1000 > cfg.arrivalMaxSpeed * elapsed)
      return false;
    if (latest.at - previous.at >= cfg.arrivalHoldSeconds * 1000) return true;
  }

  return false;
}
