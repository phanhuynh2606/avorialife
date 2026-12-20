const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const { isPathWalkable, isWalkable, zoneAt } = require("@avoria/game-config");
const { checkpointZone } = require("../dist/checkpoint-map");

module.exports = async ({
  db,
  redis,
  gateway,
  secret,
  connect,
  E,
  sleep,
  soak,
}) => {
  const sites = [];
  for (let y = 30; y < 1000; y += 22)
    for (let x = 30; x < 1000; x += 22) {
      const p = { x, y },
        q = { x: x + 0.25, y };
      if (zoneAt(p) && isWalkable(p) && isWalkable(q) && isPathWalkable(p, q))
        sites.push(p);
    }
  assert(sites.length > 30);
  console.log("walkable sites", sites.length);
  const bots = Array.from({ length: 1000 }, (_, i) => ({
    id: randomUUID(),
    accountId: randomUUID(),
    username: "qa" + i,
    ...sites[(Math.floor(i / 2) * 97) % sites.length],
  }));
  await db.account.createMany({
    data: bots.map(({ accountId: id, username }) => ({
      id,
      email: username + "@example.test",
      passwordHash: "disabled",
    })),
  });
  await db.player.createMany({
    data: bots.map(({ id, accountId, username }) => ({
      id,
      accountId,
      username,
      displayName: username,
    })),
  });
  await db.characterLocationCheckpoint.createMany({
    data: bots.map(({ id: playerId, x, y }) => ({
      playerId,
      x,
      y,
      zoneId: checkpointZone(zoneAt({ x, y })),
    })),
  });
  const pipeline = redis.pipeline();
  for (const b of bots) pipeline.set("auth:sid:" + b.accountId, b.id);
  await pipeline.exec();
  async function metrics() {
    const ops = Number(
      (await redis.info("stats")).match(/total_commands_processed:(\d+)/)[1],
    );
    gateway.send("metrics");
    const [m] = await once(gateway, "message", {
      signal: AbortSignal.timeout(15000),
    });
    return { ...m, ops };
  }
  const active = [];
  const reasons = new Map();
  function record(code) {
    reasons.set(code, (reasons.get(code) ?? 0) + 1);
  }
  let errors = 0,
    disconnects = 0,
    corrections = 0,
    samples = null,
    chats = 0;
  try {
    for (const target of soak ? [100] : [100, 300, 1000]) {
      const batch = target === 1000 ? 100 : 20;
      for (let i = active.length; i < target; i += batch) {
        const joined = await Promise.allSettled(
          bots.slice(i, i + batch).map(async (b) => {
            const token = jwt.sign(
              {
                sub: b.accountId,
                playerId: b.id,
                sid: b.id,
                username: b.username,
              },
              secret,
            );
            const { socket, snapshot } = await connect(token);
            Object.assign(b, {
              token,
              socket,
              x: snapshot.self.x,
              y: snapshot.self.y,
              sequence: 0,
            });
            active.push(b);
            socket.on(E.PLAYER_MOVED, ({ t }) => {
              if (samples) samples.push(Date.now() - t);
            });
            socket.on(E.COMMAND_ERROR, ({ code }) => {
              errors++;
              record(code);
            });
            socket.on(E.MOVEMENT_CORRECTION, ({ reason }) => {
              corrections++;
              record(reason);
            });
            socket.on("disconnect", (reason) => {
              disconnects++;
              record(reason);
            });
          }),
        );
        const failure = joined.find((r) => r.status === "rejected");
        if (failure) throw failure.reason;
      }
      await sleep(500);
      const start = await metrics();
      samples = [];
      let ticks = 0,
        sent = 0;
      const chatAcks = [];
      const timer = setInterval(() => {
        for (const b of active) {
          if (!b.socket.connected) continue;
          sent++;
          const sequence = ++b.sequence;
          b.socket.emit(E.PLAYER_MOVE, {
            targetX: b.x + (sequence % 2) * 0.25,
            targetY: b.y,
            sequence,
            clientTimestamp: Date.now(),
          });
        }
        if (ticks % 10 === 0)
          chatAcks.push(
            active[ticks % active.length].socket
              .timeout(5000)
              .emitWithAck(E.CHAT_SEND, {
                message: "Xin chao " + ticks,
                clientTimestamp: Date.now(),
              })
              .then(
                (ack) => {
                  if (ack.ok) chats++;
                  else {
                    errors++;
                    record(ack.code);
                  }
                },
                () => {
                  errors++;
                  record("chat timeout");
                },
              ),
          );
        ticks++;
      }, 150);
      const api = [];
      let failed = 0,
        requests = 0;
      const pending = new Set();
      async function probe() {
        const at = performance.now();
        try {
          const path = soak ? "world/weather" : "inventory";
          const res = await fetch("http://127.0.0.1:14100/v1/" + path, {
            headers: soak
              ? {}
              : {
                  Authorization:
                    "Bearer " + active[requests++ % active.length].token,
                },
            redirect: "error",
            signal: AbortSignal.timeout(5000),
          });
          if (!res.ok || !(await res.json()).success) failed++;
          else api.push(performance.now() - at);
        } catch {
          failed++;
        }
      }
      const http = setInterval(
        () => {
          const p = probe();
          pending.add(p);
          p.finally(() => pending.delete(p));
        },
        soak ? 100 : Math.round(30000 / target),
      );
      await sleep(soak ? 600000 : 15000);
      clearInterval(http);
      clearInterval(timer);
      const end = await metrics();
      const lat = samples;
      samples = null;
      lat.sort((a, b) => a - b);
      const ms = end.at - start.at;
      const connected = active.filter((b) => b.socket.connected).length;
      await Promise.all(chatAcks);
      console.log(
        JSON.stringify({
          target,
          connected,
          ms,
          ticks,
          sent,
          chats,
          messages: lat.length,
          p50: lat[Math.floor(lat.length * 0.5)],
          p95: lat[Math.floor(lat.length * 0.95)],
          cpu: Math.round(
            (end.cpu.user +
              end.cpu.system -
              start.cpu.user -
              start.cpu.system) /
              ms /
              10,
          ),
          rssMiB: Math.round(end.rss / 1048576),
          redisOps: Math.round(((end.ops - start.ops) * 1000) / ms),
          errors,
          disconnects,
          corrections,
          reasons: Object.fromEntries(reasons),
        }),
      );
      await Promise.all(pending);
      api.sort((a, b) => a - b);
      console.log({
        api: api.length,
        failed,
        p95: api[Math.ceil(api.length * 0.95) - 1],
      });
      assert(lat.length && Number.isFinite(lat.at(-1)) && api.length);
      errors = disconnects = corrections = chats = 0;
      reasons.clear();
    }
    for (const b of active) b.socket.close();
    reasons.clear();
    const at = Date.now();
    const results = await Promise.allSettled(
      active.map(async (b) => {
        b.socket = (await connect(b.token)).socket;
      }),
    );
    for (const r of results)
      if (r.status === "rejected") record(r.reason.message);
    console.log({
      reconnect: results.length,
      reasons: Object.fromEntries(reasons),
      failed: results.filter((r) => r.status === "rejected").length,
      ms: Date.now() - at,
    });
  } finally {
    for (const b of active) b.socket.close();
  }
};
