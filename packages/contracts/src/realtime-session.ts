import type { MinigameVenue } from "./minigame";
import { z } from "zod";

// Tăng khi đổi payload không tương thích; server từ chối client lệch phiên bản
export const REALTIME_PROTOCOL_VERSION = 2;

export const VoiceChannel = z.string().min(1).max(100).nullable();
export const VoiceSignal = z
  .object({
    peer: z.string().max(100),
    link: z.string().uuid(),
    type: z.enum(["offer", "answer"]),
    sdp: z.string().max(16384).regex(/^v=0/),
  })
  .strict();
export type VoiceSignal = z.infer<typeof VoiceSignal>;
export type VoicePeer = {
  peer: string;
  link: string;
  username: string;
  volume: number;
  offer: boolean;
};
export type TableInvitation = {
  id: string;
  name: string;
  game: string;
  venue: MinigameVenue;
  expires: number;
};

export const RealtimeEvents = {
  VOICE_CHANNEL:"voice:channel",
  VOICE_PEERS:"voice:peers",
  VOICE_SIGNAL:"voice:signal",
  TABLE_INVITE:"table:invite",
  TABLE_REPLY:"table:reply",
  LANDMARK_DISCOVERED: "city:discovered",
  SHIPPER_OFFER: "shipper:offer",
  SHIPPER_SHIFT_END: "shipper:shift:end",
  RIDE_QUOTE: "ride:quote",
  RIDE_BOOK: "ride:book",
  RIDE_CANCEL: "ride:cancel",
  CONVOY_ASK: "convoy:ask",
  CONVOY_INVITE: "convoy:invite",
  CONVOY_ANSWER: "convoy:answer",
  CONVOY_LEAVE: "convoy:leave",
  CONVOY_STATE: "convoy:state",
  PILLION_ASK: "pillion:ask",
  PILLION_ANSWER: "pillion:answer",
  PILLION_LEAVE: "pillion:leave",
  PILLION_INVITE: "pillion:invite",
  PILLION_STATE: "pillion:state",
  RIDE_STATE: "ride:state",
  RIDE_DRIVER: "ride:driver",
  SESSION_PING: "session:ping",
  ZONE_JOIN: "zone:join",
  ZONE_LEAVE: "zone:leave",
  ZONE_SNAPSHOT: "zone:snapshot",
  PLAYER_MOVE: "player:move",
  PLAYER_STATE: "player:state",
  PLAYER_MOVED: "player:moved",
  VEHICLE_TRANSITION: "vehicle:transition",
  PLAYER_MARRIAGE: "player:marriage",
  MARRIAGE_CELEBRATION: "marriage:celebration",
  PLAYER_SPAWN: "player:spawn",
  PLAYER_DESPAWN: "player:despawn",
  MOVEMENT_CORRECTION: "movement:correction",
  CHAT_SEND: "chat:send",
  CHAT_MESSAGE: "chat:message",
  PLAYER_EMOTE: "player:emote",
  COMMAND_ERROR: "command:error",
  VEHICLE_FUEL: "vehicle:fuel",
  // Vào/ra cảnh trong nhà (showroom…): server kiểm đứng ở cửa rồi chuyển sang vùng "in:<mã>"
  INTERIOR_ENTER: "interior:enter",
  INTERIOR_LEAVE: "interior:leave",
  MINIGAME_LOBBY: "minigame:lobby",
  MINIGAME_CREATE: "minigame:create",
  MINIGAME_JOIN: "minigame:join",
  MINIGAME_LEAVE: "minigame:leave",
  MINIGAME_CMD: "minigame:cmd",
  MINIGAME_QUICK: "minigame:quick",
  MINIGAME_ACT: "minigame:act",
  MINIGAME_BALANCE: "minigame:balance",
  MINIGAME_STATE: "minigame:state",
  MINIGAME_INVITE_OPTIONS: "minigame:invite:options",
  MINIGAME_INVITE_SEND: "minigame:invite:send",
  MINIGAME_INVITE_REPLY: "minigame:invite:reply",
  MINIGAME_INVITE_STATE: "minigame:invite:state",
  // Làm thêm ngoài phố: nhận ca, thao tác (Phụ quán), bỏ ca, xem trạng thái
  CAREER_ACT: "career:act",
  JOB_START: "job:start",
  JOB_ACT: "job:act",
  JOB_QUIT: "job:quit",
  JOB_INFO: "job:info",
  JOB_STATE: "job:state",
} as const;

// Ra phố: server tự chọn zone + vị trí (checkpoint cũ hoặc Cổng Xóm Vườn), client không chọn zone (ADR-033)
export const ZoneJoinIntentSchema = z.object({
  protocolVersion: z.literal(REALTIME_PROTOCOL_VERSION),
  /** Receive player:moved as PlayerMovedEvent[] instead of a single PlayerMovedEvent. */
  batchMoves: z.boolean().optional(),
  resumeKey: z
    .string()
    .regex(/^[0-9a-f]{32}$/)
    .optional(),
});
export type ZoneJoinIntent = z.infer<typeof ZoneJoinIntentSchema>;
