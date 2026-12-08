import type { Server, Socket } from "socket.io";
import {
  ChatSendIntentSchema,
  PlayerEmoteIntentSchema,
  RealtimeEvents,
  type ChatMessageEvent,
  type ChatSendAck,
  type PlayerEmoteEvent,
} from "@avoria/contracts";
import { prepareChatMessage, type Position } from "@avoria/domain";
import { DEFAULT_BANNED_WORDS, UNLOCKABLE_EMOTES, isDrivingInterior, interiorOfZone } from "@avoria/game-config";
import type { ChatRateLimiter } from "../chat-rate-limiter";
import type { ChatStore } from "../chat-store";

const CHAT_INGRESS_WINDOW_MS = 5_000;
const CHAT_INGRESS_MAX = 15;

function formatMuteRemaining(until: Date, nowMs: number): string {
  const sec = Math.max(1, Math.ceil((until.getTime() - nowMs) / 1000));
  if (sec < 60) return `Bạn đang bị khóa chat (còn ${sec} giây)`;
  const min = Math.ceil(sec / 60);
  return `Bạn đang bị khóa chat (còn ${min} phút)`;
}

type ChatSocket = Socket<any, any, any, {
  playerId: string;
  username: string;
  zoneId?: string;
  pos?: Position;
  chatIngress?: number[];
}>;

/** Phần server.ts mà chat cần: phát tin, kiểm duyệt, chặn tần suất, ô AOI cho emote. */
export interface ChatDeps<S extends ChatSocket> {
  io: Server<any, any, any, any>;
  chat: ChatStore;
  rateLimiter: ChatRateLimiter;
  fail(socket: S, code: string, error: string): void;
  kickIfBanned(socket: S): void;
  nearbyRooms(zoneId: string, p: Position): string[];
}

/** Chat zone + emote (task 54): kiểm mute/ban từ DB, lọc từ cấm/link, rate limit, lưu log trước khi phát. */
export function registerChatHandlers<S extends ChatSocket>(socket: S, deps: ChatDeps<S>): void {
  const { io, fail, kickIfBanned, nearbyRooms } = deps;
  const opts = { chat: deps.chat, rateLimiter: deps.rateLimiter };
  const playerId = socket.data.playerId;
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
        if (isDrivingInterior(interiorOfZone(scopeZoneId)?.code))
          return replyError("NOT_IN_ZONE", "Ra phố để chat khu vực");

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
          [...new Set([...DEFAULT_BANNED_WORDS, ...bannedWords])],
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
      if (
        (UNLOCKABLE_EMOTES as readonly string[]).includes(parse.data.code) &&
        !mod.unlockedEmotes?.includes(parse.data.code)
      ) {
        return fail(socket, "EMOTE_LOCKED", "Biểu cảm này cần đổi bằng Phiếu Giải Trí ở Quầy Đổi Quà");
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
}
