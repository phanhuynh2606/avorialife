import { z } from "zod";
import type { CropConfig } from "./crops";

export const SEASON = {
  SPRING: "SPRING",
  SUMMER: "SUMMER",
  AUTUMN: "AUTUMN",
  WINTER: "WINTER",
} as const;
export const SeasonCodeSchema = z.nativeEnum(SEASON);
export type SeasonCode = z.infer<typeof SeasonCodeSchema>;
export const SEASONS = Object.values(SEASON);
export const SEASON_NAMES: Record<SeasonCode, string> = {
  SPRING: "Xuân",
  SUMMER: "Hạ",
  AUTUMN: "Thu",
  WINTER: "Đông",
};

export const WEATHER = {
  SUNNY: "SUNNY",
  CLOUDY: "CLOUDY",
  RAINY: "RAINY",
  HEATWAVE: "HEATWAVE",
} as const;
export type WeatherCode = (typeof WEATHER)[keyof typeof WEATHER];
export const WEATHER_NAMES: Record<WeatherCode, string> = {
  SUNNY: "Nắng đẹp",
  CLOUDY: "Mây dịu",
  RAINY: "Trời mưa",
  HEATWAVE: "Nắng gắt",
};

export const RAINBOW = z.object({
  durationMinutes: z.number().int().min(2).max(60),
  radius: z.number().positive(),
  titleCount: z.number().int().positive(),
}).parse({ durationMinutes: 10, radius: 30, titleCount: 5 });
export const RAINBOW_TITLE = { code: "rainbow_hunter", name: "Thợ săn cầu vồng" };
export const RAINBOW_CARD = { code: "rainbow_postcard", name: "Bưu thiếp cầu vồng", type: "MATERIAL", isTradeable: false } as const;

const weight = z.number().int().min(0).max(100);
const WeightsSchema = z
  .object({
    SUNNY: weight,
    CLOUDY: weight,
    RAINY: weight,
    HEATWAVE: weight,
  })
  .refine(
    (w) => Object.values(w).reduce((sum, value) => sum + value, 0) === 100,
    {
      message: "Tổng trọng số thời tiết phải bằng 100",
    },
  );

export const WeatherConfigSchema = z.object({
  epoch: z
    .string()
    .datetime({ offset: true })
    .refine((s) => s.endsWith("T00:00:00+07:00")),
  seasonDays: z.number().int().min(7).max(14),
  windowHours: z
    .number()
    .int()
    .positive()
    .refine((n) => 24 % n === 0),
  weights: WeightsSchema,
  heatwave: z.object({
    dryAfterFraction: z.number().gt(0).lt(1),
    dryMultiplier: z.number().gte(1),
  }),
});
export type WeatherConfig = z.infer<typeof WeatherConfigSchema>;

export const WEATHER_CONFIG: WeatherConfig = {
  epoch: "2026-12-01T00:00:00+07:00",
  seasonDays: 7,
  windowHours: 3,
  weights: { SUNNY: 45, CLOUDY: 25, RAINY: 20, HEATWAVE: 10 },
  heatwave: { dryAfterFraction: 0.35, dryMultiplier: 1.4 },
};

function seasonalCrop(
  key: string,
  name: string,
  season: SeasonCode,
  seedCostXu: number,
  growSeconds: number,
  harvestQuantity: number,
  sellXuPerUnit: number,
  xpReward: number,
): CropConfig {
  return {
    code: `seed_${key}`,
    family: key === "green_rice" ? "Ngũ cốc" : "Hoa và quả",
    productCode: `crop_${key}`,
    name,
    season,
    unlockLevel: 8,
    seedCostXu,
    growSeconds,
    harvestQuantity,
    sellXuPerUnit,
    xpReward,
  };
}

export const SEASONAL_CROPS = [
  seasonalCrop(
    "peach_blossom",
    "Hoa Đào Mini",
    SEASON.SPRING,
    120,
    7200,
    4,
    65,
    95,
  ),
  seasonalCrop("lotus", "Sen Hồ Tây", SEASON.SUMMER, 150, 9000, 4, 80, 115),
  seasonalCrop(
    "green_rice",
    "Cốm Làng Vòng",
    SEASON.AUTUMN,
    180,
    10800,
    5,
    75,
    130,
  ),
  seasonalCrop("daisy", "Cúc Họa Mi", SEASON.WINTER, 140, 7200, 4, 72, 100),
];
