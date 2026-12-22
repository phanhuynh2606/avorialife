import { registerRideHandlers, type RideRuntime } from "./shipper/ride-gateway";
import { startShipperRuntime, type ShipperDuty, type ShipperRuntime } from "./shipper/runtime";
import { randomInt, randomUUID } from "node:crypto";
import { socialAudio } from "./voice";
import type { BotRunner } from "./minigame/bot-worker";
import type http from "node:http";
import { Server } from "socket.io";
import {
  PET_REACTION_EVENT,
  type PetReactionEvent,
  REALTIME_PROTOCOL_VERSION,
  RealtimeEvents,
  ZoneJoinIntentSchema,
  type CommandErrorEvent,
  type PlayerDespawnEvent,
  type PlayerMarriageEvent,
  type RealtimeMarriage,
  type MarriageCelebration,
  type RealtimePlayerState,
  type RealtimeLook,
  type ZoneSnapshotEvent,
} from "@avoria/contracts";
import {
  FUEL_STATIONS,
  LICENSE_CENTER_POI,
  drivingGroundZone,
  drivingGroundWalkable,
  DRIVING_GROUND,
  interiorWalkable,
  applyVehiclesConfig,
  VEHICLE_UPGRADES_CONFIG,
  type VehicleUpgradesConfig,
  SPAWN_POINT,
  interiorOfZone,
  VEHICLES,
  POIS,
  PARK_POI_CODE,
  SHIPPER_PRACTICE_PARK,
  isWalkable,
  zoneAt,
  WEEKLY_BADGE_BOARDS,
  type NameBadge,
  type VehicleCode,
  type VehicleDef,
  type ZoneId,
} from "@avoria/game-config";
import type { ChatRateLimiter } from "./chat-rate-limiter";
import type { ChatStore } from "./chat-store";
import type { ConfigSource, MinigameConfigSource } from "./minigame/config-source";
import { minigamePlayer, registerMinigameHandlers } from "./minigame/gateway";
import { MinigameInvites } from "./minigame/invites";
import { registerInteriorHandlers } from "./interior/gateway";
import { registerChatHandlers } from "./chat/gateway";
import { registerJobHandlers } from "./jobs/gateway";
import type { JobStore } from "./jobs/store";
import { MinigameHub, type MinigameWalletStore } from "./minigame/hub";
import { authenticateSocket, isCurrentSession, type GameSocket, type SocketData, type WalkingPet } from "./socket-auth";
import { createVehicleRuntime, type VehicleStore } from "./vehicles/runtime";
import { createVisitChecks, type VisitStore } from "./zone/visits";
import { createConvoys } from "./zone/convoy";
import { createPillion } from "./zone/pillion";
import { registerMovement } from "./zone/movement";
import { createMoveSender, cellOf, cellRoom, createPositionPublisher, nearbyRooms } from "./zone/area-of-interest";
import { canResumeZone, createZoneResume } from "./zone/resume";

export const PRESENCE_TTL_SECONDS = 60;
// Gia hạn presence tối đa 1 lần / 20 giây thay vì mỗi gói di chuyển (đỡ tải Redis)
const PRESENCE_REFRESH_MS = 20_000;
const PET_PRESENCE_REFRESH_MS = 1000;
const BAN_RECONCILE_MS = 5_000;
// Trần quỹ thời gian di chuyển: đủ nuốt mạng giật ~3 gói, không đủ để tích dồn rồi dịch chuyển xa
const presencePoiCodes = (vehicles: Record<VehicleCode, VehicleDef>) => [...new Set([
  PARK_POI_CODE, LICENSE_CENTER_POI.code, ...Object.keys(FUEL_STATIONS), ...Object.values(vehicles).map((vehicle) => vehicle.soldAt),
])];

/** Phần ioredis mà gateway cần; test truyền bản giả. */
export interface PresenceStore {
  set(key: string, value: string, mode: "EX", ttl: number): Promise<unknown>;
  del(key: string): Promise<unknown>;
}

/** Vị trí cuối bền vững (M16) — Postgres, chỉ ghi khi đổi zone, disconnect và mỗi 60 giây. */
export interface CheckpointStore {
  load(
    playerId: string,
  ): Promise<{ zoneId: string; x: number; y: number } | null>;
  save(
    playerId: string,
    zoneId: ZoneId,
    x: number,
    y: number,
    inCity?: boolean,
  ): Promise<unknown>;
}

export const presenceKey = (playerId: string) => `presence:${playerId}`;

export function createRealtimeServer(
  server: http.Server,
  opts: VisitStore & {
    jwtSecret: string;
    origins: string[];
    presence: PresenceStore;
    shipper?: ShipperRuntime;
    npcRide?: RideRuntime;
    checkpoints: CheckpointStore;
    chat: ChatStore;
    rateLimiter: ChatRateLimiter;
    minigameConfig?: MinigameConfigSource;
    areFriends?(a: string, b: string): Promise<boolean>;
    minigameInviteBlocked?(a: string, b: string): Promise<boolean>;
    minigameWallet?: MinigameWalletStore;
    minigamePlayed?(playerIds: string[]): void;
    onZoneJoin?(playerId: string): void;
    minigameBot?: BotRunner;
    vehicles?: VehicleStore;
    socialConfig?: ConfigSource<{ convoyMaxVehicles: number }>;
    vehicleConfig?: ConfigSource<Record<VehicleCode, VehicleDef>>;
    /** Bản Admin của % nâng cấp: tốc độ trần phải khớp số client đang dùng. */
    vehicleUpgradeConfig?: ConfigSource<VehicleUpgradesConfig>;
    pets?: { load(playerId: string): Promise<WalkingPet | null> };
    /** Làm thêm ngoài phố; bỏ trống thì không mở việc. */
    jobs?: JobStore;
    // Ngoại hình gửi kèm snapshot/spawn để người khác vẽ đúng nhân vật
    looks?: { load(playerId: string): Promise<RealtimeLook | null> };
    loadMarriage?(playerId: string): Promise<RealtimeMarriage | null>;
    guilds?: { load(playerIds: string[]): Promise<Map<string, { tag: string | null; badge: string | null; activeTitleName?: string | null }>> };
    presenceRefreshMs?: number;
    banReconcileMs?: number;
    /** Mã phiên đăng nhập hiện hành (API ghi); token mang mã cũ = máy đã bị máy khác thay. */
    sessionOf?(accountId: string): Promise<string | null>;
  },
) {
  const banReconcileMs = opts.banReconcileMs ?? BAN_RECONCILE_MS;
  const io = new Server<any, any, any, SocketData>(server, {
    cors: { origin: opts.origins, credentials: true },
  });
  // Một người chơi chỉ một kết nối: đăng nhập tab mới thì đá tab cũ
  const online = new Map<string, GameSocket>();
  const zoneResume = createZoneResume();
  let shipperDuty = new Map<string, ShipperDuty>();
  // Huy hiệu BXH tuần trên bảng tên (Vua Shipper + BXH Nông dân, Cung Giải Trí), mỗi người tối đa một
  let nameBadges = new Map<string, NameBadge>();
  if (opts.shipper) {
    const shipper = opts.shipper;
    server.once("close", startShipperRuntime(shipper, (playerId) => {
      const d = online.get(playerId)?.data;
      if (!d?.cityVisit || !d.pos || d.interior) return null;
      return { ...d.pos, cityVisit: d.cityVisit, meters: d.shipperMeters ?? 0, vehicle: d.riding ? d.vehicle ?? null : null };
    }, (playerId, offer) => online.get(playerId)?.emit(RealtimeEvents.SHIPPER_OFFER, offer),
    (playerId) => online.get(playerId)?.emit(RealtimeEvents.SHIPPER_SHIFT_END),
    (playerId) => {
      const d = online.get(playerId)?.data;
      const attemptId = d?.interior?.exam?.id;
      if (!attemptId || !d?.cityVisit || !d.pos || d.zoneId !== drivingGroundZone(playerId, d.interior?.code)) return null;
      return { ...d.pos, attemptId, cityVisit: d.cityVisit, meters: 0, vehicle: d.riding ? d.interior?.exam?.vehicle ?? null : null };
    }, (nextDuty) => {
      const previous = shipperDuty;
      shipperDuty = nextDuty;
      for (const playerId of new Set([...previous.keys(), ...nextDuty.keys()])) {
        const socket = online.get(playerId);
        const before = previous.get(playerId);
        const after = nextDuty.get(playerId);
        if (!socket || (before?.cityVisit === after?.cityVisit && before?.cargoBoxSkin === after?.cargoBoxSkin &&
            before?.tier === after?.tier && before?.passengerVisit === after?.passengerVisit)) continue;
        const d = socket.data;
        if (!d.interior && d.zoneId && d.pos) {
          socket.to(nearbyRooms(d.zoneId, d.pos)).emit(RealtimeEvents.PLAYER_STATE, stateOf(d));
        }
      }
    }, function* () {
      const park = SHIPPER_PRACTICE_PARK;
      for (const [playerId, { data: d }] of online) {
        if (d.cityVisit && d.pos && !d.interior && d.riding && d.vehicle &&
            Math.hypot(d.pos.x - park.x, d.pos.y - park.y) <= park.radius * 2)
          yield [playerId, { ...d.pos, cityVisit: d.cityVisit, meters: d.shipperMeters ?? 0, vehicle: d.vehicle }] as const;
      }
    }, (badges) => {
      const previous = nameBadges;
      nameBadges = badges;
      for (const playerId of new Set([...previous.keys(), ...badges.keys()])) {
        if (previous.get(playerId) === badges.get(playerId)) continue;
        const socket = online.get(playerId);
        const d = socket?.data;
        if (socket && d?.zoneId && d.pos) {
          socket.to(nearbyRooms(d.zoneId, d.pos)).emit(RealtimeEvents.PLAYER_STATE, stateOf(d));
        }
      }
    }, zoneResume.hasCityVisit));
  }
  const setMinigameTimer = (fn: () => void, ms: number) => {
    const timer = setTimeout(fn, ms).unref();
    return () => clearTimeout(timer);
  };
  const minigame =
    opts.minigameConfig &&
    new MinigameHub({
      config: opts.minigameConfig,
      wallet: opts.minigameWallet,
      played: opts.minigamePlayed,
      botMove: opts.minigameBot,
      rooms: (venue) =>
        [...io.of("/").adapter.rooms]
          .flatMap(([id, set]) => {
            const z = interiorOfZone(id);
            return z?.code === venue ? [{ room: z.room, people: set.size }] : [];
          })
          .sort((a, b) => a.room - b.room),
      balanceChanged: (playerId) => online.get(playerId)?.emit(RealtimeEvents.MINIGAME_BALANCE),
      emit: (playerId, view) =>
        online.get(playerId)?.emit(RealtimeEvents.MINIGAME_STATE, view),
      now: Date.now,
      rng: () => randomInt(0x100000000) / 0x100000000,
      setTimer: setMinigameTimer,
    });
  const invites = minigame && opts.minigameConfig && opts.minigameInviteBlocked &&
    new MinigameInvites({
      config: opts.minigameConfig,
      isBlocked: opts.minigameInviteBlocked,
      player: (id) => {
        const socket = online.get(id);
        return socket?.connected ? minigamePlayer(socket) : undefined;
      },
      emit: (id, invite) => online.get(id)?.emit(RealtimeEvents.MINIGAME_INVITE_STATE, invite),
      now: Date.now,
      setTimer: setMinigameTimer,
    }, minigame);
  const audio = minigame && opts.minigameConfig && opts.minigameInviteBlocked && opts.areFriends &&
    socialAudio(online, minigame, opts.minigameConfig, opts.minigameInviteBlocked, opts.areFriends, opts.chat);
  if (audio) server.once("close", audio.close);
  if (minigame) server.once("close", () => minigame.close());
  if (invites) server.once("close", () => invites.close());
  const checkpointWrites = new Map<string, Promise<void>>();
  const isCurrent = (socket: GameSocket, lifecycle: number) =>
    socket.connected && socket.data.lifecycle === lifecycle;
  // Gia hạn presence định kỳ cho người đứng yên ở quầy (tránh hết TTL 60s khi không di chuyển)
  let trackedPoiCodes = presencePoiCodes(VEHICLES);
  let appliedFleet: Record<VehicleCode, VehicleDef> | undefined;
  const syncVehicleConfig = async () => {
    if (opts.vehicleUpgradeConfig) Object.assign(VEHICLE_UPGRADES_CONFIG, await opts.vehicleUpgradeConfig.get());
    if (!opts.vehicleConfig) return;
    const fleet = await opts.vehicleConfig.get();
    if (fleet === appliedFleet) return;
    applyVehiclesConfig(fleet);
    appliedFleet = fleet;
    trackedPoiCodes = presencePoiCodes(fleet);
  };
  let guildRefreshPending = false;
  const refreshTimer = setInterval(() => {
    zoneResume.prune(Date.now());
    void syncVehicleConfig().catch((e) => console.error("[Realtime] Không tải được cấu hình xe:", e));
    for (const s of online.values()) {
      if (s.data.zoneId && s.data.pos) writePresence(s.data);
    }
    const active = [...online.values()].filter(s => s.data.zoneId && s.data.pos);
    if (!opts.guilds || !active.length || guildRefreshPending) return;
    guildRefreshPending = true;
    void opts.guilds.load(active.map(s => s.data.playerId)).then(guilds => {
      for (const s of active) {
        const d = s.data;
        if (!s.connected || !d.zoneId || !d.pos) continue;
        const guild = guilds.get(d.playerId);
        const tag = guild?.tag ?? null;
        const badge = guild?.badge ?? null;
        const title = guild?.activeTitleName ?? null;
        if (d.guildTag === tag && d.guildBadge === badge && d.activeTitleName === title) continue;
        d.activeTitleName = title;
        d.guildTag = tag;
        d.guildBadge = badge;
        s.to(nearbyRooms(d.zoneId, d.pos)).emit(RealtimeEvents.PLAYER_STATE, stateOf(d));
      }
    }).catch(() => undefined).finally(() => { guildRefreshPending = false; });
  }, opts.presenceRefreshMs ?? PRESENCE_REFRESH_MS);
  refreshTimer.unref?.();

  // Đối chiếu sid của socket đang mở và trạng thái BAN khi mất sự kiện pub/sub.
  const reconcileTimer = setInterval(() => {
    const now = Date.now();
    for (const s of online.values()) {
      if (opts.sessionOf) {
        void isCurrentSession(s.data.accountId, s.data.sid, opts.sessionOf)
          .then((current) => {
            if (s.connected && !current) {
              fail(s, "SESSION_REPLACED", "Phiên đăng nhập đã thay đổi");
              s.disconnect(true);
            }
          })
          .catch(() => undefined);
      }
      if (now - s.data.modCheckedAt < banReconcileMs) continue;
      s.data.modCheckedAt = now;
      void opts.chat
        .getModerationState(s.data.playerId)
        .then((mod) => {
          if (s.connected && (!mod || mod.accountStatus !== "ACTIVE")) {
            kickIfBanned(s);
          }
        })
        .catch(() => undefined);
    }
  }, banReconcileMs);
  reconcileTimer.unref?.();
  server.once("close", () => {
    clearInterval(refreshTimer);
    clearInterval(reconcileTimer);
  });

  const fail = (socket: GameSocket, code: string, error: string): void => {
    socket.emit(RealtimeEvents.COMMAND_ERROR, {
      code,
      error,
    } satisfies CommandErrorEvent);
  };

  const kickIfBanned = (socket: GameSocket) => {
    fail(socket, "ACCOUNT_BANNED", "Tài khoản đã bị khóa");
    socket.disconnect(true);
  };

  const stateOf = (d: SocketData): RealtimePlayerState => {
    const badge = nameBadges.get(d.playerId) ?? null;
    return {
      playerId: d.playerId,
      username: d.username,
      x: d.pos?.x ?? null,
      y: d.pos?.y ?? null,
      riding: !!d.riding,
      passengerVehicle: d.passengerVehicle,
      npcRideYaw: d.npcRideYaw,
      shipperOnDuty: !!d.cityVisit && !d.interior && shipperDuty.get(d.playerId)?.cityVisit === d.cityVisit,
      ...(d.riding && d.cityVisit && !d.interior && shipperDuty.get(d.playerId)?.passengerVisit === d.cityVisit
        ? { shipperPassenger: true } : {}),
      shipperCareerTier: !d.interior && shipperDuty.get(d.playerId)?.cityVisit === d.cityVisit
        ? shipperDuty.get(d.playerId)?.tier ?? 0 : 0,
      shipperWeeklyRank: badge?.board === WEEKLY_BADGE_BOARDS.SHIPPER ? badge.rank : null,
      weeklyBadge: badge, activeTitleName: d.activeTitleName,
      shipperCargoBoxSkin: !d.interior && shipperDuty.get(d.playerId)?.cityVisit === d.cityVisit
        ? shipperDuty.get(d.playerId)?.cargoBoxSkin ?? null : null,
      ...(d.riding && d.vehicleYaw !== undefined ? { vehicleYaw: d.vehicleYaw } : {}),
      vehicle: d.riding ? (d.interior?.exam?.vehicle ?? d.vehicle ?? null) : null,
      vehiclePaint: d.riding && !d.interior?.exam ? d.vehiclePaint : undefined,
      vehicleUpgrades: d.riding && !d.interior?.exam ? d.vehicleUpgrades : undefined,
      vehiclePlate: d.riding && !d.interior?.exam ? d.vehiclePlate : undefined,
      guildTag: d.guildTag, guildBadge: d.guildBadge,
      ...(d.look ? { look: { preset: d.look.preset, colors: d.look.colors }, outfit: d.look.outfit } : {}),
      ...(d.marriage ? d.marriage : {}),
      petSpecies: d.interior ? null : d.walkingPet?.species ?? null,
      petName: d.interior ? null : d.walkingPet?.name ?? null,
      petScale: d.interior ? null : d.walkingPet?.scale ?? null,
      petBestie: d.interior ? null : d.walkingPet?.bestie ?? null,
      petAccessory: d.interior ? null : d.walkingPet?.accessory ?? null,
      petId: d.interior ? null : d.walkingPet?.id ?? null,
    };
  };

  const loadWalkingPet = async (socket: GameSocket) => {
    const data = socket.data;
    const version = (data.petLoadVersion ?? 0) + 1;
    data.petLoadVersion = version;
    const pets = opts.pets;
    if (!pets) return false;
    let pet = await pets.load(data.playerId).catch(() => undefined);
    // Read lỗi khác với người chơi chủ động bỏ dắt, nên giữ snapshot đã đọc được.
    if (pet === undefined && data.petLoadVersion === version)
      pet = await pets.load(data.playerId).catch(() => undefined);
    if (data.petLoadVersion !== version || pet === undefined) return false;
    data.walkingPet = pet;
    return true;
  };

  const convoy = createConvoys(opts, fail);
  const pillion = createPillion(opts, fail);
  const { flushFuel, loadVehicle, drainFuel } = createVehicleRuntime(opts.vehicles, (socket, broadcast) => {
    const d = socket.data;
    if (!d.zoneId || !d.pos) return;
    writePresence(d);
    if (broadcast) {
      convoy.move(socket);
      pillion.update(socket);
      socket.to(nearbyRooms(d.zoneId, d.pos)).emit(RealtimeEvents.PLAYER_STATE, stateOf(d));
    }
  });

  const { checkEventVisit, checkDiscovery } = createVisitChecks(opts, PRESENCE_REFRESH_MS,
    (id, event) => online.get(id)?.emit(RealtimeEvents.LANDMARK_DISCOVERED, event));

  const writePresence = (d: SocketData) => {
    d.presenceAt = Date.now();
    checkEventVisit(d, d.presenceAt);
    return opts.presence
      .set(
        presenceKey(d.playerId),
        JSON.stringify(
          d.interior
            ? { zoneId: d.interior.doorZone, x: d.interior.door.x, y: d.interior.door.y, indoors: true, interiorCode: d.interior.code,
                riding: !!d.riding, ...(d.interior.code === DRIVING_GROUND.code && d.pos ? { lobby: d.pos } : {}), ...(d.interior.exam && d.pos && d.zoneId === drivingGroundZone(d.playerId, d.interior.code)
                  ? { exam: { ...d.pos, yaw: d.vehicleYaw, attemptId: d.interior.exam.id, cityVisit: d.cityVisit, vehicle: d.riding ? d.interior.exam.vehicle : null } }
                  : {}) }
            : { zoneId: d.zoneId ?? null, x: d.pos?.x ?? null, y: d.pos?.y ?? null,
                cityVisit: d.cityVisit, riding: !!d.riding, vehicle: d.riding ? d.vehicle : null },
        ),
        "EX",
        PRESENCE_TTL_SECONDS,
      )
      .catch((e) => console.error("[Realtime] presence set failed", e));
  };

  const saveCheckpoint = (d: SocketData, inCity = true) => {
    if (!d.zoneId || !d.pos) return Promise.resolve();
    d.checkpointAt = Date.now();
    // Snapshot before leaveZone/disconnect clears mutable socket state. Serialize per player
    // so a slow, older write cannot overwrite the last position from a newer connection.
    // Thoát game trong phòng: lần sau ra lại phố đứng ở cửa
    const { playerId } = d;
    const zoneId = d.interior?.doorZone ?? (d.zoneId as ZoneId);
    const { x, y } = d.interior?.door ?? d.pos;
    const write = (checkpointWrites.get(playerId) ?? Promise.resolve())
      .catch(() => undefined)
      .then(() => opts.checkpoints.save(playerId, zoneId, x, y, inCity))
      .then(() => undefined);
    checkpointWrites.set(playerId, write);
    const clear = () => {
      if (checkpointWrites.get(playerId) === write)
        checkpointWrites.delete(playerId);
    };
    void write.then(clear, clear);
    void write.catch((e) =>
      console.error("[Realtime] checkpoint save failed", e),
    );
    return write;
  };

  const sendMoves = createMoveSender();
  const setCell = (socket: GameSocket) => {
    const { zoneId, pos } = socket.data;
    const [cx, cy] = cellOf(pos!);
    const room = cellRoom(zoneId!, cx!, cy!);
    if (room === socket.data.cell) return false;
    if (socket.data.cell) socket.leave(socket.data.cell);
    socket.join(room);
    socket.data.cell = room;
    return true;
  };

  const leaveZone = (socket: GameSocket, previous = socket.data.pos) => {
    const zoneId = socket.data.zoneId;
    if (!zoneId) return;
    const target = previous
      ? nearbyRooms(zoneId, previous)
      : zoneId;
    socket.leave(zoneId);
    if (socket.data.cell) socket.leave(socket.data.cell);
    socket.to(target).emit(RealtimeEvents.PLAYER_DESPAWN, {
      playerId: socket.data.playerId,
    } satisfies PlayerDespawnEvent);
    socket.data.zoneId = undefined;
    socket.data.cell = undefined;
  };

  // Vào zone tại vị trí đã có trong socket.data.pos: gửi snapshot (9 ô AOI) cho mình, spawn cho người trong AOI
  const enterZone = async (
    socket: GameSocket,
    zoneId: string,
    lifecycle = socket.data.lifecycle,
  ) => {
    const pos = socket.data.pos;
    if (!pos || !isCurrent(socket, lifecycle)) return;
    const rooms = nearbyRooms(zoneId, pos);
    const others = (await io.in(rooms).fetchSockets()).filter(
      (s) => s.id !== socket.id,
    );
    if (!isCurrent(socket, lifecycle) || !socket.data.pos) return;
    socket.join(zoneId);
    socket.data.zoneId = zoneId;
    if (!socket.data.interior) socket.data.cityVisit ??= randomUUID();
    setCell(socket);
    writePresence(socket.data);
    socket.emit(RealtimeEvents.ZONE_SNAPSHOT, {
      zoneId,
      protocolVersion: REALTIME_PROTOCOL_VERSION,
      self: { x: socket.data.pos!.x, y: socket.data.pos!.y,
        ...(socket.data.riding ? { riding: true, vehicleYaw: socket.data.vehicleYaw } : {}),
        ...(socket.data.marriage ? { marriage: socket.data.marriage } : {}) },
      players: others.map((s) => stateOf(s.data)),
    } satisfies ZoneSnapshotEvent);
    socket.to(rooms).emit(RealtimeEvents.PLAYER_SPAWN, stateOf(socket.data));
  };

  io.use(async (socket, next) => {
    const header = socket.handshake.headers.authorization;
    const token: unknown = socket.handshake.auth?.["token"] ??
      (header?.startsWith("Bearer ") ? header.slice(7) : null);
    let payload: Awaited<ReturnType<typeof authenticateSocket>>;
    try {
      payload = await authenticateSocket(token, opts);
    } catch (error) {
      return next(error instanceof Error ? error : new Error("Authentication service unavailable"));
    }
    socket.data = {
      sid: payload.sid,
      accountId: payload.sub,
      playerId: payload.playerId,
      username: payload.username,
      fuelM: 0,
      chargeUntil: 0,
      fuelUsed: 0,
      lastMoveAt: Date.now(),
      presenceAt: 0,
      checkpointAt: Date.now(),
      modCheckedAt: Date.now(),
      lifecycle: 0,
      joining: false,
    };
    next();
  });

  io.on("connection", (socket: GameSocket) => {
    const { playerId } = socket.data;
    const old = online.get(playerId);
    if (old) {
      // Cùng mã phiên = tab khác cùng trình duyệt (use-single-tab đã khóa tab cũ): chỉ ngắt, không đăng xuất
      if (old.data.sid !== socket.data.sid) fail(old, "SESSION_REPLACED", "Tài khoản vừa đăng nhập ở nơi khác");
      old.disconnect(true);
    }
    online.set(playerId, socket);
    writePresence(socket.data);
    audio?.register(socket);
    if (minigame) registerMinigameHandlers(socket, minigame, invites);
    const jobs = opts.jobs && registerJobHandlers(socket, { store: opts.jobs, fail });
    socket.on(RealtimeEvents.SESSION_PING, (ack: unknown) => {
      if (typeof ack === "function") ack();
    });
    const zoneSize = (zoneId: string) => io.of("/").adapter.rooms.get(zoneId)?.size ?? 0;

    // Ra phố: đứng lại chỗ cũ nếu checkpoint còn hợp lệ, không thì đứng trước Cổng Xóm Vườn
    socket.on(RealtimeEvents.ZONE_JOIN, async (data: unknown) => {
      if (npcRide?.busy()) return;
      const join = ZoneJoinIntentSchema.safeParse(data);
      if (!join.success)
        return fail(
          socket,
          "BAD_JOIN",
          "Hãy tải lại trang để cập nhật phiên bản trò chơi.",
        );
      if (socket.data.zoneId || socket.data.joining)
        return fail(
          socket,
          "ALREADY_IN_ZONE",
          "Đang vào phố hoặc đã ở ngoài phố rồi",
        );
      const lifecycle = ++socket.data.lifecycle;
      socket.data.batchMoves = join.data.batchMoves;
      socket.data.joining = true;
      try {
        try {
          const mod = await opts.chat.getModerationState(playerId);
          if (!isCurrent(socket, lifecycle)) return;
          if (!mod || mod.accountStatus !== "ACTIVE")
            return kickIfBanned(socket);
        } catch {
          if (!isCurrent(socket, lifecycle)) return;
          return fail(
            socket,
            "MODERATION_UNAVAILABLE",
            "Hệ thống kiểm duyệt đang bận",
          );
        }
        const resumed = zoneResume.load(socket.data, join.data.resumeKey);
        let saved: Awaited<ReturnType<CheckpointStore["load"]>> = null;
        try {
          if (!resumed) {
            await checkpointWrites.get(playerId);
            if (!isCurrent(socket, lifecycle)) return;
            saved = await opts.checkpoints.load(playerId);
          }
        } catch {
          if (!isCurrent(socket, lifecycle)) return;
          return fail(
            socket,
            "CHECKPOINT_UNAVAILABLE",
            "Chưa tải được vị trí đã lưu, vui lòng thử lại.",
          );
        }
        if (!isCurrent(socket, lifecycle)) return;
        const at =
          saved && isWalkable(saved) && zoneAt(saved) ? saved : SPAWN_POINT;
        await Promise.all([
          loadVehicle(socket).catch((e) => console.error("[Realtime] Không tải được xe:", e)),
          loadWalkingPet(socket),
          syncVehicleConfig().catch((e) => console.error("[Realtime] Không tải được cấu hình xe:", e)),
        ]);
        // Đọc lại mỗi lần ra phố: đổi đồ ở nhà xong ra phố là người khác thấy đồ mới
        const lookVersion = socket.data.lookVersion;
        const [look, marriage, guilds] = await Promise.all([
          opts.looks?.load(playerId).catch(() => null),
          opts.loadMarriage?.(playerId).catch(() => null),
          opts.guilds?.load([playerId]).catch(() => undefined),
        ]);
        if (!isCurrent(socket, lifecycle)) return;
        const guild = guilds?.get(playerId);
        if (socket.data.lookVersion === lookVersion) socket.data.look = look;
        socket.data.marriage = marriage;
        socket.data.activeTitleName = guild?.activeTitleName ?? null;
        socket.data.guildTag = guild?.tag ?? null;
        socket.data.guildBadge = guild?.badge ?? null;
        const restore = resumed && canResumeZone(resumed, socket.data, zoneSize) ? resumed : undefined;
        const position = restore?.pos ?? resumed?.interior?.door ?? at;
        socket.data.pos = { x: position.x, y: position.y };
        socket.data.interior = restore?.interior;
        socket.data.cityVisit = restore?.cityVisit;
        socket.data.shipperMeters = restore?.shipperMeters;
        socket.data.riding = !!restore?.riding &&
          (!!restore.interior?.exam || (!!socket.data.vehicle && socket.data.vehicle === restore.vehicle &&
          Date.now() >= socket.data.chargeUntil));
        socket.data.vehicleYaw = socket.data.riding ? restore?.vehicleYaw : undefined;
        socket.data.lastMoveAt = Date.now();
        await enterZone(socket, restore?.zoneId ?? zoneAt(position)!, lifecycle);
        if (isCurrent(socket, lifecycle)) {
          socket.data.resumeKey = join.data.resumeKey;
          convoy.join(socket, !!restore);
          zoneResume.clear(playerId);
          saveCheckpoint(socket.data, true);
          if (socket.data.zoneId) opts.onZoneJoin?.(playerId);
        }
      } catch (error) {
        console.error("[Realtime] zone join failed", error);
        if (isCurrent(socket, lifecycle))
          fail(
            socket,
            "JOIN_UNAVAILABLE",
            "Chưa vào được khu phố, vui lòng thử lại.",
          );
      } finally {
        if (socket.data.lifecycle === lifecycle) socket.data.joining = false;
      }
    });

    const publishPosition = createPositionPublisher(socket, {
      stateOf, setCell, leaveZone, enterZone, isCurrent, writePresence, saveCheckpoint,
      sendMoves,
      trackedPoiCodes: () => trackedPoiCodes,
      petRefreshMs: PET_PRESENCE_REFRESH_MS, refreshMs: PRESENCE_REFRESH_MS,
    });
    let rideMovement = Promise.resolve();
    const npcRide = opts.npcRide && registerRideHandlers(socket, opts.npcRide, {
      travel: (pose, passenger) => rideMovement = rideMovement.catch(() => {}).then(async () => {
        const d = socket.data;
        d.npcRideYaw = passenger ? pose.yaw : undefined;
        if (!d.pos || !d.zoneId || !socket.connected) return;
        const prev = d.pos;
        d.pos = { x: pose.x, y: pose.y };
        checkDiscovery(d);
        d.lastMoveAt = Date.now();
        d.moveCredit = 0;
        await publishPosition(prev, d.pos, d.lastMoveAt, d.lifecycle);
        if (!passenger && socket.connected) saveCheckpoint(d);
      }),
      driver: (previous, event) => {
        const rooms = event.pose ? nearbyRooms("city", event.pose) : [];
        const left = previous ? nearbyRooms("city", previous).filter((room) => !rooms.includes(room)) : [];
        if (left.length) socket.to(left).emit(RealtimeEvents.RIDE_DRIVER, { id: event.id, pose: null });
        if (rooms.length) socket.to(rooms).volatile.emit(RealtimeEvents.RIDE_DRIVER, event);
        socket.emit(RealtimeEvents.RIDE_DRIVER, event);
      },
    });
    convoy.register(socket);
    pillion.register(socket, publishPosition, () => !!npcRide?.busy() || !!jobs?.busy() ||
      (!!socket.data.cityVisit && shipperDuty.get(playerId)?.cityVisit === socket.data.cityVisit));
    const waitForMovement = registerMovement(socket, {
      banReconcileMs, shipper: opts.shipper,
      moderation: (id) => opts.chat.getModerationState(id),
      blocked: () => !!socket.data.passengerVehicle || !!npcRide?.busy(),
      fail, kickIfBanned, isCurrent, loadVehicle, flushFuel, checkEventVisit, writePresence,
      onMove: () => { jobs?.onMove(); pillion.update(socket); convoy.move(socket); },
      publishPosition,
    });
    registerInteriorHandlers(socket, {
      blocked: () => !!socket.data.passengerVehicle || !!npcRide?.busy(),
      leaveZone: (s, keepVisit) => {
        convoy.leave(s);
        pillion.update(s, true);
        leaveZone(s);
        if (!keepVisit) s.data.cityVisit = undefined;
        writePresence(s.data);
      },
      enterZone: (s, zoneId, lifecycle) => {
        minigame?.leaveSpectator(playerId, s.data.interior);
        return enterZone(s, zoneId, lifecycle);
      },
      fail,
      examEntry: async (s, destination) => {
        await waitForMovement();
        const d = s.data;
        const license = opts.shipper?.license;
        if (!license || !d.cityVisit) return null;
        const entry = await license.entry(d.playerId, opts.vehicleConfig ? await opts.vehicleConfig.get() : VEHICLES, destination);
        if (!entry || typeof entry === "string") return entry;
        if (!(entry.riding
          ? drivingGroundWalkable(entry.spawn, entry.vehicle, destination)
          : interiorWalkable(destination, entry.spawn)))
          return "Chưa đặt được vị trí vào trung tâm. Hãy thử lại";
        return { ...entry, zoneId: drivingGroundZone(d.playerId, destination) };
      },
      examReturn: async (s, attemptId) =>
        !!await opts.shipper?.license?.canReturn(s.data.playerId, attemptId),
      // shortcut: đếm socket trên process này; nhiều process realtime thì cần đếm qua Redis
      zoneSize,
    });

    // Về nhà (vào cổng): lưu chỗ đứng để lần sau ra phố đứng đúng chỗ

    socket.on(RealtimeEvents.ZONE_LEAVE, () => {
      convoy.leave(socket);
      pillion.update(socket, true);
      minigame?.disconnect(playerId);
      npcRide?.leave();
      socket.data.npcRideYaw = undefined;
      socket.data.resumeKey = undefined;
      zoneResume.clear(playerId);
      socket.data.lifecycle++;
      socket.data.joining = false;
      saveCheckpoint(socket.data, false);
      socket.data.interior = undefined;
      void flushFuel(socket);
      leaveZone(socket);
      socket.data.riding = false;
      socket.data.vehicleYaw = undefined;
      invites?.dismissIncoming(playerId);
      socket.data.pos = undefined;
      socket.data.cityVisit = undefined;
      writePresence(socket.data);
    });

    registerChatHandlers(socket, {
      io,
      chat: opts.chat,
      rateLimiter: opts.rateLimiter,
      fail,
      kickIfBanned,
      nearbyRooms,
    });

    socket.on("disconnect", (reason) => {
      if (reason === "server shutting down") npcRide?.shutdown();
      else npcRide?.leave();
      socket.data.npcRideYaw = undefined;
      jobs?.dispose();
      socket.data.lifecycle++;
      socket.data.joining = false;
      zoneResume.save(socket.data);
      saveCheckpoint(socket.data);
      void flushFuel(socket);
      leaveZone(socket);
      // Socket cũ bị thay thế: không xóa presence của kết nối mới
      if (online.get(playerId) !== socket) return;
      online.delete(playerId);
      minigame?.disconnect(playerId);
      invites?.dismissIncoming(playerId);
      opts.presence
        .del(presenceKey(playerId))
        .catch((e) => console.error("[Realtime] presence del failed", e));
    });
  });

  return {
    io,
    async reloadOutfit(playerId: string) {
      const socket = online.get(playerId);
      if (!socket || !opts.looks) return;
      const version = (socket.data.lookVersion = (socket.data.lookVersion ?? 0) + 1);
      const look = await opts.looks.load(playerId);
      if (!look || online.get(playerId) !== socket || socket.data.lookVersion !== version) return;
      socket.data.look = look;
      if (socket.data.zoneId && socket.data.pos)
        socket
          .to(nearbyRooms(socket.data.zoneId, socket.data.pos))
          .emit(RealtimeEvents.PLAYER_SPAWN, stateOf(socket.data));
    },
    async reloadMarriage(playerId: string) {
      const socket = online.get(playerId);
      if (!socket || !opts.loadMarriage) return;
      const marriage = await opts.loadMarriage(playerId);
      if (online.get(playerId) !== socket || !socket.data.zoneId || !socket.data.pos) return;
      socket.data.marriage = marriage;
      const event = { playerId, marriage } satisfies PlayerMarriageEvent;
      socket.emit(RealtimeEvents.PLAYER_MARRIAGE, event);
      socket.to(nearbyRooms(socket.data.zoneId, socket.data.pos)).emit(RealtimeEvents.PLAYER_MARRIAGE, event);
    },
    celebrateMarriage(event: MarriageCelebration) {
      const park = POIS.find((poi) => poi.code === PARK_POI_CODE);
      const zoneId = park && zoneAt(park.at);
      if (zoneId) io.to(zoneId).emit(RealtimeEvents.MARRIAGE_CELEBRATION, event);
    },
    async flushCheckpoints() {
      // Graceful dev restart/shutdown must also save players who moved less than 60s ago.
      await Promise.all(
        [...online.values()].map((s) => saveCheckpoint(s.data)),
      );
      await Promise.all([...checkpointWrites.values()]);
    },
    async drainCheckpoints() {
      // io.close() xếp các lượt ghi cuối vào hàng đợi trước khi hoàn tất.
      await Promise.all([...checkpointWrites.values(), drainFuel()]);
    },
    /** API vừa mua/đổi/nạp xe: ghi phần đã đốt trước rồi đọc lại xe từ DB. */
    async reloadVehicle(playerId: string) {
      const s = online.get(playerId);
      if (!s) return;
      await loadVehicle(s);
    },
    async reloadWalkingPet(playerId: string) {
      const socket = online.get(playerId);
      if (!socket || !(await loadWalkingPet(socket))) return;
      const { data } = socket;
      if (online.get(playerId) !== socket || data.interior || !data.zoneId || !data.pos) return;
      socket.to(nearbyRooms(data.zoneId, data.pos)).emit(RealtimeEvents.PLAYER_STATE, stateOf(data));
    },
    showPetReaction(event: PetReactionEvent) {
      const socket = online.get(event.playerId);
      const data = socket?.data;
      if (!socket || !data || data.interior || !data.zoneId || !data.pos || data.walkingPet?.id !== event.petId) return;
      const rooms = nearbyRooms(data.zoneId, data.pos);
      (event.trick ? socket.to(rooms) : io.to(rooms)).emit(PET_REACTION_EVENT, event);
    },
    kickPlayer(playerId: string) {
      const s = online.get(playerId);
      if (s) kickIfBanned(s);
    },
  };
}
