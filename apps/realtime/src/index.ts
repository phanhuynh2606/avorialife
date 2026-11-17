import http from "node:http";
import Redis from "ioredis";
import { getDatabaseClient } from "@avoria/database";
import { WORLD_CONFIG } from "@avoria/game-config";
import { createRealtimeServer } from "./server";

const PORT = Number(process.env["REALTIME_PORT"] || 4001);
const JWT_SECRET =
  process.env["JWT_ACCESS_SECRET"] ||
  process.env["JWT_SECRET"] ||
  "dev-insecure-jwt-secret-replace-in-production";
if (process.env["NODE_ENV"] === "production" && JWT_SECRET.startsWith("dev-insecure")) {
  throw new Error("Thiếu JWT_ACCESS_SECRET/JWT_SECRET khi chạy production");
}

// Cùng cách API nối Redis: ưu tiên REDIS_URL, không có thì ghép từ REDIS_HOST/PORT
const redis = process.env["REDIS_URL"]
  ? new Redis(process.env["REDIS_URL"], { maxRetriesPerRequest: 3 })
  : new Redis({
      host: process.env["REDIS_HOST"] || "localhost",
      port: Number(process.env["REDIS_PORT"]) || 6379,
      username: process.env["REDIS_USERNAME"] || undefined,
      password: process.env["REDIS_PASSWORD"] || undefined,
      maxRetriesPerRequest: 3,
    });

const server = http.createServer((req, res) => {
  if (req.url === "/health" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "ok", service: "avoria-realtime", redis: redis.status }));
    return;
  }
  res.writeHead(404);
  res.end();
});

const db = getDatabaseClient();

createRealtimeServer(server, {
  jwtSecret: JWT_SECRET,
  origins: (process.env["WEB_ORIGINS"] || "http://localhost:3000").split(","),
  presence: redis,
  checkpoints: {
    load: (playerId) =>
      db.characterLocationCheckpoint.findUnique({
        where: { playerId },
        select: { zoneId: true, x: true, y: true },
      }),
    // 1 dòng/người, ghi đè: chỉ cần chỗ đứng cuối, không cần lịch sử
    save: (playerId, zoneId, x, y) =>
      db.characterLocationCheckpoint.upsert({
        where: { playerId },
        create: { playerId, zoneId, x, y },
        update: { zoneId, x, y, savedAt: new Date() },
      }),
  },
  canRideBicycle: async (playerId) => {
    const p = await db.player.findUnique({
      where: { id: playerId },
      select: { bicycleAt: true, level: true },
    });
    return !!p?.bicycleAt && p.level >= WORLD_CONFIG.bicycleMinLevel;
  },
});

server.listen(PORT, () => {
  console.log(`[Avoria Realtime] Gateway listening on port ${PORT}`);
});
