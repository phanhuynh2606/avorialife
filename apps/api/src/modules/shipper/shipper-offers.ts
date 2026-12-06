import { randomInt, randomUUID } from "node:crypto";
import { SHIPPER_GOODS_SOURCE, type ShipperBoard, type ShipperOffer } from "@avoria/contracts";
import type { ShipperProfile } from "@avoria/database";
import { isShipperGardenOrder, shipperDeadlineSeconds, shipperRewardXu } from "@avoria/domain";
import {
  pickShipperRoutes,
  POIS,
  SHIPPER_CLASS,
  SHIPPER_KIND,
  SHIPPER_VEHICLE_TIER,
  shipperFarePct,
  shipperUnlockLevel,
  type OrderGood,
  type ShipperConfig,
  type ShipperClass,
  type VehicleDef,
} from "@avoria/game-config";

type ShipperBoardState = Pick<ShipperBoard,
  "reputation" | "averageRating" | "rank" | "hasVehicle" | "canCarryPassenger" |
  "unlocked" | "offers" | "active" | "refreshAt" | "shift" | "requiredClass" | "licenses"
> & {
  profile: Pick<ShipperProfile, "firstTripCompleted" | "cooldownUntil" |
    "registeredAt" | "gearIssuedAt" | "pausedAt" | "vehicleClass"> | null;
};

export function shipperBoardView(
  now: Date,
  cfg: ShipperConfig,
  completedToday: number,
  { profile, ...view }: ShipperBoardState,
): ShipperBoard {
  return {
    ...view,
    serverNow: now.toISOString(),
    unlockLevel: cfg.unlockLevel,
    advancedUnlockLevel: shipperUnlockLevel(cfg, SHIPPER_CLASS.MOTO),
    vipReputation: cfg.vipReputation,
    vipMinRating: cfg.vipMinRating,
    completedToday,
    farePct: shipperFarePct(cfg, completedToday + 1),
    fareTiers: cfg.fareTiers,
    registered: !!profile?.registeredAt,
    gearIssued: !!profile?.gearIssuedAt,
    paused: !!profile?.pausedAt,
    vehicleClass: (profile?.vehicleClass ?? SHIPPER_CLASS.BIKE) as ShipperClass,
    registrationFeeXu: cfg.registrationFeeXu,
    rankUpFeeXu: cfg.rankUpFeeXu,
    firstTripCompleted: profile?.firstTripCompleted ?? false,
    firstTripReward: cfg.firstTrip,
    cooldownUntil: profile?.cooldownUntil?.toISOString() ?? null,
  };
}

export function buildShipperOffers(
  cfg: ShipperConfig,
  vehicles: Record<string, VehicleDef>,
  goods: { normal: OrderGood[]; vip: OrderGood[] },
  vipUnlocked: boolean,
  level: number,
  rank: ShipperClass,
): ShipperOffer[] {
  // Tuyến sinh từ POI đã mở (2 tuyến/loại); mỗi loại 1 đơn thường, thêm 1 đơn thường ngẫu nhiên, phần còn lại là VIP
  const routes = pickShipperRoutes(cfg, level, rank);
  const groups = Object.values(SHIPPER_KIND).map((kind) => routes.filter((route) => route.kind === kind));
  const normal = groups.flatMap(([route]) => (route ? [route] : []));
  const extra = groups.flatMap(([, route]) => (route ? [route] : []));
  if (extra.length) normal.push(...extra.splice(randomInt(extra.length), 1));
  const visible = [
    ...normal.map((route) => ({ route, vip: false })),
    ...(vipUnlocked ? extra.map((route) => ({ route, vip: true })) : []),
  ];

  return visible.flatMap(({ route, vip }) => {
    const pickup = POIS.find((poi) => poi.code === route.pickupPoi);
    const dropoff = POIS.find((poi) => poi.code === route.dropoffPoi);
    if (!pickup || !dropoff) return [];
    const rule = cfg.rules[route.kind];
    const passenger = rule.minVehicleTier === SHIPPER_VEHICLE_TIER.MOTORBIKE;
    const meters = route.meters;
    const speeds = Object.values(vehicles)
      .filter((vehicle) => vehicle.kind === rule.minVehicleTier)
      .map((vehicle) => vehicle.speed);
    if (meters <= 0 || speeds.length === 0) return [];
    const durationSeconds = shipperDeadlineSeconds(
      meters,
      Math.min(...speeds),
      rule,
      cfg.timeMultiplier,
    );
    const pool = route.kind === SHIPPER_KIND.AGRI ? goods.normal : goods.vip;
    const good =
      !passenger && pool.length ? pool[randomInt(pool.length)] : undefined;
    if (!passenger && !good) return [];
    const garden = !!good && isShipperGardenOrder(Math.random(), cfg);
    const quote = {
      baseXu: route.baseXu,
      distanceM: meters,
      xuPerMeter: rule.xuPerMeter,
      goodsXu: garden ? good.sellXu * cfg.goodsQuantity : 0,
      multiplier: vip ? cfg.vip.multiplier : 1,
    };
    const reward = vip ? cfg.vip : cfg.normal;
    const maxReward = rank === SHIPPER_CLASS.BIKE ? quote.goodsXu + cfg.bikeOrders.maxFeeXu : Infinity;
    return [
      {
        id: randomUUID(),
        kind: route.kind,
        pickupPoi: pickup.code,
        dropoffPoi: dropoff.code,
        minVehicleTier: rule.minVehicleTier,
        distanceM: meters,
        durationSeconds,
        goodsSource: garden ? SHIPPER_GOODS_SOURCE.GARDEN : SHIPPER_GOODS_SOURCE.MERCHANT,
        item: good
          ? { code: good.code, name: good.name, quantity: cfg.goodsQuantity }
          : null,
        xp: reward.xp,
        reputation: reward.reputation,
        rewardXu: Math.min(maxReward, shipperRewardXu(quote)),
        goodsXu: quote.goodsXu,
        vip,
      },
    ];
  });
}
