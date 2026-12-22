import { MASTERY_TITLE } from "@avoria/game-config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@avoria/database";
import { describe, expect, it } from "vitest";
import type { RedisTokenService } from "../src/modules/auth/services/redis-token.service";
import { FarmingController } from "../src/modules/farming/farming.controller";
import { PrismaFarmingRepository } from "../src/modules/farming/repositories/prisma-farming.repository";
import { GameConfigService } from "../src/modules/game-config/game-config.service";
import { QuestService } from "../src/modules/quest/quest.service";
import { isCropInSeason } from "@avoria/domain";

const url = process.env.FARM07_DATABASE_URL;
const PLOTS = 48;
const actions = ["PLANT", "CARE", "HARVEST"] as const;

describe.skipIf(!url)("FARM-07 PostgreSQL", () => {
  it("đo ba thao tác API trên 48 ô đất", async () => {
    const db = new PrismaClient({
      datasourceUrl: url,
      log: [{ level: "query", emit: "event" }],
      transactionOptions: { timeout: 15_000 },
    });
    const cache = new Map<string, string>();
    const redis = {
      get: async (key: string) => cache.get(key) ?? null,
      set: async (key: string, value: string, _ttl: number, nx = false) => {
        if (nx && cache.has(key)) return false;
        cache.set(key, value);
        return true;
      },
      del: async (key: string) => cache.delete(key),
    } as unknown as RedisTokenService;
    const config = new GameConfigService(db, redis);
    const repo = new PrismaFarmingRepository(
      db,
      config,
      new QuestService(db, config),
    );
    const controller = new FarmingController(repo, config, redis);
    let queries = 0;
    db.$on("query", () => queries++);
    const measurements: { action: string; ms: number; queries: number }[] = [];
    try {
      await config.seedDefaults();
      const [crops, weather, energy, inventory] = await Promise.all([
        config.get("crops"),
        config.get("weather"),
        config.get("energy"),
        config.get("inventory"),
      ]);
      const crop = Object.values(crops.data).find((candidate) =>
        isCropInSeason(candidate.season, new Date(), weather.data),
      )!;
      const seed = await db.itemDefinition.upsert({
        where: { code: crop.code },
        create: {
          code: crop.code,
          name: crop.name,
          type: "SEED",
          maxStack: inventory.data.MAX_STACK,
        },
        update: {},
      });

      for (const action of [
        ...actions,
        ...actions,
        ...actions,
        "PARTIAL" as const,
      ]) {
        const name = `farm07-${randomUUID().slice(0, 12)}`;
        const account = await db.account.create({
          data: {
            email: `${name}@example.invalid`,
            passwordHash: "fixture",
            player: {
              create: {
                username: name,
                displayName: name,
                level: Math.max(10, crop.unlockLevel),
                home: { create: {} },
              },
            },
          },
          include: { player: { include: { home: true } } },
        });
        const player = account.player!;
        try {
          const homeId = player.home!.id;
          const before = (await config.get("care")).data.masteryGold - 1;
          if (action === "HARVEST") {
            await db.cropMastery.create({data: {playerId: player.id, cropKey: crop.code, harvests: before}});
          }
          const planting = action === "PLANT" || action === "PARTIAL";
          const seedQuantity = action === "PARTIAL" ? 3 : PLOTS;
          const now = Date.now();
          await db.farmPlot.createMany({
            data: Array.from({ length: PLOTS }, (_, plotIndex) => ({
              homeId,
              plotIndex,
              ...(!planting && {
                status: "GROWING" as const,
                cropKey: crop.code,
                plantedAt: new Date(
                  now -
                    (action === "HARVEST"
                      ? crop.growSeconds * 1_000 + 45_000
                      : 0),
                ),
                harvestDueAt: new Date(
                  now +
                    (action === "HARVEST" ? -5_000 : crop.growSeconds * 1_000),
                ),
                hasWater: true,
                hasBug: action === "CARE",
                configVersion: crops.version,
                weatherVersion: weather.version,
              }),
            })),
          });
          if (planting) {
            await db.inventoryItem.createMany({
              data: Array.from(
                { length: Math.ceil(seedQuantity / seed.maxStack) },
                (_, slotIndex) => ({
                  playerId: player.id,
                  itemDefinitionId: seed.id,
                  slotIndex,
                  quantity: Math.min(
                    seed.maxStack,
                    seedQuantity - slotIndex * seed.maxStack,
                  ),
                }),
              ),
            });
          }
          const user = { playerId: player.id, sub: account.id, username: name };
          const body = {
            action: planting ? ("PLANT" as const) : action,
            seedCode: crop.code,
          };
          const start = performance.now();
          queries = 0;
          const result = await controller.batchFarm(user, body, name);
          const measurement = {
            action,
            ms: Math.round(performance.now() - start),
            queries,
          };
          const completed = action === "PARTIAL" ? seedQuantity : PLOTS;
          if (action === "PARTIAL") {
            expect(result.stopped).toBeTruthy();
            expect(result.results.at(-1)).toMatchObject({
              plotIndex: completed,
              ok: false,
            });
          } else {
            measurements.push(measurement);
            expect(result.stopped).toBeUndefined();
          }
          expect(
            result.results.filter((row) => row.ok).map((row) => row.plotIndex),
          ).toEqual(Array.from({ length: completed }, (_, index) => index));
          expect(await controller.batchFarm(user, body, name)).toEqual(result);
          const cost = planting
            ? energy.data.PLANT_SEED_COST
            : action === "CARE"
              ? energy.data.CARE_PLOT_COST
              : energy.data.HARVEST_COST;
          const saved = await db.player.findUniqueOrThrow({
            where: { id: player.id },
          });
          expect(saved.energy).toBe(saved.maxEnergy - completed * cost);
          const plots = await db.farmPlot.findMany({
            where: { homeId },
            orderBy: { plotIndex: "asc" },
          });
          expect(
            plots.filter((plot) =>
              planting
                ? plot.cropKey === crop.code
                : action === "CARE"
                  ? !plot.hasBug
                  : plot.status === "EMPTY",
            ),
          ).toHaveLength(completed);
          const bag = await db.inventoryItem.aggregate({
            where: { playerId: player.id },
            _sum: { quantity: true },
          });
          const yieldCount = result.results.reduce(
            (sum, row) => sum + (row.quantity ?? 0),
            0,
          );
          expect(bag._sum.quantity ?? 0).toBe(yieldCount);
          if (action === "HARVEST") {
            expect(await db.cropMastery.findUnique({
              where: { playerId_cropKey: { playerId: player.id, cropKey: crop.code } },
            })).toMatchObject({ harvests: before + completed });
            expect(await db.playerTitle.count({where: {playerId: player.id, titleCode: MASTERY_TITLE.code}})).toBe(1);
            expect(await db.farmPlot.count({where: {homeId, lastFamily: crop.family}})).toBe(completed);
            const collection = await db.collectionEntry.findMany({
              where: { playerId: player.id },
            });
            expect(collection.map((entry) => entry.count)).toEqual([
              yieldCount,
            ]);
          }
        } finally {
          await db.account.delete({ where: { id: account.id } });
        }
      }
      console.table(measurements);
    } finally {
      await db.$disconnect();
    }
  }, 300_000);
});
