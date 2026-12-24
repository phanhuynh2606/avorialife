import { createShipperRuntime } from "./shipper/runtime";
import { createLicenseRuntime } from "./shipper/license-runtime";
import "./sentry";
import http from "node:http";
import { checkpointZone, currentMapCheckpoint } from "./checkpoint-map";
import Redis from "ioredis";
import { getDatabaseClient, insertAnalyticsEvent, readPetsConfig, recordEventQuest, recordHanoiDiscovery, recoverInterruptedNpcRides } from "@avoria/database";
import { petLooks } from "@avoria/domain";
import {
  titleDefinitions,
  readVehiclePaint,
  readVehicleUpgrades,
  formatPlate,
  legacyOutfit,
  resolveOutfit,
  CharacterColorsSchema,
  EVENT_QUEST_METRIC,
  MARRIAGE_CONFIG,
  isPetSpecies,
  parseConfigPayload,
} from "@avoria/game-config";
import {
  ANALYTICS_EVENT,
  MINIGAME_PLAYED_TIMED_QUEUE,
  MARRIAGE_ZONE_CHANNEL,
  MarriageZoneSignalSchema,
  OutfitSchema,
  OUTFIT_CHANGED_CHANNEL,
  PET_CHANGED_CHANNEL,
  PET_REACTION_EVENT,
  PetReactionSchema,
} from "@avoria/contracts";
import { createRedisChatRateLimiter } from "./chat-rate-limiter";
import { createPrismaChatStore } from "./chat-store";
import { createConfigSource, createMinigameConfigSource } from "./minigame/config-source";
import { createBotPool } from "./minigame/bot-worker";
import { createPrismaMinigameWallet } from "./minigame/wallet-store";
import { createRealtimeServer } from "./server";
import { createPrismaJobStore } from "./jobs/store";
import { startPresenceSampling } from "./presence-sampling";

const PORT = Number(process.env["REALTIME_PORT"] || 4001);
const JWT_SECRET =
  process.env["JWT_ACCESS_SECRET"] ||
  process.env["JWT_SECRET"] ||
  "dev-insecure-jwt-secret-replace-in-production";
if (
  process.env["NODE_ENV"] === "production" &&
  JWT_SECRET.startsWith("dev-insecure")
) {
  throw new Error("Thiếu JWT_ACCESS_SECRET/JWT_SECRET khi chạy production");
}

function createRedisClient() {
  return process.env["REDIS_URL"]
    ? new Redis(process.env["REDIS_URL"], { maxRetriesPerRequest: 3 })
    : new Redis({
        host: process.env["REDIS_HOST"] || "localhost",
        port: Number(process.env["REDIS_PORT"]) || 6379,
        username: process.env["REDIS_USERNAME"] || undefined,
        password: process.env["REDIS_PASSWORD"] || undefined,
        maxRetriesPerRequest: 3,
      });
}

const redis = createRedisClient();
const subscriber = redis.duplicate();
const stopPresenceSampling = startPresenceSampling(redis);

const server = http.createServer((req, res) => {
  if (req.url === "/health" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        status: "ok",
        service: "avoria-realtime",
        redis: redis.status,
      }),
    );
    return;
  }
  res.writeHead(404);
  res.end();
});

const db = getDatabaseClient();
const chatStore = createPrismaChatStore(db, redis);
const rateLimiter = createRedisChatRateLimiter(redis);
const minigameConfig = createMinigameConfigSource(db, redis);
const wardrobeConfig = createConfigSource("wardrobe", db, redis);
const characters = createConfigSource("characters", db, redis);
const vehicleConfig = createConfigSource("vehicles", db, redis);
const retention = createConfigSource("retention", db, redis);
const shipperConfig = createConfigSource("shipper", db, redis);
const realtimeStartedAt = new Date();
void recoverInterruptedNpcRides(db, realtimeStartedAt).catch((error) => console.error("[Realtime] Lỗi khôi phục cước Crab:", error));
const rideRecovery = setInterval(() => {
  void recoverInterruptedNpcRides(db, realtimeStartedAt).catch((error) => console.error("[Realtime] Lỗi khôi phục cước Crab:", error));
}, 60_000);
rideRecovery.unref();
server.once("close", () => clearInterval(rideRecovery));

const minigameWallet = createPrismaMinigameWallet(db);
// Ván Xu còn PLAYING là ván của process cũ đã mất bàn trong bộ nhớ: hoàn cược trước khi nhận kết nối
void minigameWallet
  .recoverOpenMatches()
  .then((n) => n && console.log(`[Avoria Realtime] Hoàn cược ${n} ván Xu dang dở`))
  .catch((e) => console.error("[Avoria Realtime] Hoàn cược thất bại", e));

const rt = createRealtimeServer(server, {
  sessionOf: (accountId) => redis.get(`auth:sid:${accountId}`),
  onZoneJoin: (playerId) => insertAnalyticsEvent(db, {
    playerId,
    eventName: ANALYTICS_EVENT.ZONE_JOIN,
    payload: {},
    occurredAt: new Date(),
  }),
  jwtSecret: JWT_SECRET,
  origins: (process.env["WEB_ORIGINS"] || "http://localhost:3000").split(","),
  presence: redis,
  vehicleConfig,
  socialConfig: createConfigSource("social", db, redis),
  vehicleUpgradeConfig: createConfigSource("vehicleUpgrades", db, redis),
  shipper: createShipperRuntime(db, redis, shipperConfig, vehicleConfig, createLicenseRuntime(db)),
  npcRide: { db, config: shipperConfig },
  recordDiscovery: (playerId, code) => recordHanoiDiscovery(db, playerId, code),
  recordEventVisit: (playerId, poiCode, now) =>
    db.$transaction((tx) => recordEventQuest(
      tx, playerId, { metric: EVENT_QUEST_METRIC.VISIT, detail: poiCode }, now,
    )),
  checkpoints: {
    load: async (playerId) =>
      currentMapCheckpoint(
        await db.characterLocationCheckpoint.findUnique({
          where: { playerId },
          select: { zoneId: true, x: true, y: true },
        }),
      ),
    // 1 dòng/người, ghi đè: chỉ cần chỗ đứng cuối, không cần lịch sử
    save: (playerId, zoneId, x, y, inCity = true) =>
      db.characterLocationCheckpoint.upsert({
        where: { playerId },
        create: { playerId, zoneId: checkpointZone(zoneId), x, y, inCity },
        update: {
          zoneId: checkpointZone(zoneId),
          x,
          y,
          inCity,
          savedAt: new Date(),
        },
      }),
  },
  chat: chatStore,
  minigameConfig,
  areFriends: async (a, b) => !!(await db.friendship.findFirst({
    where: { state: "ACCEPTED", OR: [{ playerAId: a, playerBId: b }, { playerAId: b, playerBId: a }] },
    select: { playerAId: true },
  })),
  minigameInviteBlocked: async (a, b) => !!(await db.playerBlock.findFirst({
    where: { OR: [{ blockerId: a, blockedId: b }, { blockerId: b, blockedId: a }] },
    select: { blockerId: true },
  })),
  minigameWallet,
  // 2 luồng phụ: bot Khó tính tới 2 giây/nước mà không làm khựng socket của người khác
  minigameBot: createBotPool(Number(process.env["MINIGAME_BOT_THREADS"]) || 2),
  minigamePlayed: (ids) => {
    if (!ids.length) return;
    const playedAt = new Date().toISOString();
    const entries = ids.map((playerId) => JSON.stringify({ playerId, playedAt }));
    redis.lpush(MINIGAME_PLAYED_TIMED_QUEUE, ...entries).catch((e) => console.error("[Avoria Realtime] Không ghi được ván đã chơi", e));
  },
  freeMatchFinished: ({ startedAt, forfeited, ...match }, endedAt) => {
    // Ván miễn phí dừng sớm dùng cùng trạng thái kết thúc gián đoạn với ván Xu được hoàn cược.
    void db.minigameMatch.create({
      data: {
        ...match, economy: "free_chips", stake: 0, status: forfeited ? "REFUNDED" : "SETTLED",
        startedAt: new Date(startedAt), endedAt,
      },
      select: { id: true },
    }).catch((error: unknown) => console.error("[Realtime] Không lưu được kết quả ván miễn phí", error));
  },
  rateLimiter,
  jobs: createPrismaJobStore(db, minigameConfig, createConfigSource("quest", db, redis), createConfigSource("jobs", db, redis)),
  loadMarriage: async (playerId) => {
    const player = await db.player.findUnique({ where: { id: playerId }, select: { spouseId: true } });
    if (!player?.spouseId) return null;
    const spouseId = player.spouseId;
    const [marriage, spouse, config] = await Promise.all([
      db.marriage.findFirst({
        where: { divorcedAt: null, OR: [
          { playerAId: playerId, playerBId: spouseId },
          { playerAId: spouseId, playerBId: playerId },
        ] }, select: { ringCode: true },
      }),
      db.player.findUnique({ where: { id: spouseId }, select: { displayName: true, spouseId: true } }),
      db.configVersion.findFirst({ where: { domain: "marriage", status: "PUBLISHED" }, select: { payload: true } }),
    ]);
    if (!marriage || spouse?.spouseId !== playerId) return null;
    const settings = config ? parseConfigPayload("marriage", config.payload) : MARRIAGE_CONFIG;
    const ring = Object.entries(settings.rings).find(([code]) => code === marriage.ringCode)?.[1];
    if (!ring) return null;
    return { spouseId, spouseDisplayName: spouse.displayName, ringCode: marriage.ringCode,
      ringTitle: ring.title, heartRangeM: settings.heartRangeM };
  },
  guilds: {
    load: async (playerIds) => {
      const [rows, config] = await Promise.all([
        db.player.findMany({
          where: { id: { in: playerIds } },
          select: { id: true, activeTitle: true, guildMember: {
            select: { guild: { select: { tag: true, badge: true } } },
          } },
        }),
        retention.get(),
      ]);
      const titles = new Map(titleDefinitions(config.titles).map(t => [t.code, t.name]));
      return new Map(rows.map(({ id, activeTitle, guildMember }) => [id, {
        tag: guildMember?.guild.tag ?? null, badge: guildMember?.guild.badge ?? null,
        activeTitleName: activeTitle ? titles.get(activeTitle) ?? activeTitle.replace(/_/g, " ") : null,
      }]));
    },
  },
  looks: {
    load: async (playerId) => {
      const c = await db.character.findUnique({
        where: { playerId },
        select: { preset: true, colors: true, outfit: true },
      });
      if (!c) return null;
      const [chars, cfg] = await Promise.all([characters.get(), wardrobeConfig.get()]);
      const def = chars.presets[c.preset] ?? chars.presets[chars.defaultPreset]!;
      const parsed = CharacterColorsSchema.safeParse(
        (c.colors as Record<string, unknown> | null)?.[c.preset],
      );
      const colors = parsed.success && def.recolor ? parsed.data : def.defaultColors;
      const saved = OutfitSchema.safeParse(c.outfit);
      const outfit = saved.success ? resolveOutfit(saved.data, cfg) : legacyOutfit(c.preset, colors, cfg);
      return { preset: c.preset, colors, outfit };
    },
  },
  pets: {
    load: async (playerId) => {
      const player = await db.player.findUnique({
        where: { id: playerId },
        select: { walkingPet: { select: { id: true, ownerId: true, species: true, name: true, fedUntil: true, affection: true, accessory: true } } },
      });
      const pet = player?.walkingPet;
      if (!pet || pet.ownerId !== playerId || !isPetSpecies(pet.species)) return null;
      const config = await readPetsConfig(db);
      // Chưa đủ bậc thân thì vẫn đi theo nhưng không cộng tốc độ
      const { affection, ...rest } = pet;
      const { bond, scale, bestie } = petLooks(affection, config.species[pet.species].growthScale, config);
      return {
        ...rest,
        scale,
        bestie,
        walkSpeedBonus: bond >= config.buffMinBond ? config.species[pet.species].walkSpeedBonus : 0,
      };
    },
  },
  vehicles: {
    load: async (playerId) => {
      const p = await db.player.findUnique({
        where: { id: playerId },
        select: { activeVehicle: true, vehicles: true },
      });
      const v = p?.vehicles.find((x) => x.kind === p.activeVehicle);
      return v
        ? { kind: v.kind, customization: readVehiclePaint(v.customization), upgrades: readVehicleUpgrades(v.upgrades), fuelM: v.fuelM, chargeUntil: v.chargeUntil, plate: formatPlate(v.platePrefix, v.plateNumber) }
        : null;
    },
    burn: (playerId, kind, meters) =>
      db.$executeRaw`UPDATE "player_vehicles" SET "fuel_m" = GREATEST(0, "fuel_m" - ${meters}) WHERE "player_id" = ${playerId} AND "kind" = ${kind}`,
  },
});

// Lắng nghe sự kiện BAN để đá socket đang nối và đồng bộ thay đổi phương tiện.
subscriber
  .subscribe(
    "moderation:events",
    "vehicle:changed",
    MARRIAGE_ZONE_CHANNEL,
    OUTFIT_CHANGED_CHANNEL,
    PET_CHANGED_CHANNEL,
    PET_REACTION_EVENT,
  )
  .catch((err) => {
    console.error("[Avoria Realtime] Redis subscribe failed:", err);
  });
subscriber.on("message", (channel, message) => {
  if (channel === MARRIAGE_ZONE_CHANNEL) {
    try {
      const signal = MarriageZoneSignalSchema.safeParse(JSON.parse(message));
      if (!signal.success) return;
      for (const id of signal.data.playerIds)
        void rt.reloadMarriage(id).catch((error: unknown) => console.error("[Realtime] Marriage sync failed", error));
      if (signal.data.celebration) rt.celebrateMarriage(signal.data.celebration);
    } catch {
      /* ignore malformed pubsub message */
    }
    return;
  }
  if (channel === OUTFIT_CHANGED_CHANNEL) {
    void rt.reloadOutfit(message).catch(() => undefined);
    return;
  }
  if (channel === PET_CHANGED_CHANNEL) {
    void rt.reloadWalkingPet(message).catch(() => undefined);
    return;
  }
  if (channel === PET_REACTION_EVENT) {
    try {
      const parsed = PetReactionSchema.safeParse(JSON.parse(message));
      if (parsed.success) rt.showPetReaction(parsed.data);
    } catch {
      // Bỏ qua tín hiệu Redis sai định dạng.
    }
    return;
  }
  if (channel === "vehicle:changed") {
    void rt.reloadVehicle(message).catch(() => undefined);
    return;
  }
  if (channel === "moderation:events") {
    try {
      const ev = JSON.parse(message) as { type?: string; playerId?: string };
      if (ev.type === "BAN" && ev.playerId) {
        rt.kickPlayer(ev.playerId);
      }
    } catch {
      /* ignore malformed pubsub message */
    }
  }
});

server.once("close", () => {
  stopPresenceSampling();
  subscriber.disconnect();
  redis.disconnect();
});

server.listen(PORT, () => {
  console.log(`[Avoria Realtime] Gateway listening on port ${PORT}`);
});

let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  // Bound shutdown if the database or a socket is stuck; hard kills cannot guarantee persistence.
  const deadline = setTimeout(() => {
    console.error(
      "[Avoria Realtime] Timed out while saving checkpoints at shutdown",
    );
    process.exit(1);
  }, 8_000);
  deadline.unref();
  try {
    await rt.flushCheckpoints();
    await new Promise<void>((resolve) => rt.io.close(() => resolve()));
    await rt.drainCheckpoints();
    await db.$disconnect();
    clearTimeout(deadline);
    process.exit(0);
  } catch (error) {
    console.error("[Avoria Realtime] Shutdown checkpoint failed", error);
    clearTimeout(deadline);
    process.exit(1);
  }
}
process.once("SIGTERM", () => {
  void shutdown();
});
process.once("SIGINT", () => {
  void shutdown();
});
