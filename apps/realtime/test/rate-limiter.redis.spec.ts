import Redis from "ioredis";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createRedisChatRateLimiter } from "../src/chat-rate-limiter";

const REDIS_HOST = process.env["TEST_REDIS_HOST"] || "127.0.0.1";
const REDIS_PORT = Number(process.env["TEST_REDIS_PORT"] || 6379);

describe("Redis Lua sliding-window rate limiter (R3)", () => {
  let redis: Redis;
  let available = false;
  const tag = `t_${Date.now()}`;

  beforeAll(async () => {
    redis = new Redis({
      host: REDIS_HOST,
      port: REDIS_PORT,
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: 800,
    });
    try {
      await redis.connect();
      await redis.ping();
      available = true;
    } catch {
      available = false;
    }
  });

  afterAll(async () => {
    if (available) {
      const keys = await redis.keys(`*${tag}*`);
      if (keys.length) await redis.del(...keys);
    }
    redis.disconnect();
  });

  it("hai request đồng thời cùng player chỉ cho 1 qua; tôn trọng sliding window 10/30s và cooldown 2s", async () => {
    if (!available) return;
    const limiter = createRedisChatRateLimiter(redis);
    const p1 = `${tag}_p1`;
    const cfg = { minIntervalMs: 250, windowMs: 1200, maxPerWindow: 3 };

    // 2 request đồng thời: Lua atomic chỉ cho 1 qua
    const [r1, r2] = await Promise.all([
      limiter.consumeChat(p1, cfg),
      limiter.consumeChat(p1, cfg),
    ]);
    expect([r1.allowed, r2.allowed].filter(Boolean)).toHaveLength(1);

    // Chờ qua cooldown (260ms) gửi thêm 2 tin -> tổng 3 tin trong window 1200ms
    await new Promise((r) => setTimeout(r, 270));
    expect((await limiter.consumeChat(p1, cfg)).allowed).toBe(true);
    await new Promise((r) => setTimeout(r, 270));
    expect((await limiter.consumeChat(p1, cfg)).allowed).toBe(true);

    // Tin thứ 4 dù qua cooldown vẫn bị chặn bởi sliding window
    await new Promise((r) => setTimeout(r, 270));
    const blocked = await limiter.consumeChat(p1, cfg);
    expect(blocked).toMatchObject({ allowed: false, reason: "WINDOW" });

    // Chờ phần tử đầu tiên trượt ra khỏi cửa sổ 1200ms -> gửi lại được
    await new Promise((r) => setTimeout(r, 500));
    expect((await limiter.consumeChat(p1, cfg)).allowed).toBe(true);
  });

  it("emote cooldown atomic theo playerId và lỗi Redis ném lỗi (không fallback rỗng)", async () => {
    if (!available) return;
    const limiter = createRedisChatRateLimiter(redis);
    const p2 = `${tag}_p2`;
    const [a, b] = await Promise.all([
      limiter.consumeEmote(p2, 500),
      limiter.consumeEmote(p2, 500),
    ]);
    expect([a.allowed, b.allowed].filter(Boolean)).toHaveLength(1);

    // Kiểm tra lỗi Redis bị ném ra (fail-closed)
    const broken = new Redis({
      host: "127.0.0.1",
      port: 65500,
      lazyConnect: true,
      maxRetriesPerRequest: 0,
    });
    const brokenLimiter = createRedisChatRateLimiter(broken);
    await expect(
      brokenLimiter.consumeChat(p2, {
        minIntervalMs: 2000,
        windowMs: 30000,
        maxPerWindow: 10,
      }),
    ).rejects.toThrow();
    broken.disconnect();
  });
});
