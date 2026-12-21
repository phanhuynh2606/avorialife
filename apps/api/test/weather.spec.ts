import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { describe, expect, it, vi } from "vitest";
import { WorldWeatherSchema } from "@avoria/contracts";
import type { PrismaClient } from "@avoria/database";
import { GetHomePlotsUseCase } from "@avoria/domain";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  SEASON,
  SEASONAL_CROPS,
  WEATHER,
  WEATHER_CONFIG,
  testConfigReader,
} from "@avoria/game-config";
import { ResponseInterceptor } from "../src/common/response.interceptor";
import { PrismaFarmingRepository } from "../src/modules/farming/repositories/prisma-farming.repository";
import { GameConfigService } from "../src/modules/game-config/game-config.service";
import { WorldWeatherController } from "../src/modules/world/world-weather.controller";

const config = testConfigReader(DEFAULT_GAMEPLAY_CONFIG);
const epoch = Date.parse(WEATHER_CONFIG.epoch);
const secondsAfter = (seconds: number) => new Date(epoch + seconds * 1000);

describe("world weather API", () => {
  it("serves the registered REST route with seasonal crops and the hours ahead", async () => {
    class FixtureModule {}
    Module({
      controllers: [WorldWeatherController],
      providers: [{ provide: GameConfigService, useValue: config }],
    })(FixtureModule);
    const app = await NestFactory.create(FixtureModule, { logger: false });
    app.useGlobalInterceptors(new ResponseInterceptor());
    try {
      await app.listen(0, "127.0.0.1");
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(secondsAfter(1_800));
      const response = await fetch(`${await app.getUrl()}/v1/world/weather`);
      expect(response.status).toBe(200);
      const body = WorldWeatherSchema.parse((await response.json()).data);
      expect(body).toMatchObject({
        season: SEASON.SPRING,
        seasonDaysRemaining: 7,
        weather: {
          code: WEATHER.CLOUDY,
          endsAt: secondsAfter(10_800).toISOString(),
        },
        seasonalCrops: [
          { code: SEASONAL_CROPS[0]?.code, name: "Hoa Đào Mini" },
        ],
      });
      expect(body.forecast).toHaveLength(8);
      expect(body.forecast[0]?.startsAt).toBe(body.weather.endsAt);
    } finally {
      vi.useRealTimers();
      await app.close();
    }
  });

  it("projects offline rainfall across all 48 Prisma plots without updating DB state", async () => {
    const plantedAt = secondsAfter(20_400);
    const storedDue = secondsAfter(21_750);
    const plots = Array.from({ length: 48 }, (_, index) => ({
      id: `plot-${index}`,
      plotIndex: index,
      homeId: "home",
      cropKey: "seed_tomato",
      plantedAt,
      harvestDueAt: storedDue,
      hasBug: false,
      hasWeed: false,
      hasWater: false,
      status: "GROWING",
      fertilized: false,
      configVersion: 1,
      weatherVersion: 1,
      stolenCount: 0,
      updatedAt: plantedAt,
    }));
    const mock = {
      $transaction: vi.fn(),
      player: {
        findUnique: vi.fn(async () => ({
          id: "player",
          level: 20,
          currentXp: 0n,
          reputation: 0,
          energy: 100,
          maxEnergy: 100,
          energyUpdatedAt: plantedAt,
        })),
      },
      home: {
        findUnique: vi.fn(async () => ({ id: "home", houseLevel: 1, plots })),
      },
      cropMastery: { findMany: vi.fn(async () => []) },
    };
    const repo = new PrismaFarmingRepository(
      mock as unknown as PrismaClient,
      config as GameConfigService,
    );
    const result = await new GetHomePlotsUseCase(repo, config).execute(
      "player",
      secondsAfter(32_401),
    );
    expect(result.plots).toHaveLength(48);
    for (const plot of result.plots) {
      expect(plot).toMatchObject({
        hasWater: true,
        harvestDueAt: secondsAfter(21_720),
        status: "READY",
      });
    }
    expect(
      plots.every((plot) => !plot.hasWater && plot.harvestDueAt === storedDue),
    ).toBe(true);
    expect(mock.$transaction).not.toHaveBeenCalled();
  });
});
