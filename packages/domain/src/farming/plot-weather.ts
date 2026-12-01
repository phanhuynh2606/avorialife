import {
  dryAt,
  dryHarvestDue,
  WEATHER,
  wateredHarvestDue,
  type CareConfig,
  type ConfigReader,
  type WeatherConfig,
} from "@avoria/game-config";
import type { FarmPlotEntity } from "../farming";
import { firstWeatherBetween } from "../weather";

interface PlotGrowth {
  driesAt: Date | null;
  dueAt: Date;
  dryMultiplier: number;
  laterHeat?: { at: Date; multiplier: number };
}

export function resolvePlotGrowth(
  plantedAt: Date,
  growSeconds: number,
  care: CareConfig,
  weather?: WeatherConfig,
): PlotGrowth {
  const driesAt = dryAt(plantedAt, growSeconds, care);
  const dueAt = dryHarvestDue(plantedAt, growSeconds, care);
  const normal = { driesAt, dueAt, dryMultiplier: care.dryMultiplier };
  if (!driesAt || !weather?.weights.HEATWAVE) return normal;
  const heatAt = firstWeatherBetween(
    WEATHER.HEATWAVE,
    plantedAt,
    new Date(dueAt.getTime() - 1),
    weather,
  );
  if (!heatAt) return normal;
  const multiplier = Math.max(
    care.dryMultiplier,
    weather.heatwave.dryMultiplier,
  );
  if (heatAt > driesAt) {
    const remainingGrowth =
      (dueAt.getTime() - heatAt.getTime()) / care.dryMultiplier;
    return {
      ...normal,
      dueAt: new Date(
        Math.round(heatAt.getTime() + remainingGrowth * multiplier),
      ),
      laterHeat: { at: heatAt, multiplier },
    };
  }
  // A heatwave can dry the soil sooner, beginning when the heat reaches the plot.
  const elapsed =
    (heatAt.getTime() - plantedAt.getTime()) / (growSeconds * 1000);
  const heatCare = {
    ...care,
    dryAfterFraction: Math.max(
      elapsed,
      Math.min(care.dryAfterFraction, weather.heatwave.dryAfterFraction),
    ),
    dryMultiplier: multiplier,
  };
  return {
    driesAt: dryAt(plantedAt, growSeconds, heatCare),
    dueAt: dryHarvestDue(plantedAt, growSeconds, heatCare),
    dryMultiplier: multiplier,
  };
}

export function waterPlotDue(
  dueAt: Date,
  wateredAt: Date,
  growth: Pick<PlotGrowth, "dryMultiplier" | "laterHeat">,
) {
  const heat = growth.laterHeat;
  if (!heat || dueAt <= heat.at)
    return wateredHarvestDue(dueAt, wateredAt, growth);
  const heatedCare = { dryMultiplier: heat.multiplier };
  if (wateredAt >= heat.at)
    return wateredHarvestDue(dueAt, wateredAt, heatedCare);
  // Undo both projected dry rates when water arrives ahead of a later heatwave.
  const normal = wateredHarvestDue(heat.at, wateredAt, growth).getTime();
  const heatDuration =
    wateredHarvestDue(dueAt, heat.at, heatedCare).getTime() - heat.at.getTime();
  return new Date(normal + heatDuration);
}

export function resolvePlotWeather(
  plot: FarmPlotEntity,
  growSeconds: number,
  now: Date,
  care: CareConfig,
  weather: WeatherConfig,
) {
  const { plantedAt, harvestDueAt } = plot;
  if (plot.status !== "GROWING" || !plantedAt || !harvestDueAt || plot.hasWater)
    return { plot, growth: care, rained: false };

  const growth = resolvePlotGrowth(
    plantedAt,
    growSeconds,
    care,
    plot.weatherVersion == null ? undefined : weather,
  );
  const dries = growth.driesAt;
  const rainAt =
    dries && weather.weights.RAINY > 0
      ? firstWeatherBetween(
          WEATHER.RAINY,
          new Date(Math.max(dries.getTime(), Date.parse(weather.epoch))),
          new Date(Math.min(now.getTime(), harvestDueAt.getTime() - 1)),
          weather,
        )
      : null;
  return {
    plot: {
      ...plot,
      hasWater: !!rainAt || !dries || now < dries,
      harvestDueAt: rainAt
        ? waterPlotDue(harvestDueAt, rainAt, growth)
        : harvestDueAt,
    },
    growth,
    rained: !!rainAt,
  };
}

export async function resolveStoredPlotWeather(
  config: ConfigReader,
  plot: FarmPlotEntity,
  now: Date,
  care: CareConfig,
) {
  if (plot.status !== "GROWING" || !plot.cropKey || plot.hasWater)
    return { plot, growth: care, rained: false };
  const [{ data: crops }, { data: weather }] = await Promise.all([
    config.get("crops", plot.configVersion),
    config.get("weather", plot.weatherVersion),
  ]);
  const crop = crops[plot.cropKey];
  return crop
    ? resolvePlotWeather(plot, crop.growSeconds, now, care, weather)
    : { plot, growth: care, rained: false };
}
