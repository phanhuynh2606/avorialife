import { FISHING_CONFIG, POIS } from "@avoria/game-config";
import { expect, it, vi } from "vitest";
import { FishingService } from "../src/modules/city/fishing.service";

vi.mock("../src/common/player-state", async (load) => ({
  ...(await load<typeof import("../src/common/player-state")>()),
  lockPlayer: vi.fn(async () => ({ level: FISHING_CONFIG.unlockLevel })),
  changeEnergy: vi.fn(),
}));

it("giờ cá cắn bắt đầu khi quăng xong dù transaction xử lý mồi bị chậm", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const startedAt = new Date("2026-12-06T04:00:00Z");
  const committedAt = new Date(+startedAt + 10_000);
  vi.setSystemTime(startedAt);
  try {
    const { at, zoneId } = POIS.find(
      ({ code }) => code === FISHING_CONFIG.poi,
    )!;
    const redis = {
      get: vi.fn().mockResolvedValue(JSON.stringify({ ...at, zoneId })),
      set: vi.fn().mockResolvedValue(true),
    };
    const tx = {
      $queryRaw: vi.fn(),
      inventoryItem: {
        aggregate: vi.fn().mockResolvedValue({ _sum: { quantity: 1 } }),
        findMany: vi.fn().mockResolvedValue([{ id: "bait", quantity: 1 }]),
        delete: vi.fn(),
      },
    };
    const db = {
      $transaction: async (fn: (input: typeof tx) => unknown) => {
        const result = await fn(tx);
        vi.setSystemTime(committedAt);
        return result;
      },
    };
    type Deps = ConstructorParameters<typeof FishingService>;
    const service = new FishingService(
      db as unknown as Deps[0],
      { get: async () => ({ data: {} }) } as unknown as Deps[1],
      redis as unknown as Deps[2],
      {} as Deps[3],
    );
    const cast = await service.cast("p");
    expect(cast.biteInMs).toBeGreaterThanOrEqual(FISHING_CONFIG.biteMinMs);
    expect(JSON.parse(redis.set.mock.calls[0]![1])).toMatchObject({
      biteAt: +committedAt + cast.biteInMs,
    });
  } finally {
    vi.useRealTimers();
  }
});

it("lượt kéo đã bắt đầu có kết quả riêng và không xóa lượt quăng mới", async () => {
  const { at, zoneId } = POIS.find(({ code }) => code === FISHING_CONFIG.poi)!;
  const now = new Date("2026-12-06T04:00:00Z");
  const castKey = "fishing:p";
  const previous = JSON.stringify({
    castId: "previous",
    biteAt: +now + 1000,
    hour: 11,
  });
  const next = JSON.stringify({
    castId: "next",
    biteAt: +now + 2000,
    hour: 11,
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

  await expect(service.reel("p", "previous", now)).resolves.toEqual({
    result: "early",
  });
  expect(keys.get(castKey)).toBe(next);
  await expect(service.reel("p", "previous", now)).resolves.toEqual({
    result: "early",
  });
  expect(keys.get(castKey)).toBe(next);
});
