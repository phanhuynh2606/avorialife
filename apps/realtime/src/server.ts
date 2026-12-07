import { startShipperRuntime, type ShipperRuntime } from "./shipper/runtime";
import { randomInt, randomUUID } from "node:crypto";
import type { BotRunner } from "./minigame/bot-worker";
import type http from "node:http";
import { Server } from "socket.io";
import {
  PlayerMoveIntentSchema,
  PET_REACTION_EVENT,
  type PetReactionEvent,
  REALTIME_PROTOCOL_VERSION,
  RealtimeEvents,
  ZoneJoinIntentSchema,
  type CommandErrorEvent,
  type MovementCorrectionEvent,
  MOVEMENT_CORRECTION_REASON,
  type PlayerDespawnEvent,
  type PlayerMovedEvent,
  type PlayerMarriageEvent,
  type RealtimeMarriage,
  type MarriageCelebration,
  type RealtimePlayerState,
  type RealtimeLook,
  type VehicleFuelEvent,
  type ZoneSnapshotEvent,
} from "@avoria/contracts";
import {
  validatePlayerMovement,
  type Position,
} from "@avoria/domain";
import {
  FUEL_CONFIG,
  FUEL_STATIONS,
  LICENSE_CENTER_POI,
  drivingGroundZone,
  drivingGroundWalkable,
  applyVehiclesConfig,
  SPAWN_POINT,
  interiorOfZone,
  interiorWalkable,
  VEHICLES,
  WORLD_CONFIG,
  ZONES,
  POIS,
  PARK_POI_CODE,
  isNearPoi,
  isPathWalkable,
  isCityVaultLanding,
  RIDE_HANDLING,
  SHIPPER_PRACTICE_PARK,
  sweepHanoiVehicle,
  vehicleYawDelta,
  isWalkable,
  vehicleSpeed,
  zoneAt,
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

export const PRESENCE_TTL_SECONDS = 60;
// Gia hạn presence tối đa 1 lần / 20 giây thay vì mỗi gói di chuyển (đỡ tải Redis)
const PRESENCE_REFRESH_MS = 20_000;
const PET_PRESENCE_REFRESH_MS = 1000;
const BAN_RECONCILE_MS = 5_000;
// Trần quỹ thời gian di chuyển: đủ nuốt mạng giật ~3 gói, không đủ để tích dồn rồi dịch chuyển xa
const MOVE_CREDIT_MAX_S = 0.5;
const presencePoiCodes = (vehicles: Record<VehicleCode, VehicleDef>) => [...new Set([
  PARK_POI_CODE, LICENSE_CENTER_POI.code, ...Object.keys(FUEL_STATIONS), ...Object.values(vehicles).map((vehicle) => vehicle.soldAt),
])];

/** Phần ioredis mà gateway cần; test truyền bản giả. */
export interface PresenceStore {
  set(key: string, value: string, mode: "EX", ttl: number): Promise<unknown>;
  del(key: string): Promise<unknown>;
}

/** Xe đang chọn của người chơi (Postgres player_vehicles); burn trừ quãng đã chạy, không âm. */
export interface VehicleStore {
  load(
    playerId: string,
  ): Promise<{ kind: VehicleCode; fuelM: number; chargeUntil?: Date | null } | null>;
  burn(playerId: string, kind: VehicleCode, meters: number): Promise<unknown>;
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

const cellOf = (p: Position) => [
  Math.floor(p.x / WORLD_CONFIG.aoiCellSize),
  Math.floor(p.y / WORLD_CONFIG.aoiCellSize),
];
// Ô AOI ngoài phố dùng chung mọi zone để hai người đứng hai bên ranh zone vẫn thấy nhau; phòng trong nhà giữ ô riêng
const cellRoom = (zoneId: string, cx: number, cy: number) =>
  `${zoneId.startsWith("in:") ? zoneId : "city"}:${cx}:${cy}`;
// AOI: ô mình đứng + 8 ô quanh (32 m mỗi ô)
const nearbyRooms = (zoneId: string, p: Position) => {
  const [cx, cy] = cellOf(p);
  const rooms: string[] = [];
  for (let dx = -1; dx <= 1; dx++)
    for (let dy = -1; dy <= 1; dy++)
      rooms.push(cellRoom(zoneId, cx! + dx, cy! + dy));
  return rooms;
};

/** Đã vượt ranh giới zone hiện tại đủ xa chưa; trả zone mới hoặc null. */
function crossedInto(current: ZoneId, p: Position): ZoneId | null {
  const next = zoneAt(p);
  if (!next || next === current) return null;
  const b = ZONES[current].bounds;
  const m = WORLD_CONFIG.zoneSwitchMargin;
  const out =
    p.x < b.x - m ||
    p.x >= b.x + b.w + m ||
    p.y < b.y - m ||
    p.y >= b.y + b.h + m;
  return out ? next : null;
}

export function createRealtimeServer(
  server: http.Server,
  opts: {
    jwtSecret: string;
    origins: string[];
    presence: PresenceStore;
    shipper?: ShipperRuntime;
    recordEventVisit?(playerId: string, poiCode: string, now: Date): Promise<void>;
    checkpoints: CheckpointStore;
    chat: ChatStore;
    rateLimiter: ChatRateLimiter;
    minigameConfig?: MinigameConfigSource;
    minigameInviteBlocked?(a: string, b: string): Promise<boolean>;
    minigameWallet?: MinigameWalletStore;
    minigamePlayed?(playerIds: string[]): void;
    onZoneJoin?(playerId: string): void;
    minigameBot?: BotRunner;
    vehicles?: VehicleStore;
    vehicleConfig?: ConfigSource<Record<VehicleCode, VehicleDef>>;
    pets?: { load(playerId: string): Promise<WalkingPet | null> };
    /** Làm thêm ngoài phố; bỏ trống thì không mở việc. */
    jobs?: JobStore;
    // Ngoại hình gửi kèm snapshot/spawn để người khác vẽ đúng nhân vật
    looks?: { load(playerId: string): Promise<RealtimeLook | null> };
    loadMarriage?(playerId: string): Promise<RealtimeMarriage | null>;
    guilds?: { load(playerIds: string[]): Promise<Map<string, { tag: string; badge: string | null }>> };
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
  let shipperDuty = new Map<string, { cityVisit: string; cargoBoxSkin: string | null; tier: number }>();
  let shipperBadges = new Map<string, number>();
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
      if (!attemptId || !d?.cityVisit || !d.pos || d.zoneId !== drivingGroundZone(playerId)) return null;
      return { ...d.pos, attemptId, cityVisit: d.cityVisit, meters: 0, vehicle: d.riding ? d.vehicle ?? null : null };
    }, (nextDuty) => {
      const previous = shipperDuty;
      shipperDuty = nextDuty;
      for (const playerId of new Set([...previous.keys(), ...nextDuty.keys()])) {
        const socket = online.get(playerId);
        const before = previous.get(playerId);
        const after = nextDuty.get(playerId);
        if (!socket || (before?.cityVisit === after?.cityVisit && before?.cargoBoxSkin === after?.cargoBoxSkin && before?.tier === after?.tier)) continue;
        const d = socket.data;
        if (!d.interior && d.zoneId && d.pos) {
          socket.to(nearbyRooms(d.zoneId, d.pos)).emit(RealtimeEvents.PLAYER_MOVED, {
            ...stateOf(d, false),
            timestamp: Date.now(),
          } satisfies PlayerMovedEvent);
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
      const previous = shipperBadges;
      shipperBadges = badges;
      for (const playerId of new Set([...previous.keys(), ...badges.keys()])) {
        if (previous.get(playerId) === badges.get(playerId)) continue;
        const socket = online.get(playerId);
        const d = socket?.data;
        if (socket && d?.zoneId && d.pos) {
          socket.to(nearbyRooms(d.zoneId, d.pos)).emit(RealtimeEvents.PLAYER_MOVED, {
            ...stateOf(d, false), timestamp: Date.now(),
          } satisfies PlayerMovedEvent);
        }
      }
    }));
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
  if (minigame) server.once("close", () => minigame.close());
  if (invites) server.once("close", () => invites.close());
  const checkpointWrites = new Map<string, Promise<void>>();
  const fuelWrites = new Map<string, Promise<void>>();
  const isCurrent = (socket: GameSocket, lifecycle: number) =>
    socket.connected && socket.data.lifecycle === lifecycle;
  // Gia hạn presence định kỳ cho người đứng yên ở quầy (tránh hết TTL 60s khi không di chuyển)
  let trackedPoiCodes = presencePoiCodes(VEHICLES);
  let appliedFleet: Record<VehicleCode, VehicleDef> | undefined;
  const syncVehicleConfig = async () => {
    if (!opts.vehicleConfig) return;
    const fleet = await opts.vehicleConfig.get();
    if (fleet === appliedFleet) return;
    applyVehiclesConfig(fleet);
    appliedFleet = fleet;
    trackedPoiCodes = presencePoiCodes(fleet);
  };
  let guildRefreshPending = false;
  const refreshTimer = setInterval(() => {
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
        if (d.guildTag === tag && d.guildBadge === badge) continue;
        d.guildTag = tag;
        d.guildBadge = badge;
        s.to(nearbyRooms(d.zoneId, d.pos)).emit(RealtimeEvents.PLAYER_SPAWN, stateOf(d));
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

  const stateOf = (d: SocketData, metadata = true): RealtimePlayerState => ({
    playerId: d.playerId,
    username: d.username,
    x: d.pos?.x ?? null,
    y: d.pos?.y ?? null,
    riding: !!d.riding,
    shipperOnDuty: !!d.cityVisit && !d.interior && shipperDuty.get(d.playerId)?.cityVisit === d.cityVisit,
    shipperCareerTier: !d.interior && shipperDuty.get(d.playerId)?.cityVisit === d.cityVisit
      ? shipperDuty.get(d.playerId)?.tier ?? 0 : 0,
    shipperWeeklyRank: shipperBadges.get(d.playerId) ?? null,
    shipperCargoBoxSkin: !d.interior && shipperDuty.get(d.playerId)?.cityVisit === d.cityVisit
      ? shipperDuty.get(d.playerId)?.cargoBoxSkin ?? null : null,
    ...(d.riding && d.vehicleYaw !== undefined ? { vehicleYaw: d.vehicleYaw } : {}),
    vehicle: d.riding ? (d.vehicle ?? null) : null,
    ...(metadata ? { guildTag: d.guildTag, guildBadge: d.guildBadge } : {}),
    ...(metadata && d.look ? { look: d.look } : {}),
    ...(metadata && d.marriage ? d.marriage : {}),
    petSpecies: d.interior ? null : d.walkingPet?.species ?? null,
    petName: d.interior ? null : d.walkingPet?.name ?? null,
    petScale: d.interior ? null : d.walkingPet?.scale ?? null,
    petBestie: d.interior ? null : d.walkingPet?.bestie ?? null,
    petAccessory: d.interior ? null : d.walkingPet?.accessory ?? null,
    petId: d.interior ? null : d.walkingPet?.id ?? null,
  });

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

  const fuelEvent = (d: SocketData): VehicleFuelEvent => ({
    kind: d.vehicle ?? null,
    fuelM: d.fuelM,
    chargeUntil: d.chargeUntil ? new Date(d.chargeUntil).toISOString() : null,
  });

  const flushFuel = (socket: GameSocket) => {
    const { playerId, vehicle, fuelUsed } = socket.data;
    const vehicles = opts.vehicles;
    const pending = fuelWrites.get(playerId) ?? Promise.resolve();
    if (!vehicle || fuelUsed <= 0 || !vehicles) return pending;

    socket.data.fuelUsed = 0;
    socket.emit(RealtimeEvents.VEHICLE_FUEL, fuelEvent(socket.data));
    // Lần đọc xe mới phải chờ cả lượt ghi còn chạy từ socket trước.
    const write = pending
      .then(() => vehicles.burn(playerId, vehicle, fuelUsed))
      .then(() => undefined)
      .catch((error) => console.error("[Realtime] fuel burn failed", error));
    fuelWrites.set(playerId, write);
    void write.then(() => {
      if (fuelWrites.get(playerId) === write) fuelWrites.delete(playerId);
    });
    return write;
  };

  const loadVehicle = async (socket: GameSocket) => {
    if (!opts.vehicles) return;
    const d = socket.data;
    const version = (d.vehicleLoadVersion ?? 0) + 1;
    d.vehicleLoadVersion = version;
    d.vehicleLoading = true;
    try {
      await flushFuel(socket);
      const v = await opts.vehicles.load(d.playerId);
      if (d.vehicleLoadVersion !== version || !socket.connected) return;
      const chargeUntil = v?.chargeUntil?.getTime() ?? 0;
      const changed = d.vehicle !== v?.kind;
      const pose = d.pos && { ...d.pos, yaw: d.vehicleYaw ?? 0 };
      // Đổi xe khi ngồi yên không nhất thiết tạo gói di chuyển mới từ client.
      const canKeepRiding =
        d.riding && changed && v && pose && !d.interior &&
        !sweepHanoiVehicle(pose, pose, v.kind).hit;
      const dismounted =
        d.riding && (chargeUntil > Date.now() || (changed && !canKeepRiding));
      if (changed) void flushFuel(socket);
      if (dismounted) {
        d.riding = false;
        d.vehicleYaw = undefined;
      }
      d.vehicle = v?.kind ?? null;
      d.fuelM = Math.max(0, (v?.fuelM ?? 0) - d.fuelUsed);
      d.chargeUntil = chargeUntil;
      socket.emit(RealtimeEvents.VEHICLE_FUEL, fuelEvent(d));
      if (!d.zoneId || !d.pos) return;
      writePresence(d);
      if (dismounted || (changed && d.riding)) {
        socket.to(nearbyRooms(d.zoneId, d.pos)).emit(RealtimeEvents.PLAYER_MOVED, {
          ...stateOf(d, false),
          timestamp: Date.now(),
        } satisfies PlayerMovedEvent);
      }
    } finally {
      if (d.vehicleLoadVersion === version) d.vehicleLoading = false;
    }
  };

  const checkEventVisit = (d: SocketData, now: number) => {
    if (!opts.recordEventVisit || !d.zoneId || !d.pos || d.interior) return;
    const position = d.pos;
    for (const poi of POIS) {
      if (
        Math.abs(position.x - poi.at.x) > poi.radius ||
        Math.abs(position.y - poi.at.y) > poi.radius
      ) continue;
      const checks = (d.eventVisitChecks ??= new Map());
      if ((checks.get(poi.code) ?? 0) > now || !isNearPoi(position, poi.code)) continue;
      checks.set(poi.code, now + PRESENCE_REFRESH_MS);
      void opts.recordEventVisit(d.playerId, poi.code, new Date(now)).catch(
        (error) => console.error("[Realtime] Không ghi được lượt ghé sự kiện:", error),
      );
    }
  };

  const writePresence = (d: SocketData) => {
    d.presenceAt = Date.now();
    checkEventVisit(d, d.presenceAt);
    opts.presence
      .set(
        presenceKey(d.playerId),
        JSON.stringify(
          d.interior
            ? { zoneId: d.interior.doorZone, x: d.interior.door.x, y: d.interior.door.y, indoors: true, interiorCode: d.interior.code,
                ...(d.interior.exam && d.pos && d.zoneId === drivingGroundZone(d.playerId)
                  ? { exam: { ...d.pos, attemptId: d.interior.exam.id, cityVisit: d.cityVisit, vehicle: d.riding ? d.vehicle : null } }
                  : {}) }
            : { zoneId: d.zoneId ?? null, x: d.pos?.x ?? null, y: d.pos?.y ?? null,
                cityVisit: d.cityVisit, vehicle: d.riding ? d.vehicle : null },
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

  const leaveZone = (socket: GameSocket) => {
    const zoneId = socket.data.zoneId;
    if (!zoneId) return;
    const target = socket.data.pos
      ? nearbyRooms(zoneId, socket.data.pos)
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
    if (minigame) registerMinigameHandlers(socket, minigame, invites);
    const jobs = opts.jobs && registerJobHandlers(socket, { store: opts.jobs, fail });

    // Ra phố: đứng lại chỗ cũ nếu checkpoint còn hợp lệ, không thì đứng trước Cổng Xóm Vườn
    socket.on(RealtimeEvents.ZONE_JOIN, async (data: unknown) => {
      if (!ZoneJoinIntentSchema.safeParse(data).success)
        return fail(
          socket,
          "BAD_JOIN",
          `zone:join cần protocolVersion ${REALTIME_PROTOCOL_VERSION}`,
        );
      if (socket.data.zoneId || socket.data.joining)
        return fail(
          socket,
          "ALREADY_IN_ZONE",
          "Đang vào phố hoặc đã ở ngoài phố rồi",
        );
      const lifecycle = ++socket.data.lifecycle;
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
        let saved: Awaited<ReturnType<CheckpointStore["load"]>>;
        try {
          await checkpointWrites.get(playerId);
          if (!isCurrent(socket, lifecycle)) return;
          saved = await opts.checkpoints.load(playerId);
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
        const [look, marriage, guilds] = await Promise.all([
          opts.looks?.load(playerId).catch(() => null),
          opts.loadMarriage?.(playerId).catch(() => null),
          opts.guilds?.load([playerId]).catch(() => undefined),
        ]);
        if (!isCurrent(socket, lifecycle)) return;
        const guild = guilds?.get(playerId);
        socket.data.look = look;
        socket.data.marriage = marriage;
        socket.data.guildTag = guild?.tag ?? null;
        socket.data.guildBadge = guild?.badge ?? null;
        socket.data.pos = { x: at.x, y: at.y };
        socket.data.riding = false;
        socket.data.vehicleYaw = undefined;
        socket.data.lastMoveAt = Date.now();
        await enterZone(socket, zoneAt(at)!, lifecycle);
        if (isCurrent(socket, lifecycle)) {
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

    registerInteriorHandlers(socket, {
      leaveZone: (s, keepVisit) => {
        leaveZone(s);
        if (!keepVisit) s.data.cityVisit = undefined;
        writePresence(s.data);
      },
      enterZone,
      fail,
      examEntry: async (s) => {
        const d = s.data;
        const vehicle = d.vehicle;
        const license = opts.shipper?.license;
        if (!license || !vehicle || !d.riding || !d.cityVisit || Date.now() < d.chargeUntil) return null;
        const entry = await license.entry(d.playerId, vehicle, opts.vehicleConfig ? await opts.vehicleConfig.get() : VEHICLES);
        if (!entry || d.vehicle !== vehicle || !d.riding || Date.now() < d.chargeUntil ||
          !drivingGroundWalkable(entry.spawn, vehicle)) return null;
        return { ...entry, vehicle, zoneId: drivingGroundZone(d.playerId) };
      },
      // shortcut: đếm socket trên process này; nhiều process realtime thì cần đếm qua Redis
      zoneSize: (zoneId) => io.of("/").adapter.rooms.get(zoneId)?.size ?? 0,
    });

    // Về nhà (vào cổng): lưu chỗ đứng để lần sau ra phố đứng đúng chỗ

    socket.on(RealtimeEvents.ZONE_LEAVE, () => {
      socket.data.lifecycle++;
      socket.data.joining = false;
      saveCheckpoint(socket.data, false);
      socket.data.interior = undefined;
      void flushFuel(socket);
      leaveZone(socket);
      invites?.dismissIncoming(playerId);
      socket.data.pos = undefined;
      socket.data.cityVisit = undefined;
      writePresence(socket.data);
    });

    socket.on(RealtimeEvents.PLAYER_MOVE, async (data: unknown) => {
      const parse = PlayerMoveIntentSchema.safeParse(data);
      if (!parse.success)
        return fail(socket, "BAD_MOVE", "Gói di chuyển không hợp lệ");
      const d = socket.data;
      if (!d.zoneId || !d.pos)
        return fail(socket, "NOT_IN_ZONE", "Chưa ra phố");
      const { targetX, targetY, sequence } = parse.data;
      const target = { x: targetX, y: targetY };
      const lifecycle = d.lifecycle;
      const checkedAt = Date.now();
      // Đối chiếu trạng thái BAN từ DB nếu đã quá ngưỡng banReconcileMs (chống sót socket khi mất pub/sub)
      if (checkedAt - d.modCheckedAt >= banReconcileMs) {
        let mod;
        try {
          mod = await opts.chat.getModerationState(playerId);
        } catch {
          return fail(
            socket,
            "MODERATION_UNAVAILABLE",
            "Hệ thống kiểm duyệt đang bận",
          );
        }
        if (!isCurrent(socket, lifecycle) || !d.pos || !d.zoneId) return;
        d.modCheckedAt = checkedAt;
        if (!mod || mod.accountStatus !== "ACTIVE") {
          return kickIfBanned(socket);
        }
      }
      if (!isCurrent(socket, lifecycle) || !d.pos || !d.zoneId) return;
      // Compute against the latest accepted state AFTER async lookups. Each packet only
      // spends actual server time since the last accepted move, never a free 50ms slice.
      const now = Date.now();
      // Quỹ thời gian: 2 gói đến sát nhau (gửi 150ms/gói nhưng mạng dồn) được dùng phần dư của gói trước,
      // tính trung bình vẫn không nhanh hơn tốc độ cho phép; trước đây gói dồn bị kéo lùi làm xe khựng
      const elapsed = Math.min(Math.max((now - d.lastMoveAt) / 1000, 0) + (d.moveCredit ?? 0), 1.5);
      const distance = Math.hypot(target.x - d.pos.x, target.y - d.pos.y);
      // Xe đang cắm sạc chưa đi được
      const inside = d.interior?.code;
      const examId = d.interior?.exam?.id;
      const riding =
        (!inside || !!examId) && !!parse.data.riding && !!d.vehicle && Date.now() >= d.chargeUntil;
      // Xe hết xăng chỉ được dắt bộ, nhưng vẫn cho chạy bộ như người đi bộ
      const pet = inside ? null : d.walkingPet;
      const walkBonus = pet?.fedUntil && pet.fedUntil.getTime() > now ? pet.walkSpeedBonus : 0;
      const footSpeed = Math.max(WORLD_CONFIG.runSpeed, WORLD_CONFIG.walkSpeed * (1 + walkBonus));
      const speed = riding ? Math.min(vehicleSpeed(d.vehicle!, d.fuelM),
        inside ? Infinity : opts.shipper?.speedLimit?.(d.playerId) ?? Infinity) : footSpeed;
      const speedOk =
        distance === 0 ||
        (elapsed > 0 &&
          validatePlayerMovement(d.pos, target, elapsed, speed).valid);
      const vehicleYaw = riding
        ? parse.data.vehicleYaw ?? (distance > 0 ? Math.atan2(target.x - d.pos.x, target.y - d.pos.y) : (d.vehicleYaw ?? 0))
        : undefined;
      const fromYaw = d.riding ? d.vehicleYaw ?? vehicleYaw : vehicleYaw;
      const turnRate = d.vehicle && VEHICLES[d.vehicle]?.kind === "car"
        ? RIDE_HANDLING.turnRate.car : RIDE_HANDLING.turnRate.twoWheels;
      const turnOk = fromYaw === undefined || vehicleYaw === undefined || parse.data.vehicleYaw === undefined ||
        Math.abs(vehicleYawDelta(fromYaw, vehicleYaw)) <= Math.max(0.1, elapsed * turnRate);
      const pathOk = speedOk && turnOk && (parse.data.vault
        ? !inside && !riding && !d.riding && isCityVaultLanding(d.pos, target)
        : inside
        ? examId && riding
          ? drivingGroundWalkable(d.pos, d.vehicle!) && drivingGroundWalkable(target, d.vehicle!)
          : interiorWalkable(inside, d.pos, 0.3, d.interior!.room) && interiorWalkable(inside, target, 0.3, d.interior!.room)
        : vehicleYaw !== undefined && fromYaw !== undefined
          ? !sweepHanoiVehicle({ ...d.pos, yaw: fromYaw }, { ...target, yaw: vehicleYaw }, d.vehicle!).hit
          : isPathWalkable(d.pos, target));
      if (!pathOk) {
        if (!inside && speedOk && turnOk && riding && !parse.data.vault && d.cityVisit) {
          void opts.shipper?.collided(d.playerId, now)
            .catch((error) => console.error("[Realtime] Không ghi được va chạm Shipper:", error));
        }
        socket.emit(RealtimeEvents.MOVEMENT_CORRECTION, {
          x: d.pos.x,
          y: d.pos.y,
          sequence,
          reason: !speedOk ? MOVEMENT_CORRECTION_REASON.SPEED
            : !turnOk ? MOVEMENT_CORRECTION_REASON.TURN : MOVEMENT_CORRECTION_REASON.COLLISION,
          ...(parse.data.vehicleYaw !== undefined ? { riding: !!d.riding, vehicleYaw: d.vehicleYaw } : {}),
        } satisfies MovementCorrectionEvent);
        return;
      }
      const prevPos = d.pos;
      d.pos = target;
      checkEventVisit(d, now);
      d.lastMoveAt = now;
      d.moveCredit = Math.min(Math.max(elapsed - distance / (speed * 1.1), 0), MOVE_CREDIT_MAX_S);
      if (!inside) {
        d.shipperMeters = (d.shipperMeters ?? 0) + distance;
        if (distance > 0 && d.cityVisit) {
          void opts.shipper?.moved(d.playerId, {
            ...target, at: now, meters: d.shipperMeters, cityVisit: d.cityVisit,
          }).catch((error) => console.error("[Realtime] Không ghi được chuyển động ngoài phố:", error));
        }
      } else if (examId && d.cityVisit && (distance > 0 || d.riding !== riding)) {
        opts.shipper?.license?.moved(d.playerId, { ...target, at: now, meters: 0, cityVisit: d.cityVisit, attemptId: examId }, riding ? d.vehicle ?? null : null);
      }
      if (d.riding !== riding) {
        d.riding = riding;
        writePresence(d);
      }
      d.vehicleYaw = vehicleYaw;
      jobs?.onMove();
      if (riding && (VEHICLES[d.vehicle!]?.energy ?? "none") !== "none" && d.fuelM > 0) {
        const used = Math.min(distance, d.fuelM);
        d.fuelM -= used;
        d.fuelUsed += used;
        if (!d.vehicleLoading && (d.fuelUsed >= FUEL_CONFIG.flushEveryM || d.fuelM <= 0))
          void flushFuel(socket);
      }

      const next = inside ? null : crossedInto(d.zoneId as ZoneId, target);
      if (next) {
        // Liền mạch: giữ nguyên vị trí, chỉ đổi nhóm người nhận (trễ chuyển zone 0 giây)
        saveCheckpoint(d);
        leaveZone(socket);
        await enterZone(socket, next, lifecycle);
        return;
      }
      if (setCell(socket)) {
        const oldRooms = nearbyRooms(d.zoneId, prevPos);
        const newRooms = nearbyRooms(d.zoneId, target);
        const oldSet = new Set(oldRooms);
        const newSet = new Set(newRooms);
        const left = oldRooms.filter((r) => !newSet.has(r));
        const entered = newRooms.filter((r) => !oldSet.has(r));
        if (left.length) {
          socket.to(left).emit(RealtimeEvents.PLAYER_DESPAWN, {
            playerId: d.playerId,
          } satisfies PlayerDespawnEvent);
          const leftSockets = await io.in(left).fetchSockets();
          if (!isCurrent(socket, lifecycle) || !d.pos || !d.zoneId) return;
          for (const s of leftSockets)
            if (s.id !== socket.id)
              socket.emit(RealtimeEvents.PLAYER_DESPAWN, {
                playerId: s.data.playerId,
              } satisfies PlayerDespawnEvent);
        }
        if (entered.length) {
          socket.to(entered).emit(RealtimeEvents.PLAYER_SPAWN, stateOf(d));
          const enteredSockets = await io.in(entered).fetchSockets();
          if (!isCurrent(socket, lifecycle) || !d.pos || !d.zoneId) return;
          for (const s of enteredSockets)
            if (s.id !== socket.id)
              socket.emit(RealtimeEvents.PLAYER_SPAWN, stateOf(s.data));
        }
      }
      if (now - d.presenceAt > (d.walkingPet && !inside ? PET_PRESENCE_REFRESH_MS : PRESENCE_REFRESH_MS) ||
          (!inside && trackedPoiCodes.some(
            (code) => isNearPoi(prevPos, code) !== isNearPoi(target, code),
          )))
        writePresence(d);
      if (now - d.checkpointAt > WORLD_CONFIG.checkpointIntervalSeconds * 1000)
        saveCheckpoint(d);
      socket
        .to(nearbyRooms(d.zoneId, target))
        .emit(RealtimeEvents.PLAYER_MOVED, {
          ...stateOf(d, false),
          timestamp: now,
        } satisfies PlayerMovedEvent);
    });

    registerChatHandlers(socket, {
      io,
      chat: opts.chat,
      rateLimiter: opts.rateLimiter,
      fail,
      kickIfBanned,
      nearbyRooms,
    });

    socket.on("disconnect", () => {
      jobs?.dispose();
      socket.data.lifecycle++;
      socket.data.joining = false;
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
      await Promise.all([...checkpointWrites.values(), ...fuelWrites.values()]);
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
      socket.to(nearbyRooms(data.zoneId, data.pos)).emit(RealtimeEvents.PLAYER_MOVED, {
        ...stateOf(data),
        look: undefined,
        timestamp: Date.now(),
      } satisfies PlayerMovedEvent);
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
