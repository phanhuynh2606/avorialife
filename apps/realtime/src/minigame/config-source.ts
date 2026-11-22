import type Redis from "ioredis";
import type { PrismaClient } from "@avoria/database";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  parseConfigPayload,
  type MinigameConfig,
} from "@avoria/game-config";

export interface MinigameConfigSource {
  get(): Promise<MinigameConfig>;
}

const PUBLISHED_KEY = "config:published:minigame";
const CACHE_MS = 10_000;

export function createMinigameConfigSource(
  db: Pick<PrismaClient, "configVersion">,
  redis: Pick<Redis, "get">,
): MinigameConfigSource {
  let cached: { config: MinigameConfig; expiresAt: number } | undefined;
  let pending: Promise<MinigameConfig> | undefined;

  async function load() {
    try {
      const raw = await redis.get(PUBLISHED_KEY);
      if (raw !== null) {
        const payload: { data?: unknown } = JSON.parse(raw);
        return parseConfigPayload("minigame", payload.data);
      }
    } catch {
      // Redis lỗi hoặc dữ liệu không hợp lệ thì đọc trực tiếp bản publish từ DB.
    }
    const row = await db.configVersion.findFirst({
      where: { domain: "minigame", status: "PUBLISHED" },
      orderBy: { version: "desc" },
      select: { payload: true },
    });
    return row
      ? parseConfigPayload("minigame", row.payload)
      : DEFAULT_GAMEPLAY_CONFIG.minigame;
  }

  return {
    async get() {
      if (cached && cached.expiresAt > Date.now()) return cached.config;
      pending ??= load()
        .then((config) => {
          cached = { config, expiresAt: Date.now() + CACHE_MS };
          return config;
        })
        .finally(() => {
          pending = undefined;
        });
      return pending;
    },
  };
}
