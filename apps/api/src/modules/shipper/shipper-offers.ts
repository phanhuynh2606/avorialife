import { randomInt, randomUUID } from "node:crypto";
import type { ShipperOffer } from "@avoria/contracts";
import { shipperDeadlineSeconds, shipperRewardXu } from "@avoria/domain";
import {
  pickShipperRoutes,
  POIS,
  SHIPPER_CLASS,
  SHIPPER_KIND,
  SHIPPER_VEHICLE_TIER,
  type OrderGood,
  type ShipperConfig,
  type ShipperClass,
  type VehicleDef,
} from "@avoria/game-config";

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
    const quote = {
      baseXu: route.baseXu,
      distanceM: meters,
      xuPerMeter: rule.xuPerMeter,
      goodsXu: good ? good.sellXu * cfg.goodsQuantity : 0,
      multiplier: vip ? cfg.vip.multiplier : 1,
      tipPct: cfg.tipPct,
      tipBefore: cfg.tipBefore,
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
        item: good
          ? { code: good.code, name: good.name, quantity: cfg.goodsQuantity }
          : null,
        xp: reward.xp,
        reputation: reward.reputation,
        rewardXu: Math.min(maxReward, shipperRewardXu(quote)),
        goodsXu: quote.goodsXu,
        fastRewardXu: Math.min(maxReward, shipperRewardXu(quote, 0, durationSeconds * 1000)),
        tipBefore: cfg.tipBefore,
        vip,
      },
    ];
  });
}
