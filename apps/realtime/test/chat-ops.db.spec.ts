import { randomUUID } from "node:crypto";
import Redis from "ioredis";
import { afterAll, describe, expect, it, vi } from "vitest";
import { OPS_CACHE_KEY } from "@avoria/contracts";
import { getDatabaseClient, type PrismaClient } from "@avoria/database";
import { DEFAULT_GAMEPLAY_CONFIG } from "@avoria/game-config";
import { createPrismaChatStore } from "../src/chat-store";

it("does not overwrite the Published cache when a slow DB read returns", async () => {
  const oldConfig = DEFAULT_GAMEPLAY_CONFIG.chat;
  const newConfig = {
    ...oldConfig,
    minIntervalMs: oldConfig.minIntervalMs + 1,
  };
  let finishRead!: (row: { payload: typeof oldConfig }) => void;
  const dbRead = new Promise<{ payload: typeof oldConfig }>((resolve) => {
    finishRead = resolve;
  });
  const findFirst = vi.fn(() => dbRead);
  const db = { configVersion: { findFirst } } as unknown as PrismaClient;
  const redis = {
    get: vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValue(JSON.stringify({ version: 2, data: newConfig })),
    set: vi.fn(),
  };
  const store = createPrismaChatStore(db, redis as unknown as Redis);
  const firstRead = store.getChatConfig();
  await vi.waitFor(() => expect(findFirst).toHaveBeenCalledOnce());
  finishRead({ payload: oldConfig });
  await expect(firstRead).resolves.toEqual(oldConfig);
  expect(redis.set).not.toHaveBeenCalled();
  const freshStore = createPrismaChatStore(db, redis as unknown as Redis);
  await expect(freshStore.getChatConfig()).resolves.toEqual(newConfig);
});

describe.skipIf(!process.env.RUN_OPS_DB_TESTS)(
  "chat banned words with Redis",
  () => {
    const db = getDatabaseClient();
    const redis = new Redis(process.env.REDIS_URL!, {
      enableOfflineQueue: false,
      lazyConnect: true,
    });
    const key = OPS_CACHE_KEY.BANNED_WORDS;

    afterAll(async () => {
      redis.disconnect();
      await db.$disconnect();
    });

    it("caches DB words for 60 seconds and reads fresh words after deletion or Redis outage", async () => {
      await redis.connect();
      await redis.del(key);
      const store = createPrismaChatStore(db, redis);
      const word = `test-${randomUUID()}`;
      try {
        await expect(store.getBannedWords()).resolves.not.toContain(word);
        expect(await redis.ttl(key)).toBeGreaterThanOrEqual(59);
        expect(await redis.ttl(key)).toBeLessThanOrEqual(60);
        await db.chatBannedWord.create({ data: { word } });
        await expect(store.getBannedWords()).resolves.not.toContain(word);
        await redis.del(key);
        await expect(store.getBannedWords()).resolves.toContain(word);
        await redis.del(key);
        redis.disconnect();
        await expect(store.getBannedWords()).resolves.toContain(word);
      } finally {
        await db.chatBannedWord.deleteMany({ where: { word } });
      }
    });
  },
);
