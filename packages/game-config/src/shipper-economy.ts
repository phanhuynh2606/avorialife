import { z } from "zod";
import { DAY_MS, getGameDayStart } from "./game-day";
import type { ShipperConfig } from "./shipper";
import { WEATHER, type WeatherCode } from "./weather";

const minute = z.number().int().min(0).max(1439);
const pct = z.number().min(0).max(1);
const minuteMs = 60_000;

export const shipperEconomyFields = {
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
