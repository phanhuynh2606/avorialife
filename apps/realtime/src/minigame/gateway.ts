import {
  QuickIntentSchema, type QuickView,
  ActIntentSchema,
  CmdIntentSchema,
  CreateIntentSchema,
  JoinIntentSchema,
  LeaveIntentSchema,
  LobbyIntentSchema,
  MinigameInviteOptionsIntentSchema,
  MinigameInviteReplyIntentSchema,
  MinigameInviteSendIntentSchema,
  RealtimeEvents,
  type LobbyAck,
  type MinigameInviteOptions,
} from "@avoria/contracts";
import { HubError, type HubPlayer, type MinigameHub } from "./hub";
import type { MinigameInvites } from "./invites";

type Reply =
  | QuickView
  | LobbyAck
  | MinigameInviteOptions
  | { ok: true; tableId?: string }
  | { ok: false; code: string; error: string };
type Ack = (reply: Reply) => void;

interface MinigameSocket {
  connected: boolean;
  handshake: { address: string; headers?: Record<string, string | string[] | undefined> };
  data: {
    playerId: string;
    username: string;
    zoneId?: string;
    pos?: HubPlayer["pos"];
    interior?: { code: string; room: number };
  };
  on(
    event: string,
    listener: (payload?: unknown, ack?: unknown) => void,
  ): unknown;
}

interface IntentSchema<TIntent> {
  safeParse(
    payload: unknown,
  ): { success: true; data: TIntent } | { success: false };
}

export function minigamePlayer(socket: MinigameSocket): HubPlayer {
  const { playerId, username } = socket.data;
  return {
    playerId,
    name: username,
    // Sau Cloudflare → Traefik, handshake.address là IP Traefik (mọi người trùng nhau): lấy IP thật Cloudflare gửi kèm
    ip: [socket.handshake.headers?.["cf-connecting-ip"]].flat()[0] || socket.handshake.address,
    // Config có thể cần đọc DB; kiểm tra vị trí hiện tại khi Hub xử lý xong bước đó.
    get pos() {
      return socket.connected && socket.data.zoneId
        ? (socket.data.pos ?? null)
        : null;
    },
    get interior() {
      const i = socket.data.interior;
      return socket.connected && socket.data.zoneId && i ? { code: i.code, room: i.room } : null;
    },
  };
}

export function registerMinigameHandlers(
  socket: MinigameSocket,
  hub: MinigameHub,
  invites?: MinigameInvites,
): void {
  const player = minigamePlayer(socket);
  const { playerId } = player;

  function on<TIntent>(
    event: string,
    schema: IntentSchema<TIntent>,
    handler: (intent: TIntent) => Reply | Promise<Reply>,
  ) {
    socket.on(event, async (payload, rawAck) => {
      if (!socket.connected) return;
      const callback = typeof payload === "function" ? payload : rawAck;
      const ack =
        typeof callback === "function" ? (callback as Ack) : undefined;
      if (typeof payload === "function") payload = undefined;
      const parsed = schema.safeParse(payload);
      if (!parsed.success) {
        ack?.({
          ok: false,
          code: "BAD_INTENT",
          error: "Yêu cầu trò chơi không hợp lệ",
        });
        return;
      }
      let reply: Reply;
      try {
        reply = await handler(parsed.data);
      } catch (error) {
        if (error instanceof HubError)
          reply = { ok: false, code: error.code, error: error.message };
        else {
          console.error("[Minigame] Lỗi xử lý sự kiện", event, error);
          reply = {
            ok: false,
            code: "MINIGAME_ERROR",
            error: "Trò chơi đang bận, hãy thử lại",
          };
        }
      }
      ack?.(reply);
    });
  }

  on(RealtimeEvents.MINIGAME_QUICK, QuickIntentSchema, intent => hub.quick.command(player,intent));
  on(RealtimeEvents.MINIGAME_LOBBY, LobbyIntentSchema, ({ venue }) =>
    hub.lobby(playerId, venue),
  );
  on(RealtimeEvents.MINIGAME_CREATE, CreateIntentSchema, async (intent) => ({
    ok: true,
    ...(await hub.create(player, intent)),
  }));
  on(RealtimeEvents.MINIGAME_JOIN, JoinIntentSchema, async (intent) => {
    await hub.join(player, intent);
    return { ok: true };
  });
  on(RealtimeEvents.MINIGAME_LEAVE, LeaveIntentSchema, () => {
    hub.leave(playerId);
    return { ok: true };
  });
  on(RealtimeEvents.MINIGAME_CMD, CmdIntentSchema, async (intent) => {
    await hub.cmd(playerId, intent);
    return { ok: true };
  });
  on(RealtimeEvents.MINIGAME_ACT, ActIntentSchema, (intent) => {
    hub.act(playerId, intent);
    return { ok: true };
  });
  if (invites) {
    on(RealtimeEvents.MINIGAME_INVITE_OPTIONS, MinigameInviteOptionsIntentSchema, ({ targetId }) =>
      invites.options(player, targetId),
    );
    on(RealtimeEvents.MINIGAME_INVITE_SEND, MinigameInviteSendIntentSchema, async ({ targetId, game }) => {
      await invites.send(player, targetId, game);
      return { ok: true };
    });
    on(RealtimeEvents.MINIGAME_INVITE_REPLY, MinigameInviteReplyIntentSchema, async ({ id, accept }) => ({
      ok: true,
      ...(await invites.reply(player, id, accept)),
    }));
  }
}
