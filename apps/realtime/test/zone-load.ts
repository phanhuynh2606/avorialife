// pnpm --filter @avoria/realtime exec tsx test/zone-load.ts
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import jwt from "jsonwebtoken";
import { io } from "socket.io-client";
import {
  REALTIME_PROTOCOL_VERSION,
  RealtimeEvents as E,
  type ZoneSnapshotEvent,
} from "@avoria/contracts";
import { DEFAULT_GAMEPLAY_CONFIG } from "@avoria/game-config";
import { createMemoryChatRateLimiter } from "../src/chat-rate-limiter";
import { createRealtimeServer } from "../src/server";

async function serve() {
  const server = createServer();
  const jwtSecret = randomUUID();
  createRealtimeServer(server, {
    jwtSecret,
    origins: ["*"],
    presence: { set: async () => {}, del: async () => {} },
    checkpoints: { load: async () => null, save: async () => {} },
    chat: {
      getModerationState: async () => ({
        accountStatus: "ACTIVE",
        chatMutedUntil: null,
      }),
      getBannedWords: async () => [],
      getChatConfig: async () => DEFAULT_GAMEPLAY_CONFIG.chat,
      saveLog: async () => {
        throw Error("Unexpected chat");
      },
    },
    rateLimiter: createMemoryChatRateLimiter(),
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address !== "string");
  process.on("message", () => process.send!(process.cpuUsage()));
  process.send!({ port: address.port, jwtSecret });
}

async function measure(n: number) {
  const server = fork(__filename, ["server"]);
  const bots = [];
  try {
    const [{ port, jwtSecret }] = await once(server, "message");
    for (let i = 0; i < n; i++) {
      const playerId = randomUUID();
      const token = jwt.sign(
        { sub: randomUUID(), playerId, username: "Bot" + i, sid: "TEST" },
        jwtSecret,
      );
      const socket = io("http://127.0.0.1:" + port, {
        auth: { token },
        transports: ["websocket"],
        reconnection: false,
      });
      const snap = await new Promise<ZoneSnapshotEvent>((resolve, reject) => {
        socket.once("connect_error", reject);
        socket.on("command:error", (e) => {
          throw Error(JSON.stringify(e));
        });
        socket.once(E.ZONE_SNAPSHOT, resolve);
        socket.emit(E.ZONE_JOIN, {
          protocolVersion: REALTIME_PROTOCOL_VERSION,
        });
      });
      assert.equal(snap.players.length, i);
      const bot = { socket, ...snap.self, bytes: 0, moves: 0 };
      bots.push(bot);
      socket.io.engine.on("packet", ({ type, data }) => {
        if (type === "message") bot.bytes += 1 + Buffer.byteLength(data);
      });
      socket.on(E.PLAYER_MOVED, () => bot.moves++);
    }
    const cpu = async (): Promise<NodeJS.CpuUsage> => {
      server.send("cpu");
      return (await once(server, "message"))[0];
    };
    await sleep(500);
    for (const bot of bots) bot.bytes = bot.moves = 0;
    const start = await cpu();
    const at = performance.now();
    for (let sequence = 1; sequence <= 40; sequence++) {
      for (const { socket, x, y } of bots)
        socket.emit(E.PLAYER_MOVE, {
          sequence,
          clientTimestamp: Date.now(),
          targetX: x + 0.2 * Math.sin(sequence),
          targetY: y,
        });
      await sleep(150);
    }
    const end = await cpu();
    const seconds = (performance.now() - at) / 1000;
    const rates = bots.map((b) => Math.round(b.bytes / seconds));
    const moves = Math.min(...bots.map((b) => b.moves));
    console.log({
      n,
      moves,
      min: Math.min(...rates),
      max: Math.max(...rates),
      avgBps: Math.round(rates.reduce((a, b) => a + b) / n),
      cpuPercent: (
        (end.user + end.system - start.user - start.system) /
        seconds /
        10000
      ).toFixed(1),
    });
    assert.equal(moves, 40 * (n - 1));
  } finally {
    for (const bot of bots) bot.socket.close();
    server.kill();
  }
}
setTimeout(() => {
  throw Error("Zone load timeout");
}, 90000).unref();
if (process.argv[2] === "server") void serve();
else
  void (async () => {
    for (const n of [10, 30, 60]) await measure(n);
  })();
