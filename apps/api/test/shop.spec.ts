import { describe, it, expect, vi } from "vitest";
import { DEFAULT_GAMEPLAY_CONFIG, testConfigReader } from "@avoria/game-config";
import { ShopService } from "../src/modules/shop/shop.service";
import { InventoryService } from "../src/modules/inventory/inventory.service";

const cfg = testConfigReader(DEFAULT_GAMEPLAY_CONFIG) as any;

const now = new Date("2026-11-12T03:00:00Z"); // 10:00 giờ VN
const dayStart = new Date("2026-11-11T17:00:00Z");

// Transaction giả: đủ cho lockPlayer, changeEnergy, applyLedger và addInventoryItem
function fakeTx(player: Record<string, unknown>, gold = 1000n) {
  const p = {
    id: "p_1",
    level: 5,
    energy: 50,
    maxEnergy: 100,
    energyUpdatedAt: now,
    shopMealsToday: 0,
    shopMealsResetAt: null,
    ...player,
  };
  const wallet = { gold, gems: 0 };
  return {
    $queryRaw: vi.fn(),
    player: {
      findUnique: vi.fn(async () => ({ ...p })),
      update: vi.fn(async ({ data }: any) => Object.assign(p, data)),
    },
    ledgerTransaction: { create: vi.fn().mockResolvedValue({ id: "t1" }) },
    ledgerEntry: { create: vi.fn() },
    wallet: {
      findUniqueOrThrow: vi.fn(async () => ({ ...wallet })),
      updateMany: vi.fn(async ({ where, data }: any) => {
        if (where.gold?.gte !== undefined && wallet.gold < where.gold.gte)
          return { count: 0 };
        wallet.gold += data.gold.increment ?? -data.gold.decrement;
        return { count: 1 };
      }),
    },
    itemDefinition: {
      upsert: vi.fn().mockResolvedValue({ id: "d1", maxStack: 99 }),
    },
    inventoryItem: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn(),
      aggregate: vi.fn().mockResolvedValue({ _sum: { quantity: 0 } }),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  };
}

const serviceFor = (tx: any, redis?: any) =>
  new ShopService({ $transaction: vi.fn((cb) => cb(tx)) } as any, cfg, redis);

describe("API: ShopService", () => {
  it("lists crops in the town shop with unlock level and prices", async () => {
    const items = await new ShopService({} as any, cfg).getAvailableItems();
    expect(items.find((i) => i.code === "seed_wheat")).toMatchObject({
      priceXu: 5,
      unlockLevel: 1,
    });
  });

  it("rejects buying when the wallet has insufficient gold", async () => {
    const tx = fakeTx({}, 0n);
    await expect(
      serviceFor(tx).buyItem(
        "p_1",
        { itemCode: "seed_wheat", quantity: 1, currencyType: "GOLD" },
        "k1",
      ),
    ).rejects.toThrow(/không đủ/);
    expect(tx.inventoryItem.create).not.toHaveBeenCalled();
  });

  it("returns the cached result when the idempotency key is repeated", async () => {
    const cached = { itemCode: "seed_wheat", quantity: 1, remainingGold: 95 };
    const redis = {
      get: vi.fn().mockResolvedValue(JSON.stringify(cached)),
      set: vi.fn(),
    };
    const prisma = { $transaction: vi.fn() };
    const res = await new ShopService(prisma as any, cfg, redis as any).buyItem(
      "p_1",
      { itemCode: "seed_wheat", quantity: 1, currencyType: "GOLD" },
      "k1",
    );
    expect(res).toEqual(cached);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("tracks the sell quest once: a retry served from cache does not count again", async () => {
    const tx = fakeTx({});
    tx.inventoryItem.findFirst.mockResolvedValue({
      id: "i1",
      quantity: 5,
      itemDefinition: { sellPriceGold: 5n, isTradeable: true },
    });
    const store = new Map<string, string>();
    const redis = {
      get: vi.fn(async (k: string) => store.get(k) ?? null),
      set: vi.fn(async (k: string, v: string) => void store.set(k, v)),
    };
    const quest = { track: vi.fn() };
    const service = new ShopService(
      { $transaction: vi.fn((cb) => cb(tx)) } as any,
      cfg,
      redis as any,
      quest as any,
    );
    const req = { inventoryItemId: "i1", quantity: 2 };
    await service.sellItem("p_1", req, "k1");
    await service.sellItem("p_1", req, "k1");
    expect(quest.track).toHaveBeenCalledTimes(1);
    expect(quest.track).toHaveBeenCalledWith("p_1", "sell", 2);
  });

  it("rejects selling items with 0 price or non-tradeable", async () => {
    const tx = fakeTx({});
    tx.inventoryItem.findFirst.mockResolvedValue({
      id: "i1",
      quantity: 5,
      itemDefinition: { sellPriceGold: 0n, isTradeable: true },
    });
    await expect(
      serviceFor(tx).sellItem(
        "p_1",
        {
          inventoryItemId: "00000000-0000-0000-0000-000000000001",
          quantity: 1,
        },
        "k1",
      ),
    ).rejects.toThrow(/không thể bán/);
  });
});

describe("API: ShopService.eatMeal", () => {
  it("eats, caps energy at max and counts the meal", async () => {
    const tx = fakeTx({ energy: 90 });
    const res = await serviceFor(tx).eatMeal(
      "p_1",
      { mealCode: "meal_sandwich" },
      "k1",
      now,
    );
    expect(res.energy).toBe(100);
    expect(res.mealsLeft).toBe(2);
    expect(tx.player.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { shopMealsToday: 1, shopMealsResetAt: dayStart },
      }),
    );
  });

  it("sells fertilizer from the seed shop at its config price", async () => {
    const tx = fakeTx({ level: 5 }, 100n);
    const res = await serviceFor(tx).buyItem(
      "p_1",
      { itemCode: "fert_basic", quantity: 2, currencyType: "GOLD" },
      "k1",
    );
    expect(res.totalCostXu).toBe(40);
    expect(tx.itemDefinition.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          code: "fert_basic",
          type: "MATERIAL",
        }),
      }),
    );
  });

  it("rejects the 4th meal of the same game day", async () => {
    const tx = fakeTx({ shopMealsToday: 3, shopMealsResetAt: dayStart });
    await expect(
      serviceFor(tx).eatMeal("p_1", { mealCode: "meal_yogurt" }, "k1", now),
    ).rejects.toThrow(/đã mua đủ 3 bữa/);
  });

  it("resets the counter on a new game day", async () => {
    const tx = fakeTx({
      shopMealsToday: 3,
      shopMealsResetAt: new Date("2026-11-10T17:00:00Z"),
    });
    const res = await serviceFor(tx).eatMeal(
      "p_1",
      { mealCode: "meal_yogurt" },
      "k1",
      now,
    );
    expect(res.mealsToday).toBe(1);
  });

  it("counts natural recovery before deciding the player is full", async () => {
    // 96 điểm + 20 phút (+4) = đầy → từ chối và không trừ Xu
    const tx = fakeTx({
      energy: 96,
      energyUpdatedAt: new Date(now.getTime() - 20 * 60_000),
    });
    await expect(
      serviceFor(tx).eatMeal("p_1", { mealCode: "meal_yogurt" }, "k1", now),
    ).rejects.toThrow(/Thể lực đã đầy/);
    expect(tx.wallet.updateMany).not.toHaveBeenCalled();
  });
});

describe("Thể lực từ ăn uống (PD-01, task 43)", () => {
  it("meal is refused while digesting and the gold is not charged", async () => {
    const tx = fakeTx({ digestUntil: new Date(now.getTime() + 60_000) });
    await expect(
      serviceFor(tx).eatMeal("p_1", { mealCode: "meal_yogurt" }, "k1", now),
    ).rejects.toThrow(/no bụng/);
    expect(tx.wallet.updateMany).not.toHaveBeenCalled();
  });

  it("meal counts toward the shared daily food cap", async () => {
    const tx = fakeTx({ energy: 10 });
    const res: any = await serviceFor(tx).eatMeal(
      "p_1",
      { mealCode: "meal_yogurt" },
      "k1",
      now,
    );
    expect(res).toMatchObject({
      recovered: 20,
      foodEnergyToday: 20,
      foodEnergyLeft: 180,
    });
  });

  const inventoryFor = (tx: any) =>
    new InventoryService({ $transaction: vi.fn((cb) => cb(tx)) } as any, cfg);

  it("eats a raw carrot from the bag: +3 energy, 1 carrot removed", async () => {
    const tx = fakeTx({ energy: 50 });
    tx.inventoryItem.aggregate.mockResolvedValue({ _sum: { quantity: 2 } });
    tx.inventoryItem.findMany.mockResolvedValue([{ id: "s1", quantity: 2 }]);
    const res = await inventoryFor(tx).eatItem("p_1", "crop_carrot", "k1", now);
    expect(res).toMatchObject({ energy: 53, recovered: 3 });
    expect(tx.inventoryItem.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { quantity: { decrement: 1 } } }),
    );
  });

  it("keeps the item when eating is refused (energy full)", async () => {
    const tx = fakeTx({ energy: 100 });
    tx.inventoryItem.aggregate.mockResolvedValue({ _sum: { quantity: 2 } });
    await expect(
      inventoryFor(tx).eatItem("p_1", "crop_carrot", "k1", now),
    ).rejects.toThrow(/đã đầy/);
    expect(tx.inventoryItem.update).not.toHaveBeenCalled();
    expect(tx.inventoryItem.delete).not.toHaveBeenCalled();
  });

  it("rejects items that cannot be eaten raw", async () => {
    await expect(
      inventoryFor(fakeTx({})).eatItem("p_1", "crop_wheat", "k1", now),
    ).rejects.toThrow(/không ăn sống/);
  });
});
