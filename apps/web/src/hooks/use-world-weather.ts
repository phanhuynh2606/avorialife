"use client";

import { useEffect, useState } from "react";
import {
  ApiRoutes,
  WorldWeatherSchema,
  type WorldWeather,
} from "@avoria/contracts";
import { api } from "../lib/api";

const REFRESH_MS = 60_000;

export function useWorldWeather() {
  const [weather, setWeather] = useState<WorldWeather>();
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      const started = Date.now();
      let delay = REFRESH_MS;
      try {
        const payload = WorldWeatherSchema.parse(
          await api(`${ApiRoutes.WORLD.BASE}/${ApiRoutes.WORLD.WEATHER}`),
        );
        if (!active) return;
        setWeather(payload);
        const next = Math.min(
          Date.parse(payload.rainbowEndsAt ?? payload.weather.endsAt),
          Date.parse(payload.seasonEndsAt),
        );
        delay = Math.max(
          1000,
          Math.min(
            REFRESH_MS,
            next - Date.parse(payload.serverNow) - (Date.now() - started),
          ),
        );
      } finally {
        if (active)
          timer = setTimeout(() => {
            void refresh().catch(() => undefined);
          }, delay);
      }
    };
    void refresh().catch(() => undefined);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);
  return weather;
}
