import {
  QuestEvents,
  STARTING_STATE,
  calculatePlotUnlockCost,
  dryHarvestDue,
  fertilizedHarvestDue,
  getLevelMilestone,
  getPlotMilestones,
  harvestYield,
  isWithered,
  rollPlotIssues,
  type CropConfig,
} from "@avoria/game-config";

import { ACTION_MS, CONFIG, MINUTE_MS, SECOND_MS } from "./scenario";
import type { Simulation } from "./simulation";

type Tree = (typeof CONFIG.trees.trees)[number];
interface CropPlot {
  crop: CropConfig;
  due: Date;
  issues: ReturnType<typeof rollPlotIssues>;
}

export const CROPS = Object.values(CONFIG.crops);
const STARTER_COST = Math.min(
  ...CROPS.filter((crop) => crop.unlockLevel <= STARTING_STATE.LEVEL).map(
    (crop) => crop.seedCostXu,
  ),
);

const PLOT_MILESTONES = getPlotMilestones(CONFIG.quest.plotMilestoneXuPerPlot);

export class Farm {
  private readonly plots: (CropPlot | undefined)[];
  private readonly trees = new Map<Tree, number>();
  private expansions = 0;

  constructor(
    private readonly seed: string,
    plots = STARTING_STATE.PLOTS,
  ) {
    this.plots = Array<CropPlot | undefined>(plots).fill(undefined);
  }

  startDay() {
    this.expansions = 0;
  }

  get workingCapital() {
    return this.plots.length * STARTER_COST;
  }

  grantTree(code: string | undefined, now: number) {
    const reward = CONFIG.trees.trees.find((tree) => tree.code === code);
    if (reward) this.trees.set(reward, now + reward.matureSeconds * SECOND_MS);
  }

  harvestTree(sim: Simulation) {
    for (const [tree, due] of this.trees) {
      if (due > sim.now || !sim.useEnergy(CONFIG.trees.harvestEnergy)) continue;
      sim.provisions.stock(tree.productCode, tree.yield);
      sim.gainXp(tree.xp, tree.name);
      this.trees.set(tree, sim.now + tree.cycleSeconds * SECOND_MS);
      sim.story.record(QuestEvents.TREE_HARVEST, 1, tree.productCode);
      return true;
    }
    return false;
  }

  harvestPlots(sim: Simulation, farmEnd: number) {
    if (sim.now >= farmEnd) return false;
    for (const [index, plot] of this.plots.entries()) {
      if (!plot) continue;
      if (isWithered(plot.due, new Date(sim.now), CONFIG.care)) {
        if (!sim.useEnergy(CONFIG.energy.CLEAR_WITHERED_COST)) continue;
        this.plots[index] = undefined;
        return true;
      }
      if (
        plot.due.getTime() > sim.now ||
        !sim.useEnergy(CONFIG.energy.HARVEST_COST)
      )
        continue;
      const crop = plot.crop;
      const quantity = harvestYield(
        crop.harvestQuantity,
        plot.issues,
        CONFIG.care,
      );
      sim.provisions.stock(crop.productCode, quantity);
      sim.gainXp(crop.xpReward, "Thu hoạch");
      sim.story.record(QuestEvents.HARVEST, 1, crop.productCode);
      this.plots[index] = undefined;
      return true;
    }
    return false;
  }

  plantForSale(sim: Simulation, crop: CropConfig, rainy: boolean, end: number) {
    const index = this.plots.indexOf(undefined);
    const energy = CONFIG.energy;
    const planted = this.plots.filter(Boolean).length;
    if (
      index < 0 ||
      sim.energy < energy.PLANT_SEED_COST + energy.HARVEST_COST * (planted + 1)
    )
      return false;
    const needsSeeds = !sim.provisions.count(crop.code);
    const now = new Date(sim.now + (needsSeeds ? ACTION_MS : 0));
    const due = rainy
      ? new Date(+now + crop.growSeconds * SECOND_MS)
      : dryHarvestDue(now, crop.growSeconds, CONFIG.care);
    if (+due + 2 * ACTION_MS > end) return false;
    if (needsSeeds) {
      // ShopBuyRequestSchema caps each purchase at 99 units.
      const quantity = Math.min(
        99,
        this.plots.length,
        Math.floor(sim.balance / crop.seedCostXu),
      );
      if (quantity <= 0 || !sim.pay("Hạt giống", quantity * crop.seedCostXu))
        return false;
      sim.provisions.stock(crop.code, quantity);
      return true;
    }
    sim.provisions.stock(crop.code, -1);
    sim.useEnergy(energy.PLANT_SEED_COST);
    this.setPlot(index, crop, now, due);
    return true;
  }

  plant(sim: Simulation, farmEnd: number, nextVisit: number) {
    const index = this.plots.indexOf(undefined);
    if (index < 0 || sim.energy < CONFIG.energy.PLANT_SEED_COST) return false;
    const nextWork = farmEnd - sim.now >= MINUTE_MS ? farmEnd : sim.now;
    const now = new Date(sim.now);
    const need = sim.provisions.demand(sim);
    const harvestGoals = new Set(
      sim.story
        .remaining(QuestEvents.HARVEST)
        .map((objective) => objective.filter),
    );
    for (const plot of this.plots) {
      if (plot) {
        const code = plot.crop.productCode;
        need[code] = (need[code] ?? 0) - plot.crop.harvestQuantity;
      }
    }
    const candidates = CROPS.filter(
      (crop) =>
        crop.unlockLevel <= sim.level &&
        (sim.provisions.count(crop.code) > 0 || sim.balance >= crop.seedCostXu),
    )
      .map((crop) => {
        const due = dryHarvestDue(now, crop.growSeconds, CONFIG.care);
        const storyGap = harvestGoals.has(crop.productCode)
          ? crop.harvestQuantity
          : 0;
        const gap =
          storyGap +
          Math.max(
            0,
            (need[crop.productCode] ?? 0) -
              sim.provisions.count(crop.productCode),
          );
        const sameSession = due.getTime() <= nextWork;
        const ready = sameSession || due.getTime() <= nextVisit;
        const score =
          (Number(ready) *
            (crop.xpReward + gap * Math.min(crop.xpReward, 30))) /
          (sameSession ? 1 : 1.25);
        return { crop, due, score };
      })
      .sort((a, b) => b.score - a.score);
    const selected = candidates[0];
    if (!selected) return false;
    const { crop } = selected;
    if (sim.provisions.count(crop.code)) sim.provisions.stock(crop.code, -1);
    else sim.pay("Hạt giống", crop.seedCostXu);
    sim.useEnergy(CONFIG.energy.PLANT_SEED_COST);
    let { due } = selected;
    const fertilizer = Object.values(CONFIG.care.fertilizers).find(
      (spec) =>
        spec.unlockLevel <= sim.level &&
        due.getTime() > farmEnd &&
        fertilizedHarvestDue(due, now, spec.reduction).getTime() + ACTION_MS <=
          farmEnd,
    );
    if (
      fertilizer &&
      sim.energy >= CONFIG.energy.CARE_PLOT_COST &&
      (sim.provisions.count(fertilizer.code) > 0 ||
        (crop.harvestQuantity * crop.sellXuPerUnit >
          crop.seedCostXu + fertilizer.priceXu &&
          sim.pay("Phân bón", fertilizer.priceXu, this.workingCapital)))
    ) {
      sim.useEnergy(CONFIG.energy.CARE_PLOT_COST);
      if (sim.provisions.count(fertilizer.code) > 0)
        sim.provisions.stock(fertilizer.code, -1);
      due = fertilizedHarvestDue(due, now, fertilizer.reduction);
    }
    this.setPlot(index, crop, now, due);
    return true;
  }

  private setPlot(index: number, crop: CropConfig, now: Date, due: Date) {
    this.plots[index] = {
      crop,
      due,
      issues: rollPlotIssues(
        `${this.seed}:plot:${index}`,
        now,
        crop.growSeconds,
        CONFIG.care,
      ),
    };
  }

  expand(sim: Simulation, reserve: number) {
    const plotCost = calculatePlotUnlockCost(this.plots.length);
    if (
      this.expansions < sim.profile.expandPerDay &&
      this.plots.length < getLevelMilestone(sim.level).unlockedPlotCount &&
      sim.energy >= plotCost.energyCost &&
      sim.pay("Mở ô đất", plotCost.goldCost, reserve)
    ) {
      sim.useEnergy(plotCost.energyCost);
      this.plots.push(undefined);
      this.expansions++;
      sim.story.record(QuestEvents.EXPAND);
      const milestone = PLOT_MILESTONES.find(
        (entry) => entry.plots === this.plots.length,
      );
      if (milestone) sim.earn("Mốc khai hoang", milestone.rewardXu);
      return true;
    }
    return false;
  }

  buyTree(sim: Simulation, reserve: number) {
    for (const tree of CONFIG.trees.trees) {
      if (
        tree.source !== "story" &&
        tree.unlockLevel <= sim.level &&
        !this.trees.has(tree) &&
        sim.pay(
          "Cây giống ăn quả",
          tree.saplingXu,
          tree.saplingXu ? reserve : 0,
        )
      ) {
        this.trees.set(tree, sim.now + tree.matureSeconds * SECOND_MS);
        return true;
      }
    }
    return false;
  }
}
