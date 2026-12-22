import type { WorldWeather } from "@avoria/contracts";
import {
  RAINBOW,
  SEASONS,
  WEATHER,
  WEATHER_CONFIG,
  type ConfigReader,
  type SeasonCode,
  type WeatherCode,
  type WeatherConfig,
} from "@avoria/game-config";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export function resolveSeasonAt(at: Date, config = WEATHER_CONFIG) {
  const epoch = Date.parse(config.epoch);
  const seasonMs = config.seasonDays * DAY_MS;
  const index = Math.floor((at.getTime() - epoch) / seasonMs);
  const season =
    SEASONS[((index % SEASONS.length) + SEASONS.length) % SEASONS.length]!;
  const endsAt = new Date(epoch + (index + 1) * seasonMs);
  return {
    season,
    endsAt,
    daysRemaining: Math.ceil((endsAt.getTime() - at.getTime()) / DAY_MS),
  };
}

export function isCropInSeason(
  season: SeasonCode | undefined,
  at: Date,
  config: WeatherConfig,
) {
  return !season || season === resolveSeasonAt(at, config).season;
}

export function resolveWeatherAt(at: Date, config = WEATHER_CONFIG) {
  const epoch = Date.parse(config.epoch);
  const windowMs = config.windowHours * HOUR_MS;
  const index = Math.floor((at.getTime() - epoch) / windowMs);
  // Hash adjacent integer windows without a mutable RNG or timezone-dependent date math.
  let hash = (index ^ 0x9e3779b9) | 0;
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  let roll = (((hash ^ (hash >>> 16)) >>> 0) / 0x100000000) * 100;
  let code: WeatherCode = WEATHER.SUNNY;
  for (const candidate of Object.values(WEATHER)) {
    roll -= config.weights[candidate];
    if (roll < 0) {
      code = candidate;
      break;
    }
  }
  return {
    code,
    startsAt: new Date(epoch + index * windowMs),
    endsAt: new Date(epoch + (index + 1) * windowMs),
  };
}

export function rainbowWindowAt(at: Date, config = WEATHER_CONFIG) {
  const { code, startsAt: start } = resolveWeatherAt(at, config);
  const local = new Date(start.getTime() + 7 * HOUR_MS);
  const minute = local.getUTCHours() * 60 + local.getUTCMinutes();
  const end = new Date(start.getTime() + RAINBOW.durationMinutes * 60_000);
  if (code === WEATHER.RAINY || minute < 360 || minute >= 1050 || at >= end) return null;
  return resolveWeatherAt(new Date(start.getTime() - 1), config).code === WEATHER.RAINY
    ? { start, end } : null;
}

export function firstWeatherBetween(
  code: WeatherCode,
  from: Date,
  through: Date,
  config: WeatherConfig,
) {
  for (let at = from; at <= through;) {
    const window = resolveWeatherAt(at, config);
    if (window.code === code) return at;
    at = window.endsAt;
  }
  return null;
}

export function hasRainBetween(
  from: Date,
  through: Date,
  config = WEATHER_CONFIG,
) {
  return firstWeatherBetween(WEATHER.RAINY, from, through, config) !== null;
}

function serializeWindow(window: ReturnType<typeof resolveWeatherAt>) {
  return {
    code: window.code,
    startsAt: window.startsAt.toISOString(),
    endsAt: window.endsAt.toISOString(),
  };
}

export class GetWorldWeatherUseCase {
  constructor(private readonly config: ConfigReader) {}

  async execute(now = new Date()): Promise<WorldWeather> {
    const [{ data: config }, { data: crops }] = await Promise.all([
      this.config.get("weather"),
      this.config.get("crops"),
    ]);
    const { season, endsAt, daysRemaining } = resolveSeasonAt(now, config);
    const current = resolveWeatherAt(now, config);
    const forecast: WorldWeather["forecast"] = [];
    for (let at = current.endsAt; at.getTime() < now.getTime() + DAY_MS;) {
      const window = resolveWeatherAt(at, config);
      forecast.push(serializeWindow(window));
      at = window.endsAt;
    }
    return {
      rainbowEndsAt: rainbowWindowAt(now, config)?.end.toISOString(),
      serverNow: now.toISOString(),
      season,
      seasonEndsAt: endsAt.toISOString(),
      seasonDaysRemaining: daysRemaining,
      weather: serializeWindow(current),
      forecast,
      seasonalCrops: Object.values(crops)
        .filter((crop) => crop.season === season)
        .map(({ code, productCode, name }) => ({ code, productCode, name })),
    };
  }
}
