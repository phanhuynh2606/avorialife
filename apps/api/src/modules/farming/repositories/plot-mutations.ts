import { MASTERY_TITLE } from "@avoria/game-config";
import type { FarmPlot, Prisma } from "@avoria/database";
import type {
  CropCareAction,
  FarmingRepository,
  FarmPlotEntity,
} from "@avoria/domain";

export function mapPlot(p: FarmPlot): FarmPlotEntity {
  return {
    id: p.id,
    homeId: p.homeId,
    plotIndex: p.plotIndex,
    lastFamily: p.lastFamily,
    cropKey: p.cropKey,
    plantedAt: p.plantedAt,
    harvestDueAt: p.harvestDueAt,
    hasBug: p.hasBug,
    hasWeed: p.hasWeed,
    hasWater: p.hasWater,
    status: p.status,
    fertilized: p.fertilized ?? false,
    configVersion: p.configVersion ?? null,
    stolenCount: p.stolenCount ?? 0,
    updatedAt: p.updatedAt,
  };
}

export function plantedPlot(
  params: Parameters<FarmingRepository["plantCrop"]>[0],
) {
  return {
    cropKey: params.cropKey,
    plantedAt: params.plantedAt,
    harvestDueAt: params.harvestDueAt,
    configVersion: params.configVersion,
    weatherVersion: params.weatherVersion,
    status: "GROWING" as const,
    hasWater: false,
    hasBug: params.hasBug,
    hasWeed: params.hasWeed,
    fertilized: false,
    stolenCount: 0,
  };
}

export const HARVESTED_PLOT = {
  cropKey: null,
  plantedAt: null,
  harvestDueAt: null,
  configVersion: null,
  weatherVersion: null,
  fertilized: false,
  status: "EMPTY",
  hasWater: false,
  hasBug: false,
  hasWeed: false,
} as const;

export function carePlotChange(action: CropCareAction, harvestDueAt?: Date) {
  const changes = {
    WATER: {
      where: { hasWater: false },
      data: { hasWater: true, ...(harvestDueAt && { harvestDueAt }) },
    },
    CURE_BUG: { where: { hasBug: true }, data: { hasBug: false } },
    WEED: { where: { hasWeed: true }, data: { hasWeed: false } },
  } satisfies Record<
    CropCareAction,
    {
      where: Prisma.FarmPlotWhereInput;
      data: Partial<FarmPlot>;
    }
  >;
  return changes[action];
}

export async function recordHarvest(tx: Prisma.TransactionClient, playerId: string, cropKey: string, masteryGold: number, count = 1) {
  const { harvests } = await tx.cropMastery.upsert({
    where: { playerId_cropKey: { playerId, cropKey } },
    create: { playerId, cropKey, harvests: count },
    update: { harvests: { increment: count } },
  });
  if (harvests >= masteryGold) {
    await tx.playerTitle.createMany({data: [{playerId, titleCode: MASTERY_TITLE.code}], skipDuplicates: true});
  }
}

export async function readMastery(tx: Prisma.TransactionClient, playerId: string) {
  const rows = await tx.cropMastery.findMany({where: { playerId }});
  return Object.fromEntries(rows.map(row => [row.cropKey, row.harvests]));
}
