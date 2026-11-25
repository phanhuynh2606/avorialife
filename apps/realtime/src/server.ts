import { randomInt } from "node:crypto";
import type { BotRunner } from "./minigame/bot-worker";
import type http from "node:http";
import { Server, Socket } from "socket.io";
import jwt from "jsonwebtoken";
import {
  ChatSendIntentSchema,
  PlayerEmoteIntentSchema,
  PlayerMoveIntentSchema,
  REALTIME_PROTOCOL_VERSION,
  RealtimeEvents,
  ZoneJoinIntentSchema,
  type ChatMessageEvent,
  type ChatSendAck,
  type CommandErrorEvent,
  type MovementCorrectionEvent,
  type PlayerDespawnEvent,
  type PlayerEmoteEvent,
  type PlayerMovedEvent,
  type RealtimePlayerState,
  type RealtimeLook,
  type VehicleFuelEvent,
  type ZoneSnapshotEvent,
} from "@avoria/contracts";
import {
  prepareChatMessage,
  validatePlayerMovement,
  type Position,
} from "@avoria/domain";
import {
  FUEL_CONFIG,
  SPAWN_POINT,
  interiorOfZone,
  interiorWalkable,
  VEHICLES,
  WORLD_CONFIG,
  ZONES,
  isPathWalkable,
  isWalkable,
  pushingInWalkingStreet,
  rideSpeedAt,
  zoneAt,
  type VehicleCode,
  type ZoneId,
} from "@avoria/game-config";
import type { ChatRateLimiter } from "./chat-rate-limiter";
import type { ChatStore } from "./chat-store";
import type { MinigameConfigSource } from "./minigame/config-source";
import { registerMinigameHandlers } from "./minigame/gateway";
import { registerInteriorHandlers } from "./interior/gateway";
import { MinigameHub, type MinigameWalletStore } from "./minigame/hub";

export const PRESENCE_TTL_SECONDS = 60;
// Gia hạn presence tối đa 1 lần / 20 giây thay vì mỗi gói di chuyển (đỡ tải Redis)
const PRESENCE_REFRESH_MS = 20_000;
const BAN_RECONCILE_MS = 5_000;
const CHAT_INGRESS_WINDOW_MS = 5_000;
const CHAT_INGRESS_MAX = 15;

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

interface SocketData {
  accountId: string;
  playerId: string;
  username: string;
  // vùng phố ZoneId hoặc phòng trong nhà "in:<mã>"
  zoneId?: string;
  pos?: Position;
  /** Đang trong phòng nào; door = chỗ cửa ngoài phố (presence/checkpoint dùng chỗ này). */
  interior?: { code: string; room: number; door: Position; doorZone: ZoneId };
  cell?: string;
  vehicle?: VehicleCode | null;
  fuelM: number;
  // Epoch ms; tới giờ này xe mới sạc xong (0 = không sạc)
  chargeUntil: number;
  // Quãng đã chạy chưa ghi DB (gom theo FUEL_CONFIG.flushEveryM)
  fuelUsed: number;
  riding?: boolean;
  look?: RealtimeLook | null;
  lastMoveAt: number;
  presenceAt: number;
  checkpointAt: number;
  modCheckedAt: number;
  chatIngress?: number[];
  lifecycle: number;
  joining: boolean;
}
type GameSocket = Socket<any, any, any, SocketData>;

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

function formatMuteRemaining(until: Date, nowMs: number): string {
  const sec = Math.max(1, Math.ceil((until.getTime() - nowMs) / 1000));
  if (sec < 60) return `Bạn đang bị khóa chat (còn ${sec} giây)`;
  const min = Math.ceil(sec / 60);
  return `Bạn đang bị khóa chat (còn ${min} phút)`;
}

export function createRealtimeServer(
  server: http.Server,
  opts: {
    jwtSecret: string;
    origins: string[];
    presence: PresenceStore;
    checkpoints: CheckpointStore;
    chat: ChatStore;
    rateLimiter: ChatRateLimiter;
    minigameConfig?: MinigameConfigSource;
    minigameWallet?: MinigameWalletStore;
    minigamePlayed?(playerIds: string[]): void;
    minigameBot?: BotRunner;
    vehicles?: VehicleStore;
    // Ngoại hình gửi kèm snapshot/spawn để người khác vẽ đúng nhân vật
    looks?: { load(playerId: string): Promise<RealtimeLook | null> };
    presenceRefreshMs?: number;
    banReconcileMs?: number;
  },
) {
  const banReconcileMs = opts.banReconcileMs ?? BAN_RECONCILE_MS;
  const io = new Server<any, any, any, SocketData>(server, {
    cors: { origin: opts.origins, credentials: true },
  });
  // Một người chơi chỉ một kết nối: đăng nhập tab mới thì đá tab cũ
  const online = new Map<string, GameSocket>();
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
      setTimer: (fn, ms) => {
        const timer = setTimeout(fn, ms).unref();
        return () => clearTimeout(timer);
      },
    });
  if (minigame) server.once("close", () => minigame.close());
  const checkpointWrites = new Map<string, Promise<void>>();
  const isCurrent = (socket: GameSocket, lifecycle: number) =>
    socket.connected && socket.data.lifecycle === lifecycle;
  // Gia hạn presence định kỳ cho người đứng yên ở quầy (tránh hết TTL 60s khi không di chuyển)
  const refreshTimer = setInterval(() => {
    for (const s of online.values()) {
      if (s.data.zoneId && s.data.pos) writePresence(s.data);
    }
  }, opts.presenceRefreshMs ?? PRESENCE_REFRESH_MS);
  refreshTimer.unref?.();

  // Đối chiếu DB định kỳ để thu hồi socket bị BAN ngay cả khi mất sự kiện Redis pub/sub (P1)
  const reconcileTimer = setInterval(() => {
    const now = Date.now();
    for (const s of online.values()) {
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

  const stateOf = (d: SocketData): RealtimePlayerState => ({
    playerId: d.playerId,
    username: d.username,
    x: d.pos?.x ?? null,
    y: d.pos?.y ?? null,
    riding: !!d.riding,
    vehicle: d.riding ? (d.vehicle ?? null) : null,
    ...(d.look ? { look: d.look } : {}),
  });

  const fuelEvent = (d: SocketData): VehicleFuelEvent => ({
    kind: d.vehicle ?? null,
    fuelM: d.fuelM,
    chargeUntil: d.chargeUntil ? new Date(d.chargeUntil).toISOString() : null,
  });

  // Ghi phần nhiên liệu đã đốt rồi báo mức mới cho chính người chơi
  const flushFuel = (socket: GameSocket) => {
    const d = socket.data;
    const used = d.fuelUsed;
    d.fuelUsed = 0;
    if (!d.vehicle || used <= 0) return Promise.resolve();
    socket.emit(RealtimeEvents.VEHICLE_FUEL, fuelEvent(d));
    return Promise.resolve(opts.vehicles?.burn(d.playerId, d.vehicle, used))
      .then(() => undefined)
      .catch((e) => console.error("[Realtime] fuel burn failed", e));
  };

  const loadVehicle = async (socket: GameSocket) => {
    const v = await opts.vehicles?.load(socket.data.playerId).catch(() => null);
    socket.data.vehicle = v?.kind ?? null;
    socket.data.fuelM = v?.fuelM ?? 0;
    socket.data.chargeUntil = v?.chargeUntil?.getTime() ?? 0;
    socket.emit(RealtimeEvents.VEHICLE_FUEL, fuelEvent(socket.data));
  };

  const writePresence = (d: SocketData) => {
    d.presenceAt = Date.now();
    opts.presence
      .set(
        presenceKey(d.playerId),
        JSON.stringify(
          d.interior
            ? { zoneId: d.interior.doorZone, x: d.interior.door.x, y: d.interior.door.y }
            : { zoneId: d.zoneId ?? null, x: d.pos?.x ?? null, y: d.pos?.y ?? null },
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
    setCell(socket);
    writePresence(socket.data);
    socket.emit(RealtimeEvents.ZONE_SNAPSHOT, {
      zoneId,
      protocolVersion: REALTIME_PROTOCOL_VERSION,
      self: { x: socket.data.pos!.x, y: socket.data.pos!.y },
      players: others.map((s) => stateOf(s.data)),
    } satisfies ZoneSnapshotEvent);
    socket.to(rooms).emit(RealtimeEvents.PLAYER_SPAWN, stateOf(socket.data));
  };

  io.use(async (socket, next) => {
    const header = socket.handshake.headers.authorization;
    const token =
      socket.handshake.auth?.["token"] ||
      (header?.startsWith("Bearer ") ? header.slice(7) : null);
    if (!token) return next(new Error("Authentication token required"));
    let payload: { sub: string; playerId: string; username: string };
    try {
      payload = jwt.verify(token, opts.jwtSecret) as {
        sub: string;
        playerId: string;
        username: string;
      };
    } catch {
      return next(new Error("Invalid or expired token"));
    }

    // Fail-closed: kiểm tra trạng thái tài khoản từ DB ngay lúc handshake (R2)
    try {
      const mod = await opts.chat.getModerationState(payload.playerId);
      if (!mod || mod.accountStatus !== "ACTIVE") {
        return next(new Error("Account banned or unavailable"));
      }
    } catch {
      return next(new Error("Moderation service unavailable"));
    }

    socket.data = {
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
      fail(old, "SESSION_REPLACED", "Tài khoản vừa đăng nhập ở nơi khác");
      old.disconnect(true);
    }
    online.set(playerId, socket);
    writePresence(socket.data);
    if (minigame) registerMinigameHandlers(socket, minigame);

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
        await loadVehicle(socket);
        // Đọc lại mỗi lần ra phố: đổi đồ ở nhà xong ra phố là người khác thấy đồ mới
        socket.data.look = await opts.looks?.load(playerId).catch(() => null);
        if (!isCurrent(socket, lifecycle)) return;
        socket.data.pos = { x: at.x, y: at.y };
        socket.data.riding = false;
        socket.data.lastMoveAt = Date.now();
        await enterZone(socket, zoneAt(at)!, lifecycle);
        if (isCurrent(socket, lifecycle)) saveCheckpoint(socket.data, true);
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
      leaveZone,
      enterZone,
      fail,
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
      socket.data.pos = undefined;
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
      const elapsed = Math.min(Math.max((now - d.lastMoveAt) / 1000, 0), 1.5);
      const distance = Math.hypot(target.x - d.pos.x, target.y - d.pos.y);
      // Xe đang cắm sạc chưa đi được
      const inside = d.interior?.code;
      const riding =
        !inside && !!parse.data.riding && !!d.vehicle && Date.now() >= d.chargeUntil;
      // Xe hết xăng chỉ được dắt bộ, nhưng vẫn cho chạy bộ như người đi bộ
      const speed = riding
        ? Math.max(WORLD_CONFIG.runSpeed, rideSpeedAt(d.vehicle!, d.fuelM, d.pos))
        : WORLD_CONFIG.runSpeed;
      const speedOk =
        distance === 0 ||
        (elapsed > 0 &&
          validatePlayerMovement(d.pos, target, elapsed, speed).valid);
      const pathOk = inside
        ? interiorWalkable(inside, d.pos, 0.3, d.interior!.room) && interiorWalkable(inside, target, 0.3, d.interior!.room)
        : isPathWalkable(d.pos, target);
      if (!pathOk || !speedOk) {
        socket.emit(RealtimeEvents.MOVEMENT_CORRECTION, {
          x: d.pos.x,
          y: d.pos.y,
          sequence,
        } satisfies MovementCorrectionEvent);
        return;
      }
      const prevPos = d.pos;
      d.pos = target;
      d.lastMoveAt = now;
      d.riding = riding;
      // dắt xe qua phố đi bộ thì không tốn xăng/điện
      if (riding && (VEHICLES[d.vehicle!]?.energy ?? "none") !== "none" && d.fuelM > 0 && !pushingInWalkingStreet(target)) {
        const used = Math.min(distance, d.fuelM);
        d.fuelM -= used;
        d.fuelUsed += used;
        if (d.fuelUsed >= FUEL_CONFIG.flushEveryM || d.fuelM <= 0)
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
      if (now - d.presenceAt > PRESENCE_REFRESH_MS) writePresence(d);
      if (now - d.checkpointAt > WORLD_CONFIG.checkpointIntervalSeconds * 1000)
        saveCheckpoint(d);
      socket
        .to(nearbyRooms(d.zoneId, target))
        .emit(RealtimeEvents.PLAYER_MOVED, {
          ...stateOf(d),
          look: undefined,
          timestamp: now,
        } satisfies PlayerMovedEvent);
    });

    socket.on(
      RealtimeEvents.CHAT_SEND,
      async (data: unknown, rawAck?: unknown) => {
        const ackCb =
          typeof rawAck === "function"
            ? (rawAck as (res: ChatSendAck) => void)
            : undefined;
        let acked = false;
        const replyError = (code: string, error: string) => {
          if (!acked) {
            acked = true;
            if (ackCb) {
              ackCb({ ok: false, code, error });
            } else {
              fail(socket, code, error);
            }
          }
        };

        try {
          const scopeZoneId = socket.data.zoneId;
          if (!scopeZoneId) {
            return replyError("NOT_IN_ZONE", "Chưa ra phố");
          }

          // Chặn flood tầng socket trước khi đụng DB/Redis (không đụng quota accepted)
          const nowIngress = Date.now();
          const ingress = (socket.data.chatIngress ?? []).filter(
            (t) => t > nowIngress - CHAT_INGRESS_WINDOW_MS,
          );
          if (ingress.length >= CHAT_INGRESS_MAX) {
            socket.data.chatIngress = ingress;
            return replyError("RATE_LIMITED", "Bạn gửi quá nhanh, thử lại sau");
          }
          ingress.push(nowIngress);
          socket.data.chatIngress = ingress;

          const parse = ChatSendIntentSchema.safeParse(data);
          if (!parse.success) {
            return replyError("BAD_CHAT", "Tin nhắn không hợp lệ");
          }

          // Fail-closed: kiểm tra trạng thái tài khoản & mute từ DB nguồn chuẩn (R2)
          let mod;
          try {
            mod = await opts.chat.getModerationState(playerId);
          } catch {
            return replyError(
              "MODERATION_UNAVAILABLE",
              "Hệ thống kiểm duyệt đang bận, thử lại sau",
            );
          }
          if (!mod || mod.accountStatus !== "ACTIVE") {
            replyError("ACCOUNT_BANNED", "Tài khoản đã bị khóa");
            return kickIfBanned(socket);
          }
          const nowMs = Date.now();
          if (mod.chatMutedUntil && mod.chatMutedUntil.getTime() > nowMs) {
            return replyError(
              "MUTED",
              formatMuteRemaining(mod.chatMutedUntil, nowMs),
            );
          }

          // Đọc config + từ cấm (fail-closed nếu DB/Redis lỗi)
          let chatCfg;
          let bannedWords: string[];
          try {
            [chatCfg, bannedWords] = await Promise.all([
              opts.chat.getChatConfig(),
              opts.chat.getBannedWords(),
            ]);
          } catch {
            return replyError(
              "CHAT_UNAVAILABLE",
              "Hệ thống chat đang bận, thử lại sau",
            );
          }

          const prepared = prepareChatMessage(
            parse.data.message,
            bannedWords,
            chatCfg.maxLength,
          );
          if (!prepared.ok) {
            return replyError(prepared.code, prepared.error);
          }

          // Rate limit atomic sau bước validate/lọc để gói lỗi không đốt quota (R3)
          let rl;
          try {
            rl = await opts.rateLimiter.consumeChat(playerId, chatCfg);
          } catch {
            return replyError(
              "RATE_LIMIT_UNAVAILABLE",
              "Không thể kiểm tra tần suất chat, thử lại sau",
            );
          }
          if (!rl.allowed) {
            const sec = Math.max(1, Math.ceil(rl.retryAfterMs / 1000));
            return replyError(
              "RATE_LIMITED",
              rl.reason === "COOLDOWN"
                ? `Chờ ${sec} giây trước khi gửi tin tiếp`
                : `Bạn chat quá nhanh (tối đa ${chatCfg.maxPerWindow} tin / ${Math.round(chatCfg.windowMs / 1000)} giây)`,
            );
          }

          // Lưu chat_logs trước khi phát (R7: lưu lỗi thì không broadcast)
          let saved: { id: string; createdAt: Date };
          try {
            saved = await opts.chat.saveLog({
              zoneId: scopeZoneId,
              channel: "zone",
              playerId,
              username: socket.data.username,
              message: prepared.message,
            });
          } catch {
            return replyError(
              "CHAT_SAVE_FAILED",
              "Không lưu được tin nhắn, thử lại sau",
            );
          }

          // Kiểm lại scope sau await: nếu đã rời zone / đổi zone / ngắt kết nối thì không phát sang scope mới (R7)
          if (!socket.connected || socket.data.zoneId !== scopeZoneId) {
            return replyError("ZONE_CHANGED", "Bạn đã rời khu vực hiện tại");
          }

          const timestamp = saved.createdAt.getTime();
          const eventPayload: ChatMessageEvent = {
            id: saved.id,
            senderId: playerId,
            senderName: socket.data.username,
            message: prepared.message,
            timestamp,
          };
          io.to(scopeZoneId).emit(RealtimeEvents.CHAT_MESSAGE, eventPayload);

          if (!acked && ackCb) {
            acked = true;
            ackCb({
              ok: true,
              id: saved.id,
              message: prepared.message,
              timestamp,
            });
          }
        } catch {
          replyError("CHAT_ERROR", "Không thể gửi tin nhắn lúc này");
        }
      },
    );

    socket.on(RealtimeEvents.PLAYER_EMOTE, async (data: unknown) => {
      try {
        const scopeZoneId = socket.data.zoneId;
        const scopePos = socket.data.pos;
        if (!scopeZoneId || !scopePos) {
          return fail(socket, "NOT_IN_ZONE", "Chưa ra phố");
        }
        const parse = PlayerEmoteIntentSchema.safeParse(data);
        if (!parse.success) {
          return fail(socket, "BAD_EMOTE", "Biểu cảm không hợp lệ");
        }
        let mod;
        let chatCfg;
        try {
          [mod, chatCfg] = await Promise.all([
            opts.chat.getModerationState(playerId),
            opts.chat.getChatConfig(),
          ]);
        } catch {
          return fail(socket, "MODERATION_UNAVAILABLE", "Hệ thống đang bận");
        }
        if (!mod || mod.accountStatus !== "ACTIVE") {
          return kickIfBanned(socket);
        }
        let rl;
        try {
          rl = await opts.rateLimiter.consumeEmote(
            playerId,
            chatCfg.emoteCooldownMs,
          );
        } catch {
          return fail(
            socket,
            "RATE_LIMIT_UNAVAILABLE",
            "Không thể kiểm tra tần suất biểu cảm",
          );
        }
        if (!rl.allowed) {
          return fail(socket, "RATE_LIMITED", "Thao tác biểu cảm quá nhanh");
        }
        if (!socket.connected || socket.data.zoneId !== scopeZoneId) return;
        const payload: PlayerEmoteEvent = {
          playerId,
          code: parse.data.code,
          timestamp: Date.now(),
        };
        io.to(nearbyRooms(scopeZoneId, scopePos)).emit(
          RealtimeEvents.PLAYER_EMOTE,
          payload,
        );
      } catch {
        fail(socket, "EMOTE_ERROR", "Không thể gửi biểu cảm lúc này");
      }
    });

    socket.on("disconnect", () => {
      socket.data.lifecycle++;
      socket.data.joining = false;
      saveCheckpoint(socket.data);
      void flushFuel(socket);
      leaveZone(socket);
      // Socket cũ bị thay thế: không xóa presence của kết nối mới
      if (online.get(playerId) !== socket) return;
      online.delete(playerId);
      minigame?.disconnect(playerId);
      opts.presence
        .del(presenceKey(playerId))
        .catch((e) => console.error("[Realtime] presence del failed", e));
    });
  });

  return {
    io,
    async flushCheckpoints() {
      // Graceful dev restart/shutdown must also save players who moved less than 60s ago.
      await Promise.all(
        [...online.values()].map((s) => saveCheckpoint(s.data)),
      );
      await Promise.all([...checkpointWrites.values()]);
    },
    async drainCheckpoints() {
      // io.close() emits disconnect and queues final writes before its callback returns.
      await Promise.all([...checkpointWrites.values()]);
    },
    /** API vừa mua/đổi/nạp xe: ghi phần đã đốt trước rồi đọc lại xe từ DB. */
    async reloadVehicle(playerId: string) {
      const s = online.get(playerId);
      if (!s) return;
      await flushFuel(s);
      await loadVehicle(s);
    },
    kickPlayer(playerId: string) {
      const s = online.get(playerId);
      if (s) kickIfBanned(s);
    },
  };
}
