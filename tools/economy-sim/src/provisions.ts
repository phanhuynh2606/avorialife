import {
  QuestEvents,
  STARTING_STATE,
  hungerAfterFood,
  planFoodIntake,
  type FishDef,
  type FoodState,
} from "@avoria/game-config";

import { CROPS } from "./farm";
import { ACTION_MS, CONFIG, SECOND_MS } from "./scenario";
import type { Simulation } from "./simulation";

type Recipe = (typeof CONFIG.cooking.recipes)[string];
type MarketItem = { price: number; source: string; tradeable: boolean };
const RECIPES = Object.values(CONFIG.cooking.recipes);
const ORDER_ITEMS = new Set([
  ...CROPS.map((crop) => crop.productCode),
  ...Object.values(CONFIG.livestock).flatMap((animal) =>
    animal?.product ? [animal.product.code] : [],
  ),
]);

function addDemand(
  need: Record<string, number>,
  code: string,
  quantity: number,
) {
  need[code] = (need[code] ?? 0) + quantity;
}

const saleItems = new Map<string, MarketItem>();
for (const crop of CROPS)
  saleItems.set(crop.productCode, {
    price: crop.sellXuPerUnit,
    source: "Nông sản",
    tradeable: true,
  });
for (const tree of CONFIG.trees.trees)
  saleItems.set(tree.productCode, {
    price: tree.sellXuPerUnit,
    source: tree.name,
    tradeable: tree.tradeable,
  });
for (const animal of Object.values(CONFIG.livestock)) {
  if (!animal) continue;
  for (const item of [animal.product, animal.oldMeat, animal.meat?.cut]) {
    if (!item) continue;
    saleItems.set(item.code, {
      price: item.sellXu,
      source: animal.name,
      tradeable: true,
    });
  }
}
for (const recipe of RECIPES)
  saleItems.set(recipe.code, {
    price: recipe.sellXu,
    source: "Món nấu",
    tradeable: true,
  });

const RECIPE_MARGIN = new Map(
  RECIPES.map((recipe) => [
    recipe,
    recipe.sellXu -
      recipe.ingredients.reduce(
        (total, part) =>
          total +
          part.quantity *
            Math.max(
              ...part.codes.map((code) => saleItems.get(code)?.price ?? 0),
            ),
        0,
      ),
  ]),
);

export class Provisions {
  private readonly inventory: Map<string, number>;
  private readonly kitchen: { recipe: Recipe; due: number }[] = [];
  private readonly fishItems = new Map<string, MarketItem>();
  private food: Pick<
    FoodState,
    "foodEnergyToday" | "foodEnergyResetAt" | "digestUntil"
  > = {
    foodEnergyToday: 0,
    foodEnergyResetAt: null,
    digestUntil: null,
  };
  private shopMeals = 0;
  private marketDay = false;

  constructor(withStarterItems = true) {
    this.inventory = new Map(
      withStarterItems
        ? STARTING_STATE.ITEMS.map((item) => [item.code, item.quantity])
        : [],
    );
  }

  count = (code: string) => this.inventory.get(code) ?? 0;

  stock(code: string, amount: number) {
    this.inventory.set(code, this.count(code) + amount);
  }

  stockFish(fish: FishDef & { rare: boolean }) {
    this.fishItems.set(fish.code, {
      price: fish.sellXu,
      source: "Câu cá",
      tradeable: !fish.rare,
    });
    this.stock(fish.code, 1);
  }

  startDay() {
    this.shopMeals = 0;
    this.marketDay = false;
  }

  demand(sim: Simulation) {
    const need: Record<string, number> = {};
    for (const item of sim.story.deliveries)
      addDemand(need, item.itemCode, item.quantity);
    for (const order of sim.orders) {
      for (const item of order.items) {
        addDemand(need, item.code, item.quantity);
        const recipe = CONFIG.cooking.recipes[item.code];
        if (recipe && sim.houseReadyForKitchen()) {
          for (const ingredient of recipe.ingredients)
            addDemand(
              need,
              ingredient.codes[0]!,
              ingredient.quantity * item.quantity,
            );
        }
      }
    }
    return need;
  }

  sellSurplus(sim: Simulation) {
    const need = this.demand(sim);
    for (const [code, quantity] of this.inventory) {
      const item = saleItems.get(code) ?? this.fishItems.get(code);
      if (!item || !quantity) continue;
      const eligibleRecipes = RECIPES.filter(
        (recipe) =>
          recipe.unlockLevel <= sim.level && sim.houseReadyForKitchen(),
      );
      const recipeStock = Math.max(
        0,
        ...eligibleRecipes.flatMap((recipe) =>
          recipe.ingredients
            .filter((part) => part.codes.includes(code))
            .map((part) => part.quantity),
        ),
      );
      const futureOrder =
        sim.level >= CONFIG.orders.unlockLevel && ORDER_ITEMS.has(code)
          ? Math.min(
              CONFIG.orders.qtyMax,
              CONFIG.orders.qtyBase +
                Math.floor(sim.level / CONFIG.orders.qtyLevelDivisor),
            )
          : 0;
      const foodReserve =
        CONFIG.food.raw[code] ||
        eligibleRecipes.some((recipe) => recipe.code === code)
          ? 1
          : 0;
      const reserve = Math.max(
        need[code] ?? 0,
        futureOrder,
        recipeStock,
        foodReserve,
      );
      const sold = Math.max(0, quantity - reserve);
      if (!sold) continue;
      if (
        !this.marketDay &&
        sim.level >= CONFIG.market.unlockLevel &&
        item.tradeable
      ) {
        const listed = Math.min(sold, CONFIG.market.maxQuantity);
        const total = Math.ceil(listed * item.price * CONFIG.market.floorRatio);
        const fee = Math.ceil(total * CONFIG.market.feeRatio);
        if (sim.earlyGame) sim.earn(item.source, total - fee);
        else {
          sim.earn("Chợ Trời (P2P)", total);
          sim.pay("Phí Chợ Trời", fee);
        }
        this.stock(code, -listed);
        sim.story.record("market_list", 1, code);
        this.marketDay = true;
      } else {
        sim.earn(item.source, sold * item.price);
        this.stock(code, -sold);
      }
    }
  }

  collectKitchen(sim: Simulation) {
    for (const [index, batch] of this.kitchen.entries()) {
      if (batch.due > sim.now) continue;
      this.stock(batch.recipe.code, 1);
      sim.gainXp(batch.recipe.xp, "Nấu ăn");
      this.kitchen.splice(index, 1);
      return true;
    }
    return false;
  }

  private farmRecipes(sim: Simulation) {
    return RECIPES.filter(
      (recipe) =>
        recipe.unlockLevel <= sim.level && RECIPE_MARGIN.get(recipe)! > 0,
    );
  }

  sellFarm(sim: Simulation, finalSale: boolean) {
    const recipes = finalSale ? [] : this.farmRecipes(sim);
    for (const [code, quantity] of this.inventory) {
      const item = saleItems.get(code);
      if (!item?.tradeable || item.price <= 0 || !quantity) continue;
      const reserve = Math.max(
        0,
        ...recipes.flatMap((recipe) =>
          recipe.ingredients
            .filter((part) => part.codes.includes(code))
            .map((part) => part.quantity * sim.stoveCapacity),
        ),
      );
      const sold = Math.min(CONFIG.inventory.MAX_STACK, quantity - reserve);
      if (sold <= 0) continue;
      sim.earn(item.source, sold * item.price);
      this.stock(code, -sold);
      return true;
    }
    return false;
  }

  startCooking(sim: Simulation, saleEnd?: number) {
    if (!sim.houseReadyForKitchen() || this.kitchen.length >= sim.stoveCapacity)
      return false;
    const need = this.demand(sim);
    const candidates =
      saleEnd === undefined
        ? RECIPES.filter((recipe) => sim.level >= recipe.unlockLevel).sort(
            (a, b) =>
              (need[b.code] ?? 0) - (need[a.code] ?? 0) ||
              a.cookSeconds - b.cookSeconds,
          )
        : this.farmRecipes(sim)
            .filter(
              (recipe) =>
                sim.now + recipe.cookSeconds * SECOND_MS + 2 * ACTION_MS <=
                saleEnd,
            )
            .sort(
              (a, b) =>
                RECIPE_MARGIN.get(b)! / b.cookSeconds -
                RECIPE_MARGIN.get(a)! / a.cookSeconds,
            );
    for (const recipe of candidates) {
      const pending = this.kitchen.filter(
        (batch) => batch.recipe === recipe,
      ).length;
      if (
        saleEnd === undefined &&
        this.count(recipe.code) + pending >=
          Math.max(sim.earlyGame ? 2 : 1, need[recipe.code] ?? 0)
      )
        continue;
      const ingredients: Record<string, number> = {};
      const canCook = recipe.ingredients.every((part) => {
        let missing = part.quantity;
        for (const code of part.codes) {
          const use = Math.min(
            missing,
            this.count(code) - (ingredients[code] ?? 0),
          );
          addDemand(ingredients, code, use);
          missing -= use;
        }
        return missing === 0;
      });
      if (!canCook) continue;
      for (const [code, used] of Object.entries(ingredients))
        this.stock(code, -used);
      this.kitchen.push({
        recipe,
        due: sim.now + recipe.cookSeconds * SECOND_MS,
      });
      sim.story.record(QuestEvents.COOK, 1, recipe.code);
      return true;
    }
    return false;
  }

  eat(sim: Simulation, reserve: number) {
    if (sim.energy > CONFIG.energy.DEFAULT_MAX_ENERGY / 2) return false;
    const need = this.demand(sim);
    const cooked = RECIPES.filter(
      (recipe) => this.count(recipe.code) > (need[recipe.code] ?? 0),
    )
      .sort((a, b) => b.energy - a.energy)
      .map((recipe) => ({
        ...recipe,
        priceXu: 0,
        source: "cookedEnergy" as const,
      }));
    const shop = Object.values(CONFIG.shop.meals)
      .filter(
        (meal) =>
          this.shopMeals < CONFIG.shop.mealsDailyLimit &&
          sim.balance >= reserve + meal.priceXu,
      )
      .sort((a, b) => a.priceXu / a.energy - b.priceXu / b.energy)
      .map((meal) => ({ ...meal, source: "shopEnergy" as const }));
    const raw = Object.entries(CONFIG.food.raw)
      .filter(([code]) => this.count(code) > (need[code] ?? 0))
      .map(([code, energy]) => ({
        code,
        energy,
        priceXu: 0,
        source: "rawEnergy" as const,
      }));
    const food = (
      sim.profile.preferCooked
        ? [...cooked, ...shop, ...raw]
        : [...shop, ...raw, ...cooked]
    )[0];
    if (!food) return false;
    const plan = planFoodIntake(
      {
        ...this.food,
        energy: sim.energy,
        maxEnergy: CONFIG.energy.DEFAULT_MAX_ENERGY,
      },
      food.energy,
      new Date(sim.now),
      CONFIG.food,
    );
    if (!plan.ok) return false;
    if (food.source === "shopEnergy") {
      sim.pay("Tiệm tiện lợi", food.priceXu);
      this.shopMeals++;
    } else this.stock(food.code, -1);
    sim.energy += plan.recovered;
    if (sim.farmNeeds)
      sim.farmNeeds.hunger = hungerAfterFood(
        sim.farmNeeds.hunger,
        food.energy,
        sim.level,
        CONFIG.energy.needs,
      );
    sim.day[food.source] += plan.recovered;
    sim.day.foodEnergy = plan.foodEnergyToday;
    this.food = {
      foodEnergyToday: plan.foodEnergyToday,
      foodEnergyResetAt: plan.dayStart,
      digestUntil: plan.digestUntil,
    };
    return true;
  }
}
