import { randomUUID } from "node:crypto";
import type Redis from "ioredis";
import type { PrismaClient } from "@avoria/database";
import { OPS_CACHE_KEY, OPS_CACHE_TTL_SECONDS } from "@avoria/contracts";
import { REDIS_REPLACE_CACHE_VALUE } from "@avoria/shared";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  parseConfigPayload,
  type ChatConfig,
} from "@avoria/game-config";

export interface ChatModerationState {
  accountStatus: "ACTIVE" | "BANNED" | "SUSPENDED";
  chatMutedUntil: Date | null;
  unlockedEmotes?: string[];
}

export interface ChatStore {
  getModerationState(playerId: string): Promise<ChatModerationState | null>;
  getBannedWords(): Promise<string[]>;
  getChatConfig(): Promise<ChatConfig>;
  saveLog(input: {
    zoneId: string;
    channel: string;
    playerId: string;
    username: string;
    message: string;
  }): Promise<{ id: string; createdAt: Date }>;
}

const BANNED_WORDS_KEY = OPS_CACHE_KEY.BANNED_WORDS;
const CONFIG_PUBLISHED_CHAT_KEY = "config:published:chat";
const MEM_CACHE_MS = 15_000;
const REDIS_BANNED_TTL_SECONDS = OPS_CACHE_TTL_SECONDS;
const REDIS_CONFIG_TTL_SECONDS = 300;

export function createPrismaChatStore(
  db: PrismaClient,
  redis: Redis,
): ChatStore {
  let configCache: { data: ChatConfig; expiresAt: number } | null = null;

  return {
    // Nguồn chuẩn là DB: không dùng cache mute để tránh lệch sau MUTE/UNMUTE/BAN (R2)
    async getModerationState(playerId) {
      const row = await db.player.findUnique({
        where: { id: playerId },
        select: {
          chatMutedUntil: true,
          unlockedEmotes: true,
          account: { select: { status: true } },
        },
      });
      if (!row) return null;
      return {
        accountStatus: row.account.status,
        chatMutedUntil: row.chatMutedUntil,
        unlockedEmotes: row.unlockedEmotes,
      };
    },

    // Cache chỉ lưu danh sách Admin. Gateway gộp thêm danh sách mặc định.
    async getBannedWords() {
      let pending: string | undefined;
      try {
        const cached = await redis.get(BANNED_WORDS_KEY);
        if (cached?.startsWith("[")) {
          pending = cached;
          const parsed: unknown = JSON.parse(cached);
          if (
            Array.isArray(parsed) &&
            parsed.every((word): word is string => typeof word === "string")
          ) {
            return parsed;
          }
        } else if (cached === null) {
          const token = randomUUID();
          if (
            await redis.set(
              BANNED_WORDS_KEY,
              token,
              "EX",
              REDIS_BANNED_TTL_SECONDS,
              "NX",
            )
          )
            pending = token;
        }
      } catch {
        // Redis cache miss/lỗi: đọc trực tiếp DB bên dưới
      }

      const rows = await db.chatBannedWord.findMany({
        select: { word: true },
      });
      const words = rows.map((r) => r.word);
      if (pending)
        await redis
          .eval(
            REDIS_REPLACE_CACHE_VALUE,
            1,
            BANNED_WORDS_KEY,
            pending,
            JSON.stringify(words),
            REDIS_BANNED_TTL_SECONDS,
          )
          .catch(() => undefined);
      return words;
    },

    async getChatConfig() {
      const now = Date.now();
      if (configCache && configCache.expiresAt > now) {
        return configCache.data;
      }
      try {
        const cached = await redis.get(CONFIG_PUBLISHED_CHAT_KEY);
        if (cached !== null) {
          const parsed = JSON.parse(cached) as { data: unknown };
          const valid = parseConfigPayload("chat", parsed.data);
          configCache = { data: valid, expiresAt: now + MEM_CACHE_MS };
          return valid;
        }
      } catch {
        // Đọc DB bên dưới nếu cache lỗi/parse lỗi
      }

      const row = await db.configVersion.findFirst({
        where: { domain: "chat", status: "PUBLISHED" },
        orderBy: { version: "desc" },
        select: { version: true, payload: true },
      });
      const data = row
        ? parseConfigPayload("chat", row.payload)
        : DEFAULT_GAMEPLAY_CONFIG.chat;
      configCache = { data, expiresAt: now + MEM_CACHE_MS };
      if (row) {
        redis
          .set(
            CONFIG_PUBLISHED_CHAT_KEY,
            JSON.stringify({ version: row.version, data }),
            "EX",
            REDIS_CONFIG_TTL_SECONDS,
          )
          .catch(() => undefined);
      }
      return data;
    },

    async saveLog(input) {
      const created = await db.chatLog.create({
        data: {
          zoneId: input.zoneId,
          channel: input.channel,
          playerId: input.playerId,
          username: input.username,
          message: input.message,
        },
        select: { id: true, createdAt: true },
      });
      return created;
    },
  };
}
