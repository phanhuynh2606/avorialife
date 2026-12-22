import {
  encodeMoveYaw,
  RealtimeEvents,
  type PlayerDespawnEvent,
  type PlayerMovedEvent,
  type RealtimePlayerState,
} from "@avoria/contracts";
import type { GameSocket, SocketData } from "../socket-auth";
import type { Position } from "@avoria/domain";
import {
  atDrivingStation,
  DRIVING_CHECK_IN,
  DRIVING_GROUND,
  DRIVING_STATIONS,
  isNearPoi,
  WORLD_CONFIG,
  ZONES,
  zoneAt,
  type ZoneId,
} from "@avoria/game-config";

const lobbyStations = [
  DRIVING_CHECK_IN,
  ...Object.values(DRIVING_STATIONS).map(({ theory }) => theory),
];

export const cellOf = (p: Position) => [
  Math.floor(p.x / WORLD_CONFIG.aoiCellSize),
  Math.floor(p.y / WORLD_CONFIG.aoiCellSize),
];
// Ô AOI ngoài phố dùng chung mọi zone để hai người đứng hai bên ranh zone vẫn thấy nhau; phòng trong nhà giữ ô riêng
export const cellRoom = (zoneId: string, cx: number, cy: number) =>
  `${zoneId.startsWith("in:") ? zoneId : "city"}:${cx}:${cy}`;
// AOI: ô mình đứng + 8 ô quanh (32 m mỗi ô)
export const nearbyRooms = (zoneId: string, p: Position) => {
  const [cx, cy] = cellOf(p);
  const rooms: string[] = [];
  for (let dx = -1; dx <= 1; dx++)
    for (let dy = -1; dy <= 1; dy++)
      rooms.push(cellRoom(zoneId, cx! + dx, cy! + dy));
  return rooms;
};

/** Đã vượt ranh giới zone hiện tại đủ xa chưa; trả zone mới hoặc null. */
export function crossedInto(current: ZoneId, p: Position): ZoneId | null {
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

// One frame per observer per window. Keep legacy clients on individual events.
export function createMoveSender() {
  type Move = {
    event: PlayerMovedEvent;
    rooms: string[];
    cell: string | undefined;
    lifecycle: number;
  };
  const pending = new Map<GameSocket, Map<GameSocket, Move>>();
  function flush() {
    for (const [observer, moves] of pending) {
      if (!observer.connected || !observer.data.cell) continue;
      const events: PlayerMovedEvent[] = [];
      for (const [sender, { event, rooms, cell, lifecycle }] of moves) {
        if (
          sender.connected &&
          sender.data.lifecycle === lifecycle &&
          sender.data.cell === cell &&
          !!sender.data.riding === event.riding &&
          rooms.includes(observer.data.cell)
        )
          events.push(event);
      }
      if (events.length) observer.emit(RealtimeEvents.PLAYER_MOVED, events);
    }
    pending.clear();
  }
  return (sender: GameSocket, rooms: string[], event: PlayerMovedEvent) => {
    const { cell, lifecycle } = sender.data;
    const move = { event, rooms, cell, lifecycle };
    const { adapter, sockets } = sender.nsp;
    for (const room of rooms) {
      const members = adapter.rooms.get(room);
      if (!members) continue;
      for (const id of members) {
        const observer = sockets.get(id);
        if (!observer || observer === sender) continue;
        if (!observer.data.batchMoves) {
          observer.emit(RealtimeEvents.PLAYER_MOVED, event);
          continue;
        }
        if (!pending.size) setTimeout(flush, 40);
        let moves = pending.get(observer);
        if (!moves) pending.set(observer, (moves = new Map()));
        moves.set(sender, move);
      }
    }
  };
}

export function createPositionPublisher(
  socket: GameSocket,
  deps: {
    stateOf(data: SocketData): RealtimePlayerState;
    setCell(socket: GameSocket): boolean;
    leaveZone(socket: GameSocket, previous: Position): void;
    enterZone(
      socket: GameSocket,
      zone: ZoneId,
      lifecycle: number,
    ): Promise<void>;
    isCurrent(socket: GameSocket, lifecycle: number): boolean;
    writePresence(data: SocketData): Promise<unknown>;
    saveCheckpoint(data: SocketData): void;
    sendMoves: ReturnType<typeof createMoveSender>;
    trackedPoiCodes(): readonly string[];
    petRefreshMs: number;
    refreshMs: number;
  },
) {
  const {
    stateOf,
    setCell,
    leaveZone,
    enterZone,
    isCurrent,
    writePresence,
    saveCheckpoint,
  } = deps;
  return async (
    prevPos: Position,
    target: Position,
    now: number,
    lifecycle: number,
    ridingChanged = false,
  ) => {
    const d = socket.data;
    const inside = d.interior?.code;
    if (!d.zoneId) return;
    const next = inside ? null : crossedInto(d.zoneId as ZoneId, target);
    if (next) {
      // Liền mạch: giữ nguyên vị trí, chỉ đổi nhóm người nhận (trễ chuyển zone 0 giây)
      saveCheckpoint(d);
      leaveZone(socket, prevPos);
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
        const leftSockets = await socket.nsp.in(left).fetchSockets();
        if (!isCurrent(socket, lifecycle) || !d.pos || !d.zoneId) return;
        for (const s of leftSockets)
          if (s.id !== socket.id)
            socket.emit(RealtimeEvents.PLAYER_DESPAWN, {
              playerId: s.data.playerId,
            } satisfies PlayerDespawnEvent);
      }
      if (entered.length) {
        socket.to(entered).emit(RealtimeEvents.PLAYER_SPAWN, stateOf(d));
        const enteredSockets = await socket.nsp.in(entered).fetchSockets();
        if (!isCurrent(socket, lifecycle) || !d.pos || !d.zoneId) return;
        for (const s of enteredSockets)
          if (s.id !== socket.id)
            socket.emit(RealtimeEvents.PLAYER_SPAWN, stateOf(s.data));
      }
    }
    // API đọc vị trí trong Redis khi đăng ký, nộp bài và xuất phát.
    const start = d.interior?.exam?.start;
    const crossedStation = (station: typeof DRIVING_CHECK_IN) =>
      atDrivingStation(prevPos, station) !== atDrivingStation(target, station);
    if (
      (inside === DRIVING_GROUND.code && lobbyStations.some(crossedStation)) ||
      (start && crossedStation(start)) ||
      now - d.presenceAt >
        (d.walkingPet && !inside ? deps.petRefreshMs : deps.refreshMs) ||
      (!inside &&
        deps
          .trackedPoiCodes()
          .some((code) => isNearPoi(prevPos, code) !== isNearPoi(target, code)))
    )
      writePresence(d);
    if (now - d.checkpointAt > WORLD_CONFIG.checkpointIntervalSeconds * 1000)
      saveCheckpoint(d);
    const rooms = nearbyRooms(d.zoneId, target);
    if (ridingChanged)
      socket.to(rooms).emit(RealtimeEvents.PLAYER_STATE, stateOf(d));
    deps.sendMoves(socket, rooms, {
      id: d.playerId,
      x: Math.round(target.x * 20) / 20,
      y: Math.round(target.y * 20) / 20,
      yaw: encodeMoveYaw(d.riding ? d.vehicleYaw : d.npcRideYaw),
      riding: !!d.riding,
      t: now,
    } satisfies PlayerMovedEvent);
  };
}
