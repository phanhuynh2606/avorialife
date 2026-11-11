import { describe, it, expect, vi } from "vitest";
import { FarmingService } from "../src/modules/farming/farming.service";
import { ShopService } from "../src/modules/shop/shop.service";

describe("API: FarmingService", () => {
  it("should delegate getPlots to domain usecase and return home plots", async () => {
    const mockRepo = {
      getPlayerWithHomeAndPlots: vi.fn().mockResolvedValue({
        player: { id: "p_1", level: 1 },
        home: { id: "h_1", houseLevel: 1 },
        plots: [{ plotIndex: 0, status: "EMPTY" }],
      }),
      getPlot: vi.fn(),
      plantCrop: vi.fn(),
      carePlot: vi.fn(),
      harvestCrop: vi.fn(),
    };

    const service = new FarmingService(mockRepo as any);
    const result = await service.getPlots("p_1");

    expect(result?.home.id).toBe("h_1");
    expect(result?.plots.length).toBe(1);
  });

  it("should delegate clearPlot to ClearPlotUseCase", async () => {
    const mockRepo = {
      getPlayerWithHomeAndPlots: vi.fn(),
      getPlot: vi.fn().mockResolvedValue({
        player: { id: "p_1", energy: 100 },
        plot: { plotIndex: 0, status: "WITHERED" },
        hasSeedInInventory: vi.fn(),
      }),
      clearPlot: vi.fn().mockResolvedValue({
        plot: { plotIndex: 0, status: "EMPTY", cropKey: null },
        remainingEnergy: 99,
      }),
    };

    const service = new FarmingService(mockRepo as any);
    const result = await service.clearPlot("p_1", 0);

    expect(mockRepo.clearPlot).toHaveBeenCalled();
    expect(result.remainingEnergy).toBe(99);
    expect(result.plot.status).toBe("EMPTY");
  });

  it("should delegate expandPlot to ExpandPlotUseCase and serialize remainingGold", async () => {
    const mockRepo = {
      getPlayerWithHomeAndPlots: vi.fn().mockResolvedValue({
        player: { id: "p_1", level: 3, energy: 100, gold: 500n },
        home: { id: "h_1" },
        plots: [{ plotIndex: 0 }],
      }),
      expandPlot: vi.fn().mockResolvedValue({
        plot: { plotIndex: 1, status: "EMPTY" },
        remainingEnergy: 95,
        remainingGold: 475n,
      }),
    };

    const service = new FarmingService(mockRepo as any);
    const result = await service.expandPlot("p_1", 1);

    expect(mockRepo.expandPlot).toHaveBeenCalled();
    expect(result?.remainingGold).toBe("475");
    expect(result?.remainingEnergy).toBe(95);
    expect(result?.plot.plotIndex).toBe(1);
  });
});

describe("API: ShopService", () => {
  it("should list available crops in town shop with unlock level and prices", async () => {
    const mockPrisma = {};
    const service = new ShopService(mockPrisma as any);

    const items = await service.getAvailableItems();
    expect(items.length).toBeGreaterThan(0);
    expect(items[0]).toHaveProperty("code");
    expect(items[0]).toHaveProperty("priceXu");
    expect(items[0]).toHaveProperty("unlockLevel");
  });

  it("should reject buyItem when player wallet has insufficient gold", async () => {
    const mockPrisma = {
      $transaction: vi.fn().mockImplementation(async (cb) => {
        const tx = {
          player: {
            findUnique: vi.fn().mockResolvedValue({
              id: "p_1",
              level: 1,
              wallet: { gold: 0n }, // 0 Xu
            }),
          },
          // Sổ cái là nơi duy nhất kiểm số dư: trừ có điều kiện trả count 0 khi thiếu Xu
          ledgerTransaction: {
            findUnique: vi.fn().mockResolvedValue(null),
            create: vi.fn().mockResolvedValue({ id: "t1" }),
          },
          wallet: {
            findUniqueOrThrow: vi.fn().mockResolvedValue({ gold: 0n, gems: 0 }),
            updateMany: vi.fn().mockResolvedValue({ count: 0 }),
          },
        };
        return cb(tx);
      }),
    };

    const service = new ShopService(mockPrisma as any);

    await expect(
      service.buyItem("p_1", {
        itemCode: "seed_wheat", // 5 Xu
        quantity: 1,
        currencyType: "GOLD",
      }),
    ).rejects.toThrow(/Số dư Xu không đủ/);
  });

  it("should return cached result when idempotency key is repeated", async () => {
    const cachedResponse = {
      itemCode: "seed_wheat",
      quantity: 1,
      totalCostXu: 5,
      remainingGold: 95,
    };

    const mockRedis = {
      get: vi.fn().mockResolvedValue(JSON.stringify(cachedResponse)),
      set: vi.fn(),
    };

    const service = new ShopService({} as any, mockRedis as any);
    const result = await service.buyItem(
      "p_1",
      { itemCode: "seed_wheat", quantity: 1, currencyType: "GOLD" },
      "repeat-key-123",
    );

    expect(mockRedis.get).toHaveBeenCalledWith(
      "idempotency:shop:buy:p_1:repeat-key-123",
    );
    expect(result).toEqual(cachedResponse);
  });

  it("should reject selling items with 0 price or non-tradeable", async () => {
    const mockPrisma = {
      $transaction: vi.fn().mockImplementation(async (cb) => {
        const tx = {
          inventoryItem: {
            findFirst: vi.fn().mockResolvedValue({
              id: "item_1",
              quantity: 1,
              itemDefinition: {
                sellPriceGold: 0n, // Không có giá bán
                isTradeable: false,
              },
            }),
          },
        };
        return cb(tx);
      }),
    };

    const service = new ShopService(mockPrisma as any);

    await expect(
      service.sellItem("p_1", {
        inventoryItemId: "item_1",
        quantity: 1,
      }),
    ).rejects.toThrow(/không thể bán/);
  });
});

describe("API: ShopService.eatMeal", () => {
  const now = new Date("2026-11-12T03:00:00Z"); // 10:00 giờ VN
  const dayStart = new Date("2026-11-11T17:00:00Z");

  function setup(player: Record<string, unknown>) {
    const tx = {
      player: {
        findUnique: vi.fn().mockResolvedValue({
          id: "p_1",
          energy: 50,
          maxEnergy: 100,
          updatedAt: now,
          shopMealsToday: 0,
          shopMealsResetAt: null,
          ...player,
        }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      ledgerTransaction: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: "t1" }),
      },
      wallet: {
        findUniqueOrThrow: vi.fn().mockResolvedValue({ gold: 70n, gems: 0 }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      ledgerEntry: { create: vi.fn() },
    };
    const prisma = { $transaction: vi.fn((cb) => cb(tx)) };
    return { tx, service: new ShopService(prisma as any) };
  }

  it("eats, adds energy capped at max and counts the meal", async () => {
    const { tx, service } = setup({ energy: 90 });
    const res = await service.eatMeal(
      "p_1",
      { mealCode: "meal_sandwich" },
      now,
    );
    expect(res.energy).toBe(100);
    expect(res.mealsLeft).toBe(2);
    expect(tx.player.updateMany.mock.calls[0][0].data).toMatchObject({
      shopMealsToday: 1,
      shopMealsResetAt: dayStart,
    });
  });

  it("rejects the 4th meal of the same game day", async () => {
    const { service } = setup({
      shopMealsToday: 3,
      shopMealsResetAt: dayStart,
    });
    await expect(
      service.eatMeal("p_1", { mealCode: "meal_yogurt" }, now),
    ).rejects.toThrow(/đã mua đủ 3 bữa/);
  });

  it("resets the counter on a new game day", async () => {
    const { service } = setup({
      shopMealsToday: 3,
      shopMealsResetAt: new Date("2026-11-10T17:00:00Z"),
    });
    const res = await service.eatMeal("p_1", { mealCode: "meal_yogurt" }, now);
    expect(res.mealsToday).toBe(1);
  });

  it("rejects eating at full energy without charging Xu", async () => {
    const { tx, service } = setup({ energy: 100 });
    await expect(
      service.eatMeal("p_1", { mealCode: "meal_yogurt" }, now),
    ).rejects.toThrow(/Thể lực đã đầy/);
    expect(tx.wallet.updateMany).not.toHaveBeenCalled();
  });
});
