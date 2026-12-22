import { interiorOfZone, isDrivingInterior } from "@avoria/game-config";
import { ShipperOfferEventSchema, type ShipperOfferEvent } from "@avoria/contracts";
// Kết nối Socket.IO tới apps/realtime: tự gửi zone:join khi nối/nối lại, refresh token khi hết hạn, xử lý SESSION_REPLACED / BAN / chat ack.
import { io, type Socket } from "socket.io-client";
import {
  LandmarkDiscoveredSchema,
  type LandmarkDiscovered,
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
  type DiningInvite, type CareerIntent, type JobStartIntent, type JobActIntent,
  type JobStateEvent,
  type MinigameInvite,
  type MovementCorrectionEvent,
  type MarriageCelebration,
  type PlayerMarriageEvent,
  type PlayerDespawnEvent,
  type PlayerEmoteEvent,
  decodeMoveYaw,
  type PlayerMovedEvent,
  type RealtimePlayerState,
  ConvoyInviteSchema, ConvoyStateSchema, type ConvoyState,
  type PillionInvite, type PillionState,
  type RideDestination,
  type RideDriver,
  type RideMode,
  type RideQuote,
  type RideReply,
  type RideState,
  type LobbyAck,
  type TableView,
  type VehicleFuelEvent,
  type VehicleTransitionEvent,
  type VehicleTransitionIntent,
  type ZoneJoinIntent,
  type ZoneSnapshotEvent,
} from "@avoria/contracts";
import { ApiError, getAccessToken, pendingPasswordChange, refreshSession } from "./api";

// Dùng dot notation để Next.js/Turbopack inline giá trị lúc build tĩnh
export const REALTIME_URL =
  process.env.NEXT_PUBLIC_REALTIME_URL || "http://localhost:4001";
export const CHAT_ACK_TIMEOUT_MS = 5_000;
const RESUME_ACK_TIMEOUT_MS = 1_200;

export type MinigameEvent = "MINIGAME_QUICK" | "MINIGAME_LOBBY" | "MINIGAME_CREATE" | "MINIGAME_JOIN" | "MINIGAME_LEAVE" | "MINIGAME_CMD" | "MINIGAME_ACT"
  | "MINIGAME_INVITE_OPTIONS" | "MINIGAME_INVITE_SEND" | "MINIGAME_INVITE_REPLY";
export type MinigameReply = { ok: true; tableId?: string } | { ok: false; code: string; error: string };

export interface RealtimeHandlers {
  onSnapshot: (snap: ZoneSnapshotEvent) => void;
  onSpawn: (p: RealtimePlayerState) => void;
  onMoved: (p: RealtimePlayerState) => void;
  onDespawn: (p: PlayerDespawnEvent) => void;
  onMarriage?: (event: PlayerMarriageEvent) => void;
  onMarriageCelebration?: (event: MarriageCelebration) => void;
  onCorrection: (c: MovementCorrectionEvent) => void;
  onChatMessage?: (m: ChatMessageEvent) => void;
  onPlayerEmote?: (e: PlayerEmoteEvent) => void;
  onPetReaction?: (e: PetReactionEvent) => void;
  onVehicleFuel?: (e: VehicleFuelEvent) => void;
  onVehicleTransition?: (e: VehicleTransitionEvent) => void;
  onMinigameBalance?(): void;
  onMinigameState?: (t: TableView | null) => void;
  onMinigameInvite?: (invite: MinigameInvite | null) => void;
  onShipperShiftEnd?: () => void;
  onShipperOffer?: (offer: ShipperOfferEvent) => void;
  onConvoyInvite?: (invite: PillionInvite) => void;
  onConvoy?: (state: ConvoyState) => void;
  onPillionInvite?: (invite: PillionInvite) => void;
  onPillion?: (state: PillionState) => void;
  onRide?: (ride: RideState) => void;
  onRideDriver?: (driver: RideDriver) => void;
  onDiscovery?: (event: LandmarkDiscovered) => void;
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
  let resumeKey: string | undefined;
  const examResume = "avoria.examResume";
  function rememberExam(inExam: boolean) {
    try {
      if (inExam && resumeKey) sessionStorage.setItem(examResume, resumeKey);
      else sessionStorage.removeItem(examResume);
    } catch { /* Storage disabled. Socket reconnect still uses the in-memory key. */ }
  }
  let probing = false;
  let awaitingSnapshot = false;
  let recoveringAuth = false;

  const socket: Socket = socketFactory(REALTIME_URL, {
    transports: ["websocket"],
    autoConnect: false,
    timeout: 2_500,
    reconnectionDelay: 500,
    reconnectionDelayMax: 8_000,
    randomizationFactor: 0.5,
    auth: (cb: (auth: { token: string | null }) => void) => {
      handshakeToken = getAccessToken();
      cb({ token: handshakeToken });
    },
  });

  async function handleReplacedSession(message: string) {
    if (recoveringAuth) return;
    recoveringAuth = true;
    // Nếu tab này đang đổi mật khẩu, chờ token mới để nối lại chính phiên đó.
    await pendingPasswordChange()?.catch(() => undefined);
    recoveringAuth = false;
    if (!wantJoin) return;
    const current = getAccessToken();
    if (current && current !== handshakeToken) {
      socket.disconnect();
      if (!isOffline()) socket.connect();
      return;
    }
    wantJoin = false;
    handlers.onReconnecting(false);
    socket.disconnect();
    handlers.onReplaced(message);
  }

  let tableVenue: string | null = null;
  let tableRevision = 0;
  function updateTable(t: TableView | null) {
    tableRevision++;
    tableVenue = t?.venue ?? null;
    handlers.onMinigameState?.(t);
  }
  const emitJoin = () => {
    awaitingSnapshot = true;
    socket.emit(RealtimeEvents.ZONE_JOIN, {
      protocolVersion: REALTIME_PROTOCOL_VERSION,
      resumeKey,
      batchMoves: true,
    } satisfies ZoneJoinIntent);
  };

  const browser = typeof window === "undefined" ? undefined : window;
  const page = typeof document === "undefined" ? undefined : document;
  const isOffline = () => browser?.navigator.onLine === false;
  const offline = () => {
    if (!wantJoin) return;
    if (!socket.connected) handlers.onReconnecting(true);
    socket.disconnect();
  };
  const resume = () => {
    if (!wantJoin || isOffline() || recoveringAuth) return;
    if (!socket.connected) {
      if (!socket.active) socket.connect();
      return;
    }
    if (probing) return;
    probing = true;
    const id = socket.id;
    // Socket báo connected dù đường truyền đã chết khi trình duyệt ngủ.
    socket.timeout(RESUME_ACK_TIMEOUT_MS).emit(RealtimeEvents.SESSION_PING, (error: Error | null) => {
      probing = false;
      if (error && wantJoin && !isOffline() && socket.connected && socket.id === id)
        socket.disconnect().connect();
    });
  };
  const pageShow = (event: PageTransitionEvent) => { if (event.persisted) resume(); };
  const visibilityChanged = () => { if (page?.visibilityState === "visible") resume(); };
  browser?.addEventListener("online", resume);
  browser?.addEventListener("offline", offline);
  browser?.addEventListener("pageshow", pageShow);
  page?.addEventListener("resume", resume);
  page?.addEventListener("visibilitychange", visibilityChanged);

  socket.on("connect", () => {
    retried = false;
    if (wantJoin) emitJoin();
    // server bỏ ca khi socket cũ đóng: hỏi lại để thanh tiến độ không kẹt ca đã mất
    socket.emit(RealtimeEvents.JOB_INFO);
  });

  let passenger: PillionState | null = null;
  socket.on("disconnect", () => {
    passenger = null;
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
      if (recoveringAuth) return;
      if (!retried) {
        retried = true;
        recoveringAuth = true;
        try {
          if (await refreshSession()) {
            if (wantJoin && !isOffline()) socket.connect();
            return;
          }
        } catch (error) {
          if (wantJoin) {
            handlers.onReconnecting(false);
            handlers.onError(error instanceof ApiError ? error.message : "Không khôi phục được phiên.");
          }
          return;
        } finally {
          recoveringAuth = false;
        }
      }
      wantJoin = false;
      handlers.onReconnecting(false);
      handlers.onError("Phiên đăng nhập hết hạn, hãy đăng nhập lại.", true);
      return;
    }
    handlers.onError("Không kết nối được khu phố.");
  });

  const nearby = new Map<string, RealtimePlayerState>();
  socket.on(RealtimeEvents.ZONE_SNAPSHOT, (snapshot: ZoneSnapshotEvent) => {
    if (!wantJoin) return;
    const joined = awaitingSnapshot;
    awaitingSnapshot = false;
    nearby.clear();
    for (const p of snapshot.players) nearby.set(p.playerId, p);
    rememberExam(isDrivingInterior(interiorOfZone(snapshot.zoneId)?.code));
    handlers.onSnapshot(snapshot);
    snapshot.players.forEach(followDriver);
    handlers.onReconnecting(false);
    // Đọc lại bàn sau khi server đã khôi phục chỗ đứng trong sảnh.
    if (joined && tableVenue) {
      const revision = tableRevision;
      socket.emit(RealtimeEvents.MINIGAME_LOBBY, { venue: tableVenue }, (ack: LobbyAck) => {
        if (revision === tableRevision && ack.ok && ack.myTableId === null) updateTable(null);
      });
    }
  });
  socket.on(RealtimeEvents.LANDMARK_DISCOVERED, (data: unknown) => {
    const event = LandmarkDiscoveredSchema.safeParse(data);
    if (event.success) handlers.onDiscovery?.(event.data);
  });
  function followDriver(p: RealtimePlayerState) {
    if (passenger?.driverId === p.playerId && p.riding && p.x !== null && p.y !== null)
      handlers.onPillion?.({ ...passenger, pose: { x: p.x, y: p.y, yaw: p.vehicleYaw ?? 0 } });
  }
  const updatePlayer = (p: RealtimePlayerState) => {
    followDriver(p);
    nearby.set(p.playerId, p);
    handlers.onSpawn(p);
  };
  socket.on(RealtimeEvents.PLAYER_SPAWN, updatePlayer);
  socket.on(RealtimeEvents.PLAYER_STATE, updatePlayer);
  const moved = ({ id, x, y, yaw, riding }: PlayerMovedEvent) => {
    const player = nearby.get(id);
    if (!player) return;
    const next = {
      ...player, x, y, riding,
      vehicleYaw: riding ? decodeMoveYaw(yaw) : undefined,
      npcRideYaw: riding ? undefined : decodeMoveYaw(yaw),
    };
    nearby.set(id, next);
    handlers.onMoved(next);
    followDriver(next);
  };
  socket.on(RealtimeEvents.PLAYER_MOVED, (data: PlayerMovedEvent | PlayerMovedEvent[]) => {
    if (Array.isArray(data)) data.forEach(moved);
    else moved(data);
  });
  socket.on(RealtimeEvents.VEHICLE_TRANSITION, (event: VehicleTransitionEvent) => {
    if (!awaitingSnapshot) handlers.onVehicleTransition?.(event);
  });
  socket.on(RealtimeEvents.PLAYER_DESPAWN, (event: PlayerDespawnEvent) => {
    nearby.delete(event.playerId);
    handlers.onDespawn(event);
  });
  socket.on(RealtimeEvents.PLAYER_MARRIAGE, (event: PlayerMarriageEvent) => handlers.onMarriage?.(event));
  socket.on(RealtimeEvents.MARRIAGE_CELEBRATION, (event: MarriageCelebration) => handlers.onMarriageCelebration?.(event));
  socket.on(RealtimeEvents.MOVEMENT_CORRECTION, handlers.onCorrection);
  socket.on(RealtimeEvents.VEHICLE_FUEL, (ev: VehicleFuelEvent) =>
    handlers.onVehicleFuel?.(ev),
  );
  socket.on(RealtimeEvents.MINIGAME_STATE, updateTable);
  socket.on(RealtimeEvents.MINIGAME_BALANCE, () => handlers.onMinigameBalance?.());
  socket.on(RealtimeEvents.MINIGAME_INVITE_STATE, (payload: unknown) => {
    const invite = MinigameInviteEventSchema.safeParse(payload);
    if (invite.success) handlers.onMinigameInvite?.(invite.data);
  });
  socket.on(RealtimeEvents.SHIPPER_SHIFT_END, () => handlers.onShipperShiftEnd?.());
  socket.on(RealtimeEvents.CONVOY_INVITE, (raw: unknown) => {
    const invite = ConvoyInviteSchema.safeParse(raw);
    if (invite.success) handlers.onConvoyInvite?.(invite.data);
  });
  socket.on(RealtimeEvents.CONVOY_STATE, (raw: unknown) => {
    const state = ConvoyStateSchema.safeParse(raw);
    if (state.success) handlers.onConvoy?.(state.data);
  });
  socket.on(RealtimeEvents.PILLION_INVITE, (invite: PillionInvite) => handlers.onPillionInvite?.(invite));
  socket.on(RealtimeEvents.PILLION_STATE, (state: PillionState) => {
    passenger = state.driver ? state : null;
    handlers.onPillion?.(state);
  });
  socket.on(RealtimeEvents.RIDE_STATE, (ride: RideState) => handlers.onRide?.(ride));
  socket.on(RealtimeEvents.RIDE_DRIVER, (driver: RideDriver) => handlers.onRideDriver?.(driver));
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

  function rideRequest<T>(event: string, data: unknown): Promise<RideReply<T>> {
    if (!socket.connected || awaitingSnapshot) return Promise.resolve({ ok: false, error: "Chưa kết nối khu phố." });
    return new Promise((resolve) => {
      socket.timeout(CHAT_ACK_TIMEOUT_MS).emit(event, data, (error: Error | null, reply: RideReply<T>) =>
        resolve(error ? { ok: false, error: "Crab chưa phản hồi. Hãy thử lại." } : reply));
    });
  }

  return {
    voiceSocket: (): Socket => socket,
    nearbyPlayer: (id: string) => nearby.get(id),
    inviteConvoy: (targetId: string) => void socket.emit(RealtimeEvents.CONVOY_ASK, { targetId }),
    answerConvoy: (id: string, accept: boolean) => void socket.emit(RealtimeEvents.CONVOY_ANSWER, { id, accept }),
    leaveConvoy: () => void socket.emit(RealtimeEvents.CONVOY_LEAVE),
    invitePassenger: (targetId: string) => void socket.emit(RealtimeEvents.PILLION_ASK, { targetId }),
    answerPassenger: (id: string, accept: boolean) => void socket.emit(RealtimeEvents.PILLION_ANSWER, { id, accept }),
    leavePassenger: () => void socket.emit(RealtimeEvents.PILLION_LEAVE),
    rideQuote: (destination: RideDestination) => rideRequest<RideQuote>(RealtimeEvents.RIDE_QUOTE, destination),
    rideBook: (quoteId: string, mode: RideMode) => rideRequest<void>(RealtimeEvents.RIDE_BOOK, { quoteId, mode }),
    rideCancel: (id: string) => rideRequest<void>(RealtimeEvents.RIDE_CANCEL, id),
    joinZone: () => {
      wantJoin = true;
      retried = false;
      try {
        const saved = sessionStorage.getItem(examResume);
        if (saved && /^[0-9a-f]{32}$/.test(saved)) resumeKey ??= saved;
      } catch { /* Storage disabled. */ }
      resumeKey ??= Array.from(crypto.getRandomValues(new Uint32Array(4)),
        (part) => part.toString(16).padStart(8, "0")).join("");
      if (isOffline()) offline();
      else if (socket.connected) emitJoin();
      else socket.connect();
    },
    leaveZone: () => {
      wantJoin = false;
      rememberExam(false);
      resumeKey = undefined;
      handlers.onReconnecting(false);
      if (socket.connected) socket.emit(RealtimeEvents.ZONE_LEAVE);
      socket.disconnect();
    },
    // Vào/ra phòng trong nhà; server trả zone:snapshot mới (zoneId "in:<mã>" hoặc vùng phố)
    enterInterior: (code: string, room?: number) => {
      if (socket.connected) socket.emit(RealtimeEvents.INTERIOR_ENTER, room ? { code, room } : { code });
    },
    // Làm thêm: server tự tính nhặt/giao theo vị trí, trả job:state
    careerAct: (intent: CareerIntent | DiningInvite) => {
      if(socket.connected) socket.emit(RealtimeEvents.CAREER_ACT,intent);
    },
    startJob: (job: JobStartIntent["job"], area?: string) => {
      if (!socket.connected) return false;
      socket.emit(RealtimeEvents.JOB_START, area ? { job, area } : { job });
      return true;
    },
    actJob: (ingredient: string | JobActIntent) => {
      if (socket.connected) socket.emit(RealtimeEvents.JOB_ACT, typeof ingredient === "string" ? { ingredient } : ingredient);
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
    vehicleTransition: (transition: VehicleTransitionIntent) => {
      if (socket.connected && !awaitingSnapshot) socket.emit(RealtimeEvents.VEHICLE_TRANSITION, transition);
    },
    move: (x: number, y: number, riding?: boolean, vehicleYaw?: number, vault?: true) => {
      if (!socket.connected || awaitingSnapshot) return;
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
      browser?.removeEventListener("online", resume);
      browser?.removeEventListener("offline", offline);
      browser?.removeEventListener("pageshow", pageShow);
      page?.removeEventListener("resume", resume);
      page?.removeEventListener("visibilitychange", visibilityChanged);
      handlers.onReconnecting(false);
      socket.removeAllListeners();
      socket.disconnect();
    },
  };
}
