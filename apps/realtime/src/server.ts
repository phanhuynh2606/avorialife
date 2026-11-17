import type http from "node:http";
import { Server, Socket } from "socket.io";
import jwt from "jsonwebtoken";
import {
  ChatSendIntentSchema,
  PlayerMoveIntentSchema,
  REALTIME_PROTOCOL_VERSION,
  RealtimeEvents,
  ZoneJoinIntentSchema,
  type CommandErrorEvent,
  type MovementCorrectionEvent,
  type PlayerDespawnEvent,
  type PlayerMovedEvent,
  type RealtimePlayerState,
  type ZoneSnapshotEvent,
} from "@avoria/contracts";
import { validatePlayerMovement, type Position } from "@avoria/domain";
import {
  SPAWN_POINT,
  WORLD_CONFIG,
  ZONES,
  isPathWalkable,
  isWalkable,
  zoneAt,
  type ZoneId,
} from "@avoria/game-config";

export const PRESENCE_TTL_SECONDS = 60;
// Gia hạn presence tối đa 1 lần / 20 giây thay vì mỗi gói di chuyển (đỡ tải Redis)
const PRESENCE_REFRESH_MS = 20_000;

/** Phần ioredis mà gateway cần; test truyền bản giả. */
export interface PresenceStore {
  set(key: string, value: string, mode: "EX", ttl: number): Promise<unknown>;
  del(key: string): Promise<unknown>;
}

/** Vị trí cuối bền vững (M16) — Postgres, chỉ ghi khi đổi zone, disconnect và mỗi 60 giây. */
export interface CheckpointStore {
  load(playerId: string): Promise<{ zoneId: string; x: number; y: number } | null>;
  save(playerId: string, zoneId: ZoneId, x: number, y: number): Promise<unknown>;
}

interface SocketData {
  accountId: string;
  playerId: string;
  username: string;
  zoneId?: ZoneId;
  pos?: Position;
  cell?: string;
  speed: number;
  riding?: boolean;
  lastMoveAt: number;
  presenceAt: number;
  checkpointAt: number;
}
type GameSocket = Socket<any, any, any, SocketData>;

export const presenceKey = (playerId: string) => `presence:${playerId}`;

const cellOf = (p: Position) => [
  Math.floor(p.x / WORLD_CONFIG.aoiCellSize),
  Math.floor(p.y / WORLD_CONFIG.aoiCellSize),
];
const cellRoom = (zoneId: string, cx: number, cy: number) => `${zoneId}:${cx}:${cy}`;
// AOI: ô mình đứng + 8 ô quanh (32 m mỗi ô)
const nearbyRooms = (zoneId: string, p: Position) => {
  const [cx, cy] = cellOf(p);
  const rooms: string[] = [];
  for (let dx = -1; dx <= 1; dx++)
    for (let dy = -1; dy <= 1; dy++) rooms.push(cellRoom(zoneId, cx! + dx, cy! + dy));
  return rooms;
};

/** Đã vượt ranh giới zone hiện tại đủ xa chưa; trả zone mới hoặc null. */
function crossedInto(current: ZoneId, p: Position): ZoneId | null {
  const next = zoneAt(p);
  if (!next || next === current) return null;
  const b = ZONES[current].bounds;
  const m = WORLD_CONFIG.zoneSwitchMargin;
  const out = p.x < b.x - m || p.x >= b.x + b.w + m || p.y < b.y - m || p.y >= b.y + b.h + m;
  return out ? next : null;
}

export function createRealtimeServer(
  server: http.Server,
  opts: {
    jwtSecret: string;
    origins: string[];
    presence: PresenceStore;
    checkpoints: CheckpointStore;
    canRideBicycle?: (playerId: string) => Promise<boolean>;
    presenceRefreshMs?: number;
  },
) {
  const io = new Server<any, any, any, SocketData>(server, {
    cors: { origin: opts.origins, credentials: true },
  });
  // Một người chơi chỉ một kết nối: đăng nhập tab mới thì đá tab cũ
  const online = new Map<string, GameSocket>();
  // Gia hạn presence định kỳ cho người đứng yên ở quầy (tránh hết TTL 60s khi không di chuyển)
  const refreshTimer = setInterval(() => {
    for (const s of online.values()) {
      if (s.data.zoneId && s.data.pos) writePresence(s.data);
    }
  }, opts.presenceRefreshMs ?? PRESENCE_REFRESH_MS);
  refreshTimer.unref?.();
  server.once("close", () => clearInterval(refreshTimer));

  const fail = (socket: GameSocket, code: string, error: string): void => {
    socket.emit(RealtimeEvents.COMMAND_ERROR, { code, error } satisfies CommandErrorEvent);
  };

  const stateOf = (d: SocketData): RealtimePlayerState => ({
    playerId: d.playerId,
    username: d.username,
    x: d.pos?.x ?? null,
    y: d.pos?.y ?? null,
    riding: !!d.riding,
  });

  const writePresence = (d: SocketData) => {
    d.presenceAt = Date.now();
    opts.presence
      .set(
        presenceKey(d.playerId),
        JSON.stringify({ zoneId: d.zoneId ?? null, x: d.pos?.x ?? null, y: d.pos?.y ?? null }),
        "EX",
        PRESENCE_TTL_SECONDS,
      )
      .catch((e) => console.error("[Realtime] presence set failed", e));
  };

  const saveCheckpoint = (d: SocketData) => {
    if (!d.zoneId || !d.pos) return;
    d.checkpointAt = Date.now();
    opts.checkpoints
      .save(d.playerId, d.zoneId, d.pos.x, d.pos.y)
      .catch((e) => console.error("[Realtime] checkpoint save failed", e));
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
    const target = socket.data.pos ? nearbyRooms(zoneId, socket.data.pos) : zoneId;
    socket.leave(zoneId);
    if (socket.data.cell) socket.leave(socket.data.cell);
    socket.to(target).emit(RealtimeEvents.PLAYER_DESPAWN, { playerId: socket.data.playerId } satisfies PlayerDespawnEvent);
    socket.data.zoneId = undefined;
    socket.data.cell = undefined;
  };

  // Vào zone tại vị trí đã có trong socket.data.pos: gửi snapshot (9 ô AOI) cho mình, spawn cho người trong AOI
  const enterZone = async (socket: GameSocket, zoneId: ZoneId) => {
    const rooms = nearbyRooms(zoneId, socket.data.pos!);
    const others = (await io.in(rooms).fetchSockets()).filter((s) => s.id !== socket.id);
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

  io.use((socket, next) => {
    const header = socket.handshake.headers.authorization;
    const token =
      socket.handshake.auth?.["token"] ||
      (header?.startsWith("Bearer ") ? header.slice(7) : null);
    if (!token) return next(new Error("Authentication token required"));
    try {
      const p = jwt.verify(token, opts.jwtSecret) as {
        sub: string;
        playerId: string;
        username: string;
      };
      socket.data = {
        accountId: p.sub,
        playerId: p.playerId,
        username: p.username,
        speed: WORLD_CONFIG.walkSpeed,
        lastMoveAt: Date.now(),
        presenceAt: 0,
        checkpointAt: Date.now(),
      };
      next();
    } catch {
      next(new Error("Invalid or expired token"));
    }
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

    // Ra phố: đứng lại chỗ cũ nếu checkpoint còn hợp lệ, không thì đứng trước Cổng Xóm Vườn
    socket.on(RealtimeEvents.ZONE_JOIN, async (data: unknown) => {
      if (!ZoneJoinIntentSchema.safeParse(data).success)
        return fail(socket, "BAD_JOIN", `zone:join cần protocolVersion ${REALTIME_PROTOCOL_VERSION}`);
      if (socket.data.zoneId) return fail(socket, "ALREADY_IN_ZONE", "Đang ở ngoài phố rồi");
      const saved = await opts.checkpoints.load(playerId).catch(() => null);
      const at = saved && isWalkable(saved) && zoneAt(saved) === saved.zoneId ? saved : SPAWN_POINT;
      socket.data.pos = { x: at.x, y: at.y };
      socket.data.speed = (await opts.canRideBicycle?.(playerId).catch(() => false))
        ? WORLD_CONFIG.bicycleSpeed
        : WORLD_CONFIG.walkSpeed;
      socket.data.lastMoveAt = Date.now();
      await enterZone(socket, zoneAt(at)!);
    });

    // Về nhà (vào cổng): lưu chỗ đứng để lần sau ra phố đứng đúng chỗ
    socket.on(RealtimeEvents.ZONE_LEAVE, () => {
      saveCheckpoint(socket.data);
      leaveZone(socket);
      socket.data.pos = undefined;
      writePresence(socket.data);
    });

    socket.on(RealtimeEvents.PLAYER_MOVE, async (data: unknown) => {
      const parse = PlayerMoveIntentSchema.safeParse(data);
      if (!parse.success) return fail(socket, "BAD_MOVE", "Gói di chuyển không hợp lệ");
      const d = socket.data;
      if (!d.zoneId || !d.pos) return fail(socket, "NOT_IN_ZONE", "Chưa ra phố");
      const { targetX, targetY, sequence } = parse.data;
      const target = { x: targetX, y: targetY };
      const now = Date.now();
      const elapsed = Math.min(Math.max((now - d.lastMoveAt) / 1000, 0.05), 1.5);

      let speedOk = validatePlayerMovement(d.pos, target, elapsed, d.speed).valid;
      // Người chơi vừa mua xe đạp ngay tại phố: kiểm lại DB 1 lần khi vượt walkSpeed hoặc bật riding để nâng trần mà không cần ra vào lại
      if ((!speedOk || parse.data.riding) && d.speed === WORLD_CONFIG.walkSpeed && opts.canRideBicycle) {
        if (await opts.canRideBicycle(playerId).catch(() => false)) {
          d.speed = WORLD_CONFIG.bicycleSpeed;
          speedOk = validatePlayerMovement(d.pos, target, elapsed, d.speed).valid;
        }
      }
      if (!isPathWalkable(d.pos, target) || !speedOk) {
        socket.emit(RealtimeEvents.MOVEMENT_CORRECTION, { x: d.pos.x, y: d.pos.y, sequence } satisfies MovementCorrectionEvent);
        return;
      }
      const prevPos = d.pos;
      d.pos = target;
      d.lastMoveAt = now;
      d.riding = !!parse.data.riding && d.speed >= WORLD_CONFIG.bicycleSpeed;

      const next = crossedInto(d.zoneId, target);
      if (next) {
        // Liền mạch: giữ nguyên vị trí, chỉ đổi nhóm người nhận (trễ chuyển zone 0 giây)
        saveCheckpoint(d);
        leaveZone(socket);
        await enterZone(socket, next);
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
          socket.to(left).emit(RealtimeEvents.PLAYER_DESPAWN, { playerId: d.playerId } satisfies PlayerDespawnEvent);
          for (const s of await io.in(left).fetchSockets())
            if (s.id !== socket.id) socket.emit(RealtimeEvents.PLAYER_DESPAWN, { playerId: s.data.playerId } satisfies PlayerDespawnEvent);
        }
        if (entered.length) {
          socket.to(entered).emit(RealtimeEvents.PLAYER_SPAWN, stateOf(d));
          for (const s of await io.in(entered).fetchSockets())
            if (s.id !== socket.id) socket.emit(RealtimeEvents.PLAYER_SPAWN, stateOf(s.data));
        }
      }
      if (now - d.presenceAt > PRESENCE_REFRESH_MS) writePresence(d);
      if (now - d.checkpointAt > WORLD_CONFIG.checkpointIntervalSeconds * 1000) saveCheckpoint(d);
      socket
        .to(nearbyRooms(d.zoneId, target))
        .emit(RealtimeEvents.PLAYER_MOVED, { ...stateOf(d), timestamp: now } satisfies PlayerMovedEvent);
    });

    socket.on(RealtimeEvents.CHAT_SEND, (data: unknown) => {
      const parse = ChatSendIntentSchema.safeParse(data);
      if (!parse.success) return fail(socket, "BAD_CHAT", "Tin nhắn không hợp lệ");
      if (!socket.data.zoneId) return fail(socket, "NOT_IN_ZONE", "Chưa ra phố");
      io.to(socket.data.zoneId).emit(RealtimeEvents.CHAT_MESSAGE, {
        senderId: playerId,
        senderName: socket.data.username,
        message: parse.data.message,
        timestamp: Date.now(),
      });
    });

    socket.on("disconnect", () => {
      saveCheckpoint(socket.data);
      leaveZone(socket);
      // Socket cũ bị thay thế: không xóa presence của kết nối mới
      if (online.get(playerId) !== socket) return;
      online.delete(playerId);
      opts.presence
        .del(presenceKey(playerId))
        .catch((e) => console.error("[Realtime] presence del failed", e));
    });
  });

  return io;
}
