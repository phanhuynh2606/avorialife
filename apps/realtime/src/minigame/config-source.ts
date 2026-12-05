import type Redis from "ioredis";
import type { PrismaClient } from "@avoria/database";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  parseStoredConfigPayload,
  type ConfigDomain,
  type GameplayConfig,
  type MinigameConfig,
} from "@avoria/game-config";

export interface ConfigSource<T> {
  get(): Promise<T>;
}
export type MinigameConfigSource = ConfigSource<MinigameConfig>;

const CACHE_MS = 10_000;

export const createMinigameConfigSource = (
  db: Pick<PrismaClient, "configVersion">,
  redis: Pick<Redis, "get">,
): MinigameConfigSource => createConfigSource("minigame", db, redis);

/** Bản Published của 1 domain (Redis do API ghi khi publish, lỗi thì đọc DB), cache 10 giây trong process. */
export function createConfigSource<D extends ConfigDomain>(
  domain: D,
  db: Pick<PrismaClient, "configVersion">,
  redis: Pick<Redis, "get">,
): ConfigSource<GameplayConfig[D]> {
  const PUBLISHED_KEY = `config:published:${domain}`;
  let cached: { config: GameplayConfig[D]; expiresAt: number } | undefined;
  let pending: Promise<GameplayConfig[D]> | undefined;

  async function load() {
    try {
      const raw = await redis.get(PUBLISHED_KEY);
      if (raw !== null) {
        const payload: { data?: unknown } = JSON.parse(raw);
        return parseStoredConfigPayload(domain, payload.data);
      }
    } catch {
      // Redis lỗi hoặc dữ liệu không hợp lệ thì đọc trực tiếp bản publish từ DB.
    }
    const row = await db.configVersion.findFirst({
      where: { domain, status: "PUBLISHED" },
      orderBy: { version: "desc" },
      select: { payload: true },
    });
    return row
      ? parseStoredConfigPayload(domain, row.payload)
      : DEFAULT_GAMEPLAY_CONFIG[domain];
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
