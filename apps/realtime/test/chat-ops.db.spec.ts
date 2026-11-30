import { randomUUID } from "node:crypto";
import Redis from "ioredis";
import { afterAll, describe, expect, it } from "vitest";
import { OPS_CACHE_KEY } from "@avoria/contracts";
import { getDatabaseClient } from "@avoria/database";
import { createPrismaChatStore } from "../src/chat-store";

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
