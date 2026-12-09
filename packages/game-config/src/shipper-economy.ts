import { z } from "zod";
import { DAY_MS, getGameDayStart } from "./game-day";
import type { ShipperConfig } from "./shipper";
import { WEATHER, type WeatherCode } from "./weather";

const minute = z.number().int().min(0).max(1439);
const pct = z.number().min(0).max(1);
const minuteMs = 60_000;

export const shipperEconomyFields = {
  dailyXuCaps: z.array(z.object({
    fromLevel: z.number().int().positive(),
    xu: z.number().int().nonnegative().max(1_000_000),
  }).strict()).min(1).max(20).refine(
    (caps) => caps[0]!.fromLevel === 1 && caps.every((cap, i) => !i ||
      (cap.fromLevel > caps[i - 1]!.fromLevel && cap.xu >= caps[i - 1]!.xu)),
    "Dải cấp bắt đầu từ 1, cấp tăng dần và trần Xu không giảm",
  ).default([
    { fromLevel: 1, xu: 3_600 },
    { fromLevel: 10, xu: 5_000 },
    { fromLevel: 18, xu: 14_000 },
    { fromLevel: 30, xu: 16_400 },
  ]),
  demandByHour: z
    .array(
      z
        .object({
          startMinute: minute,
          endMinute: minute,
          fareBonusPct: pct,
        })
        .strict()
        .refine((window) => window.startMinute < window.endMinute),
    )
    .max(12)
    .refine(
      (windows) =>
        windows.every(
          (window, i) => !i || windows[i - 1]!.endMinute <= window.startMinute,
        ),
      "Các khung giờ phải được sắp xếp và không trùng nhau",
    )
    .default([
      { startMinute: 360, endMinute: 540, fareBonusPct: 0.1 },
      { startMinute: 660, endMinute: 810, fareBonusPct: 0.1 },
      { startMinute: 1020, endMinute: 1200, fareBonusPct: 0.1 },
    ]),
  weatherBonus: pct.default(0.2),
  nightBonus: z
    .object({ startMinute: minute, endMinute: minute, fareBonusPct: pct })
    .strict()
    .refine((window) => window.startMinute !== window.endMinute)
    .default({ startMinute: 1260, endMinute: 300, fareBonusPct: 0.2 }),
  maxBonusPct: pct.default(0.3),
  platformFeePct: pct.default(0.1),
  offerWaitSeconds: z.number().int().min(0).max(300).default(10),
  peakOfferWaitSeconds: z.number().int().min(0).max(300).default(5),
};

export function shipperDailyXuCap(cfg: Pick<ShipperConfig, "dailyXuCaps">, level: number) {
  return [...cfg.dailyXuCaps].reverse().find(({ fromLevel }) => level >= fromLevel)!.xu;
}

export function capShipperPayout(
  { fareXu, tipXu, bonusXu, platformFeeXu }: {
    fareXu: number; tipXu: number; bonusXu: number; platformFeeXu: number;
  },
  remainingXu: number,
) {
  const netFare = fareXu - platformFeeXu;
  const remaining = Math.max(0, remainingXu);
  if (netFare + tipXu + bonusXu <= remaining && remaining > 0)
    return { fareXu, tipXu, bonusXu, platformFeeXu };
  const paidNetFare = Math.min(netFare, remaining);
  const fee = netFare === 0 ? 0 : Math.floor(platformFeeXu * paidNetFare / netFare);
  const tip = Math.min(tipXu, remaining - paidNetFare);
  return {
    fareXu: paidNetFare + fee,
    tipXu: tip,
    bonusXu: Math.min(bonusXu, remaining - paidNetFare - tip),
    platformFeeXu: fee,
  };
}

export function shipperDemandAt(
  cfg: ShipperConfig,
  now: Date,
  weather: WeatherCode,
) {
  const day = +getGameDayStart(now);
  const time = (+now - day) / minuteMs;
  const peak = cfg.demandByHour.find(
    ({ startMinute, endMinute }) => time >= startMinute && time < endMinute,
  );
  const { startMinute, endMinute, fareBonusPct } = cfg.nightBonus;
  const night =
    startMinute < endMinute
      ? time >= startMinute && time < endMinute
      : time >= startMinute || time < endMinute;
  const rain = weather === WEATHER.RAINY;
  const multiplier =
    1 +
    Math.min(
      cfg.maxBonusPct,
      (peak?.fareBonusPct ?? 0) +
        (night ? fareBonusPct : 0) +
        (rain ? cfg.weatherBonus : 0),
    );
  const boundaries = [
    ...cfg.demandByHour.flatMap((window) => [
      window.startMinute,
      window.endMinute,
    ]),
    startMinute,
    endMinute,
  ];
  const nextChangeAt = Math.min(
    ...boundaries.map(
      (value) => day + value * minuteMs + (value <= time ? DAY_MS : 0),
    ),
  );
  return { peak: !!peak, rain, night, multiplier, nextChangeAt };
}

export function shipperFareAfterBonus(
  fare: number,
  multiplier: number,
  maxFare: number,
) {
  return Math.min(maxFare, fare * multiplier);
}

export function shipperFareAndFee(
  fare: number,
  farePct: number,
  platformFeePct: number,
) {
  const fareXu = Math.round(fare * farePct);
  return { fareXu, platformFeeXu: Math.round(fareXu * platformFeePct) };
}

export function shipperRatingTip(
  fareXu: number,
  farePct: number,
  stars: number,
  cfg: Pick<ShipperConfig, "tipByStars">,
) {
  return Math.round(fareXu * farePct * (cfg.tipByStars[stars - 1] ?? 0));
}
