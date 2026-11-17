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
const move = (s: Socket, x: number, y: number, riding?: boolean) =>
  s.emit(RealtimeEvents.PLAYER_MOVE, { targetX: x, targetY: y, clientTimestamp: Date.now(), sequence: ++seq, ...(riding !== undefined ? { riding } : {}) });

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

  it("đi xuyên vật cản mỏng bị trả movement:correction (isPathWalkable)", async () => {
    // Gốc cây Hoa Sữa tại (244, 97.6) có collider 0,7×0,7 m: đi xuyên qua từ 96.5 → 98.7 phải bị chặn
    saved.set("wall", { zoneId: "z1_xom_cho", x: 244, y: 96.5 });
    const s = client({ token: token("wall") });
    await join(s);
    const corr = once<any>(s, RealtimeEvents.MOVEMENT_CORRECTION);
    await sleep(1500);
    move(s, 244, 98.7);
    const ev = await corr;
    expect(ev.x).toBe(244);
    expect(ev.y).toBe(96.5);
  });

  it("AOI snapshot/spawn/despawn: chỉ thấy người trong 9 ô, sang ô mới thì spawn/despawn", async () => {
    // Ô (0,0): x 0..32, y 0..32. Ô (2,0): x 64..96 (cách 2 ô). Người ở (63, 20) thuộc ô (1,0), sang (64.5, 20) vào ô (2,0) → gặp người ở (97, 20) ô (3,0)? dùng (95, 20) ô (2,0) vs (10, 20) ô (0,0)
    saved.set("a0", { zoneId: "z1_xom_cho", x: 10, y: 20 });
    saved.set("a2", { zoneId: "z1_xom_cho", x: 70, y: 20 });
    const c0 = client({ token: token("a0") });
    const snap0 = await join(c0);
    expect(snap0.players.some((p: any) => p.playerId === "a2")).toBe(false);
    const c2 = client({ token: token("a2") });
    let spawnedFor0 = false;
    c0.on(RealtimeEvents.PLAYER_SPAWN, (p: any) => { if (p.playerId === "a2") spawnedFor0 = true; });
    const snap2: any = await join(c2);
    expect(snap2.players.some((p: any) => p.playerId === "a0")).toBe(false);
    await sleep(100);
    expect(spawnedFor0).toBe(false);

    // c2 đang ở (70, 20) ô (2,0); cho đứng ở (65, 20) rồi bước sang (63.5, 20) ô (1,0) → lọt vào 9 ô quanh (0,0)
    saved.set("a2b", { zoneId: "z1_xom_cho", x: 65, y: 20 });
    const c2b = client({ token: token("a2b") });
    await join(c2b);
    const spawn0 = once<any>(c0, RealtimeEvents.PLAYER_SPAWN);
    const got2b: string[] = [];
    c2b.on(RealtimeEvents.PLAYER_SPAWN, (p: any) => got2b.push(p.playerId));
    await sleep(1200);
    move(c2b, 63.5, 20);
    expect((await spawn0).playerId).toBe("a2b");
    await sleep(50);
    expect(got2b).toContain("a0");

    const despawn0 = once<any>(c0, RealtimeEvents.PLAYER_DESPAWN);
    await sleep(1200);
    move(c2b, 65, 20);
    expect((await despawn0).playerId).toBe("a2b");
  });

  it("đứng yên vẫn được gia hạn presence; có xe đạp đi được tốc độ bicycleSpeed", async () => {
    const s2 = (await import("node:http")).createServer();
    const store2 = new Map<string, string>();
    let boughtBike = false;
    createRealtimeServer(s2, {
      jwtSecret: SECRET,
      origins: ["*"],
      presence: {
        set: async (k, v) => store2.set(k, v),
        del: async (k) => store2.delete(k),
      },
      checkpoints,
      canRideBicycle: async (id) => id === "biker" && boughtBike,
      presenceRefreshMs: 50,
    });
    await new Promise<void>((r) => s2.listen(0, r));
    const u2 = `http://localhost:${(s2.address() as AddressInfo).port}`;
    const c = connect(u2, { auth: { token: token("biker") }, transports: ["websocket"], forceNew: true });
    sockets.push(c);
    await join(c);
    store2.delete(presenceKey("biker"));
    await sleep(90);
    // Dù đứng yên không gửi player:move, timer gia hạn vẫn ghi lại presence
    expect(store2.has(presenceKey("biker"))).toBe(true);
    // Mua xe đạp khi đang ở trong zone: đi 3.5 m trong 1 giây không bị kéo giật, và người khác thấy riding = true
    const obs = connect(u2, { auth: { token: token("obs") }, transports: ["websocket"], forceNew: true });
    sockets.push(obs);
    await join(obs);
    boughtBike = true;
    await sleep(1000);
    let corrected = false;
    c.on(RealtimeEvents.MOVEMENT_CORRECTION, () => (corrected = true));
    const movedByBiker = once<{ playerId: string; riding?: boolean }>(obs, RealtimeEvents.PLAYER_MOVED);
    move(c, SPAWN_POINT.x + 3.5, SPAWN_POINT.y, true);
    expect((await movedByBiker).riding).toBe(true);
    expect(corrected).toBe(false);
    // Người chưa có xe cố gửi riding: true vẫn bị ép về false
    const movedByObs = once<{ playerId: string; riding?: boolean }>(c, RealtimeEvents.PLAYER_MOVED);
    move(obs, SPAWN_POINT.x + 0.5, SPAWN_POINT.y, true);
    expect((await movedByObs).riding).toBe(false);
    s2.close();
  });
});
