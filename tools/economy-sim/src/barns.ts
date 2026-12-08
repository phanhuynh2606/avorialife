import {
  QuestEvents,
  barnConfig,
  barnOf,
  getTroughCapacity,
  isOld,
  settleBarn,
  type AnimalState,
  type BarnType,
  type LivestockConfig,
} from "@avoria/game-config";

import { livestockCycleCosts } from "./livestock-lifecycle";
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

  private animal(species: AnimalState["species"]): AnimalState {
    return {
      id: String(this.nextAnimal++),
      species,
      cycleStartedAt: null,
      pendingCycles: 0,
      cyclesDone: 0,
      configVersion: null,
    };
  }

  prepare(level: number, since: Date) {
    for (const animal of LIVESTOCK) {
      const type = barnOf(animal);
      if (animal.unlockLevel > level || this.barns.has(type)) continue;
      const owner = barnConfig(CONFIG.livestock, type)!;
      const tier = [...owner.tiers]
        .reverse()
        .find((row) => row.unlockLevel <= level);
      if (!tier) continue;
      const eligible = LIVESTOCK.filter(
        (row) => barnOf(row) === type && row.unlockLevel <= level,
      );
      const animals = Array.from({ length: tier.capacity }, (_, i) =>
        this.animal(eligible[i % eligible.length]!.type),
      );
      const settled = settleBarn(
        BARN_CONFIGS,
        getTroughCapacity(owner, tier.tier),
        animals,
        since,
      );
      this.barns.set(type, { tier: tier.tier, bagPortions: 0, ...settled });
    }
  }

  tend(sim: Simulation, paced = false) {
    for (const [type, barn] of this.barns) {
      const owner = barnConfig(CONFIG.livestock, type)!;
      const settled = settleBarn(
        BARN_CONFIGS,
        barn.feedPortions,
        barn.animals,
        new Date(sim.now),
      );
      barn.feedPortions = settled.feedPortions;
      const collecting = settled.animals.some(
        (animal) => animal.pendingCycles > 0,
      );
      const oldSpecies = collecting
        ? undefined
        : settled.animals.find((animal) =>
            isOld(CONFIG.livestock[animal.species]!, animal),
          );
      barn.animals = settled.animals.filter((animal) => {
        const config = CONFIG.livestock[animal.species]!;
        const cycles = animal.pendingCycles;
        animal.pendingCycles = 0;
        if (cycles) sim.gainXp(cycles * config.xpPerCycle, config.name);
        if (paced && cycles) {
          const { feedCost, seedCost } = livestockCycleCosts(
            config,
            owner.feed,
            cycles,
          );
          sim.pay("Cám và thính theo lứa", feedCost);
          sim.pay("Vốn giống vật nuôi theo lứa", seedCost);
        }
        if (cycles && config.meat) {
          if (paced)
            sim.provisions.stock(
              config.meat.cut.code,
              config.meat.cut.quantity,
            );
          else sim.earn(config.name, config.meat.wholeXu);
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
        if (
          config.oldMeat &&
          isOld(config, animal) &&
          (!paced || oldSpecies?.species === animal.species)
        ) {
          sim.provisions.stock(config.oldMeat.code, config.oldMeat.quantity);
          sim.story.record(QuestEvents.ANIMAL_SELL, 1, config.type);
          return false;
        }
        return true;
      });
      if (paced && (collecting || oldSpecies)) return true;
      if (!barn.animals.length && !paced) continue;
      const missing = getTroughCapacity(owner, barn.tier) - barn.feedPortions;
      if (
        missing > 0 &&
        (!paced || barn.feedPortions <= missing) &&
        sim.energy >= CONFIG.energy.FILL_TROUGH_COST
      ) {
        if (
          barn.bagPortions < missing &&
          (paced || sim.pay("Cám và thính", owner.feed.bagPriceXu))
        ) {
          barn.bagPortions += owner.feed.portionsPerBag;
          if (paced) return true;
        }
        const fill = Math.min(missing, barn.bagPortions);
        if (fill > 0) {
          sim.useEnergy(CONFIG.energy.FILL_TROUGH_COST);
          barn.bagPortions -= fill;
          barn.feedPortions += fill;
          if (paced) return true;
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
    return false;
  }

  restock(level: number) {
    for (const [type, barn] of this.barns) {
      const owner = barnConfig(CONFIG.livestock, type)!;
      const capacity = owner.tiers.find(
        (tier) => tier.tier === barn.tier,
      )!.capacity;
      if (barn.animals.length >= capacity) continue;
      const eligible = LIVESTOCK.filter(
        (animal) => barnOf(animal) === type && animal.unlockLevel <= level,
      );
      const counts = new Map<LivestockConfig, number>(
        eligible.map((animal) => [
          animal,
          barn.animals.filter(({ species }) => species === animal.type).length,
        ]),
      );
      eligible.sort((a, b) => counts.get(a)! - counts.get(b)!);
      barn.animals.push(this.animal(eligible[0]!.type));
      return true;
    }
    return false;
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
        barn.animals.push(this.animal(animal.type));
        return true;
      }
    }
    return false;
  }
}
