import type Redis from "ioredis";
import type { AdminPresenceSample } from "@avoria/contracts";
import {
  API_PRESENCE_PREFIX,
  CITY_PRESENCE_PREFIX,
  PRESENCE_SAMPLE_MS,
  PRESENCE_SAMPLE_PREFIX,
  PRESENCE_SAMPLE_TTL_SECONDS,
  summarizePresence,
} from "@avoria/game-config";

export async function samplePresence(
  redis: Pick<Redis, "get" | "scan" | "mget" | "set">,
  now: number,
) {
  const at = Math.floor(now / PRESENCE_SAMPLE_MS) * PRESENCE_SAMPLE_MS;
  const sampleKey = PRESENCE_SAMPLE_PREFIX + at;
  if (await redis.get(sampleKey)) return;
  const entries = new Map<string, string>();
  for (const prefix of [CITY_PRESENCE_PREFIX, API_PRESENCE_PREFIX]) {
    let cursor = "0";
    do {
      const [next, keys] = await redis.scan(
        cursor,
        "MATCH",
        prefix + "*",
        "COUNT",
        500,
      );
      cursor = next;
      if (!keys.length) continue;
      const values = await redis.mget(keys);
      keys.forEach((key, i) => {
        const value = values[i];
        if (value != null) entries.set(key, value);
      });
    } while (cursor !== "0");
  }
  const { total, places } = summarizePresence(entries);
  const sample: AdminPresenceSample = {
    at,
    total,
    places: places.filter((place) => place.online > 0),
  };
  await redis.set(
    sampleKey,
    JSON.stringify(sample),
    "EX",
    PRESENCE_SAMPLE_TTL_SECONDS,
    "NX",
  );
}

export function startPresenceSampling(
  redis: Parameters<typeof samplePresence>[0],
) {
  let running = false;
  const tick = () => {
    if (running) return;
    running = true;
    void samplePresence(redis, Date.now())
      .catch((error: unknown) =>
        console.error("[Realtime] Không lấy được số người trực tuyến", error),
      )
      .finally(() => {
        running = false;
      });
  };
  tick();
  const timer = setInterval(tick, 30_000);
  return () => clearInterval(timer);
}
