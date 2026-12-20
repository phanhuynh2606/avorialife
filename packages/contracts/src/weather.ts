import { z } from "zod";

const SeasonCodeSchema = z.enum(["SPRING", "SUMMER", "AUTUMN", "WINTER"]);
const WeatherCodeSchema = z.enum(["SUNNY", "CLOUDY", "RAINY", "HEATWAVE"]);
const WeatherWindowSchema = z.object({
  code: WeatherCodeSchema,
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
});

export const WorldWeatherSchema = z.object({
  rainbowEndsAt: z.string().datetime().optional(),
  serverNow: z.string().datetime(),
  season: SeasonCodeSchema,
  seasonEndsAt: z.string().datetime(),
  seasonDaysRemaining: z.number().int().positive(),
  weather: WeatherWindowSchema,
  forecast: z.array(WeatherWindowSchema),
  seasonalCrops: z.array(
    z.object({
      code: z.string(),
      productCode: z.string(),
      name: z.string(),
    }),
  ),
});
export type WorldWeather = z.infer<typeof WorldWeatherSchema>;
