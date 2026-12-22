// Import thẳng mã nguồn: không khai báo game-client làm phụ thuộc, để image backend không phải build gói 3D.
import { driveInput } from "../../../packages/game-client/src/hanoi/drive-input";
import { movementBudget, rideLimit } from "../src/zone/movement";
import { decodeMoveYaw, encodeMoveYaw } from "@avoria/contracts";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import jwt from "jsonwebtoken";
import { io as connect, type Socket } from "socket.io-client";
import { PET_REACTION_EVENT, REALTIME_PROTOCOL_VERSION, RealtimeEvents,
  type PlayerMarriageEvent, type PlayerMovedEvent, type RealtimeMarriage, type RealtimePlayerState, type VehicleTransitionEvent, type ZoneSnapshotEvent,
} from "@avoria/contracts";
import {
  findCityVault,
  VEHICLES, upgradedVehicle, vehicleSpeed, vehicleAcceleration,
  DEFAULT_GAMEPLAY_CONFIG,
  PET_ACCESSORY,
  PET_TRICK,
  MARRIAGE_RING,
  isWalkable,
  isPathWalkable,
  isNearPoi,
  FUEL_STATIONS,
  HANOI_GATES,
  GATE_Z,
  courtPoint,
  toHanoiWorld,
  SPAWN_POINT,
  POIS,
  HANG_HANH,
  INTERIORS,
  floorArrival,
  JOBS_CONFIG,
  zoneAt,
  GUILD_BADGE,
  DRIVING_GROUND,
  DRIVING_LEGACY,
  LICENSE_CENTER_POI,
  WORLD_CONFIG,
} from "@avoria/game-config";
import { createMemoryChatRateLimiter } from "../src/chat-rate-limiter";
import type { ChatModerationState, ChatStore } from "../src/chat-store";
import { createRealtimeServer, presenceKey } from "../src/server";
import type { ShipperRuntime } from "../src/shipper/runtime";

const SECRET = "test-secret";
// Redis/Postgres giả bằng Map: chỉ cần kiểm có/không khóa và giá trị cuối, TTL/transaction do hạ tầng thật lo
const store = new Map<string, string>();
const presence = {
  set: async (k: string, v: string) => store.set(k, v),
  del: async (k: string) => store.delete(k),
};
const saved = new Map<string, { zoneId: string; x: number; y: number }>();
let delayedCheckpoint: { playerId: string; gate: Promise<void> } | null = null;
let delayedBikeLookup: {
  playerId: string;
  gate: Promise<void>;
  entered: () => void;
} | null = null;
const checkpoints = {
  load: async (id: string) => {
    if (id === "checkpoint-read-error")
      throw new Error("Checkpoint read unavailable");
    return saved.get(id) ?? null;
  },
  save: async (id: string, zoneId: string, x: number, y: number) => {
    if (delayedCheckpoint?.playerId === id) await delayedCheckpoint.gate;
    return saved.set(id, { zoneId, x, y });
  },
};

const walkingPets = new Map<string, { species: string; name: string; fedUntil: Date; walkSpeedBonus: number }>();
const walkingPetLoad = vi.fn(async (id: string) => walkingPets.get(id) ?? null);
const modStates = new Map<string, ChatModerationState>();
let testBannedWords: string[] = ["từ test"];
let failNextSave = false;
let saveDelayMs = 0;
let logSeq = 0;
const savedChatLogs: any[] = [];
const fakeChat: ChatStore = {
  getModerationState: async (id) =>
    modStates.get(id) ?? { accountStatus: "ACTIVE", chatMutedUntil: null },
  getBannedWords: async () => testBannedWords,
  getChatConfig: async () => ({ ...DEFAULT_GAMEPLAY_CONFIG.chat }),
  saveLog: async (input) => {
    if (saveDelayMs > 0) await new Promise((r) => setTimeout(r, saveDelayMs));
    if (failNextSave) {
      failNextSave = false;
      throw new Error("DB write error");
    }
    const row = { id: `log_${++logSeq}`, createdAt: new Date(), ...input };
    savedChatLogs.push(row);
    return { id: row.id, createdAt: row.createdAt };
  },
};

let server: http.Server;
let url: string;
let rtHandle: ReturnType<typeof createRealtimeServer>;
let selectedRide = "bicycle";
const sockets: Socket[] = [];
const onZoneJoin = vi.fn();
const looks = new Map<string, import("@avoria/contracts").RealtimeLook>();
const marriages = new Map<string, RealtimeMarriage>();
const sessions = new Map<string, string | null>([
  ["a-pd", "A"],
  ["a-pt", "S"],
  ["a-px", "NEW"],
]);

const fuelBurn = vi.fn(async (_id: string, _kind: string, _meters: number) => undefined);
beforeAll(async () => {
  server = http.createServer();
  rtHandle = createRealtimeServer(server, {
    sessionOf: async (accountId) => {
      const sid = sessions.get(accountId);
      return sid === undefined ? "TEST" : sid;
    },
    banReconcileMs: 100,
    jwtSecret: SECRET,
    origins: ["*"],
    presence,
    checkpoints,
    chat: fakeChat,
    onZoneJoin,
    areFriends: async (_, id) => id !== "stranger-guest",
    minigameInviteBlocked: async (_, id) => id === "blocked-guest",
    looks: { load: async (id) => looks.get(id) ?? null },
    loadMarriage: async (id) => marriages.get(id) ?? null,
    rateLimiter: createMemoryChatRateLimiter(),
    pets: { load: walkingPetLoad },
    vehicles: {
      load: async (id) => {
        if (delayedBikeLookup?.playerId === id) {
          delayedBikeLookup.entered();
          await delayedBikeLookup.gate;
        }
        if (id === "pillion-drift") return { kind: "car", fuelM: 100 };
        if (id.startsWith("pillion-")) return { kind: "motorbike", fuelM: 100 };
        if (id === "wall-car") return { kind: "car", fuelM: 1 };
        if (id === "jeep-by-lake") return { kind: "jeep", fuelM: 8 };
        if (id === "switch-before-redis") return { kind: selectedRide, fuelM: 100 };
        if (id === "ride-actor" || id === "resume-rider") return { kind: "bicycle", fuelM: 0 };
        return id === "car-at-post" || id === "si1" ? { kind: "car", fuelM: 100 } : null;
      },
      burn: fuelBurn,
    },
    jobs: {
      level: async (id) => (id.startsWith("lv1") ? 1 : 20),
      today: async (id) => jobDays.get(id) ?? { shifts: 0, xu: 0, tickets: 0 },
      pay: async (id, job, xu) => {
        const t = jobDays.get(id) ?? { shifts: 0, xu: 0, tickets: 0 };
        const tickets = Math.min(JOBS_CONFIG.ticketPerShift, 30 - t.tickets);
        const today = { shifts: t.shifts + 1, xu: t.xu + xu, tickets: t.tickets + tickets };
        jobDays.set(id, today);
        return { paid: xu, tickets, cleanStreetAdded: job === "cleanup" ? 1 : 0, today };
      },
    },
  });
  await new Promise<void>((r) => server.listen(0, r));
  url = `http://localhost:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  sockets.forEach((s) => s.close());
  server.close();
});

const jobDays = new Map<string, { shifts: number; xu: number; tickets: number }>();
const token = (playerId: string, sid = "TEST") =>
  jwt.sign({ sub: `a-${playerId}`, playerId, username: playerId, sid }, SECRET);
const client = (auth: object) => {
  const s = connect(url, { auth, transports: ["websocket"], forceNew: true });
  sockets.push(s);
  return s;
};
const once = <T = any>(s: Socket, ev: string) =>
  new Promise<T>((r) => s.once(ev, r));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const join = async (s: Socket, resumeKey?: string) => {
  const snap = once(s, RealtimeEvents.ZONE_SNAPSHOT);
  s.emit(RealtimeEvents.ZONE_JOIN, {
    protocolVersion: REALTIME_PROTOCOL_VERSION,
    ...(resumeKey ? { resumeKey } : {}),
  });
  return snap;
};
let seq = 0;
const move = (s: Socket, x: number, y: number, riding?: boolean, vehicleYaw?: number) =>
  s.emit(RealtimeEvents.PLAYER_MOVE, {
    targetX: x,
    targetY: y,
    clientTimestamp: Date.now(),
    sequence: ++seq,
    ...(riding !== undefined ? { riding } : {}),
    ...(vehicleYaw !== undefined ? { vehicleYaw } : {}),
  });

describe("convoy", () => {
  const E = RealtimeEvents;
  const key = "d".repeat(32);
  async function mount(id: string, observer: Socket) {
    saved.set(id, SPAWN_POINT);
    const s = client({ token: token(id) });
    await join(s, key);
    const mounted = once(observer, E.PLAYER_STATE);
    move(s, SPAWN_POINT.x, SPAWN_POINT.y, true, 0);
    expect(await mounted).toMatchObject({ riding: true });
    return s;
  }
  it("caps a convoy at four independently mounted friends", async () => {
    saved.set("cap-observer", SPAWN_POINT);
    const observer = client({ token: token("cap-observer") });
    await join(observer);
    const leader = await mount("pillion-captain",observer);
    const guests: Socket[]=[];
    for(let i=0;i<4;i++)guests.push(await mount("pillion-member"+i,observer));
    const now=Date.now();
    const clock=vi.spyOn(Date,"now");
    try{
      for(const [i,guest] of guests.entries()){
        clock.mockReturnValue(now+i*2100);
        leader.emit(E.CONVOY_ASK,{targetId:"pillion-member"+i});
        if(i===3){
          expect(await once(leader,E.COMMAND_ERROR)).toMatchObject({code:"CONVOY_UNAVAILABLE"});
          break;
        }
        const {id}=await once(guest,E.CONVOY_INVITE);
        guest.emit(E.CONVOY_ANSWER,{id,accept:true});
        expect(await once(leader,E.CONVOY_STATE)).toMatchObject({count:i+2,limit:4});
      }
    } finally {
      clock.mockRestore();
      leader.emit(E.CONVOY_LEAVE);
      for(const s of [leader,observer,...guests])s.disconnect();
    }
  });
  it("keeps the roster private, consumes invitations once and resumes both vehicles", async () => {
    const a = "pillion-lead", b = "pillion-follow";
    saved.set("witness", SPAWN_POINT);
    const observer = client({ token: token("witness") });
    await join(observer);
    const leaked: unknown[] = [];
    observer.on(E.CONVOY_STATE, state => leaked.push(state));
    const leader = await mount(a, observer);
    const guest = await mount(b, observer);
    leader.emit(E.CONVOY_ASK, { targetId: b });
    const { id } = await once(guest, E.CONVOY_INVITE);
    guest.emit(E.CONVOY_ANSWER, { id, accept: true });
    expect(await once(guest, E.CONVOY_STATE)).toEqual({leaderId:a,name:a,leading:false,count:2,limit:4});
    guest.emit(E.CONVOY_ANSWER, { id, accept: true });
    expect(await once(guest, E.COMMAND_ERROR)).toMatchObject({code:"CONVOY_UNAVAILABLE"});
    await sleep(150);
    for(const s of [leader,guest]){
      const moved = once(observer,E.PLAYER_MOVED);
      move(s, SPAWN_POINT.x, SPAWN_POINT.y + 0.1, true, 0);
      await moved;
    }
    for(const s of [leader,guest]){
      const gone = once(observer, E.PLAYER_DESPAWN);
      s.disconnect();
      await gone;
    }
    const restored: Socket[] = [];
    for(const player of [a,b]){
      const s=client({token:token(player)});
      const state=once(s,E.CONVOY_STATE);
      expect(await join(s,key)).toMatchObject({self:{riding:true}});
      expect(await state).toMatchObject({leaderId:a,count:2});
      restored.push(s);
    }
    restored[1]!.emit(E.CONVOY_LEAVE);
    expect(await once(restored[0]!,E.CONVOY_STATE)).toBeNull();
    expect(leaked).toEqual([]);
    for(const s of [...restored,observer])s.disconnect();
    await sleep(50);
    for(const id of [a,b]){
      const burns = fuelBurn.mock.calls.filter(([player])=>player===id);
      expect(burns).toHaveLength(1);
      expect(burns[0]![2]).toBeCloseTo(0.1);
    }
  });
});

describe("pillion", () => {
  const E = RealtimeEvents;
  async function pair(label: string) {
    const id = "pillion-" + label;
    const targetId = label + "-guest";
    for (const key of [id, targetId]) saved.set(key, SPAWN_POINT);
    const driver = client({ token: token(id) });
    const guest = client({ token: token(targetId) });
    await join(driver);
    await join(guest);
    const mounted = once(guest, E.PLAYER_STATE);
    move(driver, SPAWN_POINT.x, SPAWN_POINT.y, true, 0);
    expect(await mounted).toMatchObject({ riding: true });
    driver.emit(E.PILLION_ASK, { targetId });
    return { driver, guest, targetId };
  }

  it.each(["blocked", "stranger"])("rejects %s", async label => {
    const { driver } = await pair(label);
    expect(await once(driver, E.COMMAND_ERROR)).toMatchObject({ code: "PILLION_UNAVAILABLE" });
  });

  it.each(["decline", "expire"])("cannot reuse an invitation after %s", async label => {
    const { guest } = await pair(label);
    const { id, expiresAt } = await once(guest, E.PILLION_INVITE);
    const clock = vi.spyOn(Date, "now");
    try {
      if (label === "expire") clock.mockReturnValue(expiresAt);
      else guest.emit(E.PILLION_ANSWER, { id, accept: false });
      guest.emit(E.PILLION_ANSWER, { id, accept: true });
      await once(guest, E.COMMAND_ERROR);
    } finally { clock.mockRestore(); }
  });

  it("rechecks the last seat when two invitations are accepted", async () => {
    const { guest, driver } = await pair("capacity");
    const first = await once(guest, E.PILLION_INVITE);
    const targetId = "capacity-second";
    saved.set(targetId, SPAWN_POINT);
    const second = client({ token: token(targetId) });
    await join(second);
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 2100);
    try {
      driver.emit(E.PILLION_ASK, { targetId });
      const invite = await once(second, E.PILLION_INVITE);
      guest.emit(E.PILLION_ANSWER, { id: first.id, accept: true });
      await once(guest, E.PILLION_STATE);
      second.emit(E.PILLION_ANSWER, { id: invite.id, accept: true });
      expect(await once(second, E.COMMAND_ERROR)).toMatchObject({ code: "PILLION_UNAVAILABLE" });
    } finally { clock.mockRestore(); }
  });

  it.each(["batch", "drift"])("batches driver and passenger poses together and detaches on zone exit (%s)", async label => {
    const { guest, driver, targetId } = await pair(label);
    const { id } = await once(guest, E.PILLION_INVITE);
    const observer = client({ token: token("pillion-witness") });
    saved.set("pillion-witness", SPAWN_POINT);
    const snapshot = once(observer, E.ZONE_SNAPSHOT);
    observer.emit(E.ZONE_JOIN, { protocolVersion: REALTIME_PROTOCOL_VERSION, batchMoves: true });
    await snapshot;
    guest.emit(E.PILLION_ANSWER, { id, accept: true });
    await once(guest, E.PILLION_STATE);
    await sleep(80);
    const batch = once<PlayerMovedEvent[]>(observer, E.PLAYER_MOVED);
    move(driver, SPAWN_POINT.x, SPAWN_POINT.y + 0.1, true, label === "drift" ? 0.09 : 0);
    const moves = await batch;
    const driverMove = moves.find(m => m.id === "pillion-" + label)!;
    expect(moves.find(m => m.id === targetId)).toMatchObject({ x: driverMove.x, y: driverMove.y, yaw: driverMove.yaw, riding: false });
    driver.emit(E.ZONE_LEAVE);
    expect(await once(guest, E.PILLION_STATE)).toMatchObject({ driver: null });
  });

  it.each(["dismount", "disconnect", "leave"])("follows the driver until %s", async label => {
    const { driver, guest } = await pair(label);
    const { id } = await once(guest, E.PILLION_INVITE);
    guest.emit(E.PILLION_ANSWER, { id, accept: true });
    expect(await once(guest, E.PILLION_STATE)).toMatchObject({ driver: "pillion-" + label });
    const correction = vi.fn();
    guest.on(E.MOVEMENT_CORRECTION, correction);
    move(guest, 9999, 9999);
    const following = once(guest, E.PLAYER_MOVED);
    const mirrored = once(driver, E.PLAYER_MOVED);
    move(driver, SPAWN_POINT.x, SPAWN_POINT.y, true, 0);
    const position = await following;
    expect(await mirrored).toMatchObject({ id: label + "-guest", x: position.x, y: position.y, riding: false });
    expect(correction).not.toHaveBeenCalled();
    const left = once(guest, E.PILLION_STATE);
    if (label === "disconnect") driver.disconnect();
    else if (label === "leave") guest.emit(E.PILLION_LEAVE);
    else move(driver, SPAWN_POINT.x, SPAWN_POINT.y, false);
    const result = await left;
    expect(result.driver).toBeNull();
    expect(isWalkable(result.pose) && isPathWalkable(SPAWN_POINT, result.pose)).toBe(true);
  });
});

describe("Zone Gateway (task 21)", () => {
  it("relays a newly selected car before the Redis notification reaches the gateway", async () => {
    selectedRide = "bicycle";
    const playerId = "switch-before-redis";
    saved.set(playerId, SPAWN_POINT);
    saved.set("switch-witness", SPAWN_POINT);
    const actor = client({ token: token(playerId) });
    const observer = client({ token: token("switch-witness") });
    await join(actor);
    await join(observer);
    selectedRide = "fullsize_suv";
    const event = RealtimeEvents.VEHICLE_TRANSITION;
    const started = once<VehicleTransitionEvent>(observer, event);
    const pose = { x: SPAWN_POINT.x, y: SPAWN_POINT.y, yaw: 0 };
    actor.emit(event, { mount: true, vehicle: selectedRide, pose });
    expect(await started).toMatchObject({ playerId, vehicle: selectedRide, pose });
  });

  it("broadcasts a vehicle transition only from its owner and only to nearby observers", async () => {
    for (const id of ["ride-actor", "ride-observer"])
      saved.set(id, SPAWN_POINT);
    saved.set("ride-far", { zoneId: "z1_xom_cho", x: 200, y: 185 });
    const actor = client({ token: token("ride-actor") });
    const observer = client({ token: token("ride-observer") });
    const far = client({ token: token("ride-far") });
    const event = RealtimeEvents.VEHICLE_TRANSITION;
    const seen = vi.fn();
    const seenFar = vi.fn();
    const seenSelf = vi.fn();
    observer.on(event, seen);
    far.on(event, seenFar);
    actor.on(event, seenSelf);
    await join(observer);
    await join(far);
    const pose = { x: SPAWN_POINT.x, y: SPAWN_POINT.y, yaw: 0 };
    const mount = { vehicle: "bicycle", mount: true, pose };
    const nextPosition = () => once<PlayerMovedEvent>(observer, RealtimeEvents.PLAYER_MOVED);
    actor.emit(event, mount);
    await join(actor);
    for (const invalid of [
      { ...mount, pose: { ...pose, yaw: 9 } },
      { ...mount, vehicle: "car" },
      { ...mount, side: 0 },
      { ...mount, mount: false },
      { ...mount, pose: { ...pose, x: pose.x + 20 } },
    ]) {
      const moved = nextPosition();
      actor.emit(event, invalid);
      move(actor, pose.x, pose.y, false);
      expect(await moved).toMatchObject({ riding: false });
      expect(seen).not.toHaveBeenCalled();
    }

    const started = once<VehicleTransitionEvent>(observer, event);
    actor.emit(event, { ...mount, playerId: "spoofed" });
    actor.emit(event, mount);
    expect(await started).toEqual({ ...mount, side: 1, playerId: "ride-actor" });
    const moved = nextPosition();
    move(actor, pose.x, pose.y, true);
    expect(await moved).toMatchObject({ riding: true });
    const dismount = { ...mount, mount: false, side: -1 };
    actor.emit(event, dismount);
    const stillRiding = nextPosition();
    move(actor, pose.x, pose.y, true);
    expect(await stillRiding).toMatchObject({ riding: true });
    expect(seen).toHaveBeenCalledTimes(1);

    await sleep(750);
    const ending = once<VehicleTransitionEvent>(observer, event);
    actor.emit(event, dismount);
    expect(await ending).toEqual({ ...dismount, playerId: "ride-actor" });
    const walking = nextPosition();
    move(actor, pose.x, pose.y, false);
    expect(await walking).toMatchObject({ riding: false });
    expect(seen).toHaveBeenCalledTimes(2);
    expect(seenFar).not.toHaveBeenCalled();
    expect(seenSelf).not.toHaveBeenCalled();
  });

  it("vào bãi thi A1 ngay sau khi xuống xe, đổi xe và lên lại trước bản tin Redis", async () => {
    const playerId = "exam-switch";
    const { at, zoneId } = LICENSE_CENTER_POI;
    saved.set(playerId, { ...at, zoneId });
    const examServer = http.createServer();
    let vehicle = "car";
    const entry = vi.fn(async () => ({
      attemptId: "exam",
      vehicle: "motorbike",
      spawn: { x: 22, y: 16 },
      yaw: 0,
    }));
    const rt = createRealtimeServer(examServer, {
      jwtSecret: SECRET,
      origins: ["*"],
      presence,
      checkpoints,
      chat: fakeChat,
      rateLimiter: createMemoryChatRateLimiter(),
      vehicles: {
        load: async () => ({ kind: vehicle, fuelM: 100 }),
        burn: async () => undefined,
      },
      shipper: {
        license: { entry },
        tick: async () => 500,
      } as unknown as ShipperRuntime,
    });
    await new Promise<void>((resolve) => examServer.listen(0, resolve));
    const socket = connect(
      `http://localhost:${(examServer.address() as AddressInfo).port}`,
      { auth: { token: token(playerId) }, transports: ["websocket"], forceNew: true },
    );
    try {
      const { self } = await join(socket);
      move(socket, self.x, self.y, true, 0);
      await vi.waitFor(() =>
        expect(JSON.parse(store.get(presenceKey(playerId))!)).toMatchObject({
          riding: true, vehicle: "car",
        }),
      );
      move(socket, self.x, self.y, false);
      await vi.waitFor(() =>
        expect(JSON.parse(store.get(presenceKey(playerId))!)).toMatchObject({
          riding: false, vehicle: null,
        }),
      );
      vehicle = "motorbike";
      const result = Promise.race([
        once<ZoneSnapshotEvent>(socket, RealtimeEvents.ZONE_SNAPSHOT),
        once(socket, RealtimeEvents.COMMAND_ERROR),
      ]);
      move(socket, self.x, self.y, true, 0);
      socket.emit(RealtimeEvents.INTERIOR_ENTER, { code: DRIVING_GROUND.code });
      expect(await result).toMatchObject({ self: { riding: true } });
      expect(entry).toHaveBeenCalledWith(playerId, expect.anything(), DRIVING_LEGACY.code);
      expect(JSON.parse(store.get(presenceKey(playerId))!)).toMatchObject({
        riding: true, exam: { vehicle: "motorbike" },
      });
    } finally {
      socket.disconnect();
      rt.io.close();
      examServer.close();
    }
  });

  it("chỉ chấp nhận đích vượt rào do bản đồ tính, sau khi đủ thời gian di chuyển", async () => {
    const from = { x: 144.7449187626522, y: 433.8359330389096 };
    const forward = { x: 0.2927819967656114, y: 0.9561792208419619 };
    const plan = findCityVault(from, forward);
    expect(plan).not.toBeNull();
    const landing = plan!.landing;
    const zoneId = zoneAt(from)!;
    saved.set("vault-rider", { ...from, zoneId });
    saved.set("vault-observer", { ...from, zoneId });
    const player = client({ token: token("vault-rider") });
    const observer = client({ token: token("vault-observer") });
    await join(player);
    await join(observer);
    await sleep(850);

    let correction = once(player, RealtimeEvents.MOVEMENT_CORRECTION);
    move(player, landing.x, landing.y);
    expect(await correction).toMatchObject({ ...from, reason: "collision" });

    const vault = (x: number, y: number) => player.emit(RealtimeEvents.PLAYER_MOVE, {
      targetX: x, targetY: y, clientTimestamp: Date.now(), sequence: ++seq, vault: true,
    });
    correction = once(player, RealtimeEvents.MOVEMENT_CORRECTION);
    vault(landing.x + forward.x * 0.3, landing.y + forward.y * 0.3);
    expect(await correction).toMatchObject({ ...from, reason: "collision" });

    const moved = once<PlayerMovedEvent>(observer, RealtimeEvents.PLAYER_MOVED);
    vault(landing.x, landing.y);
    const pose = await moved;
    expect(pose.id).toBe("vault-rider");
    expect(Math.abs(pose.x - landing.x)).toBeLessThanOrEqual(0.025001);
    expect(Math.abs(pose.y - landing.y)).toBeLessThanOrEqual(0.025001);
    player.close();
    observer.close();
  });

  it("boards a Hatchback beside the Hai Bà Trưng wall from the driver door", async () => {
    const from = { x: 122.3, y: 901 };
    saved.set("wall-car", { ...from, zoneId: zoneAt(from)! });
    const driver = client({ token: token("wall-car") });
    try {
      await join(driver);
      await sleep(300);
      const result = Promise.race([
        once(driver, RealtimeEvents.VEHICLE_FUEL),
        once(driver, RealtimeEvents.MOVEMENT_CORRECTION),
      ]);
      move(driver, 123.62, 900.36, true, Math.PI);
      expect(await result).toMatchObject({ kind: "car", fuelM: 0 });
    } finally {
      driver.close();
    }
  });

  it("rejects a mounted car whose front reaches a post before its center", async () => {
    const from = toHanoiWorld({ x: -57.9811, y: -101.8745 });
    const target = { ...from, y: from.y - 1.5 };
    expect(isPathWalkable(from, target)).toBe(true);
    saved.set("car-at-post", { ...from, zoneId: zoneAt(from)! });
    const driver = client({ token: token("car-at-post") });
    await join(driver);
    move(driver, from.x, from.y, true, Math.PI);
    await sleep(800);
    const correction = once(driver, RealtimeEvents.MOVEMENT_CORRECTION);
    move(driver, target.x, target.y, true, Math.PI);
    expect(await correction).toMatchObject({ ...from, riding: true, vehicleYaw: Math.PI, reason: "collision" });
    const rejectedTurn = once(driver, RealtimeEvents.MOVEMENT_CORRECTION);
    move(driver, from.x, from.y, true, 0);
    expect(await rejectedTurn).toMatchObject({ reason: "turn" });
    driver.close();
  });

  it("cho Jeep chạy và trừ xăng trên Đinh Tiên Hoàng vào Chủ nhật", async () => {
    const from = toHanoiWorld({ x: 284.4, y: 2 });
    const target = toHanoiWorld({ x: 285.4, y: -6 });
    const id = "jeep-by-lake";
    saved.set(id, { ...from, zoneId: zoneAt(from)! });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-06T08:00:00Z"));
    const driver = client({ token: token(id) });
    try {
      await join(driver);
      vi.setSystemTime(Date.now() + 1000);
      const result = Promise.race([
        once(driver, RealtimeEvents.VEHICLE_FUEL).then((fuel) => ({ fuel })),
        once(driver, RealtimeEvents.MOVEMENT_CORRECTION).then((correction) => ({ correction })),
      ]);
      move(driver, target.x, target.y, true);
      expect(await result).toMatchObject({ fuel: { kind: "jeep", fuelM: 0 } });
    } finally {
      driver.close();
      vi.useRealTimers();
    }
  });

  it("từ chối kết nối không có token hoặc token sai", async () => {
    expect((await once<Error>(client({}), "connect_error")).message).toBe(
      "Authentication token required",
    );
    expect(
      (await once<Error>(client({ token: "x" }), "connect_error")).message,
    ).toBe("Invalid or expired token");
  });

  it("ra phố: snapshot có người cũ, người cũ nhận spawn; thoát thì despawn và xóa presence", async () => {
    const a = client({ token: token("pa") });
    await join(a);
    expect(onZoneJoin).toHaveBeenCalledWith("pa");
    expect(JSON.parse(store.get(presenceKey("pa"))!).zoneId).toBe(
      SPAWN_POINT.zoneId,
    );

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

  it("đổi đồ cập nhật người bên cạnh và snapshot người vào sau", async () => {
    const a = client({ token: token("viewer") });
    await join(a);
    const b = client({ token: token("wearer") });
    const initial = once(a, RealtimeEvents.PLAYER_SPAWN);
    await join(b);
    await initial;
    const outfit = (await import("@avoria/game-config")).starterOutfit("nu");
    looks.set("wearer", {
      preset: "female_01",
      colors: { top: "#123456", bottom: "#123456", hair: "#123456" },
      outfit,
    });
    const changed = once<RealtimePlayerState>(a, RealtimeEvents.PLAYER_SPAWN);
    await rtHandle.reloadOutfit("wearer");
    expect((await changed).outfit).toEqual(outfit);
    const late = client({ token: token("late") });
    expect((await join(late)).players).toContainEqual(
      expect.objectContaining({ playerId: "wearer", outfit }),
    );
    a.close();
    b.close();
    late.close();
  });

  it("sends spouse metadata on spawn and change, and keeps it off movement ticks", async () => {
    const spouseInfo = { spouseId: "viewer", spouseDisplayName: "Bạn đời", ringCode: MARRIAGE_RING.GOLD,
      ringTitle: "Phu thê Vàng", heartRangeM: 5 };
    marriages.set("spouse", spouseInfo);
    const observer = client({ token: token("viewer") });
    await join(observer);
    const spouse = client({ token: token("spouse") });
    const spawn = once<RealtimePlayerState>(observer, RealtimeEvents.PLAYER_SPAWN);
    const snapshot = await join(spouse);
    expect(snapshot.self.marriage).toEqual(spouseInfo);
    expect(await spawn).toMatchObject({ playerId: "spouse", ...spouseInfo });

    await sleep(100);
    const moved = once<PlayerMovedEvent>(observer, RealtimeEvents.PLAYER_MOVED);
    const outcome = Promise.race([
      moved,
      once(spouse, RealtimeEvents.MOVEMENT_CORRECTION).then(() => {
        throw new Error("The spouse test move was rejected");
      }),
    ]);
    move(spouse, SPAWN_POINT.x, SPAWN_POINT.y - 0.12);
    expect(await outcome).not.toHaveProperty("spouseId");

    const changed = once<PlayerMarriageEvent>(observer, RealtimeEvents.PLAYER_MARRIAGE);
    marriages.delete("spouse");
    await rtHandle.reloadMarriage("spouse");
    expect(await changed).toEqual({ playerId: "spouse", marriage: null });
    spouse.close();
    observer.close();
  });

  it("đồng bộ pet từ server lúc join, đổi tên và bỏ dắt ngay khi đứng yên", async () => {
    const ownerId = "pet-walker";
    const pet = { id: "4e0daa03-bdf5-4a1e-a32c-976a79e298a1", species: "corgi", name: "Bắp", fedUntil: new Date(Date.now() + 3_600_000), walkSpeedBonus: 0.05 };
    walkingPets.set(ownerId, pet);
    const owner = client({ token: token(ownerId) });
    const neighbor = client({ token: token("pet-neighbor") });
    try {
      await join(owner);
      const snapshot: ZoneSnapshotEvent = await join(neighbor);
      expect(snapshot.players.find((player) => player.playerId === ownerId)).toMatchObject({
        petSpecies: "corgi", petName: "Bắp", petId: pet.id,
      });
      walkingPetLoad.mockRejectedValueOnce(new Error("DB tạm lỗi"));
      const changed = once<RealtimePlayerState>(neighbor, RealtimeEvents.PLAYER_STATE);
      walkingPets.set(ownerId, { ...pet, name: "Đậu", accessory: PET_ACCESSORY.COLLAR });
      await rtHandle.reloadWalkingPet(ownerId);
      const moved = await changed;
      expect(moved).toMatchObject({ playerId: ownerId, petSpecies: "corgi", petName: "Đậu", petAccessory: PET_ACCESSORY.COLLAR });
      expect(moved).not.toHaveProperty("petX");
      expect(moved).not.toHaveProperty("petY");
      const reaction = once(neighbor, PET_REACTION_EVENT);
      const trick = { playerId: ownerId, petId: pet.id, fed: true, trick: PET_TRICK.SIT };
      rtHandle.showPetReaction(trick);
      expect(await reaction).toEqual(trick);

      walkingPetLoad.mockRejectedValueOnce(new Error("DB tạm lỗi"))
        .mockRejectedValueOnce(new Error("DB vẫn lỗi"));
      await rtHandle.reloadWalkingPet(ownerId);
      const newcomer = client({ token: token("pet-new-neighbor") });
      try {
        const afterError = await join(newcomer);
        expect(afterError.players.find((player) => player.playerId === ownerId)).toMatchObject({
          petSpecies: "corgi", petName: "Đậu",
        });
      } finally {
        newcomer.close();
      }

      const removed = once<RealtimePlayerState>(neighbor, RealtimeEvents.PLAYER_STATE);
      walkingPets.delete(ownerId);
      await rtHandle.reloadWalkingPet(ownerId);
      expect(await removed).toMatchObject({ petSpecies: null, petName: null });
    } finally {
      owner.close();
      neighbor.close();
      walkingPets.delete(ownerId);
    }
  });

  it("sai protocolVersion bị từ chối", async () => {
    const s = client({ token: token("pv") });
    const err = once(s, RealtimeEvents.COMMAND_ERROR);
    s.emit(RealtimeEvents.ZONE_JOIN, { protocolVersion: 1 });
    expect(await err).toMatchObject({ code: "BAD_JOIN", error: expect.stringContaining("tải lại") });
    expect(onZoneJoin).not.toHaveBeenCalledWith("pv");
  });

  it("đăng nhập trùng: kết nối cũ bị đá, presence vẫn còn cho kết nối mới", async () => {
    const first = client({ token: token("pd", "A") });
    await once(first, "connect");
    const kicked = once(first, RealtimeEvents.COMMAND_ERROR);
    const closed = once(first, "disconnect");
    sessions.set("a-pd", "B");
    const second = client({ token: token("pd", "B") });
    await once(second, "connect");
    expect((await kicked).code).toBe("SESSION_REPLACED");
    await closed;
    await sleep(50);
    expect(store.has(presenceKey("pd"))).toBe(true);
  });

  it("máy cũ mang mã phiên cũ không nối lại được (không đá được máy mới)", async () => {
    const old = client({ token: token("px", "OLD") });
    const err = await once(old, "connect_error");
    expect(err.message).toBe("SESSION_REPLACED");
    old.close();
  });

  it("xóa phiên thu hồi socket đang mở và từ chối khi kết nối lại", async () => {
    const current = client({ token: token("revoked") });
    await once(current, "connect");
    const kicked = once(current, RealtimeEvents.COMMAND_ERROR);
    const closed = once(current, "disconnect");
    sessions.set("a-revoked", null);
    expect((await kicked).code).toBe("SESSION_REPLACED");
    await closed;
    const stale = client({ token: token("revoked") });
    expect((await once(stale, "connect_error")).message).toBe("SESSION_REPLACED");
    stale.close();
  });

  it("tab mới cùng mã phiên: tab cũ chỉ bị ngắt, không nhận SESSION_REPLACED", async () => {
    const first = client({ token: token("pt", "S") });
    await once(first, "connect");
    const errors: string[] = [];
    first.on(RealtimeEvents.COMMAND_ERROR, (e: { code: string }) => errors.push(e.code));
    const closed = once(first, "disconnect");
    const second = client({ token: token("pt", "S") });
    await once(second, "connect");
    await closed;
    expect(errors).not.toContain("SESSION_REPLACED");
  });
});

describe("Di chuyển server-authoritative (task 22)", () => {
  it("leave hủy cả join đang chờ kiểm tra xe đạp", async () => {
    let release = () => {};
    let entered = () => {};
    const waiting = new Promise<void>((resolve) => {
      entered = resolve;
    });
    delayedBikeLookup = {
      playerId: "cancel-bike-join",
      entered,
      gate: new Promise<void>((resolve) => {
        release = resolve;
      }),
    };
    const s = client({ token: token("cancel-bike-join") });
    await once(s, "connect");
    let snapshots = 0;
    s.on(RealtimeEvents.ZONE_SNAPSHOT, () => snapshots++);
    try {
      s.emit(RealtimeEvents.ZONE_JOIN, {
        protocolVersion: REALTIME_PROTOCOL_VERSION,
      });
      await waiting;
      s.emit(RealtimeEvents.ZONE_LEAVE);
      await sleep(30);
      release();
      await sleep(80);
      expect(snapshots).toBe(0);
    } finally {
      release();
      delayedBikeLookup = null;
    }
    await join(s);
    expect(snapshots).toBe(1);
  });

  it("join cũ hoàn tất muộn không ghi đè lần join mới sau khi hủy", async () => {
    const originalLoad = checkpoints.load;
    let first = true;
    let release = () => {};
    let entered = () => {};
    const waiting = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    checkpoints.load = async (id) => {
      if (id === "retry-join" && first) {
        first = false;
        entered();
        await gate;
      }
      return originalLoad(id);
    };
    const s = client({ token: token("retry-join") });
    await once(s, "connect");
    let snapshots = 0;
    s.on(RealtimeEvents.ZONE_SNAPSHOT, () => snapshots++);
    try {
      s.emit(RealtimeEvents.ZONE_JOIN, {
        protocolVersion: REALTIME_PROTOCOL_VERSION,
      });
      await waiting;
      s.emit(RealtimeEvents.ZONE_LEAVE);
      await join(s);
      release();
      await sleep(80);
      expect(snapshots).toBe(1);
    } finally {
      release();
      checkpoints.load = originalLoad;
    }
  });

  it("khôi phục checkpoint hợp lệ ở cả hai phía của dải hysteresis", async () => {
    for (const [id, zoneId, x, expectedZone] of [
      ["boundary-east", "z1_xom_cho", 352, "z2_ben_sen"],
      ["boundary-west", "z2_ben_sen", 350, "z1_xom_cho"],
    ] as const) {
      saved.set(id, { zoneId, x, y: 45 });
      const snap = await join(client({ token: token(id) }));
      expect(snap.self).toEqual({ x, y: 45 });
      expect(snap.zoneId).toBe(expectedZone);
    }
  });

  it("leave hủy join đang chờ DB, sau đó vẫn join mới được", async () => {
    const originalLoad = checkpoints.load;
    let release = () => {};
    let entered = () => {};
    const waiting = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    checkpoints.load = async (id) => {
      if (id === "cancel-join") {
        entered();
        await gate;
      }
      return originalLoad(id);
    };
    const s = client({ token: token("cancel-join") });
    await once(s, "connect");
    let snapshots = 0;
    s.on(RealtimeEvents.ZONE_SNAPSHOT, () => snapshots++);
    try {
      s.emit(RealtimeEvents.ZONE_JOIN, {
        protocolVersion: REALTIME_PROTOCOL_VERSION,
      });
      await waiting;
      s.emit(RealtimeEvents.ZONE_LEAVE);
      await sleep(30);
      release();
      await sleep(80);
      expect(snapshots).toBe(0);
      expect(
        JSON.parse(store.get(presenceKey("cancel-join"))!).zoneId,
      ).toBeNull();
    } finally {
      release();
      checkpoints.load = originalLoad;
    }
    await join(s);
    expect(snapshots).toBe(1);
  });

  it("hai join đồng thời chỉ tạo một snapshot và một spawn", async () => {
    const observer = client({ token: token("double-join-observer") });
    await join(observer);
    const s = client({ token: token("double-join") });
    await once(s, "connect");
    let snapshots = 0,
      spawns = 0;
    s.on(RealtimeEvents.ZONE_SNAPSHOT, () => snapshots++);
    observer.on(RealtimeEvents.PLAYER_SPAWN, (p) => {
      if (p.playerId === "double-join") spawns++;
    });
    s.emit(RealtimeEvents.ZONE_JOIN, {
      protocolVersion: REALTIME_PROTOCOL_VERSION,
    });
    s.emit(RealtimeEvents.ZONE_JOIN, {
      protocolVersion: REALTIME_PROTOCOL_VERSION,
    });
    await sleep(100);
    expect(snapshots).toBe(1);
    expect(spawns).toBe(1);
  });

  it("flood bước nhỏ không được cấp thêm 50ms cho từng gói", async () => {
    const s = client({ token: token("burst-runner") });
    await join(s);
    let corrections = 0;
    s.on(RealtimeEvents.MOVEMENT_CORRECTION, () => corrections++);
    for (let i = 1; i <= 12; i++)
      move(s, SPAWN_POINT.x, SPAWN_POINT.y - i * 0.15);
    await sleep(100);
    await rtHandle.flushCheckpoints();
    expect(SPAWN_POINT.y - saved.get("burst-runner")!.y).toBeLessThan(1);
    expect(corrections).toBeGreaterThan(0);
  });

  it("lỗi tải checkpoint không giả thành người mới và đưa về cổng", async () => {
    const s = client({ token: token("checkpoint-read-error") });
    await once(s, "connect");
    const result = Promise.race([
      once(s, RealtimeEvents.COMMAND_ERROR),
      once(s, RealtimeEvents.ZONE_SNAPSHOT).then(() => ({
        code: "WRONG_SPAWN",
      })),
    ]);
    s.emit(RealtimeEvents.ZONE_JOIN, {
      protocolVersion: REALTIME_PROTOCOL_VERSION,
    });
    expect((await result).code).toBe("CHECKPOINT_UNAVAILABLE");
  });

  it("vào lại phố phải chờ checkpoint đang lưu xong", async () => {
    const id = "checkpoint-race";
    saved.set(id, { zoneId: SPAWN_POINT.zoneId, x: 210, y: 258 });
    const s = client({ token: token(id) });
    await join(s);
    await sleep(700);
    move(s, 210, 257);
    await sleep(50);
    let release = () => {};
    delayedCheckpoint = {
      playerId: id,
      gate: new Promise<void>((resolve) => {
        release = resolve;
      }),
    };
    let received = false;
    const snap = once<{ self: { x: number; y: number } }>(
      s,
      RealtimeEvents.ZONE_SNAPSHOT,
    ).then((value) => {
      received = true;
      return value;
    });
    s.emit(RealtimeEvents.ZONE_LEAVE);
    s.emit(RealtimeEvents.ZONE_JOIN, {
      protocolVersion: REALTIME_PROTOCOL_VERSION,
    });
    try {
      await sleep(100);
      expect(received).toBe(false);
    } finally {
      release();
      delayedCheckpoint = null;
    }
    expect((await snap).self).toEqual({ x: 210, y: 257 });
  });

  it("flush trước khi dừng process lưu vị trí mới nhất dù chưa đến 60 giây", async () => {
    const s = client({ token: token("checkpoint-flush") });
    await join(s);
    await sleep(700);
    move(s, SPAWN_POINT.x, SPAWN_POINT.y - 1);
    await sleep(50);
    await rtHandle.flushCheckpoints();
    expect(saved.get("checkpoint-flush")).toMatchObject({
      x: SPAWN_POINT.x,
      y: SPAWN_POINT.y - 1,
    });
  });

  it("gói đến dồn do mạng giật dùng quỹ thời gian dư, nhưng không tích dồn để dịch chuyển xa", async () => {
    const s = client({ token: token("jitter-runner") });
    const observer = client({ token: token("jitter-observer") });
    await join(s);
    await join(observer);
    await sleep(400);
    const seen: number[] = [];
    observer.on(RealtimeEvents.PLAYER_MOVED, (e: PlayerMovedEvent) => seen.push(e.y));
    move(s, SPAWN_POINT.x, SPAWN_POINT.y - 0.5);
    // gói thứ 2 tới gần như cùng lúc: trước đây bị coi là vượt tốc độ và kéo lùi
    move(s, SPAWN_POINT.x, SPAWN_POINT.y - 1);
    await sleep(300);
    expect(seen).toContain(Math.round((SPAWN_POINT.y - 1) * 20) / 20);
    const fix = once(s, RealtimeEvents.MOVEMENT_CORRECTION);
    // Xa hơn trần chạy × quỹ thời gian tối đa 1,5 s: không được cộng dồn để nhảy.
    move(s, SPAWN_POINT.x, SPAWN_POINT.y - 1 - WORLD_CONFIG.runSpeed * 1.1 * 1.5 - 1);
    expect(await fix).toMatchObject({ reason: "speed", y: SPAWN_POINT.y - 1 });
    s.close();
    observer.close();
  });

  it("cho chạy bộ ngoài phố nhưng vẫn chặn tốc độ vượt trần chạy và xe đạp giả", async () => {
    const runner = client({ token: token("runner") });
    const observer = client({ token: token("runner-observer") });
    await join(runner);
    await join(observer);
    await sleep(1000);
    const moved = once<PlayerMovedEvent>(
      observer,
      RealtimeEvents.PLAYER_MOVED,
    );
    const result = Promise.race([
      moved.then((value) => ({ kind: "moved", value })),
      once(runner, RealtimeEvents.MOVEMENT_CORRECTION).then(() => ({
        kind: "rejected",
        value: null,
      })),
    ]);
    move(runner, SPAWN_POINT.x, SPAWN_POINT.y - 2.8, true);
    expect(await result).toMatchObject({
      kind: "moved",
      value: { id: "runner", riding: false, y: Math.round((SPAWN_POINT.y - 2.8) * 20) / 20 },
    });
    const fix = once(runner, RealtimeEvents.MOVEMENT_CORRECTION);
    move(runner, SPAWN_POINT.x, SPAWN_POINT.y - 20);
    expect(await fix).toMatchObject({
      x: SPAWN_POINT.x,
      y: SPAWN_POINT.y - 2.8,
    });
  });

  it("showroom: đứng ở cửa mới vào được; trong phòng thấy nhau, presence vẫn ở cửa; ra lại đứng đúng cửa", async () => {
    const sr = POIS.find((p) => p.code === "showroom_oto")!;
    for (const id of ["si1", "si2"]) saved.set(id, { zoneId: sr.zoneId, x: sr.at.x, y: sr.at.y });
    const a = client({ token: token("si1") });
    await join(a);
    const inside = once(a, RealtimeEvents.ZONE_SNAPSHOT);
    a.emit(RealtimeEvents.INTERIOR_ENTER, { code: "showroom_oto" });
    const snapA = await inside;
    expect(snapA.zoneId).toBe("in:showroom_oto");
    expect(snapA.self).toEqual(INTERIORS.showroom_oto!.spawn);
    // API mua xe đọc presence: vẫn là chỗ cửa ngoài phố
    expect(JSON.parse(store.get(presenceKey("si1"))!)).toMatchObject({
      x: sr.at.x, y: sr.at.y, indoors: true, interiorCode: sr.code,
    });

    const b = client({ token: token("si2") });
    await join(b);
    const spawn = once(a, RealtimeEvents.PLAYER_SPAWN);
    const insideB = once(b, RealtimeEvents.ZONE_SNAPSHOT);
    b.emit(RealtimeEvents.INTERIOR_ENTER, { code: "showroom_oto" });
    expect((await insideB).players.map((p: any) => p.playerId)).toContain("si1");
    expect((await spawn).playerId).toBe("si2");

    const walked = once<PlayerMovedEvent>(b, RealtimeEvents.PLAYER_MOVED);
    await sleep(150);
    move(a, snapA.self.x, snapA.self.y + 0.1, true);
    expect(await walked).toMatchObject({ id: "si1", riding: false });

    // đi xuyên bục xe bị kéo lại
    const fix = once(a, RealtimeEvents.MOVEMENT_CORRECTION);
    await sleep(400);
    move(a, 14, 9.5);
    expect(await fix).toMatchObject({ x: snapA.self.x, y: snapA.self.y + 0.1 });

    const out = once(a, RealtimeEvents.ZONE_SNAPSHOT);
    a.emit(RealtimeEvents.INTERIOR_LEAVE);
    expect((await out).self).toEqual({ x: sr.at.x, y: sr.at.y });
    expect(JSON.parse(store.get(presenceKey("si1"))!).interiorCode).toBeUndefined();
  });

  it("nối lại phòng và vị trí cũ khi socket đã chết, không nhân đôi người chơi", async () => {
    const showroom = INTERIORS.showroom_oto!;
    const poi = POIS.find((p) => p.code === showroom.poi)!;
    const playerId = "resume-showroom";
    const observerId = "resume-observer";
    for (const id of [playerId, observerId]) saved.set(id, { zoneId: poi.zoneId, ...poi.at });
    const key = "a".repeat(32);
    const player = client({ token: token(playerId) });
    const observer = client({ token: token(observerId) });
    const enter = (socket: Socket) => {
      const snapshot = once<ZoneSnapshotEvent>(socket, RealtimeEvents.ZONE_SNAPSHOT);
      socket.emit(RealtimeEvents.INTERIOR_ENTER, { code: showroom.poi });
      return snapshot;
    };

    await join(observer);
    await enter(observer);
    await join(player, key);
    const initial = await enter(player);
    await expect(player.timeout(1_200).emitWithAck(RealtimeEvents.SESSION_PING)).resolves.toBeUndefined();
    const moved = once<PlayerMovedEvent>(observer, RealtimeEvents.PLAYER_MOVED);
    await sleep(150);
    move(player, initial.self.x, initial.self.y + 0.1);
    const { x, y } = await moved;

    const despawn = once(observer, RealtimeEvents.PLAYER_DESPAWN);
    player.io.engine.close();
    expect(await despawn).toEqual({ playerId });
    player.disconnect();
    const resumed = client({ token: token(playerId) });
    const spawns = vi.fn();
    observer.on(RealtimeEvents.PLAYER_SPAWN, spawns);
    const restored = await join(resumed, key);
    expect(restored.zoneId).toBe(initial.zoneId);
    expect(restored.self).toEqual({ x, y });
    const playerIds = restored.players.map((p: RealtimePlayerState) => p.playerId);
    expect(playerIds.filter((id: string) => id === observerId)).toHaveLength(1);
    expect(playerIds).not.toContain(playerId);
    await vi.waitFor(() => expect(spawns).toHaveBeenCalledTimes(1));
    expect(spawns.mock.calls[0]?.[0]).toMatchObject({ playerId, x, y });

    const left = once(observer, RealtimeEvents.PLAYER_DESPAWN);
    resumed.disconnect();
    await left;
    const fresh = client({ token: token(playerId) });
    const fromCheckpoint = await join(fresh, "b".repeat(32));
    expect(fromCheckpoint.zoneId).toBe(poi.zoneId);
    expect(fromCheckpoint.self).toEqual(poi.at);
    fresh.disconnect();
    observer.disconnect();
  });

  it("nối lại đúng lượt ra phố và giữ xe đang lái", async () => {
    const playerId = "resume-rider";
    const key = "c".repeat(32);
    saved.set(playerId, SPAWN_POINT);
    const observer = client({ token: token("resume-rider-observer") });
    saved.set("resume-rider-observer", SPAWN_POINT);
    await join(observer);
    const rider = client({ token: token(playerId) });
    const start: ZoneSnapshotEvent = await join(rider, key);
    const moved = once<PlayerMovedEvent>(observer, RealtimeEvents.PLAYER_MOVED);
    await sleep(150);
    move(rider, start.self.x, start.self.y, true, 0);
    expect(await moved).toMatchObject({ id: playerId, riding: true });
    const { cityVisit } = JSON.parse(store.get(presenceKey(playerId))!);
    expect(cityVisit).toBeTruthy();
    const gone = once(observer, RealtimeEvents.PLAYER_DESPAWN);
    rider.disconnect();
    await gone;

    const resumed = client({ token: token(playerId) });
    expect(await join(resumed, key)).toMatchObject({
      zoneId: start.zoneId,
      self: { ...start.self, riding: true, vehicleYaw: 0 },
    });
    expect(JSON.parse(store.get(presenceKey(playerId))!)).toMatchObject({
      cityVisit, riding: true, vehicle: "bicycle",
    });
    resumed.disconnect();
    observer.disconnect();
  });

  it("Cung Giải Trí chia tầng: đông thì lên tầng khác, khác tầng không thấy nhau, đổi tầng, kín chỗ, ra đúng cửa", async () => {
    const hall = INTERIORS.khu_tro_choi as Extract<(typeof INTERIORS)[string], { kind: "game_hall" }>;
    const cap = hall.roomCapacity;
    hall.roomCapacity = 2; // hạ sức chứa để test nhanh
    try {
      const poi = POIS.find((p) => p.code === "khu_tro_choi")!;
      const ids = ["gh1", "gh2", "gh3", "gh4", "gh5", "gh6", "gh7"];
      for (const id of ids) saved.set(id, { zoneId: poi.zoneId, x: poi.at.x, y: poi.at.y });
      const enter = async (id: string, room?: number) => {
        const s = client({ token: token(id) });
        await join(s);
        const snap = once<any>(s, RealtimeEvents.ZONE_SNAPSHOT);
        s.emit(RealtimeEvents.INTERIOR_ENTER, room ? { code: "khu_tro_choi", room } : { code: "khu_tro_choi" });
        return { s, snap: await snap };
      };
      const a = await enter("gh1");
      const b = await enter("gh2");
      expect([a.snap.zoneId, b.snap.zoneId]).toEqual(["in:khu_tro_choi", "in:khu_tro_choi"]);
      expect(b.snap.players.map((p: any) => p.playerId)).toContain("gh1");
      // tầng 1 đủ 2 người: người thứ 3 lên tầng 2, không thấy ai
      const c = await enter("gh3");
      expect(c.snap.zoneId).toBe("in:khu_tro_choi#2");
      expect(c.snap.players).toEqual([]);
      // tầng 2 còn chỗ thì người sau vào tầng 2 (đông nhất còn chỗ) và thấy gh3
      const d = await enter("gh4");
      expect(d.snap.zoneId).toBe("in:khu_tro_choi#2");
      expect(d.snap.players.map((p: any) => p.playerId)).toEqual(["gh3"]);
      // đổi sang tầng đầy bị từ chối; đổi sang tầng còn chỗ thì được, giữ chỗ cửa ngoài phố
      const err = once<any>(d.s, RealtimeEvents.COMMAND_ERROR);
      d.s.emit(RealtimeEvents.INTERIOR_ENTER, { code: "khu_tro_choi", room: 1 });
      expect((await err).code).toBe("ROOM_FULL");
      const moved = once<any>(d.s, RealtimeEvents.ZONE_SNAPSHOT);
      d.s.emit(RealtimeEvents.INTERIOR_ENTER, { code: "khu_tro_choi", room: 3 });
      const m = await moved;
      expect(m.zoneId).toBe("in:khu_tro_choi#3");
      // lên tầng bằng thang: ló ra ở lỗ thang xuống của tầng trên
      expect(m.self).toEqual(floorArrival(hall, 2, 3));
      // tầng 4 không tồn tại
      const e4 = once<any>(d.s, RealtimeEvents.COMMAND_ERROR);
      d.s.emit(RealtimeEvents.INTERIOR_ENTER, { code: "khu_tro_choi", room: 4 });
      expect((await e4).code).toBe("ROOM_FULL");
      // lấp đầy cả 3 tầng (2+2+2) rồi người thứ 7 bị báo kín chỗ
      await enter("gh5");
      await enter("gh6");
      const g = client({ token: token("gh7") });
      await join(g);
      const full = once<any>(g, RealtimeEvents.COMMAND_ERROR);
      g.emit(RealtimeEvents.INTERIOR_ENTER, { code: "khu_tro_choi" });
      expect((await full).code).toBe("ROOM_FULL");
      // ra phố từ tầng 3 về đúng chỗ cửa lúc vào
      const out = once<any>(d.s, RealtimeEvents.ZONE_SNAPSHOT);
      d.s.emit(RealtimeEvents.INTERIOR_LEAVE);
      expect((await out).self).toEqual({ x: poi.at.x, y: poi.at.y });
      for (const x of [a, b, c, d]) x.s.close();
    } finally {
      hall.roomCapacity = cap;
    }
  });

  it("đứng xa cửa showroom thì không vào được", async () => {
    const s = client({ token: token("si3") });
    await join(s);
    const err = once<any>(s, RealtimeEvents.COMMAND_ERROR);
    s.emit(RealtimeEvents.INTERIOR_ENTER, { code: "showroom_oto" });
    expect((await err).code).toBe("NOT_IN_RANGE");
  });

  it("lần đầu đứng ở Cổng; thoát rồi vào lại đứng đúng chỗ cũ", async () => {
    const s = client({ token: token("pc") });
    const snap = await join(s);
    expect(snap.self).toEqual({ x: SPAWN_POINT.x, y: SPAWN_POINT.y });
    await sleep(700); // 1 m đi bộ 1,5 m/s cần ~0,7 giây
    move(s, SPAWN_POINT.x - 1, SPAWN_POINT.y);
    await sleep(50);
    s.close();
    await sleep(50);
    expect(saved.get("pc")).toEqual({
      zoneId: SPAWN_POINT.zoneId,
      x: SPAWN_POINT.x - 1,
      y: SPAWN_POINT.y,
    });

    const again = await join(client({ token: token("pc") }));
    expect(again.self).toEqual({ x: SPAWN_POINT.x - 1, y: SPAWN_POINT.y });
  });

  it("đi quá tốc độ hoặc ra ngoài bản đồ: movement:correction kèm vị trí server và sequence", async () => {
    const s = client({ token: token("pm") });
    await join(s);
    let fix = once(s, RealtimeEvents.MOVEMENT_CORRECTION);
    move(s, SPAWN_POINT.x + 50, SPAWN_POINT.y);
    expect(await fix).toEqual({
      x: SPAWN_POINT.x,
      y: SPAWN_POINT.y,
      sequence: seq,
      reason: "speed",
    });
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
    saved.set("pz", { zoneId: "z1_xom_cho", x: 350, y: 45 });
    const s = client({ token: token("pz") });
    expect((await join(s)).zoneId).toBe("z1_xom_cho");
    let got: any = null;
    s.on(RealtimeEvents.ZONE_SNAPSHOT, (e) => (got = e));
    await sleep(1300);
    move(s, 352, 45); // mới qua 1 m: vẫn Z1
    await sleep(100);
    expect(got).toBeNull();
    await sleep(1000);
    move(s, 353.5, 45);
    await sleep(100);
    expect(got.zoneId).toBe("z2_ben_sen");
    expect(got.self).toEqual({ x: 353.5, y: 45 });
  });

  it("Làm thêm: chưa đủ cấp / hết ca / đang làm thì từ chối; bỏ ca không có Xu", async () => {
    const area = JOBS_CONFIG.cleanup.areas[0];
    const at = POIS.find((p) => p.code === area)!.at;
    for (const id of ["lv1-job", "full-job", "jobber"]) saved.set(id, { zoneId: zoneAt(at)!, x: at.x, y: at.y });
    jobDays.set("full-job", { shifts: JOBS_CONFIG.shiftsPerDay, xu: 0, tickets: 0 });
    for (const [id, code] of [["lv1-job", "LEVEL_LOCKED"], ["full-job", "DAILY_LIMIT_REACHED"]] as const) {
      const s = client({ token: token(id) });
      await join(s);
      const err = once<any>(s, RealtimeEvents.COMMAND_ERROR);
      s.emit(RealtimeEvents.JOB_START, { job: "cleanup", area });
      expect((await err).code).toBe(code);
    }
    const s = client({ token: token("jobber") });
    await join(s);
    const started = once<any>(s, RealtimeEvents.JOB_STATE);
    s.emit(RealtimeEvents.JOB_START, { job: "cleanup", area });
    const { session } = await started;
    expect(session.points).toHaveLength(JOBS_CONFIG.cleanupBagsByShift[0]!);
    const again = once<any>(s, RealtimeEvents.COMMAND_ERROR);
    s.emit(RealtimeEvents.JOB_START, { job: "cleanup", area });
    expect((await again).code).toBe("JOB_ACTIVE");
    const quit = once<any>(s, RealtimeEvents.JOB_STATE);
    s.emit(RealtimeEvents.JOB_QUIT);
    expect((await quit).finished).toEqual({ job: "cleanup", xu: 0, tickets: 0, reason: "quit" });

    // Biểu cảm "triumph" chưa mở khoá bị từ chối bằng EMOTE_LOCKED
    const locked = once<any>(s, RealtimeEvents.COMMAND_ERROR);
    s.emit(RealtimeEvents.PLAYER_EMOTE, { code: "triumph", clientTimestamp: Date.now() });
    expect((await locked).code).toBe("EMOTE_LOCKED");
  });

  it("AOI liền ranh zone: hai người đứng hai bên ranh vẫn thấy nhau", async () => {
    saved.set("bw", { zoneId: "z1_xom_cho", x: 350, y: 45 });
    saved.set("be", { zoneId: "z2_ben_sen", x: 353.5, y: 45 });
    const w = client({ token: token("bw") });
    const e = client({ token: token("be") });
    expect((await join(w)).zoneId).toBe("z1_xom_cho");
    const snapE = await join(e);
    expect(snapE.zoneId).toBe("z2_ben_sen");
    expect(snapE.players.some((p: any) => p.playerId === "bw")).toBe(true);
    const got = once<any>(w, RealtimeEvents.PLAYER_MOVED);
    await sleep(1300);
    move(e, 354.5, 45);
    expect((await got).id).toBe("be");
  });

  it("AOI: người ở xa > 2 ô không nhận player:moved, người gần thì nhận", async () => {
    saved.set("near", { zoneId: "z1_xom_cho", x: 20, y: 185 });
    saved.set("far", { zoneId: "z1_xom_cho", x: 200, y: 185 });
    saved.set("mover", { zoneId: "z1_xom_cho", x: 25, y: 185 });
    const near = client({ token: token("near") });
    const far = client({ token: token("far") });
    const mover = client({ token: token("mover") });
    const batched = client({ token: token("batched") });
    saved.set("batched", { zoneId: "z1_xom_cho", x: 20, y: 185 });
    const snapshot = once(batched, RealtimeEvents.ZONE_SNAPSHOT);
    batched.emit(RealtimeEvents.ZONE_JOIN, { protocolVersion: REALTIME_PROTOCOL_VERSION, batchMoves: true });
    await snapshot;
    await join(near);
    await join(far);
    await join(mover);
    let farGot = false;
    far.on(RealtimeEvents.PLAYER_MOVED, () => (farGot = true));
    const batch = once<PlayerMovedEvent[]>(batched, RealtimeEvents.PLAYER_MOVED);
    const nearGot = once(near, RealtimeEvents.PLAYER_MOVED);
    await sleep(700);
    move(mover, 26, 185);
    expect((await nearGot).id).toBe("mover");
    expect(await batch).toMatchObject([{ id: "mover", x: 26 }]);
    await sleep(100);
    expect(farGot).toBe(false);
  });

  it("đi xuyên vật cản mỏng bị trả movement:correction (isPathWalkable)", async () => {
    // Gate pillar: both ends are free, but the segment crosses the physical obstacle.
    // cắt ngang trụ cổng phải của Cổng Hàng Trống (tính từ layout nên dời cổng vẫn đúng)
    const gate = HANOI_GATES[0];
    const from = toHanoiWorld(courtPoint(gate, 2.08, GATE_Z - 1)),
      to = toHanoiWorld(courtPoint(gate, 2.08, GATE_Z + 1));
    expect(isWalkable(from)).toBe(true);
    expect(isWalkable(to)).toBe(true);
    saved.set("wall", { zoneId: "z1_xom_cho", ...from });
    const s = client({ token: token("wall") });
    await join(s);
    const corr = once<any>(s, RealtimeEvents.MOVEMENT_CORRECTION);
    await sleep(1500);
    move(s, to.x, to.y);
    expect(await corr).toMatchObject(from);
  });

  it("AOI snapshot/spawn/despawn: chỉ thấy người trong 9 ô, sang ô mới thì spawn/despawn", async () => {
    // Hàng y = 600 đi được ở cả 4 điểm; giữ ranh ô x=64 của người di chuyển.
    expect(isWalkable({ x: 26, y: 600 })).toBe(true);
    expect(isWalkable({ x: 70, y: 600 })).toBe(true);
    expect(isWalkable({ x: 65, y: 600 })).toBe(true);
    saved.set("a0", { zoneId: "z1_xom_cho", x: 26, y: 600 });
    saved.set("a2", { zoneId: "z1_xom_cho", x: 70, y: 600 });
    const c0 = client({ token: token("a0") });
    const snap0 = await join(c0);
    expect(snap0.players.some((p: any) => p.playerId === "a2")).toBe(false);
    const c2 = client({ token: token("a2") });
    let spawnedFor0 = false;
    c0.on(RealtimeEvents.PLAYER_SPAWN, (p: any) => {
      if (p.playerId === "a2") spawnedFor0 = true;
    });
    const snap2: any = await join(c2);
    expect(snap2.players.some((p: any) => p.playerId === "a0")).toBe(false);
    await sleep(100);
    expect(spawnedFor0).toBe(false);

    // c2 đang ở (70, 20) ô (2,0); cho đứng ở (65, 185) rồi bước sang (63.5, 185) ô (1,0) → lọt vào 9 ô quanh (0,0)
    saved.set("a2b", { zoneId: "z1_xom_cho", x: 65, y: 600 });
    const c2b = client({ token: token("a2b") });
    await join(c2b);
    const spawn0 = once<any>(c0, RealtimeEvents.PLAYER_SPAWN);
    const got2b: string[] = [];
    c2b.on(RealtimeEvents.PLAYER_SPAWN, (p: any) => got2b.push(p.playerId));
    await sleep(1200);
    move(c2b, 63.5, 600);
    expect((await spawn0).playerId).toBe("a2b");
    await sleep(50);
    expect(got2b).toContain("a0");

    const despawn0 = once<any>(c0, RealtimeEvents.PLAYER_DESPAWN);
    await sleep(1200);
    move(c2b, 65, 600);
    expect((await despawn0).playerId).toBe("a2b");
  });

  it("ghi lại presence ngay khi đi qua ranh giới trạm nạp", async () => {
    const points = POIS.filter((point) => Object.hasOwn(FUEL_STATIONS, point.code));
    const border = points.flatMap(({ code, at, radius }) => {
      const candidates = [];
      for (let offset = -radius; offset <= radius; offset++) {
        for (const sign of [-1, 1]) {
          for (const axis of ["x", "y"] as const) {
            const side = axis === "x" ? "y" : "x";
            const from = { ...at, [axis]: at[axis] + sign * radius, [side]: at[side] + offset };
            const to = { ...from, [axis]: from[axis] + sign * 0.5 };
            if (isNearPoi(from, code) && !isNearPoi(to, code) && isPathWalkable(from, to))
              candidates.push({ from, to });
          }
        }
      }
      return candidates;
    })[0]!;
    const id = "left-fuel-station";
    saved.set(id, { ...border.from, zoneId: zoneAt(border.from)! });
    const player = client({ token: token(id) });
    await join(player);
    expect(JSON.parse(store.get(presenceKey(id))!)).toMatchObject(border.from);
    await sleep(250);
    move(player, border.to.x, border.to.y);
    await vi.waitFor(() => expect(JSON.parse(store.get(presenceKey(id))!)).toMatchObject(border.to));
    player.disconnect();
  });

  it("đứng yên vẫn được gia hạn presence; có xe đạp đi được tốc độ bicycleSpeed", async () => {
    const s2 = (await import("node:http")).createServer();
    const store2 = new Map<string, string>();
    let observerCar = false;
    let boughtBike = false;
    let fuelM = 4;
    let holdBurn = () => {};
    const burnGate = new Promise<void>((resolve) => { holdBurn = resolve; });
    let startedBurn = () => {};
    const inBurn = new Promise<void>((resolve) => { startedBurn = resolve; });
    let affiliation = { tag: "RUA", badge: GUILD_BADGE.GOLD } as { tag: string; badge: string } | null;
    const burned: number[] = [];
    const rt2 = createRealtimeServer(s2, {
      jwtSecret: SECRET,
      origins: ["*"],
      presence: {
        set: async (k, v) => store2.set(k, v),
        del: async (k) => store2.delete(k),
      },
      checkpoints,
      chat: fakeChat,
      rateLimiter: createMemoryChatRateLimiter(),
      guilds: {
        load: async ids => new Map(affiliation && ids.includes("biker") ? [["biker", { ...affiliation, activeTitleName: "Bàn Tay Vàng" }]] : []),
      },
      vehicles: {
        load: async (id) =>
          id === "obs" && observerCar
            ? { kind: "car", fuelM: 100, customization: { paint: 5, finish: 0, stripe: 0, rim: 1, rimStyle: 4 } }
            : id === "biker" && boughtBike
              ? { kind: "motorbike", fuelM, customization: { paint: 1, finish: 0, stripe: 0, rim: 2, rimStyle: 0 }, plate: "29-H1 003.45" }
              : null,
        burn: async (_id, _kind, m) => {
          startedBurn();
          await burnGate;
          burned.push(m);
          fuelM = Math.max(0, fuelM - m);
        },
      },
      presenceRefreshMs: 50,
    });
    await new Promise<void>((r) => s2.listen(0, r));
    const u2 = `http://localhost:${(s2.address() as AddressInfo).port}`;
    const c = connect(u2, {
      auth: { token: token("biker") },
      transports: ["websocket"],
      forceNew: true,
    });
    sockets.push(c);
    await join(c);
    store2.delete(presenceKey("biker"));
    await sleep(90);
    // Dù đứng yên không gửi player:move, timer gia hạn vẫn ghi lại presence
    expect(store2.has(presenceKey("biker"))).toBe(true);
    // Mua xe đạp khi đang ở trong zone: đi 3.5 m trong 1 giây không bị kéo giật, và người khác thấy riding = true
    const obs = connect(u2, {
      auth: { token: token("obs") },
      transports: ["websocket"],
      forceNew: true,
    });
    sockets.push(obs);
    const snapshot = await join(obs);
    expect(snapshot.players).toContainEqual(expect.objectContaining({
      playerId: "biker", activeTitleName: "Bàn Tay Vàng", guildTag: "RUA", guildBadge: GUILD_BADGE.GOLD,
    }));
    const refreshed = once<RealtimePlayerState>(obs, RealtimeEvents.PLAYER_STATE);
    affiliation = null;
    expect(await refreshed).toMatchObject({ playerId: "biker", activeTitleName: null, guildTag: null, guildBadge: null });
    boughtBike = true;
    // API báo vừa mua xe qua pub/sub → gateway đọc lại xe
    await rt2.reloadVehicle("biker");
    await sleep(1000);
    let corrected = false;
    c.on(RealtimeEvents.MOVEMENT_CORRECTION, () => (corrected = true));
    const state = once<RealtimePlayerState>(obs, RealtimeEvents.PLAYER_STATE);
    const movedByBiker = once<PlayerMovedEvent>(
      obs,
      RealtimeEvents.PLAYER_MOVED,
    );
    move(c, SPAWN_POINT.x + 3.5, SPAWN_POINT.y, true, 1.4);
    const packet = await movedByBiker;
    expect(packet).toEqual({ id: "biker", x: expect.any(Number), y: expect.any(Number), yaw: encodeMoveYaw(1.4), riding: true, t: expect.any(Number) });
    expect(Math.abs(decodeMoveYaw(packet.yaw)! - 1.4)).toBeLessThan(Math.PI / 256);
    const bikerMove = await state;
    expect(bikerMove.riding).toBe(true);
    expect(bikerMove).toHaveProperty("vehiclePaint", { paint: 1, finish: 0, stripe: 0, rim: 2, rimStyle: 0 });
    expect(bikerMove).toHaveProperty("vehiclePlate", "29-H1 003.45");
    expect(bikerMove.vehicleYaw).toBe(1.4);
    expect((bikerMove as { vehicle?: string }).vehicle).toBe("motorbike");
    expect(corrected).toBe(false);
    // Người chưa có xe cố gửi riding: true vẫn bị ép về false
    const movedByObs = once<PlayerMovedEvent>(
      c,
      RealtimeEvents.PLAYER_MOVED,
    );
    move(obs, SPAWN_POINT.x + 0.5, SPAWN_POINT.y, true, 1.4);
    const walk = await movedByObs;
    expect(walk.riding).toBe(false);
    expect(walk.yaw).toBeNull();
    observerCar = true;
    await rt2.reloadVehicle("obs");
    await sleep(250);
    const otherMove = once<RealtimePlayerState>(c, RealtimeEvents.PLAYER_STATE);
    move(obs, SPAWN_POINT.x + 1, SPAWN_POINT.y, true);
    expect(await otherMove).toMatchObject({
      playerId: "obs", vehicle: "car", vehiclePaint: { paint: 5, rim: 1, rimStyle: 4 },
    });

    // Bình còn 4 m: chạy thêm 3.5 m thì cạn → ghi DB đúng 4 m và báo fuelM = 0
    const fuelEvt = once<{ fuelM: number }>(c, RealtimeEvents.VEHICLE_FUEL);
    await sleep(1000);
    move(c, SPAWN_POINT.x + 7, SPAWN_POINT.y, true);
    expect((await fuelEvt).fuelM).toBe(0);
    await inBurn;
    let reloaded = false;
    const reload = rt2.reloadVehicle("biker").then(() => { reloaded = true; });
    await sleep(25);
    expect(reloaded).toBe(false);
    holdBurn();
    const afterReload = once<{ fuelM: number }>(c, RealtimeEvents.VEHICLE_FUEL);
    expect((await afterReload).fuelM).toBe(0);
    await reload;
    expect(burned.reduce((a, b) => a + b, 0)).toBeCloseTo(4);
    // 3,3 m trong quỹ tối đa 1,5 giây nằm giữa tốc độ dắt và chạy bộ.
    const corr = once(c, RealtimeEvents.MOVEMENT_CORRECTION);
    await sleep(1000);
    move(c, SPAWN_POINT.x + 10.3, SPAWN_POINT.y, true);
    expect(await corr).toMatchObject({ reason: "speed" });
    const putAway = once<RealtimePlayerState>(obs, RealtimeEvents.PLAYER_STATE);
    boughtBike = false;
    await rt2.reloadVehicle("biker");
    expect(await putAway).toMatchObject({ playerId: "biker", vehicle: null, riding: false });
    c.disconnect();
    obs.disconnect();
    await new Promise<void>((resolve) => rt2.io.close(() => resolve()));
  });
});

describe("Chat zone, emote & moderation (Task 54 / R2, R6, R7)", () => {
  const sendChatAck = (s: Socket, message: string) =>
    new Promise<any>((resolve) => {
      s.emit(
        RealtimeEvents.CHAT_SEND,
        { message, clientTimestamp: Date.now() },
        resolve,
      );
    });

  it("che cả từ cấm tĩnh và từ của Admin, giữ < > & và bỏ từ của Admin sau khi gỡ", async () => {
    const a = client({ token: token("chat_a") });
    const b = client({ token: token("chat_b") });
    await join(a);
    await join(b);

    const msgPromise = once<any>(b, RealtimeEvents.CHAT_MESSAGE);
    const ack = await sendChatAck(a, "<b>Chào</b> đồ scam & từ test!");
    expect(ack.ok).toBe(true);
    expect(ack.message).toBe("<b>Chào</b> đồ *** & ***!");

    const ev = await msgPromise;
    expect(ev.id).toBe(ack.id);
    expect(ev.message).toBe("<b>Chào</b> đồ *** & ***!");

    testBannedWords = [];
    await sleep(2100);
    const ack2 = await sendChatAck(a, "scam và từ test");
    expect(ack2.ok).toBe(true);
    expect(ack2.message).toBe("*** và từ test");
    testBannedWords = ["từ test"];
  });

  it("chặn link (kể cả lách control char), >200 ký tự, và gói reject không đốt quota", async () => {
    const a = client({ token: token("chat_rej") });
    await join(a);

    const badLen = await sendChatAck(a, "x".repeat(201));
    expect(badLen).toMatchObject({ ok: false, code: "BAD_CHAT" });

    const badLink = await sendChatAck(a, "htt\u0000ps://evil.com");
    expect(badLink).toMatchObject({ ok: false, code: "LINK_BLOCKED" });

    // Ngay sau các gói reject vẫn gửi được tin hợp lệ mà không dính cooldown
    const okAck = await sendChatAck(a, "tốc độ 1.5 m/s rất mượt");
    expect(okAck.ok).toBe(true);
  });

  it("chặn khi đang bị mute, kick socket đang nối khi BAN và từ chối kết nối lại", async () => {
    modStates.set("chat_mod", {
      accountStatus: "ACTIVE",
      chatMutedUntil: new Date(Date.now() + 60_000),
    });
    const s = client({ token: token("chat_mod") });
    await join(s);
    const mutedAck = await sendChatAck(s, "xin chào");
    expect(mutedAck).toMatchObject({ ok: false, code: "MUTED" });

    // Unmute -> gửi được
    modStates.set("chat_mod", {
      accountStatus: "ACTIVE",
      chatMutedUntil: null,
    });
    const okAck = await sendChatAck(s, "đã mở khóa");
    expect(okAck.ok).toBe(true);

    // BAN -> kick socket đang nối & chặn handshake tiếp theo
    modStates.set("chat_mod", {
      accountStatus: "BANNED",
      chatMutedUntil: null,
    });
    const kickedErr = once<any>(s, RealtimeEvents.COMMAND_ERROR);
    const kickedDisc = once(s, "disconnect");
    rtHandle.kickPlayer("chat_mod");
    expect((await kickedErr).code).toBe("ACCOUNT_BANNED");
    await kickedDisc;

    const recon = client({ token: token("chat_mod") });
    expect((await once<Error>(recon, "connect_error")).message).toMatch(
      /banned/i,
    );
  });

  it("saveLog lỗi thì không broadcast và trả ack lỗi; rời zone lúc đang lưu không broadcast", async () => {
    const a = client({ token: token("chat_err_a") });
    const b = client({ token: token("chat_err_b") });
    await join(a);
    await join(b);

    let gotB = false;
    b.on(RealtimeEvents.CHAT_MESSAGE, () => (gotB = true));
    failNextSave = true;
    const errAck = await sendChatAck(a, "tin bị lỗi DB");
    expect(errAck).toMatchObject({ ok: false, code: "CHAT_SAVE_FAILED" });
    await sleep(80);
    expect(gotB).toBe(false);

    // Đang await saveLog thì rời zone -> không broadcast sang scope
    await sleep(2100);
    saveDelayMs = 120;
    const pendingAck = sendChatAck(a, "tin lúc rời zone");
    await sleep(30);
    a.emit(RealtimeEvents.ZONE_LEAVE);
    const leftAck = await pendingAck;
    saveDelayMs = 0;
    expect(leftAck).toMatchObject({ ok: false, code: "ZONE_CHANGED" });
    await sleep(50);
    expect(gotB).toBe(false);
  });

  it("player:emote phát đúng trong AOI và chặn spam theo cooldown", async () => {
    saved.set("em_a", { zoneId: "z1_xom_cho", x: 20, y: 185 });
    saved.set("em_b", { zoneId: "z1_xom_cho", x: 22, y: 185 });
    saved.set("em_far", { zoneId: "z1_xom_cho", x: 200, y: 185 });
    const a = client({ token: token("em_a") });
    const b = client({ token: token("em_b") });
    const far = client({ token: token("em_far") });
    await join(a);
    await join(b);
    await join(far);

    let farGot = false;
    far.on(RealtimeEvents.PLAYER_EMOTE, () => (farGot = true));
    const gotB = once<any>(b, RealtimeEvents.PLAYER_EMOTE);
    a.emit(RealtimeEvents.PLAYER_EMOTE, {
      code: "blow_kiss",
      clientTimestamp: Date.now(),
    });
    const ev = await gotB;
    expect(ev).toMatchObject({ playerId: "em_a", code: "blow_kiss" });
    await sleep(80);
    expect(farGot).toBe(false);

    // Spam ngay lập tức -> RATE_LIMITED
    const err = once<any>(a, RealtimeEvents.COMMAND_ERROR);
    a.emit(RealtimeEvents.PLAYER_EMOTE, {
      code: "wave",
      clientTimestamp: Date.now(),
    });
    expect((await err).code).toBe("RATE_LIMITED");
  });

  it("P1: DB chuyển BANNED nhưng mất Redis pub/sub vẫn đá socket đang đi và socket đứng yên", async () => {
    const s3 = (await import("node:http")).createServer();
    const states = new Map<string, ChatModerationState>();
    createRealtimeServer(s3, {
      jwtSecret: SECRET,
      origins: ["*"],
      presence,
      checkpoints,
      chat: {
        ...fakeChat,
        getModerationState: async (id) =>
          states.get(id) ?? { accountStatus: "ACTIVE", chatMutedUntil: null },
      },
      rateLimiter: createMemoryChatRateLimiter(),
      banReconcileMs: 60,
    });
    await new Promise<void>((r) => s3.listen(0, r));
    const u3 = `http://localhost:${(s3.address() as AddressInfo).port}`;

    const mover = connect(u3, {
      auth: { token: token("ban_move") },
      transports: ["websocket"],
      forceNew: true,
    });
    const observer = connect(u3, {
      auth: { token: token("ban_obs") },
      transports: ["websocket"],
      forceNew: true,
    });
    const idle = connect(u3, {
      auth: { token: token("ban_idle") },
      transports: ["websocket"],
      forceNew: true,
    });
    sockets.push(mover, observer, idle);
    await join(mover);
    await join(observer);
    await join(idle);

    // Chuyển DB sang BANNED nhưng KHÔNG gọi kickPlayer (giả lập mất pub/sub)
    let obsReceivedMoved = false;
    observer.on(RealtimeEvents.PLAYER_MOVED, (ev: any) => {
      if (ev.id === "ban_move") obsReceivedMoved = true;
    });
    const moverErr = once<any>(mover, RealtimeEvents.COMMAND_ERROR);
    const moverDisc = once(mover, "disconnect");
    const idleErr = once<any>(idle, RealtimeEvents.COMMAND_ERROR);
    const idleDisc = once(idle, "disconnect");

    states.set("ban_move", { accountStatus: "BANNED", chatMutedUntil: null });
    states.set("ban_idle", { accountStatus: "BANNED", chatMutedUntil: null });

    await sleep(80);
    mover.emit(RealtimeEvents.PLAYER_MOVE, {
      targetX: SPAWN_POINT.x + 0.1,
      targetY: SPAWN_POINT.y,
      clientTimestamp: Date.now(),
      sequence: ++seq,
    });

    expect((await moverErr).code).toBe("ACCOUNT_BANNED");
    await moverDisc;
    expect((await idleErr).code).toBe("ACCOUNT_BANNED");
    await idleDisc;
    expect(obsReceivedMoved).toBe(false);
    s3.close();
  });
});


it.each([0, 1, 2, 3])("giới hạn xe từ lúc đứng yên đến tốc độ tối đa bậc %i", engine => {
  const max = vehicleSpeed("car", 100, VEHICLES, { engine });
  const car = VEHICLES.car!;
  expect(max).toBeCloseTo(car.speed * (1 + engine * 0.08));
  const accel = vehicleAcceleration(max, true, upgradedVehicle(car, { engine }).accelMul);
  const first = rideLimit(0, max, accel, 0.5);
  expect(first.distance).toBeCloseTo(max / 2.4 * (1 + engine * 0.2) / 8);
  expect(first.distance * 1.1).toBeLessThan(max * 0.5);
  expect(rideLimit(first.end, max, accel, 3).end).toBeCloseTo(max);
  expect(rideLimit(max, max, accel, 1).distance).toBeCloseTo(max);
});

describe.each(["motorbike", "car"] as const)("mạng di động %s", kind => {
  it.each([0, 3])("tăng ga, phanh và va chạm ở bậc %i", engine => {
    const tune = upgradedVehicle(VEHICLES[kind]!, { engine });
    const car = kind === "car";
    const accel = vehicleAcceleration(tune.speed, car, tune.accelMul);
    const gas = new Set(["KeyW"]);
    const brake = new Set(["KeyS"]);
    const initial = { pos: { x: 0, y: 0 }, rideSpeed: 0, moveCredit: 0 };
    for (const seed of [0, 1, 17, 12345, 98765]) {
      let random = seed;
      let state = initial;
      let velocity = 0;
      let received = 0;
      for (let i = 1; i <= 200; i++) {
        random = (Math.imul(1664525, random) + 1013904223) >>> 0;
        // Seed 0 dồn đúng bốn gói mỗi 200 ms, các seed khác giữ thứ tự qua TCP.
        const now = seed === 0
          ? Math.ceil(i / 4) * 200
          : Math.max(received, i * 50 + (random % 251));
        const braking = i > 60 && i <= 85;
        const input = driveInput(braking ? brake : gas, velocity, 0, 0, tune.speed, car, 0.05, undefined, tune);
        velocity = i === 140 || (braking && velocity <= 0.05) ? 0 : input.velocity;
        const pos = { x: state.pos.x + (velocity ? input.distance : 0), y: 0 };
        const next = movementBudget(state, state.pos, pos, (now - received) / 1000, tune.speed, accel);
        expect(next.valid, `seed ${seed}, packet ${i}`).toBe(true);
        if (i === 85 || i === 140) expect(next.rideSpeed).toBe(0);
        if (i === 60 || i === 139) expect(velocity).toBe(tune.speed);
        state = { ...next, pos };
        received = now;
      }
      expect(velocity).toBe(tune.speed);
    }
    expect(movementBudget(initial, initial.pos, { x: tune.speed * 0.05, y: 0 }, 0.05, tune.speed, accel).valid).toBe(false);
  });
});
