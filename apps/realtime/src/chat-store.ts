import type Redis from "ioredis";
import type { PrismaClient } from "@avoria/database";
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
  invalidateBannedWords?(): void;
}

const BANNED_WORDS_KEY = "chat:banned_words";
const CONFIG_PUBLISHED_CHAT_KEY = "config:published:chat";
const MEM_CACHE_MS = 15_000;
const REDIS_BANNED_TTL_SECONDS = 60;
const REDIS_CONFIG_TTL_SECONDS = 300;

export function createPrismaChatStore(
  db: PrismaClient,
  redis: Redis,
): ChatStore {
  let wordsCache: { words: string[]; expiresAt: number } | null = null;
  let configCache: { data: ChatConfig; expiresAt: number } | null = null;

  return {
    invalidateBannedWords() {
      wordsCache = null;
    },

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

    // DB trả [] là hợp lệ (Admin đã xóa hết từ cấm) -> KHÔNG fallback về DEFAULT_BANNED_WORDS (R6)
    async getBannedWords() {
      const now = Date.now();
      if (wordsCache && wordsCache.expiresAt > now) {
        return wordsCache.words;
      }
      try {
        const cached = await redis.get(BANNED_WORDS_KEY);
        if (cached !== null) {
          const parsed = JSON.parse(cached) as string[];
          wordsCache = { words: parsed, expiresAt: now + MEM_CACHE_MS };
          return parsed;
        }
      } catch {
        // Redis cache miss/lỗi: đọc trực tiếp DB bên dưới
      }

      const rows = await db.chatBannedWord.findMany({
        select: { word: true },
      });
      const words = rows.map((r) => r.word);
      wordsCache = { words, expiresAt: now + MEM_CACHE_MS };
      redis
        .set(
          BANNED_WORDS_KEY,
          JSON.stringify(words),
          "EX",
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
