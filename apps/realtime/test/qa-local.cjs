const { execFileSync, fork, spawn } = require("node:child_process");
const { mkdtempSync, rmSync, readFileSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const sleep = require("node:timers/promises").setTimeout;
const Redis = require("ioredis");
const { PrismaClient } = require("@avoria/database");
const { io } = require("socket.io-client");
const {
  RealtimeEvents: E,
  REALTIME_PROTOCOL_VERSION,
} = require("@avoria/contracts");

if (process.argv[2] === "web" && process.send) {
  const app = require(require.resolve("next", { paths: [process.cwd()] }))({
    dev: true,
    webpack: true,
    hostname: "127.0.0.1",
    port: 14102,
  });
  app.prepare().then(() =>
    require("node:http")
      .createServer(app.getRequestHandler())
      .listen(14102, "127.0.0.1", () => process.send("ready")),
  );
} else if (["gateway", "api"].includes(process.argv[2]) && process.send) {
  // The normal entry points listen on every interface. Keep disposable fixtures private.
  const { Server } = require("node:http");
  const listen = Server.prototype.listen;
  Server.prototype.listen = function (port, ...args) {
    return listen.call(this, port, "127.0.0.1", ...args);
  };
  const lag = require("node:perf_hooks").monitorEventLoopDelay();
  lag.enable();
  process.on("message", () => {
    process.send({
      lagMax: Math.round(lag.max / 1e6),
      lag95: Math.round(lag.percentile(95) / 1e6),
      cpu: process.cpuUsage(),
      rss: process.memoryUsage().rss,
      at: Date.now(),
    });
    lag.reset();
  });
  require(
    process.argv[2] === "gateway"
      ? "../dist/index.js"
      : "../../api/dist/main.js",
  );
} else
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });

async function main() {
  const mode = process.argv[2];
  if (
    !["loop", "load", "soak"].includes(mode) ||
    process.env.NODE_ENV === "production"
  )
    throw Error("Local QA only");
  const dir = mkdtempSync(join(tmpdir(), "avoria-qa-"));
  const data = join(dir, "pg");
  const env = {
    PATH: process.env.PATH,
    SystemRoot: process.env.SystemRoot,
    TEMP: dir,
    TMP: dir,
    NODE_ENV: "test",
    DATABASE_URL: "postgresql://postgres@127.0.0.1:15533/postgres",
    REDIS_HOST: "127.0.0.1",
    REDIS_PORT: "16480",
    API_PORT: "14100",
    REALTIME_PORT: "14101",
    JWT_ACCESS_SECRET: randomUUID(),
    JWT_REFRESH_SECRET: randomUUID(),
  };
  const children = [];
  let pg = false,
    redis,
    db,
    originalTypes;
  const nextTypes = resolve("../web/next-env.d.ts");
  try {
    for (const port of [
      15533,
      16480,
      14100,
      14101,
      ...(mode === "loop" ? [14102] : []),
    ]) {
      const probe = require("node:net")
        .createServer()
        .listen(port, "127.0.0.1");
      await once(probe, "listening");
      probe.close();
    }
    execFileSync("initdb", [
      "-D",
      data,
      "-U",
      "postgres",
      "-A",
      "trust",
      "-E",
      "UTF8",
      "--locale=C",
      "--no-sync",
    ]);
    execFileSync(
      "pg_ctl",
      [
        "-D",
        data,
        "-l",
        join(dir, "pg.log"),
        "-o",
        "-h 127.0.0.1 -p 15533",
        "-w",
        "start",
      ],
      { stdio: "ignore" },
    );
    pg = true;
    const cache = spawn(
      "redis-server",
      ["--bind", "127.0.0.1", "--port", env.REDIS_PORT, "--maxmemory", "128mb"],
      { cwd: dir, stdio: "ignore" },
    );
    children.push(cache);
    await once(cache, "spawn");
    redis = new Redis(16480, "127.0.0.1", { maxRetriesPerRequest: 3 });
    redis.on("error", () => {});
    await redis.ping();
    const cwd = resolve("../../packages/database");
    execFileSync(
      process.execPath,
      [join(cwd, "node_modules/prisma/build/index.js"), "migrate", "deploy"],
      { cwd, env, stdio: ["ignore", "ignore", "inherit"] },
    );
    db = new PrismaClient({ datasourceUrl: env.DATABASE_URL });
    const gateway = fork(__filename, ["gateway"], {
      env,
      cwd: dir,
      silent: true,
    });
    children.push(gateway);
    children.push(
      fork(__filename, ["api"], {
        env: { ...env, WEB_ORIGINS: "http://127.0.0.1:14102" },
        cwd: dir,
        silent: true,
      }),
    );
    for (const child of children.slice(1)) {
      child.stdout.resume();
      child.stderr.pipe(process.stderr);
    }
    for (const port of [14101, 14100]) {
      for (let i = 0; ; i++) {
        if (children.some((c) => c.exitCode !== null) || i > 150)
          throw Error("Service startup failed " + port);
        if (
          await fetch("http://127.0.0.1:" + port + "/health", {
            redirect: "error",
          }).catch(() => null)
        )
          break;
        await sleep(200);
      }
    }
    if (mode === "loop") {
      originalTypes = readFileSync(nextTypes, "utf8");
      const web = fork(__filename, ["web"], {
        cwd: resolve("../web"),
        env: {
          ...env,
          NODE_ENV: "development",
          NEXT_TELEMETRY_DISABLED: "1",
          NEXT_PUBLIC_API_URL: "http://127.0.0.1:14100",
          NEXT_PUBLIC_REALTIME_URL: "http://127.0.0.1:14101",
        },
      });
      children.push(web);
      await once(web, "message", { signal: AbortSignal.timeout(90000) });
    }
    await require(mode === "loop" ? "./qa-loop.cjs" : "./qa-load.cjs")({
      db,
      redis,
      gateway,
      secret: env.JWT_ACCESS_SECRET,
      connect,
      wait,
      E,
      sleep,
      soak: mode === "soak",
    });
  } finally {
    for (const child of children.reverse()) {
      if (child.pid && child.exitCode === null && !child.signalCode) {
        const exited = once(child, "exit");
        child.kill();
        await exited;
      }
    }
    redis?.disconnect();
    await db?.$disconnect();
    if (pg) execFileSync("pg_ctl", ["-D", data, "-m", "fast", "-w", "stop"]);
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    // Next dev rewrites these generated imports. Preserve concurrent edits.
    if (
      originalTypes &&
      readFileSync(nextTypes, "utf8") ===
        originalTypes.replaceAll(".next/types/", ".next/dev/types/")
    )
      writeFileSync(nextTypes, originalTypes);
  }
}
function wait(socket, event) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => fail("timeout " + event), 15000);
    function cleanup() {
      clearTimeout(timer);
      socket.off(event, done);
      socket.off(E.COMMAND_ERROR, fail);
      socket.off("connect_error", fail);
    }
    function done(data) {
      cleanup();
      resolve(data);
    }
    function fail(error) {
      cleanup();
      reject(Error(error.code || error.message || error));
    }
    socket
      .once(event, done)
      .once(E.COMMAND_ERROR, fail)
      .once("connect_error", fail);
  });
}
async function connect(token, retry = false) {
  const socket = io("http://127.0.0.1:14101", {
    auth: { token },
    transports: ["websocket"],
    // Match apps/web/src/lib/realtime.ts for load clients.
    reconnection: retry,
    timeout: 2500,
    reconnectionDelay: 500,
    reconnectionDelayMax: 8000,
    randomizationFactor: 0.5,
    forceNew: true,
  });
  try {
    const snapshot = wait(socket, E.ZONE_SNAPSHOT);
    const resumeKey = randomUUID().replaceAll("-", "");
    socket.on("connect", () =>
      socket.emit(E.ZONE_JOIN, {
        protocolVersion: REALTIME_PROTOCOL_VERSION,
        batchMoves: retry,
        resumeKey,
      }),
    );
    return { socket, snapshot: await snapshot };
  } catch (error) {
    socket.close();
    throw error;
  }
}
