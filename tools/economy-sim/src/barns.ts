import {
  QuestEvents,
  barnOf,
  getTroughCapacity,
  isOld,
  settleBarn,
  type AnimalState,
  type BarnConfig,
  type BarnType,
} from "@avoria/game-config";

import { CONFIG } from "./scenario";
import type { Simulation } from "./simulation";

interface Barn {
  tier: number;
  feedPortions: number;
  bagPortions: number;
  animals: AnimalState[];
}

const LIVESTOCK = Object.values(CONFIG.livestock).filter(
  (animal) => animal !== undefined,
);
const BARN_CONFIGS = {
  version: 1,
  current: CONFIG.livestock,
  byVersion: () => CONFIG.livestock,
};

export class Barns {
  private barns = new Map<BarnType, Barn>();
  private nextAnimal = 0;

  tend(sim: Simulation) {
    for (const [type, barn] of this.barns) {
      const settled = settleBarn(
        BARN_CONFIGS,
        barn.feedPortions,
        barn.animals,
        new Date(sim.now),
      );
      barn.feedPortions = settled.feedPortions;
      barn.animals = settled.animals.filter((animal) => {
        const config = CONFIG.livestock[animal.species]!;
        const cycles = animal.pendingCycles;
        animal.pendingCycles = 0;
        if (cycles) sim.gainXp(cycles * config.xpPerCycle, config.name);
        if (cycles && config.meat) {
          sim.earn(config.name, config.meat.wholeXu);
          sim.story.record(QuestEvents.ANIMAL_SELL, 1, config.type);
          return false;
        }
        if (cycles && config.product) {
          const quantity = cycles * config.product.quantity;
          sim.provisions.stock(config.product.code, quantity);
          sim.story.record(
            QuestEvents.ANIMAL_COLLECT,
            quantity,
            config.product.code,
          );
        }
        if (config.oldMeat && isOld(config, animal)) {
          sim.provisions.stock(config.oldMeat.code, config.oldMeat.quantity);
          sim.story.record(QuestEvents.ANIMAL_SELL, 1, config.type);
          return false;
        }
        return true;
      });
      const config = CONFIG.livestock[type];
      if (!config?.feed || !config.tiers || !barn.animals.length) continue;
      const owner: BarnConfig = {
        ...config,
        feed: config.feed,
        tiers: config.tiers,
      };
      const missing = getTroughCapacity(owner, barn.tier) - barn.feedPortions;
      if (missing > 0 && sim.energy >= CONFIG.energy.FILL_TROUGH_COST) {
        if (
          barn.bagPortions < missing &&
          sim.pay("Cám và thính", owner.feed.bagPriceXu)
        )
          barn.bagPortions += owner.feed.portionsPerBag;
        const fill = Math.min(missing, barn.bagPortions);
        if (fill > 0) {
          sim.useEnergy(CONFIG.energy.FILL_TROUGH_COST);
          barn.bagPortions -= fill;
          barn.feedPortions += fill;
        }
      }
      const resumed = settleBarn(
        BARN_CONFIGS,
        barn.feedPortions,
        barn.animals,
        new Date(sim.now),
      );
      barn.feedPortions = resumed.feedPortions;
      barn.animals = resumed.animals;
    }
  }

  invest(sim: Simulation, workingCapital: number) {
    for (const animal of LIVESTOCK) {
      if (animal.unlockLevel > sim.level) continue;
      const type = barnOf(animal);
      const tiers = CONFIG.livestock[type]?.tiers;
      const barn = this.barns.get(type);
      const tier = tiers?.find((tier) => tier.tier === (barn?.tier ?? 0) + 1);
      if (
        tier &&
        tier.unlockLevel <= sim.level &&
        (barn
          ? sim.profile.investInBarnTiers
          : sim.story.canDoOnce(QuestEvents.BARN_BUILD, type)) &&
        sim.pay(
          `Xây/nâng cấp chuồng: ${CONFIG.livestock[type]?.name ?? animal.name}`,
          tier.costXu,
          workingCapital,
        )
      ) {
        if (barn) barn.tier = tier.tier;
        else {
          this.barns.set(type, {
            tier: tier.tier,
            feedPortions: 0,
            bagPortions: 0,
            animals: [],
          });
          sim.story.record(QuestEvents.BARN_BUILD, 1, type);
        }
        return true;
      }
      const capacity =
        tiers?.find((tier) => tier.tier === barn?.tier)?.capacity ?? 0;
      if (
        barn &&
        barn.animals.length < capacity &&
        !barn.animals.some((owned) => owned.species === animal.type) &&
        sim.pay(`Vật nuôi: ${animal.name}`, animal.animalCostXu, workingCapital)
      ) {
        barn.animals.push({
          id: String(this.nextAnimal++),
          species: animal.type,
          cycleStartedAt: null,
          pendingCycles: 0,
          cyclesDone: 0,
          configVersion: null,
        });
        return true;
      }
    }
    return false;
  }
}
