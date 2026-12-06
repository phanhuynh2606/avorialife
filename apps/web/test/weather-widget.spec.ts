import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WorldWeatherSchema } from "@avoria/contracts";
import { WeatherWidget } from "../src/components/play/WeatherWidget";

describe("weather HUD", () => {
  it("renders the heat alert, 24-hour forecast times in UTC+7 and seasonal crop", () => {
    const weather = WorldWeatherSchema.parse({
      serverNow: "2026-12-01T04:00:00.000Z",
      season: "SPRING",
      seasonEndsAt: "2026-12-07T17:00:00.000Z",
      seasonDaysRemaining: 7,
      weather: {
        code: "HEATWAVE",
        startsAt: "2026-12-01T02:00:00.000Z",
        endsAt: "2026-12-01T05:00:00.000Z",
      },
      forecast: [
        {
          code: "RAINY",
          startsAt: "2026-12-01T05:00:00.000Z",
          endsAt: "2026-12-01T08:00:00.000Z",
        },
      ],
      seasonalCrops: [
        {
          code: "seed_peach_blossom",
          productCode: "crop_peach_blossom",
          name: "Hoa Đào Mini",
        },
      ],
    });
    const html = renderToStaticMarkup(
      React.createElement(WeatherWidget, {
        weather,
        clock: React.createElement("span", { className: "num" }, "19:03"),
        night: true,
      }),
    );
    expect(html).toContain("19:03");
    expect(html).toContain("Nắng gắt · Xuân · 7 ngày");
    expect(html).toContain("hd2-clock night");
    expect(html).toContain("Nắng gắt làm đất khô sớm");
    expect(html).toContain("Dự báo 24 giờ");
    expect(html).toContain("12:00");
    expect(html).toContain("Trời mưa");
    expect(html).toContain("Hoa Đào Mini");
  });
});
