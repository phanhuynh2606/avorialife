import { ShipperOfferEventSchema, type ShipperOfferEvent } from "@avoria/contracts";
// Kết nối Socket.IO tới apps/realtime: tự gửi zone:join khi nối/nối lại, refresh token khi hết hạn, xử lý SESSION_REPLACED / BAN / chat ack.
import { io, type Socket } from "socket.io-client";
import {
  REALTIME_PROTOCOL_VERSION,
  PET_REACTION_EVENT,
  PetReactionSchema,
  type PetReactionEvent,
  RealtimeEvents,
  MinigameInviteEventSchema,
  type ChatMessageEvent,
  type ChatSendAck,
  type CommandErrorEvent,
  type EmoteCodeContract,
  type JobStartIntent,
  type JobStateEvent,
  type MinigameInvite,
  type MovementCorrectionEvent,
  type MarriageCelebration,
  type PlayerMarriageEvent,
  type PlayerDespawnEvent,
  type PlayerEmoteEvent,
  type PlayerMovedEvent,
  type RealtimePlayerState,
  type TableView,
  type VehicleFuelEvent,
  type ZoneSnapshotEvent,
} from "@avoria/contracts";
import { ApiError, getAccessToken, pendingPasswordChange, refreshSession } from "./api";

// Dùng dot notation để Next.js/Turbopack inline giá trị lúc build tĩnh
export const REALTIME_URL =
  process.env.NEXT_PUBLIC_REALTIME_URL || "http://localhost:4001";
export const CHAT_ACK_TIMEOUT_MS = 5_000;

export type MinigameEvent = "MINIGAME_LOBBY" | "MINIGAME_CREATE" | "MINIGAME_JOIN" | "MINIGAME_LEAVE" | "MINIGAME_CMD" | "MINIGAME_ACT"
  | "MINIGAME_INVITE_OPTIONS" | "MINIGAME_INVITE_SEND" | "MINIGAME_INVITE_REPLY";
export type MinigameReply = { ok: true; tableId?: string } | { ok: false; code: string; error: string };

export interface RealtimeHandlers {
  onSnapshot: (snap: ZoneSnapshotEvent) => void;
  onSpawn: (p: RealtimePlayerState) => void;
  onMoved: (p: PlayerMovedEvent) => void;
  onDespawn: (p: PlayerDespawnEvent) => void;
  onMarriage?: (event: PlayerMarriageEvent) => void;
  onMarriageCelebration?: (event: MarriageCelebration) => void;
  onCorrection: (c: MovementCorrectionEvent) => void;
  onChatMessage?: (m: ChatMessageEvent) => void;
  onPlayerEmote?: (e: PlayerEmoteEvent) => void;
  onPetReaction?: (e: PetReactionEvent) => void;
  onVehicleFuel?: (e: VehicleFuelEvent) => void;
  onMinigameState?: (t: TableView) => void;
  onMinigameInvite?: (invite: MinigameInvite | null) => void;
  onShipperShiftEnd?: () => void;
  onShipperOffer?: (offer: ShipperOfferEvent) => void;
  onJobState?: (e: JobStateEvent) => void;
  onReplaced: (msg: string) => void;
  onReconnecting: (on: boolean) => void;
  onError: (msg: string, fatal?: boolean) => void;
}

export function createRealtimeClient(
  handlers: RealtimeHandlers,
  socketFactory: (url: string, opts: object) => Socket = io as never,
) {
  let wantJoin = false;
  let retried = false;
  let seq = 0;
  let handshakeToken: string | null = null;

  const socket: Socket = socketFactory(REALTIME_URL, {
    transports: ["websocket"],
    autoConnect: false,
    auth: (cb: (auth: { token: string | null }) => void) => {
      handshakeToken = getAccessToken();
      cb({ token: handshakeToken });
    },
  });

  async function handleReplacedSession(message: string) {
    // Nếu tab này đang đổi mật khẩu, chờ token mới để nối lại chính phiên đó.
    await pendingPasswordChange()?.catch(() => undefined);
    if (!wantJoin) return;
    const current = getAccessToken();
    if (current && current !== handshakeToken) {
      socket.disconnect().connect();
      return;
    }
    wantJoin = false;
    handlers.onReconnecting(false);
    socket.disconnect();
    handlers.onReplaced(message);
  }

  let tableVenue: string | null = null;
  const emitJoin = () => {
    socket.emit(RealtimeEvents.ZONE_JOIN, {
      protocolVersion: REALTIME_PROTOCOL_VERSION,
    });
  };

  socket.on("connect", () => {
    retried = false;
    handlers.onReconnecting(false);
    if (wantJoin) emitJoin();
    // server bỏ ca khi socket cũ đóng: hỏi lại để thanh tiến độ không kẹt ca đã mất
    socket.emit(RealtimeEvents.JOB_INFO);
    // đang ngồi bàn mà rớt mạng: đọc sảnh để Hub trả lại ghế (còn hạn giữ) và gửi trạng thái bàn mới
    if (tableVenue) socket.emit(RealtimeEvents.MINIGAME_LOBBY, { venue: tableVenue }, () => undefined);
  });

  socket.on("disconnect", () => {
    handlers.onMinigameInvite?.(null);
    if (wantJoin) handlers.onReconnecting(true);
  });

  socket.on("connect_error", async (err) => {
    const msg = err?.message ?? "";
    if (msg === "SESSION_REPLACED") {
      await handleReplacedSession("Tài khoản vừa đăng nhập ở máy khác");
      return;
    }
    if (/banned/i.test(msg)) {
      wantJoin = false;
      handlers.onReconnecting(false);
      handlers.onError("Tài khoản đã bị khóa.", true);
      return;
    }
    if (/token|Authentication/i.test(msg)) {
      if (!retried) {
        retried = true;
        try {
          if (await refreshSession()) {
            if (wantJoin) socket.connect();
            return;
          }
        } catch (error) {
          if (wantJoin) {
            handlers.onReconnecting(false);
            handlers.onError(error instanceof ApiError ? error.message : "Không khôi phục được phiên.");
          }
          return;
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
  socket.on(RealtimeEvents.PLAYER_MARRIAGE, (event: PlayerMarriageEvent) => handlers.onMarriage?.(event));
  socket.on(RealtimeEvents.MARRIAGE_CELEBRATION, (event: MarriageCelebration) => handlers.onMarriageCelebration?.(event));
  socket.on(RealtimeEvents.MOVEMENT_CORRECTION, handlers.onCorrection);
  socket.on(RealtimeEvents.VEHICLE_FUEL, (ev: VehicleFuelEvent) =>
    handlers.onVehicleFuel?.(ev),
  );
  socket.on(RealtimeEvents.MINIGAME_STATE, (t: TableView) => {
    tableVenue = t?.venue ?? null;
    handlers.onMinigameState?.(t);
  });
  socket.on(RealtimeEvents.MINIGAME_INVITE_STATE, (payload: unknown) => {
    const invite = MinigameInviteEventSchema.safeParse(payload);
    if (invite.success) handlers.onMinigameInvite?.(invite.data);
  });
  socket.on(RealtimeEvents.SHIPPER_SHIFT_END, () => handlers.onShipperShiftEnd?.());
  socket.on(RealtimeEvents.SHIPPER_OFFER, (raw: unknown) => {
    const offer = ShipperOfferEventSchema.safeParse(raw);
    if (offer.success) handlers.onShipperOffer?.(offer.data);
  });
  socket.on(RealtimeEvents.JOB_STATE, (e: JobStateEvent) => handlers.onJobState?.(e));
  socket.on(RealtimeEvents.CHAT_MESSAGE, (ev: ChatMessageEvent) => {
    handlers.onChatMessage?.(ev);
  });
  socket.on(PET_REACTION_EVENT, (payload: unknown) => {
    const event = PetReactionSchema.safeParse(payload);
    if (event.success) handlers.onPetReaction?.(event.data);
  });
  socket.on(RealtimeEvents.PLAYER_EMOTE, (ev: PlayerEmoteEvent) => {
    handlers.onPlayerEmote?.(ev);
  });
  socket.on(RealtimeEvents.COMMAND_ERROR, (ev: CommandErrorEvent) => {
    if (ev.code === "SESSION_REPLACED") {
      void handleReplacedSession(ev.error);
      return;
    }
    if (ev.code === "ACCOUNT_BANNED") {
      wantJoin = false;
      socket.disconnect();
      handlers.onError(ev.error, true);
      return;
    }
    if (ev.code === "BAD_JOIN") handlers.onError(ev.error, true);
    else handlers.onError(ev.error, false);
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
    // Vào/ra phòng trong nhà; server trả zone:snapshot mới (zoneId "in:<mã>" hoặc vùng phố)
    enterInterior: (code: string, room?: number) => {
      if (socket.connected) socket.emit(RealtimeEvents.INTERIOR_ENTER, room ? { code, room } : { code });
    },
    // Làm thêm: server tự tính nhặt/giao theo vị trí, trả job:state
    startJob: (job: JobStartIntent["job"], area?: string) => {
      if (!socket.connected) return false;
      socket.emit(RealtimeEvents.JOB_START, area ? { job, area } : { job });
      return true;
    },
    actJob: (ingredient: string) => {
      if (socket.connected) socket.emit(RealtimeEvents.JOB_ACT, { ingredient });
    },
    quitJob: () => {
      if (socket.connected) socket.emit(RealtimeEvents.JOB_QUIT);
    },
    jobInfo: (paperPreview = false) => {
      if (socket.connected) socket.emit(RealtimeEvents.JOB_INFO, paperPreview);
    },
    leaveInterior: () => {
      if (socket.connected) socket.emit(RealtimeEvents.INTERIOR_LEAVE);
    },
    move: (x: number, y: number, riding?: boolean, vehicleYaw?: number, vault?: true) => {
      if (!socket.connected) return;
      socket.emit(RealtimeEvents.PLAYER_MOVE, {
        targetX: x,
        targetY: y,
        clientTimestamp: Date.now(),
        sequence: ++seq,
        ...(riding !== undefined ? { riding } : {}),
        ...(vehicleYaw !== undefined ? { vehicleYaw } : {}),
        ...(vault ? { vault } : {}),
      });
    },
    /** Gửi chat kèm ack timeout 5 giây; không tự retry để tránh gửi trùng (PD-19, R7). */
    sendChat: (message: string): Promise<ChatSendAck> => {
      if (!socket.connected) {
        return Promise.resolve({
          ok: false,
          code: "NOT_CONNECTED",
          error: "Chưa kết nối khu phố",
        });
      }
      return new Promise<ChatSendAck>((resolve) => {
        let settled = false;
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          resolve({
            ok: false,
            code: "ACK_TIMEOUT",
            error:
              "Chưa nhận phản hồi từ máy chủ (tin nhắn có thể đã được gửi)",
          });
        }, CHAT_ACK_TIMEOUT_MS);

        socket.emit(
          RealtimeEvents.CHAT_SEND,
          { message, clientTimestamp: Date.now() },
          (ack: ChatSendAck) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve(ack);
          },
        );
      });
    },
    /** Lệnh trò chơi (lobby/create/join/leave/cmd/act) có ack; hết 5 giây coi như lỗi mạng. */
    minigame: <T = MinigameReply>(event: MinigameEvent, payload?: unknown): Promise<T> =>
      new Promise<T>((resolve) => {
        const fail = { ok: false, code: "NOT_CONNECTED", error: "Chưa kết nối khu phố" } as T;
        if (!socket.connected) return resolve(fail);
        const timer = setTimeout(() => resolve({ ...fail, code: "ACK_TIMEOUT", error: "Máy chủ chưa phản hồi" } as T), CHAT_ACK_TIMEOUT_MS);
        socket.emit(RealtimeEvents[event], payload ?? {}, (r: T) => {
          clearTimeout(timer);
          resolve(r);
        });
      }),
    sendEmote: (code: EmoteCodeContract) => {
      if (!socket.connected) return;
      socket.emit(RealtimeEvents.PLAYER_EMOTE, {
        code,
        clientTimestamp: Date.now(),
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
