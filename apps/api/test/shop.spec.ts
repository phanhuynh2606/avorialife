import { describe, it, expect, vi } from "vitest";
import {
  DECOR_OFFERS, DECOR_V3_ITEMS,
  parseStoredConfigPayload,
  DEFAULT_GAMEPLAY_CONFIG,
  POIS,
  SEASONAL_CROPS,
  WEATHER_CONFIG,
  findShopIdClashes,
  parseConfigPayload,
  testConfigReader,
} from "@avoria/game-config";
import { ShopService } from "../src/modules/shop/shop.service";
import { withIdempotency } from "../src/common/idempotency";
import { InventoryService } from "../src/modules/inventory/inventory.service";

const cfg = testConfigReader(DEFAULT_GAMEPLAY_CONFIG) as any;

const now = new Date("2026-11-12T03:00:00Z"); // 10:00 giờ VN
const dayStart = new Date("2026-11-11T17:00:00Z");

// Transaction giả: đủ cho lockPlayer, changeEnergy, applyLedger và addInventoryItem
function fakeTx(player: Record<string, unknown>, gold = 1000n, gems = 0) {
  const p = {
    id: "p_1",
    level: 5,
    energy: 50,
    maxEnergy: 100,
    energyUpdatedAt: now,
    shopMealsToday: 0,
    shopMealsResetAt: null,
    inventoryCapacity: 30,
    ...player,
  };
  const wallet: Record<string, any> = { gold, gems };
  const bought = new Map<string, number>();
  return {
    $queryRaw: vi.fn(),
    pet: { findMany: vi.fn().mockResolvedValue([]) },
    player: {
      findUnique: vi.fn(async () => ({ ...p })),
      findUniqueOrThrow: vi.fn(async () => ({ ...p })),
      update: vi.fn(async ({ data }: any) => Object.assign(p, data)),
    },
    ledgerTransaction: { create: vi.fn().mockResolvedValue({ id: "t1" }) },
    ledgerEntry: { create: vi.fn() },
    wallet: {
      findUniqueOrThrow: vi.fn(async () => ({ ...wallet })),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const f = "gold" in data ? "gold" : "gems";
        if (where[f]?.gte !== undefined && wallet[f] < where[f].gte)
          return { count: 0 };
        wallet[f] += data[f].increment ?? -data[f].decrement;
        return { count: 1 };
      }),
    },
    shopOfferPurchase: {
      findUnique: vi.fn(async ({ where }: any) => {
        const q = bought.get(where.playerId_offerId.offerId);
        return q === undefined ? null : { quantity: q };
      }),
      upsert: vi.fn(async ({ where, create }: any) => {
        const id = where.playerId_offerId.offerId;
        bought.set(id, (bought.get(id) ?? 0) + create.quantity);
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

// Redis giả trong bộ nhớ, có SET NX như RedisTokenService
function fakeRedis() {
  const store = new Map<string, string>();
  return {
    store,
    get: vi.fn(async (k: string) => store.get(k) ?? null),
    set: vi.fn(async (k: string, v: string, _ttl: number, nx = false) => {
      if (nx && store.has(k)) return false;
      store.set(k, v);
      return true;
    }),
    del: vi.fn(async (k: string) => void store.delete(k)),
  };
}

describe("withIdempotency", () => {
  it("vẫn trả biên nhận sau commit nếu Redis lỗi lúc ghi kết quả", async () => {
    const redis = fakeRedis();
    const storePending = redis.set.getMockImplementation()!;
    redis.set.mockImplementationOnce(storePending).mockRejectedValueOnce(new Error("Redis offline"));
    const run = vi.fn().mockResolvedValue({ ok: true });
    await expect(withIdempotency(redis as any, "shop-buy", "player", "key", run))
      .resolves.toEqual({ ok: true });
    expect(redis.del).not.toHaveBeenCalled();
    await expect(withIdempotency(redis as any, "shop-buy", "player", "key", run))
      .rejects.toMatchObject({ response: { code: "IDEMPOTENCY_PENDING" } });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("2 request cùng key song song: chỉ 1 cái chạy, cái kia nhận 409", async () => {
    const redis = fakeRedis();
    let release!: () => void;
    const run = vi.fn(
      () => new Promise<string>((ok) => (release = () => ok("done"))),
    );
    const first = withIdempotency(redis as any, "s", "p", "k", run);
    await vi.waitFor(() => expect(run).toHaveBeenCalled());
    await expect(
      withIdempotency(redis as any, "s", "p", "k", run),
    ).rejects.toThrow(/đang được xử lý/);
    release();
    expect(await first).toBe("done");
    expect(await withIdempotency(redis as any, "s", "p", "k", run)).toBe(
      "done",
    );
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("lần đầu lỗi thì nhả key để thử lại được", async () => {
    const redis = fakeRedis();
    await expect(
      withIdempotency(redis as any, "s", "p", "k", async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(
      await withIdempotency(redis as any, "s", "p", "k", async () => "ok"),
    ).toBe("ok");
  });
});

const serviceFor = (tx: any, redis?: any, config = cfg) =>
  new ShopService(
    { $transaction: vi.fn((cb) => cb(tx)) } as any,
    config,
    redis,
  );

it("bán trang trí theo cấp, giữ giá Published và không mở lại suất đã xoá", async () => {
  const { meals, mealsDailyLimit } = DEFAULT_GAMEPLAY_CONFIG.shop;
  const offer = Object.values(DECOR_OFFERS)[0]!;
  const old = { meals, mealsDailyLimit, offers: { [offer.id]: { ...offer, price: 710 } } };
  const shop = parseStoredConfigPayload("shop", old);
  expect(Object.keys(shop.offers)).toHaveLength(34);
  const upgraded = parseStoredConfigPayload("shop", { ...old, decorCatalogVersion: 1 });
  expect(Object.keys(upgraded.offers)).toHaveLength(15);
  expect(upgraded.offers[offer.id]?.price).toBe(710);
  expect(upgraded.decorCatalogVersion).toBe(3);
  const fromV2 = parseStoredConfigPayload("shop", { ...old, decorCatalogVersion: 2 });
  expect(Object.keys(fromV2.offers).sort()).toEqual([offer.id, ...Object.keys(DECOR_V3_ITEMS)].sort());
  expect(parseStoredConfigPayload("shop", { ...shop, offers: {} }).offers).toEqual({});
  const tx = fakeTx({ level: offer.unlockLevel });
  const service = serviceFor(tx, fakeRedis(), testConfigReader({ ...DEFAULT_GAMEPLAY_CONFIG, shop }));
  expect(await service.getFarmNpcItems("p_1")).toContainEqual(expect.objectContaining({ id: offer.id, price: 710 }));
  const req = { offerId: offer.id, quantity: 1 };
  await expect(serviceFor(fakeTx({ level: 1 })).buyItem("p_1", req, "low")).rejects.toThrow(/Cấp độ/);
  await service.buyItem("p_1", req, "decor");
  expect(tx.itemDefinition.upsert).toHaveBeenCalledWith(expect.objectContaining({
    create: expect.objectContaining({ code: offer.id, type: "MATERIAL", isTradeable: false }),
  }));
});

describe("seasonal seeds", () => {
  it("lists and sells the in-season seed, rejects direct off-season buys, and allows idempotent replay", async () => {
    const tx = fakeTx({ level: 8 });
    const redis = fakeRedis();
    const service = serviceFor(tx, redis);
    const spring = new Date(WEATHER_CONFIG.epoch);
    const summer = new Date(spring.getTime() + 7 * 86_400_000);
    const [peach, lotus] = SEASONAL_CROPS;
    const request = { offerId: peach!.code, quantity: 1 };
    const offers = await service.getAvailableItems("p_1", spring);
    expect(offers.find(offer => offer.code === peach!.code)?.season).toBe(peach!.season);
    expect(offers.some(offer => offer.code === lotus!.code)).toBe(false);
    await expect(service.buyItem("p_1", request, "outside-season", summer)).rejects.toThrow("đúng mùa");
    const bought = await service.buyItem("p_1", request, "inside-season", spring);
    expect(bought.totalCost).toBe(peach!.seedCostXu);
    expect(await service.buyItem("p_1", request, "inside-season", summer)).toEqual(bought);
    expect(tx.inventoryItem.create).toHaveBeenCalledTimes(1);
  });
});

// Đứng ngay tại Tiệm Tiện Lợi theo toạ độ thật của POI (bản đồ dời chỗ thì test không vỡ)
const shopPoi = POIS.find((p) => p.code === "tiem_tien_loi")!;
const redisAt = (x = shopPoi.at.x, y = shopPoi.at.y, zoneId: string | null = shopPoi.zoneId) => {
  const r = fakeRedis();
  r.store.set("presence:p_1", JSON.stringify({ zoneId, x, y }));
  return r;
};

describe("API: ShopService", () => {
  it("lists crops in the town shop with unlock level and prices", async () => {
    const items = await new ShopService({} as any, cfg).getAvailableItems();
    expect(items.find((i) => i.code === "seed_wheat")).toMatchObject({
      price: 5,
      currency: "GOLD",
      unlockLevel: 1,
    });
  });

  it("rejects buying when the wallet has insufficient gold", async () => {
    const tx = fakeTx({}, 0n);
    await expect(
      serviceFor(tx).buyItem(
        "p_1",
        { offerId: "seed_wheat", quantity: 1 },
        "k1",
      ),
    ).rejects.toThrow(/không đủ/);
    expect(tx.inventoryItem.create).not.toHaveBeenCalled();
  });

  it("returns the cached result when the idempotency key is repeated", async () => {
    const cached = { itemCode: "seed_wheat", quantity: 1, remainingGold: 95 };
    const redis = fakeRedis();
    redis.store.set("idempotency:shop-buy:p_1:k1", JSON.stringify(cached));
    const prisma = { $transaction: vi.fn() };
    const res = await new ShopService(prisma as any, cfg, redis as any).buyItem(
      "p_1",
      { offerId: "seed_wheat", quantity: 1 },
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
    const redis = fakeRedis();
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
    const res = await serviceFor(tx, redisAt()).eatMeal(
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
      { offerId: "fert_basic", quantity: 2 },
      "k1",
    );
    expect(res.totalCost).toBe(40);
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
      serviceFor(tx, redisAt()).eatMeal("p_1", { mealCode: "meal_yogurt" }, "k1", now),
    ).rejects.toThrow(/đã mua đủ 3 bữa/);
  });

  it("resets the counter on a new game day", async () => {
    const tx = fakeTx({
      shopMealsToday: 3,
      shopMealsResetAt: new Date("2026-11-10T17:00:00Z"),
    });
    const res = await serviceFor(tx, redisAt()).eatMeal(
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
      serviceFor(tx, redisAt()).eatMeal("p_1", { mealCode: "meal_yogurt" }, "k1", now),
    ).rejects.toThrow(/Thể lực và No bụng đã đầy/);
    expect(tx.wallet.updateMany).not.toHaveBeenCalled();
  });
});

describe("Thể lực từ ăn uống (PD-01, task 43)", () => {
  it("meal is refused while digesting and the gold is not charged", async () => {
    const tx = fakeTx({ digestUntil: new Date(now.getTime() + 60_000) });
    await expect(
      serviceFor(tx, redisAt()).eatMeal("p_1", { mealCode: "meal_yogurt" }, "k1", now),
    ).rejects.toThrow(/no bụng/);
    expect(tx.wallet.updateMany).not.toHaveBeenCalled();
  });

  it("meal counts toward the shared daily food cap", async () => {
    const tx = fakeTx({ energy: 10 });
    const res: any = await serviceFor(tx, redisAt()).eatMeal(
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

describe("Suất bán shop_offers (task 41, ADR-030)", () => {
  const hat = {
    itemCode: "hat_straw",
    name: "Mũ Rơm",
    itemType: "FASHION" as const,
    unlockLevel: 1,
    isActive: true,
  };
  const offerCfg = testConfigReader({
    ...DEFAULT_GAMEPLAY_CONFIG,
    shop: {
      ...DEFAULT_GAMEPLAY_CONFIG.shop,
      offers: {
        hat_xu: { ...hat, id: "hat_xu", currency: "GOLD", price: 10000 },
        hat_gems: { ...hat, id: "hat_gems", currency: "GEMS", price: 10 },
        hat_tet: {
          ...hat,
          id: "hat_tet",
          currency: "GOLD",
          price: 5000,
          eventCode: "tet_2027",
          startsAt: "2027-01-01T00:00:00.000Z",
          endsAt: "2027-01-08T00:00:00.000Z",
          perPlayerLimit: 2,
        },
      },
    },
  } as any) as any;
  const buy = (tx: any, offerId: string, quantity: number, at = now) =>
    serviceFor(tx, undefined, offerCfg).buyItem(
      "p_1",
      { offerId, quantity },
      `k-${offerId}-${quantity}`,
      at,
    );

  it("cùng 1 món, 2 suất: trừ đúng loại tiền của suất đã chọn", async () => {
    const tx = fakeTx({}, 20000n, 15);
    expect(await buy(tx, "hat_xu", 1)).toMatchObject({
      currency: "GOLD",
      totalCost: 10000,
      remainingGold: 10000,
      remainingGems: 15,
    });
    expect(await buy(tx, "hat_gems", 1)).toMatchObject({
      currency: "GEMS",
      remainingGold: 10000,
      remainingGems: 5,
    });
    await expect(buy(tx, "hat_gems", 1)).rejects.toThrow(/không đủ/);
  });

  it("suất sự kiện chỉ hiện và mua được trong thời gian mở", async () => {
    const service = new ShopService({} as any, offerCfg);
    const ids = async (at: Date) =>
      (await service.getAvailableItems(undefined, at)).map((o) => o.id);
    expect(await ids(now)).not.toContain("hat_tet");
    expect(await ids(new Date("2027-01-03T00:00:00Z"))).toContain("hat_tet");
    await expect(buy(fakeTx({}), "hat_tet", 1)).rejects.toThrow(/đã đóng/);
    await expect(
      buy(fakeTx({}), "hat_tet", 1, new Date("2027-01-08T00:00:00Z")),
    ).rejects.toThrow(/đã đóng/);
  });

  it("vượt giới hạn lượt mỗi người thì từ chối và không trừ tiền", async () => {
    const tx = fakeTx({}, 100000n);
    const tet = new Date("2027-01-03T00:00:00Z");
    await buy(tx, "hat_tet", 2, tet);
    await expect(buy(tx, "hat_tet", 1, tet)).rejects.toThrow(/tối đa 2/);
    expect(tx.wallet.updateMany).toHaveBeenCalledTimes(1);
  });

  it("danh sách tiệm kèm số lượt đã mua của suất có giới hạn", async () => {
    const prisma = {
      shopOfferPurchase: {
        findMany: vi
          .fn()
          .mockResolvedValue([{ offerId: "hat_tet", quantity: 1 }]),
      },
    };
    const items = await new ShopService(
      prisma as any,
      offerCfg,
    ).getAvailableItems("p_1", new Date("2027-01-03T00:00:00Z"));
    expect(items.find((o) => o.id === "hat_tet")).toMatchObject({
      perPlayerLimit: 2,
      bought: 1,
    });
    expect(items.find((o) => o.id === "hat_xu")).not.toHaveProperty("bought");
  });

  it("schema chặn id khác key và ngày đóng trước ngày mở", () => {
    const shop = (offers: any) => ({ ...DEFAULT_GAMEPLAY_CONFIG.shop, offers });
    const base = {
      itemCode: "hat",
      name: "Mũ",
      itemType: "FASHION",
      currency: "GOLD",
      price: 1,
    };
    expect(() =>
      parseConfigPayload("shop", shop({ a: { ...base, id: "b" } })),
    ).toThrow(/id phải trùng key/);
    expect(() =>
      parseConfigPayload(
        "shop",
        shop({
          a: {
            ...base,
            id: "a",
            startsAt: "2027-01-08T00:00:00.000Z",
            endsAt: "2027-01-01T00:00:00.000Z",
          },
        }),
      ),
    ).toThrow(/endsAt phải sau startsAt/);
  });

  it("suất config trùng mã hạt/phân bị phát hiện", () => {
    const { crops, care } = DEFAULT_GAMEPLAY_CONFIG;
    expect(
      findShopIdClashes(
        { seed_wheat: {}, hat_xu: {} },
        crops,
        care.fertilizers,
      ),
    ).toEqual(["seed_wheat"]);
  });
});
