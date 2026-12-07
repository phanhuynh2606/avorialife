"use client";

import React from "react";
import type { WorldWeather } from "@avoria/contracts";
import { SEASON_NAMES, WEATHER, WEATHER_NAMES } from "@avoria/game-config";
import { WeatherIcon } from "../icons";

const forecastTime = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

interface WeatherWidgetProps {
  weather: WorldWeather;
  clock?: React.ReactNode;
  night?: boolean;
}

export function WeatherWidget({ weather, clock, night }: WeatherWidgetProps) {
  const code = weather.weather.code;
  const CurrentIcon = WeatherIcon[code];
  return (
    <details
      className={
        code === WEATHER.HEATWAVE ? "hd-weather is-heatwave" : "hd-weather"
      }
    >
      <summary
        className={`hd2-clock${night ? " night" : ""}`}
        title={
          clock
            ? "Giờ Việt Nam · bấm xem dự báo và cây theo mùa"
            : "Xem dự báo và cây theo mùa"
        }
      >
        {clock && (
          <>
            <span className="hd-weather-clock">{clock}</span>
            <span className="hd-weather-sep" aria-hidden>
              ·
            </span>
          </>
        )}
        <span className="hd-weather-info">
          <CurrentIcon /> {WEATHER_NAMES[code]} ·{" "}
          {SEASON_NAMES[weather.season]} · {weather.seasonDaysRemaining} ngày
        </span>
      </summary>
      <div className="hd-weather-popup">
        {code === WEATHER.HEATWAVE && (
          <p className="hd-weather-warning">
            Nắng gắt làm đất khô sớm và cây lớn chậm hơn khi thiếu nước.
          </p>
        )}
        {code === WEATHER.RAINY && <p>Trời mưa tự tưới các ô đất đang khô.</p>}
        <strong>Dự báo 24 giờ (giờ Việt Nam)</strong>
        <ul>
          {weather.forecast.map(({ startsAt, code }) => {
            const ForecastIcon = WeatherIcon[code];
            return (
              <li key={startsAt}>
                <time dateTime={startsAt}>{forecastTime.format(new Date(startsAt))}</time>
                <span><ForecastIcon /> {WEATHER_NAMES[code]}</span>
              </li>
            );
          })}
        </ul>
        <strong>Cây mùa {SEASON_NAMES[weather.season]}</strong>
        <p>
          {weather.seasonalCrops.map((crop) => crop.name).join(", ") ||
            "Chưa có giống độc quyền."}
        </p>
      </div>
    </details>
  );
}
