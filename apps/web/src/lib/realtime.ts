// Kết nối Socket.IO tới apps/realtime: tự gửi zone:join khi nối/nối lại, refresh token khi hết hạn, xử lý SESSION_REPLACED.
import { io, type Socket } from "socket.io-client";
import {
  REALTIME_PROTOCOL_VERSION,
  RealtimeEvents,
  type CommandErrorEvent,
  type MovementCorrectionEvent,
  type PlayerDespawnEvent,
  type PlayerMovedEvent,
  type RealtimePlayerState,
  type ZoneSnapshotEvent,
} from "@avoria/contracts";
import { getAccessToken, refreshSession } from "./api";

export const REALTIME_URL =
  process.env["NEXT_PUBLIC_REALTIME_URL"] || "http://localhost:4001";

export interface RealtimeHandlers {
  onSnapshot: (snap: ZoneSnapshotEvent) => void;
  onSpawn: (p: RealtimePlayerState) => void;
  onMoved: (p: PlayerMovedEvent) => void;
  onDespawn: (p: PlayerDespawnEvent) => void;
  onCorrection: (c: MovementCorrectionEvent) => void;
  onReplaced: (msg: string) => void;
  onReconnecting: (on: boolean) => void;
  onError: (msg: string, fatal?: boolean) => void;
}

export function createRealtimeClient(handlers: RealtimeHandlers) {
  let wantJoin = false;
  let retried = false;
  let seq = 0;

  const socket: Socket = io(REALTIME_URL, {
    transports: ["websocket"],
    autoConnect: false,
    auth: (cb) => cb({ token: getAccessToken() }),
  });

  const emitJoin = () => {
    socket.emit(RealtimeEvents.ZONE_JOIN, {
      protocolVersion: REALTIME_PROTOCOL_VERSION,
    });
  };

  socket.on("connect", () => {
    retried = false;
    handlers.onReconnecting(false);
    if (wantJoin) emitJoin();
  });

  socket.on("disconnect", () => {
    if (wantJoin) handlers.onReconnecting(true);
  });

  socket.on("connect_error", async (err) => {
    const msg = err?.message ?? "";
    if (/token|Authentication/i.test(msg)) {
      if (!retried) {
        retried = true;
        try {
          if (await refreshSession()) {
            if (wantJoin) socket.connect();
            return;
          }
        } catch {
          /* rơi xuống báo lỗi bên dưới */
        }
      }
      wantJoin = false;
      handlers.onReconnecting(false);
      handlers.onError("Phiên đăng nhập hết hạn, hãy đăng nhập lại.", true);
      return;
    }
    handlers.onError("Không kết nối được khu phố.");
  });

  socket.on(RealtimeEvents.ZONE_SNAPSHOT, handlers.onSnapshot);
  socket.on(RealtimeEvents.PLAYER_SPAWN, handlers.onSpawn);
  socket.on(RealtimeEvents.PLAYER_MOVED, handlers.onMoved);
  socket.on(RealtimeEvents.PLAYER_DESPAWN, handlers.onDespawn);
  socket.on(RealtimeEvents.MOVEMENT_CORRECTION, handlers.onCorrection);
  socket.on(RealtimeEvents.COMMAND_ERROR, (ev: CommandErrorEvent) => {
    if (ev.code === "SESSION_REPLACED") {
      wantJoin = false;
      socket.disconnect();
      handlers.onReplaced(ev.error);
      return;
    }
    if (ev.code === "BAD_JOIN") handlers.onError(ev.error, true);
  });

  return {
    joinZone: () => {
      wantJoin = true;
      retried = false;
      if (socket.connected) emitJoin();
      else socket.connect();
    },
    leaveZone: () => {
      wantJoin = false;
      handlers.onReconnecting(false);
      if (socket.connected) socket.emit(RealtimeEvents.ZONE_LEAVE);
      socket.disconnect();
    },
    move: (x: number, y: number, riding?: boolean) => {
      if (!socket.connected) return;
      socket.emit(RealtimeEvents.PLAYER_MOVE, {
        targetX: x,
        targetY: y,
        clientTimestamp: Date.now(),
        sequence: ++seq,
        ...(riding !== undefined ? { riding } : {}),
      });
    },
    dispose: () => {
      wantJoin = false;
      handlers.onReconnecting(false);
      socket.removeAllListeners();
      socket.disconnect();
    },
  };
}
