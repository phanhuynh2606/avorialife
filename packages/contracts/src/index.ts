import { z } from "zod";

// Player & Account Contracts
export const AccountIdSchema = z.string().uuid();
export const PlayerIdSchema = z.string().uuid();
export const CharacterIdSchema = z.string().uuid();

export const PlayerProfileSchema = z.object({
  id: PlayerIdSchema,
  accountId: AccountIdSchema,
  displayName: z.string().min(2).max(32),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export type PlayerProfile = z.infer<typeof PlayerProfileSchema>;

// Realtime WebSocket Event Names
export const RealtimeEvents = {
  ZONE_JOIN: "zone:join",
  ZONE_LEAVE: "zone:leave",
  ZONE_SNAPSHOT: "zone:snapshot",
  PLAYER_MOVE: "player:move",
  PLAYER_SPAWN: "player:spawn",
  PLAYER_DESPAWN: "player:despawn",
  CHAT_SEND: "chat:send",
  CHAT_MESSAGE: "chat:message",
  COMMAND_ERROR: "command:error",
} as const;

// Player Intent: Movement
export const PlayerMoveIntentSchema = z.object({
  zoneId: z.string().min(1),
  targetX: z.number().finite(),
  targetY: z.number().finite(),
  clientTimestamp: z.number().int().positive(),
});

export type PlayerMoveIntent = z.infer<typeof PlayerMoveIntentSchema>;

// Chat Message Intent
export const ChatSendIntentSchema = z.object({
  zoneId: z.string().min(1),
  message: z.string().min(1).max(256),
  clientTimestamp: z.number().int().positive(),
});

export type ChatSendIntent = z.infer<typeof ChatSendIntentSchema>;
