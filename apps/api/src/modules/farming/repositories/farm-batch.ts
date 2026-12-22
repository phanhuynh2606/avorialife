import { randomUUID } from "node:crypto";
import { BadRequestException } from "@nestjs/common";
import {
  recordEventQuest,
  addWeeklyScore,
  type FarmPlot,
  type Prisma,
  type PrismaClient,
} from "@avoria/database";
import {
  BatchFarmUseCase,
  guildFarmXp,
  petBond,
  type BatchFarmAction,
  type BatchFarmingRepository,
} from "@avoria/domain";
import {
  applyMoodEvent,
  EVENT_QUEST_METRIC,
  isPetSpecies,
  QuestEvents,
  type ConfigDomain,
  type ConfigReader,
  type VersionedConfig,
  WEEKLY_BOARDS,
} from "@avoria/game-config";
import { NotFoundError, ValidationError } from "@avoria/shared";
import {
  effectiveEnergyFromSnapshot,
  energyAfterChange,
  needsOf,
  recordLevelUps,
  xpAfterGrant,
} from "../../../common/player-state";
import { withAnalyticsTransaction } from "../../analytics/record-event";
import type { GameConfigService } from "../../game-config/game-config.service";
import type { QuestService } from "../../quest/quest.service";
import {
  readMastery,
  recordHarvest,
  carePlotChange,
  HARVESTED_PLOT,
  mapPlot,
  plantedPlot,
} from "./plot-mutations";
import {
  readFarmBatch,
  writeFarmInventory,
  type FarmStack,
} from "./farm-batch-storage";

type Harvest = Parameters<BatchFarmingRepository["harvestCrop"]>[0];
const QUEST_EVENT = {
  PLANT: QuestEvents.PLANT,
  CARE: QuestEvents.CARE,
  HARVEST: QuestEvents.HARVEST,
};

export async function executeFarmBatch(
  db: PrismaClient,
  config: GameConfigService,
  quest: QuestService | undefined,
  input: { playerId: string; action: BatchFarmAction; seedCode?: string },
  now = new Date(),
) {
  const { playerId, action, seedCode } = input;
  // Giữ cùng phiên bản cấu hình và chỉ đọc mỗi bản một lần trong lô.
  const versions = new Map<string, Promise<VersionedConfig<ConfigDomain>>>();
  const batchConfig: ConfigReader = {
    get<D extends ConfigDomain>(domain: D, version?: number | null) {
      const key = `${domain}:${version ?? ""}`;
      const value = versions.get(key) ?? config.get(domain, version);
      versions.set(key, value);
      return value as Promise<VersionedConfig<D>>;
    },
    getAt: (domain, at) => config.getAt(domain, at),
  };
  const [{ data: energy }, { data: inventory }] = await Promise.all([
    batchConfig.get("energy"),
    batchConfig.get("inventory"),
  ]);

  return withAnalyticsTransaction(db, async (tx) => {
    const snapshot = await readFarmBatch(tx, playerId, action, now);
    if (!snapshot) throw new NotFoundError("Nông trại người chơi", playerId);
    const { player: original, home, pets, items, guildLevel } = snapshot;
    const petConfig = pets.length ? (await batchConfig.get("pets")).data : null;
    const pestReduction = Math.max(
      0,
      ...pets.map(({ species, affection, fedUntil }) =>
        petConfig &&
        fedUntil &&
        fedUntil > now &&
        isPetSpecies(species) &&
        petBond(affection, petConfig) >= petConfig.buffMinBond
          ? petConfig.species[species].pestReduction
          : 0,
      ),
    );
    const seeds = items.filter(
      (item) =>
        item.code === seedCode && !item.shipperOrderId && item.quantity > 0,
    );
    const seedCount = seeds.reduce((sum, item) => sum + item.quantity, 0);
    const guildBonusBps = guildLevel
      ? ((await batchConfig.get("guild")).data.levels[guildLevel - 1]
          ?.farmXpBonusBps ?? 0)
      : 0;
    const occupied = new Set(items.map((item) => item.slotIndex));
    const changedStacks = new Map<string, FarmStack>();
    let spentSeeds = 0;
    let steps = 0;
    let player = { ...original };
    const plots = new Map(snapshot.plots.map((plot) => [plot.plotIndex, plot]));
    const mastery = seedCode ? await readMastery(tx, playerId) : {};
    const harvests = new Map<string, { count: number; gold: number }>();
    const changed = new Map<number, FarmPlot>();
    const products = new Map<string, { item: Harvest; quantity: number }>();
    const questSteps = new Map<
      string,
      { count: number; level: number; detail?: string }
    >();
    const effectiveEnergy = () =>
      effectiveEnergyFromSnapshot(player, energy, pets, petConfig, now);
    const playerState = () => ({
      ...player,
      energy: effectiveEnergy().newEnergy,
    });

    function progress(
      cost: number,
      xp?: number,
      guildXpBonus = 0,
      detail?: string,
    ) {
      if (cost || action !== "CARE")
        player = {
          ...player,
          ...energyAfterChange(player, effectiveEnergy(), -cost, energy, now),
        };
      let reputationGained = 0;
      if (xp !== undefined) {
        const next = xpAfterGrant(player, xp, energy.needs, guildXpBonus);
        reputationGained = next.reputationGained;
        player.level = next.newLevel;
        player.currentXp = next.newXp;
        player.reputation += reputationGained;
      }
      const mood =
        quest &&
        applyMoodEvent(
          needsOf(player),
          QUEST_EVENT[action],
          player.level,
          energy.needs,
          now,
        );
      if (mood) player = { ...player, ...mood };
      const key = `${player.level}:${detail ?? ""}`;
      const previous = questSteps.get(key);
      questSteps.set(key, {
        count: (previous?.count ?? 0) + 1,
        level: player.level,
        detail,
      });
      steps++;
      return { ...player, remainingEnergy: player.energy, reputationGained };
    }

    function patchPlot(index: number, patch: Partial<FarmPlot>) {
      const plot = { ...plots.get(index)!, ...patch, updatedAt: now };
      plots.set(index, plot);
      changed.set(index, plot);
      return mapPlot(plot);
    }

    const repo: BatchFarmingRepository = {
      async getPlayerWithHomeAndPlots() {
        return {
          player: playerState(),
          home,
          plots: snapshot.plots.map(mapPlot),
        };
      },
      async getPlot(_playerId, index) {
        const plot = plots.get(index);
        return plot
          ? {
              player: playerState(),
              mastery,
              plot: mapPlot(plot),
              hasItemInInventory: (code) =>
                code === seedCode && spentSeeds < seedCount,
              petPestReduction: pestReduction,
            }
          : null;
      },
      async plantCrop(params) {
        const state = progress(params.energyCost);
        spentSeeds++;
        return {
          ...state,
          plot: patchPlot(params.plotIndex, plantedPlot(params)),
        };
      },
      async carePlot(params) {
        const state = progress(params.energyCost, params.xpGained);
        const { data } = carePlotChange(params.action, params.harvestDueAt);
        return { ...state, plot: patchPlot(params.plotIndex, data) };
      },
      async harvestCrop(params) {
        if (plots.get(params.plotIndex)?.status !== "GROWING") {
          throw new ValidationError(
            `Ô đất số ${params.plotIndex} đã thay đổi, hãy tải lại nông trại`,
          );
        }
        const { productCode, quantity } = params;
        const stacks = items.filter(
          (item) =>
            item.code === productCode &&
            !item.shipperOrderId &&
            item.quantity < inventory.MAX_STACK,
        );
        const freeSlots = Array.from(
          { length: original.inventoryCapacity },
          (_, slot) => slot,
        ).filter((slot) => !occupied.has(slot));
        const space = stacks.reduce(
          (sum, item) => sum + inventory.MAX_STACK - item.quantity,
          0,
        );
        if (quantity > space + freeSlots.length * inventory.MAX_STACK) {
          throw new BadRequestException({
            message: "Túi đồ đã đầy, hãy bán hoặc cất bớt đồ vào rương",
            code: "INVENTORY_FULL",
          });
        }
        harvests.set(params.cropKey, {
          count: (harvests.get(params.cropKey)?.count ?? 0) + 1,
          gold: params.masteryGold,
        });
        const guildXpBonus = guildFarmXp(params.xpGained, guildBonusBps);
        const state = progress(
          params.energyCost,
          params.xpGained,
          guildXpBonus,
          productCode,
        );
        let remaining = quantity;
        for (const stack of stacks) {
          if (!remaining) break;
          const added = Math.min(
            remaining,
            inventory.MAX_STACK - stack.quantity,
          );
          stack.quantity += added;
          remaining -= added;
          changedStacks.set(stack.id, stack);
        }
        for (const slotIndex of freeSlots) {
          if (!remaining) break;
          const stack = {
            id: randomUUID(),
            code: productCode,
            slotIndex,
            itemDefinitionId: null,
            shipperOrderId: null,
            quantity: Math.min(remaining, inventory.MAX_STACK),
          };
          items.push(stack);
          occupied.add(slotIndex);
          remaining -= stack.quantity;
          changedStacks.set(stack.id, stack);
        }
        const product = products.get(productCode);
        products.set(productCode, {
          item: params,
          quantity: (product?.quantity ?? 0) + quantity,
        });
        return {
          ...state,
          guildXpBonus,
          plot: patchPlot(params.plotIndex, { ...HARVESTED_PLOT, lastFamily: params.family }),
        };
      },
    };

    const result = await new BatchFarmUseCase(repo, batchConfig).execute(
      input,
      now,
    );
    if (!steps) return result;

    // Giữ phần đã làm nếu hết vật tư, nhưng lỗi hạ tầng hoàn tác cả lô.
    for (const stack of seeds.sort((a, b) => a.quantity - b.quantity)) {
      if (!spentSeeds) break;
      const used = Math.min(spentSeeds, stack.quantity);
      stack.quantity -= used;
      spentSeeds -= used;
      changedStacks.set(stack.id, stack);
    }
    await writeFarmInventory(
      tx,
      playerId,
      [...changedStacks.values()],
      [...products].map(([code, { item, quantity }]) => ({
        code,
        name: item.productName,
        price: item.sellXuPerUnit,
        quantity,
      })),
      inventory.MAX_STACK,
    );
    for (const [key, { count, gold }] of harvests) {
      await recordHarvest(tx, playerId, key, gold, count);
    }
    await writePlots(tx, home.id, [...changed.values()], now);
    await tx.player.update({
      where: { id: playerId },
      data: {
        energy: player.energy,
        energyUpdatedAt: player.energyUpdatedAt,
        level: player.level,
        currentXp: player.currentXp,
        reputation: player.reputation,
        hunger: player.hunger,
        clean: player.clean,
        mood: player.mood,
        needsDay: player.needsDay,
        moodDropToday: player.moodDropToday,
        moodGains: needsOf(player).moodGains,
      },
    });
    recordLevelUps(tx, original, player.level, now);
    for (const { count, level, detail } of questSteps.values()) {
      await quest?.track(
        playerId,
        QUEST_EVENT[action],
        count,
        detail,
        tx,
        now,
        { lockedPlayerLevel: level },
      );
    }
    if (action === "HARVEST") {
      await recordEventQuest(
        tx,
        playerId,
        { metric: EVENT_QUEST_METRIC.HARVEST },
        now,
        steps,
      );
      await addWeeklyScore(tx, playerId, WEEKLY_BOARDS.FARMER, now, steps);
    }
    return result;
  });
}

async function writePlots(
  tx: Prisma.TransactionClient,
  homeId: string,
  plots: FarmPlot[],
  now: Date,
) {
  const count = await tx.$executeRaw`
    UPDATE farm_plots p
    SET last_family = d."lastFamily", crop_key = d."cropKey", planted_at = d."plantedAt", harvest_due_at = d."harvestDueAt",
        config_version = d."configVersion", weather_version = d."weatherVersion",
        status = d.status::"PlotStatus", fertilized = d.fertilized, has_water = d."hasWater",
        has_bug = d."hasBug", has_weed = d."hasWeed", stolen_count = d."stolenCount", updated_at = ${now}
    FROM jsonb_to_recordset(${JSON.stringify(plots)}::jsonb) AS d(
      id text, "lastFamily" text, "cropKey" text, "plantedAt" timestamp, "harvestDueAt" timestamp,
      "configVersion" integer, "weatherVersion" integer, status text, fertilized boolean,
      "hasWater" boolean, "hasBug" boolean, "hasWeed" boolean, "stolenCount" integer
    )
    WHERE p.home_id = ${homeId} AND p.id = d.id
  `;
  if (count !== plots.length) throw new Error("Không ghi đủ ô đất trong lô");
}
