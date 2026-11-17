import type Redis from "ioredis";
import type { ChatConfig } from "@avoria/game-config";

export type ChatRateLimitResult =
  | { allowed: true }
  | { allowed: false; reason: "COOLDOWN" | "WINDOW"; retryAfterMs: number };

export type EmoteRateLimitResult =
  { allowed: true } | { allowed: false; retryAfterMs: number };

export interface ChatRateLimiter {
  consumeChat(
    playerId: string,
    cfg: Pick<ChatConfig, "minIntervalMs" | "windowMs" | "maxPerWindow">,
  ): Promise<ChatRateLimitResult>;
  consumeEmote(
    playerId: string,
    cooldownMs: number,
  ): Promise<EmoteRateLimitResult>;
}

/**
 * Atomic Lua sliding-window trên Redis (R3):
 * - Dùng `redis.call('TIME')` làm đồng hồ server chung.
 * - Biên: < minIntervalMs (2000ms) hoặc >= maxPerWindow trong (now - windowMs, now] bị từ chối.
 * - Các gói bị từ chối KHÔNG ghi vào ZSET nên không đốt quota.
 */
const CHAT_SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local seqKey = KEYS[2]
local minInterval = tonumber(ARGV[1])
local windowMs = tonumber(ARGV[2])
local maxPerWindow = tonumber(ARGV[3])

local t = redis.call('TIME')
local nowMs = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)

redis.call('ZREMRANGEBYSCORE', key, '-inf', nowMs - windowMs)

local latest = redis.call('ZREVRANGE', key, 0, 0, 'WITHSCORES')
if #latest >= 2 then
  local lastMs = tonumber(latest[2])
  local elapsed = nowMs - lastMs
  if elapsed < minInterval then
    return { 0, 'COOLDOWN', minInterval - elapsed }
  end
end

local count = redis.call('ZCARD', key)
if count >= maxPerWindow then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local retry = windowMs
  if #oldest >= 2 then
    retry = math.max(1, windowMs - (nowMs - tonumber(oldest[2])))
  end
  return { 0, 'WINDOW', retry }
end

local seq = redis.call('INCR', seqKey)
redis.call('PEXPIRE', seqKey, windowMs)
local member = tostring(nowMs) .. ':' .. tostring(seq)
redis.call('ZADD', key, nowMs, member)
redis.call('PEXPIRE', key, windowMs)
return { 1, 'OK', 0 }
`;

export function createRedisChatRateLimiter(redis: Redis): ChatRateLimiter {
  return {
    async consumeChat(playerId, cfg) {
      const key = `chat:rl:${playerId}`;
      const seqKey = `chat:rl:seq:${playerId}`;
      const raw = (await redis.eval(
        CHAT_SLIDING_WINDOW_LUA,
        2,
        key,
        seqKey,
        String(cfg.minIntervalMs),
        String(cfg.windowMs),
        String(cfg.maxPerWindow),
      )) as [number, string, number];
      if (Number(raw[0]) === 1) return { allowed: true };
      return {
        allowed: false,
        reason: raw[1] === "COOLDOWN" ? "COOLDOWN" : "WINDOW",
        retryAfterMs: Math.max(1, Number(raw[2]) || 1),
      };
    },

    async consumeEmote(playerId, cooldownMs) {
      const ok = await redis.set(
        `emote:rl:${playerId}`,
        "1",
        "PX",
        cooldownMs,
        "NX",
      );
      if (ok === "OK") return { allowed: true };
      const ttl = await redis.pttl(`emote:rl:${playerId}`);
      return {
        allowed: false,
        retryAfterMs: Math.max(1, ttl > 0 ? ttl : cooldownMs),
      };
    },
  };
}

/** Chỉ dùng cho unit test không gắn Redis; production bắt buộc dùng createRedisChatRateLimiter. */
export function createMemoryChatRateLimiter(
  nowFn: () => number = () => Date.now(),
): ChatRateLimiter {
  const chats = new Map<string, number[]>();
  const emotes = new Map<string, number>();

  return {
    async consumeChat(playerId, cfg) {
      const now = nowFn();
      const kept = (chats.get(playerId) ?? []).filter(
        (ts) => ts > now - cfg.windowMs,
      );
      const last = kept.at(-1);
      if (last !== undefined && now - last < cfg.minIntervalMs) {
        chats.set(playerId, kept);
        return {
          allowed: false,
          reason: "COOLDOWN",
          retryAfterMs: cfg.minIntervalMs - (now - last),
        };
      }
      if (kept.length >= cfg.maxPerWindow) {
        chats.set(playerId, kept);
        return {
          allowed: false,
          reason: "WINDOW",
          retryAfterMs: Math.max(1, cfg.windowMs - (now - kept[0]!)),
        };
      }
      kept.push(now);
      chats.set(playerId, kept);
      return { allowed: true };
    },

    async consumeEmote(playerId, cooldownMs) {
      const now = nowFn();
      const until = emotes.get(playerId) ?? 0;
      if (now < until) {
        return { allowed: false, retryAfterMs: until - now };
      }
      emotes.set(playerId, now + cooldownMs);
      return { allowed: true };
    },
  };
}
