import { applyLedger, ShipperOrderStatus, type Prisma } from "@avoria/database";
import { ShipperDeliverySchema, ShipperIncidentReceiptSchema, ShipperOfferSchema } from "@avoria/contracts";
import { firstWeatherBetween, resolveWeatherAt } from "@avoria/domain";
import {
  DAY_MS,
  getGameDayStart,
  shipperDemandAt,
  shipperFareAfterBonus,
  shipperFarePct,
  WEATHER,
  type ShipperConfig,
  type WeatherConfig,
} from "@avoria/game-config";

export function shipperCalendar(
  now: Date,
  cfg: ShipperConfig,
  weather: WeatherConfig,
) {
  const current = resolveWeatherAt(now, weather);
  const demand = shipperDemandAt(cfg, now, current.code);
  const rainStart = demand.rain
    ? current.startsAt
    : firstWeatherBetween(
        WEATHER.RAINY,
        current.endsAt,
        new Date(+now + DAY_MS),
        weather,
      );
  const rainEnd = rainStart && resolveWeatherAt(rainStart, weather).endsAt;
  return {
    ...demand,
    nextChangeAt: Math.min(
      demand.nextChangeAt,
      +(demand.rain ? (rainEnd ?? Infinity) : (rainStart ?? Infinity)),
    ),
    platformFeePct: cfg.platformFeePct,
    peakMinutes: cfg.demandByHour,
    nightMinutes: cfg.nightBonus,
    rainStartsAt: rainStart && +rainStart,
    rainEndsAt: rainEnd && +rainEnd,
  };
}

export async function settleShipperDeliveryLedger(
  tx: Prisma.TransactionClient,
  playerId: string,
  orderId: string,
  payout: {
    fareXu: number;
    goodsXu: number;
    tipXu: number;
    bonusXu: number;
    platformFeeXu: number;
  },
) {
  const ref = { type: "shipper", id: orderId };
  const gold = (amount: number) => [
    { currency: "GOLD" as const, delta: BigInt(amount) },
  ];
  let wallet = await applyLedger(
    tx,
    playerId,
    gold(payout.fareXu + payout.goodsXu),
    "SHIPPER_REWARD",
    ref,
    `shipper:${orderId}`,
  );
  if (payout.tipXu)
    wallet = await applyLedger(
      tx,
      playerId,
      gold(payout.tipXu),
      "SHIPPER_TIP",
      ref,
      `shipper:tip:${orderId}`,
    );
  if (payout.bonusXu)
    wallet = await applyLedger(
      tx,
      playerId,
      gold(payout.bonusXu),
      "SHIPPER_BONUS",
      ref,
      `shipper:bonus:${orderId}`,
    );
  if (payout.platformFeeXu)
    wallet = await applyLedger(
      tx,
      playerId,
      gold(-payout.platformFeeXu),
      "SHIPPER_PLATFORM_FEE",
      ref,
      `shipper:fee:${orderId}`,
    );
  return wallet;
}

export function shipperTripCost(
  distance: number,
  metersPerXu: number | null | undefined,
) {
  return {
    distanceM: Math.round(distance),
    fuelXu: metersPerXu ? Math.round(distance / metersPerXu) : 0,
  };
}

export function shipperLockedFare(
  fare: number,
  multiplier: number | null | undefined,
  cap: number,
) {
  return multiplier == null
    ? fare
    : shipperFareAfterBonus(fare, multiplier, cap);
}

export function completedShipperOrdersToday(
  tx: Prisma.TransactionClient,
  playerId: string,
  now: Date,
) {
  const day = getGameDayStart(now);
  return tx.shipperOrder.count({
    where: {
      playerId,
      status: ShipperOrderStatus.COMPLETED,
      onboardingMission: null,
      completedAt: { gte: day, lt: new Date(+day + DAY_MS) },
    },
  });
}

export async function earnedShipperXuToday(tx: Prisma.TransactionClient, playerId: string, now: Date) {
  const day = getGameDayStart(now);
  const orders = await tx.shipperOrder.findMany({
    where: {
      playerId,
      status: { in: [ShipperOrderStatus.COMPLETED, ShipperOrderStatus.FAILED] },
      completedAt: { gte: day, lt: new Date(+day + DAY_MS) },
    },
    select: { offer: true, deliveryReceipt: true },
  });
  return orders.reduce((sum, { offer, deliveryReceipt }) => {
    const delivery = ShipperDeliverySchema.safeParse(deliveryReceipt);
    if (delivery.success) {
      const { rewardXu, fareXu, tipXu = 0, bonusXu = 0, platformFeeXu = 0 } = delivery.data;
      if (fareXu !== undefined) return sum + fareXu + tipXu + bonusXu - platformFeeXu;
      const original = ShipperOfferSchema.safeParse(offer);
      return sum + Math.max(0, rewardXu - (original.data?.goodsXu ?? 0));
    }
    const noShow = ShipperIncidentReceiptSchema.safeParse(deliveryReceipt);
    return sum + (noShow.success ? noShow.data.compensationXu + (noShow.data.bonusXu ?? 0) : 0);
  }, 0);
}

export async function nextShipperFarePct(
  tx: Prisma.TransactionClient,
  playerId: string,
  now: Date,
  cfg: ShipperConfig,
) {
  return shipperFarePct(
    cfg,
    (await completedShipperOrdersToday(tx, playerId, now)) + 1,
  );
}

export function nextShipperOfferAt(cfg: ShipperConfig, now: Date) {
  const seconds = shipperDemandAt(cfg, now, WEATHER.SUNNY).peak
    ? cfg.peakOfferWaitSeconds
    : cfg.offerWaitSeconds;
  return new Date(+now + seconds * 1000);
}
