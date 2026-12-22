import { FISHING_RESULT, FishingReelRequestSchema } from "@avoria/contracts";
import { DEFAULT_GAMEPLAY_CONFIG, FISHING_CONFIG, POIS } from "@avoria/game-config";
import { expect, it, vi } from "vitest";
import { changeEnergy } from "../src/common/player-state";
import { FishingService } from "../src/modules/city/fishing.service";

vi.mock("../src/common/player-state", async (load) => ({
  ...(await load<typeof import("../src/common/player-state")>()),
  lockPlayer: vi.fn(async () => ({ inventoryCapacity: 2, level: FISHING_CONFIG.unlockLevel })),
  changeEnergy: vi.fn(),
  grantXp: vi.fn(async () => ({ player: { level: FISHING_CONFIG.unlockLevel }, xp: 25 })),
}));

vi.mock("../src/common/inventory", async (load) => ({
  ...(await load<typeof import("../src/common/inventory")>()),
  addInventoryItem: vi.fn(),
}));

vi.mock("../src/common/affinity", () => ({ gainServiceAffinity: vi.fn() }));

it("giờ cá cắn bắt đầu khi quăng xong dù transaction xử lý mồi bị chậm", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const startedAt = new Date("2026-12-06T04:00:00Z");
  const committedAt = new Date(+startedAt + 10_000);
  vi.setSystemTime(startedAt);
  try {
    const { at, zoneId } = POIS.find(
      ({ code }) => code === FISHING_CONFIG.poi,
    )!;
    const keys = new Map([["presence:p", JSON.stringify({ ...at, zoneId })]]);
    const redis = {
      get: async (key: string) => keys.get(key),
      set: async (key: string, value: string, _ttl: number, nx?: boolean) => {
        if (nx && keys.has(key)) return false;
        keys.set(key, value);
        return true;
      },
      del: async (key: string) => keys.delete(key),
    };
    const tx = {
      $queryRaw: vi.fn(),
      inventoryItem: {
        count: vi.fn().mockResolvedValueOnce(2).mockResolvedValue(1),
        aggregate: vi.fn().mockResolvedValue({ _sum: { quantity: 1 } }),
        findMany: vi.fn().mockResolvedValue([{ id: "bait", quantity: 1 }]),
        delete: vi.fn(),
      },
    };
    const db = {
      analyticsFishing: { createMany: vi.fn() },
      $transaction: async (fn: (input: typeof tx) => unknown) => {
        const result = await fn(tx);
        vi.setSystemTime(committedAt);
        return result;
      },
    };
    type Deps = ConstructorParameters<typeof FishingService>;
    const service = new FishingService(
      db as unknown as Deps[0],
      { get: async () => ({ data: DEFAULT_GAMEPLAY_CONFIG.fishing }) } as unknown as Deps[1],
      redis as unknown as Deps[2],
      {} as Deps[3],
    );
    await expect(service.cast("p", "retry")).rejects.toMatchObject({ response: { code: "INVENTORY_FULL" } });
    expect(tx.inventoryItem.delete).not.toHaveBeenCalled();
    expect(changeEnergy).not.toHaveBeenCalled();
    const cast = await service.cast("p", "retry");
    await expect(service.cast("p", "retry")).resolves.toEqual(cast);
    expect(db.analyticsFishing.createMany).toHaveBeenCalledTimes(1);
    expect(tx.inventoryItem.delete).toHaveBeenCalledOnce();
    expect(changeEnergy).toHaveBeenCalledOnce();
    expect(cast.biteInMs).toBeGreaterThanOrEqual(FISHING_CONFIG.biteMinMs);
    expect(JSON.parse(keys.get("fishing:p")!)).toMatchObject({
      biteAt: +committedAt + cast.biteInMs,
    });
    expect(cast).not.toHaveProperty("fish");
  } finally {
    vi.useRealTimers();
  }
});

it("giật sớm có kết quả riêng và không xóa lượt quăng mới", async () => {
  const { at, zoneId } = POIS.find(({ code }) => code === FISHING_CONFIG.poi)!;
  const now = new Date("2026-12-06T04:00:00Z");
  const castKey = "fishing:p";
  const previous = JSON.stringify({
    castId: "previous",
    biteAt: +now + 1000,
    fish: null,
  });
  const next = JSON.stringify({
    castId: "next",
    biteAt: +now + 2000,
    fish: null,
  });
  const keys = new Map([
    ["presence:p", JSON.stringify({ ...at, zoneId })],
    [castKey, previous],
  ]);
  let replaceOnRead = true;
  const redis = {
    get: vi.fn(async (key: string) => {
      const result = keys.get(key) ?? null;
      if (key === castKey && replaceOnRead) {
        replaceOnRead = false;
        keys.set(castKey, next);
      }
      return result;
    }),
    set: async (key: string, value: string, _ttl: number, nx?: boolean) => {
      if (nx && keys.has(key)) return false;
      keys.set(key, value);
      return true;
    },
    incr: async () => 1,
    del: async (key: string) => {
      keys.delete(key);
    },
    replaceCacheValue: async (
      key: string,
      expected: string,
      replacement: string,
    ) => {
      if (keys.get(key) === expected) keys.set(key, replacement);
    },
  };
  type Deps = ConstructorParameters<typeof FishingService>;
  const service = new FishingService(
    {} as Deps[0],
    {} as Deps[1],
    redis as unknown as Deps[2],
    {} as Deps[3],
  );

  await expect(service.hook("p", "previous", now)).resolves.toEqual({
    result: "early",
  });
  expect(keys.get(castKey)).toBe(next);
  await expect(service.hook("p", "previous", now)).resolves.toEqual({
    result: "early",
  });
  expect(keys.get(castKey)).toBe(next);
});

it.each([[0, 600], [1, 1200], [0, 20000]] as const)("máy chủ tính lại giằng co và xác nhận kỷ lục theo số bản ghi cập nhật (%i)", async (count, delay) => {
  const { at, zoneId } = POIS.find(({ code }) => code === FISHING_CONFIG.poi)!;
  const biteAt = Date.parse("2026-12-06T04:00:00Z");
  const now = biteAt + FISHING_CONFIG.reelWindowMs + Math.min(delay, 1200);
  const castId = "a2c57c57-8208-446e-9a11-6c4e4bea58be";
  const species = FISHING_CONFIG.common[1]!;
  const fish = { ...species, weightKg: 2.1, rare: false, trophy: "Cỡ lớn" };
  const keys = new Map([
    ["presence:p", JSON.stringify({ ...at, zoneId })],
    ["fishing:p", JSON.stringify({ castId, biteAt, fish })],
  ]);
  const redis = {
    get: async (key: string) => keys.get(key) ?? null,
    set: async (key: string, value: string, _ttl: number, nx?: boolean) => {
      if (nx && keys.has(key)) return false;
      keys.set(key, value);
      return true;
    },
    del: async (key: string) => keys.delete(key),
    replaceCacheValue: async (key: string, expected: string, replacement: string) => {
      if (keys.get(key) === expected) keys.set(key, replacement);
    },
  };
  const collectionEntry = {
    upsert: vi.fn(),
    updateMany: vi.fn().mockResolvedValue({ count }),
    findMany: vi.fn().mockResolvedValue([
      { itemCode: FISHING_CONFIG.common[0]!.code, bestFishWeightGrams: null },
      { itemCode: species.code, bestFishWeightGrams: 2_400 },
    ]),
  };
  const db = {
    analyticsFishing: { createMany: vi.fn() },
    collectionEntry,
    $transaction: async (run: (tx: { collectionEntry: typeof collectionEntry }) => unknown) => run({ collectionEntry }),
  };
  type Deps = ConstructorParameters<typeof FishingService>;
  const service = new FishingService(
    db as unknown as Deps[0],
    { get: async () => ({ data: {} }) } as unknown as Deps[1],
    redis as unknown as Deps[2],
    { track: vi.fn() } as unknown as Deps[3],
  );
  const proof = { castId, elapsedMs: 5_500, switchesMs: [0, 1_200, 2_000, 3_200, 4_000] };

  expect(FishingReelRequestSchema.safeParse({ ...proof, weightKg: 25, won: true }).success).toBe(false);
  expect(FishingReelRequestSchema.safeParse({ ...proof, switchesMs: [100, 90] }).success).toBe(false);
  expect(FishingReelRequestSchema.safeParse({ ...proof, switchesMs: [6_000] }).success).toBe(false);
  await expect(service.reel("p", proof, new Date(now))).rejects.toThrow("Chưa giật cần");
  await expect(service.hook("p", castId, new Date(now))).resolves.toEqual({ result: FISHING_RESULT.HOOKED });
  await expect(service.reel("p", proof, new Date(now + 100))).rejects.toThrow("Thời gian giằng co");
  await expect(service.reel("p", { ...proof, switchesMs: [] }, new Date(now + 5_500))).rejects.toThrow("chưa kết thúc");
  const landed = await service.reel("p", proof, new Date(now + proof.elapsedMs + delay));
  if (delay === 20000) {
    expect(landed.result).toBe(FISHING_RESULT.ESCAPED);
    expect(collectionEntry.upsert).not.toHaveBeenCalled();
    return;
  }
  expect(landed).toMatchObject({ result: FISHING_RESULT.CATCH, personalBest: count === 1, fish: { code: species.code, weightKg: 2.1, trophy: "Cỡ lớn" } });
  await expect(service.reel("p", proof, new Date(now + 20_000))).resolves.toEqual(landed);
  expect(db.analyticsFishing.createMany).toHaveBeenCalledTimes(2);
  expect(db.analyticsFishing.createMany).toHaveBeenLastCalledWith({
    data: [expect.objectContaining({ castId, eventName: "fishing_reel", payload: {result: "catch", fish: species.code, valueXu: species.sellXu} })],
    skipDuplicates: true,
  });
  expect(collectionEntry.upsert).toHaveBeenCalledTimes(1);
  expect(collectionEntry.updateMany).toHaveBeenCalledExactlyOnceWith({
    where: { playerId: "p", itemCode: species.code, OR: [{ bestFishWeightGrams: null }, { bestFishWeightGrams: { lt: 2_100 } }] },
    data: { bestFishWeightGrams: 2_100 },
  });
  await expect(service.log("p")).resolves.toEqual([
    { code: FISHING_CONFIG.common[0]!.code, name: FISHING_CONFIG.common[0]!.name, bestWeightKg: null },
    { code: species.code, name: species.name, bestWeightKg: 2.4 },
  ]);
});
