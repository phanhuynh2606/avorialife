import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import jwt from "jsonwebtoken";
import { io as connect, type Socket } from "socket.io-client";
import { REALTIME_PROTOCOL_VERSION, RealtimeEvents } from "@avoria/contracts";
import { SPAWN_POINT } from "@avoria/game-config";
import { createRealtimeServer, presenceKey } from "../src/server";

const SECRET = "test-secret";
// Redis/Postgres giả bằng Map: chỉ cần kiểm có/không khóa và giá trị cuối, TTL/transaction do hạ tầng thật lo
const store = new Map<string, string>();
const presence = {
  set: async (k: string, v: string) => store.set(k, v),
  del: async (k: string) => store.delete(k),
};
const saved = new Map<string, { zoneId: string; x: number; y: number }>();
const checkpoints = {
  load: async (id: string) => saved.get(id) ?? null,
  save: async (id: string, zoneId: string, x: number, y: number) => saved.set(id, { zoneId, x, y }),
};

let server: http.Server;
let url: string;
const sockets: Socket[] = [];

beforeAll(async () => {
  server = http.createServer();
  createRealtimeServer(server, { jwtSecret: SECRET, origins: ["*"], presence, checkpoints });
  await new Promise<void>((r) => server.listen(0, r));
  url = `http://localhost:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  sockets.forEach((s) => s.close());
  server.close();
});

const token = (playerId: string) =>
  jwt.sign({ sub: `a-${playerId}`, playerId, username: playerId }, SECRET);
const client = (auth: object) => {
  const s = connect(url, { auth, transports: ["websocket"], forceNew: true });
  sockets.push(s);
  return s;
};
const once = <T = any>(s: Socket, ev: string) => new Promise<T>((r) => s.once(ev, r));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const join = async (s: Socket) => {
  const snap = once(s, RealtimeEvents.ZONE_SNAPSHOT);
  s.emit(RealtimeEvents.ZONE_JOIN, { protocolVersion: REALTIME_PROTOCOL_VERSION });
  return snap;
};
let seq = 0;
const move = (s: Socket, x: number, y: number) =>
  s.emit(RealtimeEvents.PLAYER_MOVE, { targetX: x, targetY: y, clientTimestamp: Date.now(), sequence: ++seq });

describe("Zone Gateway (task 21)", () => {
  it("từ chối kết nối không có token hoặc token sai", async () => {
    expect((await once<Error>(client({}), "connect_error")).message).toBe("Authentication token required");
    expect((await once<Error>(client({ token: "x" }), "connect_error")).message).toBe("Invalid or expired token");
  });

  it("ra phố: snapshot có người cũ, người cũ nhận spawn; thoát thì despawn và xóa presence", async () => {
    const a = client({ token: token("pa") });
    await join(a);
    expect(JSON.parse(store.get(presenceKey("pa"))!).zoneId).toBe(SPAWN_POINT.zoneId);

    const b = client({ token: token("pb") });
    const spawn = once(a, RealtimeEvents.PLAYER_SPAWN);
    const snap = await join(b);
    expect(snap.players.map((p: any) => p.playerId)).toContain("pa");
    expect((await spawn).playerId).toBe("pb");

    const gone = once(a, RealtimeEvents.PLAYER_DESPAWN);
    b.close();
    expect((await gone).playerId).toBe("pb");
    await sleep(50);
    expect(store.has(presenceKey("pb"))).toBe(false);
  });

  it("sai protocolVersion bị từ chối", async () => {
    const s = client({ token: token("pv") });
    const err = once(s, RealtimeEvents.COMMAND_ERROR);
    s.emit(RealtimeEvents.ZONE_JOIN, { protocolVersion: 999 });
    expect((await err).code).toBe("BAD_JOIN");
  });

  it("đăng nhập trùng: kết nối cũ bị đá, presence vẫn còn cho kết nối mới", async () => {
    const first = client({ token: token("pd") });
    await once(first, "connect");
    const kicked = once(first, RealtimeEvents.COMMAND_ERROR);
    const closed = once(first, "disconnect");
    const second = client({ token: token("pd") });
    await once(second, "connect");
    expect((await kicked).code).toBe("SESSION_REPLACED");
    await closed;
    await sleep(50);
    expect(store.has(presenceKey("pd"))).toBe(true);
  });
});

describe("Di chuyển server-authoritative (task 22)", () => {
  it("lần đầu đứng ở Cổng; thoát rồi vào lại đứng đúng chỗ cũ", async () => {
    const s = client({ token: token("pc") });
    const snap = await join(s);
    expect(snap.self).toEqual({ x: SPAWN_POINT.x, y: SPAWN_POINT.y });
    await sleep(700); // 1 m đi bộ 1,5 m/s cần ~0,7 giây
    move(s, SPAWN_POINT.x - 1, SPAWN_POINT.y);
    await sleep(50);
    s.close();
    await sleep(50);
    expect(saved.get("pc")).toEqual({ zoneId: SPAWN_POINT.zoneId, x: SPAWN_POINT.x - 1, y: SPAWN_POINT.y });

    const again = await join(client({ token: token("pc") }));
    expect(again.self).toEqual({ x: SPAWN_POINT.x - 1, y: SPAWN_POINT.y });
  });

  it("đi quá tốc độ hoặc ra ngoài bản đồ: movement:correction kèm vị trí server và sequence", async () => {
    const s = client({ token: token("pm") });
    await join(s);
    let fix = once(s, RealtimeEvents.MOVEMENT_CORRECTION);
    move(s, SPAWN_POINT.x + 50, SPAWN_POINT.y);
    expect(await fix).toEqual({ x: SPAWN_POINT.x, y: SPAWN_POINT.y, sequence: seq });
    fix = once(s, RealtimeEvents.MOVEMENT_CORRECTION);
    move(s, SPAWN_POINT.x, 170);
    expect((await fix).sequence).toBe(seq);
  });

  it("chưa ra phố thì không đi, không chat được", async () => {
    const s = client({ token: token("pn") });
    await once(s, "connect");
    const err = once(s, RealtimeEvents.COMMAND_ERROR);
    move(s, 1, 1);
    expect((await err).code).toBe("NOT_IN_ZONE");
  });

  it("đi qua ranh giới quá 2 m: tự sang zone kia, giữ vị trí; ở mép thì chưa đổi", async () => {
    saved.set("pz", { zoneId: "z1_xom_cho", x: 299, y: 80 });
    const s = client({ token: token("pz") });
    expect((await join(s)).zoneId).toBe("z1_xom_cho");
    let got: any = null;
    s.on(RealtimeEvents.ZONE_SNAPSHOT, (e) => (got = e));
    await sleep(1300);
    move(s, 301, 80); // mới qua 1 m: vẫn Z1
    await sleep(100);
    expect(got).toBeNull();
    await sleep(1000);
    move(s, 302.5, 80);
    await sleep(100);
    expect(got.zoneId).toBe("z2_ben_sen");
    expect(got.self).toEqual({ x: 302.5, y: 80 });
  });

  it("AOI: người ở xa > 2 ô không nhận player:moved, người gần thì nhận", async () => {
    saved.set("near", { zoneId: "z1_xom_cho", x: 20, y: 20 });
    saved.set("far", { zoneId: "z1_xom_cho", x: 200, y: 20 });
    saved.set("mover", { zoneId: "z1_xom_cho", x: 25, y: 20 });
    const near = client({ token: token("near") });
    const far = client({ token: token("far") });
    const mover = client({ token: token("mover") });
    await join(near);
    await join(far);
    await join(mover);
    let farGot = false;
    far.on(RealtimeEvents.PLAYER_MOVED, () => (farGot = true));
    const nearGot = once(near, RealtimeEvents.PLAYER_MOVED);
    await sleep(700);
    move(mover, 26, 20);
    expect((await nearGot).playerId).toBe("mover");
    await sleep(100);
    expect(farGot).toBe(false);
  });
});
