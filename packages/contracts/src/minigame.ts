import { z } from "zod";

const roundId = z.string().uuid();
export const QuickIntentSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("start"),
      game: z.enum(["quiz", "rhythm", "ring"]),
    })
    .strict(),
  z.object({ action: z.literal("checkin") }).strict(),
  z
    .object({
      action: z.literal("throw"),
      roundId,
      attempt: z.number().int().nonnegative(),
    })
    .strict(),
  z.object({ action: z.literal("read"), roundId }).strict(),
  z.object({ action: z.literal("cancel"), roundId }).strict(),
  z
    .object({
      action: z.literal("answer"),
      roundId,
      token: z.string().uuid(),
      choice: z.number().int().min(0).max(3),
    })
    .strict(),
  z
    .object({
      action: z.literal("tap"),
      roundId,
      lane: z.number().int().min(0).max(3),
    })
    .strict(),
]);
export type QuickIntent = z.infer<typeof QuickIntentSchema>;
export type LakeView = { ok: true; stops: string[]; tickets: number };
export type QuickView = {
  ok: true;
  roundId: string;
  elapsed: number;
  duration: number;
  score: number;
  max: number;
  question?: {
    text: string;
    choices: string[];
    token: string;
    index: number;
    until: number;
    correct?: number;
  };
  ring?: { target: number; width: number; sweepMs: number; attempt: number };
  notes?: { at: number; lane: number }[];
  hit?: "Perfect" | "Good" | "Miss";
  breakdown?: { perfect: number; good: number; miss: number };
  tickets?: number;
};

/** Hàng đợi cũ còn chứa playerId khi triển khai API và realtime lệch phiên bản. */
export const MINIGAME_PLAYED_QUEUE = "minigame:played";
export const MINIGAME_PLAYED_TIMED_QUEUE = "minigame:played:timed";
export const MinigamePlayedEventSchema = z.object({
  playerId: z.string().uuid(),
  playedAt: z.string().datetime(),
});

const MoleInputSchema = z.object({
  cell: z.number().int().nonnegative(),
  atMs: z.number().int().nonnegative(),
}).strict();

export const MoleFinishRequestSchema = z.object({
  roundId: z.string().uuid(),
  inputs: z.array(MoleInputSchema).max(256),
  cancel: z.literal(true).optional(),
}).strict();
export type MoleFinishRequest = z.infer<typeof MoleFinishRequestSchema>;
export type MoleInput = z.infer<typeof MoleInputSchema>;

export const MinigameCodeSchema = z.enum([
  "caro",
  "oanquan",
  "cotuong",
  "covua",
  "cothu",
  "bantau",
  "cangua",
  "tienlen",
  "baucua",
  "typhu",
  "tala",
  "sam",
]);
export type MinigameCode = z.infer<typeof MinigameCodeSchema>;

export const EconomyModeSchema = z.enum([
  "free_chips",
  "ticket",
  "xu_reward",
  "xu_wager",
]);
export type EconomyMode = z.infer<typeof EconomyModeSchema>;

export const MinigameVenueSchema = z.enum(["cong_vien", "khu_tro_choi"]);
export type MinigameVenue = z.infer<typeof MinigameVenueSchema>;

export const BotLevelSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
]);
export type BotLevel = z.infer<typeof BotLevelSchema>;

const seatIndex = z.number().int().nonnegative().safe();
const spectate = z.boolean().optional();
const ACTION_BYTE_LIMIT = 4 * 1024;

/** Bàn 3D trong Cung Giải Trí: phòng thứ mấy + chỉ số bàn trong INTERIORS.tables. */
export const TableSpotSchema = z
  .object({
    room: z.number().int().min(1).max(999),
    slot: z.number().int().nonnegative().max(99),
  })
  .strict();
export type TableSpot = z.infer<typeof TableSpotSchema>;

export const LobbyIntentSchema = z
  .object({ venue: MinigameVenueSchema })
  .strict();
export type LobbyIntent = z.infer<typeof LobbyIntentSchema>;

const InviteTargetSchema = z.object({ targetId: z.string().uuid() }).strict();
export const MinigameInviteOptionsIntentSchema = InviteTargetSchema;
export const MinigameInviteSendIntentSchema = InviteTargetSchema.extend({
  game: MinigameCodeSchema,
});
export const MinigameInviteReplyIntentSchema = z.object({
  id: z.string().uuid(),
  accept: z.boolean(),
}).strict();

export const MinigameInviteOptionsAckSchema = z.object({
  ok: z.literal(true),
  venue: MinigameVenueSchema.nullable(),
  games: z.array(z.object({ code: MinigameCodeSchema, name: z.string().min(1) })),
});
export type MinigameInviteOptions = z.infer<typeof MinigameInviteOptionsAckSchema>;

export const MinigameInviteEventSchema = z.object({
  id: z.string().uuid(),
  inviterName: z.string().min(1),
  gameName: z.string().min(1),
  expiresAt: z.number().int().positive(),
}).strict().nullable();
export type MinigameInvite = NonNullable<z.infer<typeof MinigameInviteEventSchema>>;

export const CreateIntentSchema = z
  .object({
    venue: MinigameVenueSchema,
    game: MinigameCodeSchema,
    economy: EconomyModeSchema,
    stake: z.number().int().nonnegative().safe().optional(),
    botLevel: BotLevelSchema.optional(),
    // Chủ bàn chọn bộ luật chuẩn; tweaks chỉ nhận ở bàn Chơi vui và phải nằm trong danh sách config cho phép
    preset: z.string().max(40).optional(),
    tweaks: z.record(z.unknown()).optional(),
    // Mở bàn tại đúng bàn 3D đang đứng (mỗi chỗ chỉ 1 bàn chưa kết thúc)
    spot: TableSpotSchema.optional(),
  })
  .strict();
export type CreateIntent = z.infer<typeof CreateIntentSchema>;

export const JoinIntentSchema = z.union([
  z.object({ tableId: z.string().min(1), spectate }).strict(),
  // Ngồi vào bàn 3D: vào ghế nếu bàn đang chờ, xem nếu đang chơi
  z.object({ spot: TableSpotSchema, spectate }).strict(),
  z
    .object({ code: z.string().regex(/^[A-HJ-NP-Z2-9]{5}$/), spectate })
    .strict(),
  // Vào nhanh: server chọn bàn đang chờ còn ghế đúng trò + loại bàn + mức cược (tránh 2 người tranh 1 ghế)
  z
    .object({
      quick: z
        .object({
          venue: MinigameVenueSchema,
          game: MinigameCodeSchema,
          economy: EconomyModeSchema,
          stake: z.number().int().nonnegative().safe(),
        })
        .strict(),
    })
    .strict(),
]);
export type JoinIntent = z.infer<typeof JoinIntentSchema>;

export const LeaveIntentSchema = z.object({}).strict().optional();
export type LeaveIntent = z.infer<typeof LeaveIntentSchema>;

export const CmdIntentSchema = z
  .object({
    cmd: z.enum(["start", "addBot", "removeBot", "rematch", "sit"]),
    seat: seatIndex.optional(),
  })
  .strict();
export type CmdIntent = z.infer<typeof CmdIntentSchema>;

export const ActIntentSchema = z
  .object({
    turn: z.number().int().nonnegative().safe(),
    action: z.custom<unknown>((action) => {
      try {
        const json = JSON.stringify(action);
        // Mỗi %HH là một byte UTF-8, dùng được ở cả server và trình duyệt.
        return (
          json !== undefined &&
          json.length <= ACTION_BYTE_LIMIT &&
          encodeURI(json).replace(/%[\dA-F]{2}/g, "x").length <=
            ACTION_BYTE_LIMIT
        );
      } catch {
        return false;
      }
    }, "Action phải là JSON tối đa 4 KB"),
  })
  .strict()
  .transform(({ turn, action }) => ({ turn, action }));
export type ActIntent = z.infer<typeof ActIntentSchema>;

export interface GameResult {
  winners: number[];
  draw: boolean;
  /** Danh sách ghế theo thứ hạng, phần tử đầu là hạng nhất để chia thưởng. */
  ranks?: number[];
  /** Số chip cuối ván theo ghế khi chơi free_chips. */
  chips?: number[];
}

export interface SeatView {
  kind: "human" | "bot" | "empty";
  playerId?: string;
  name?: string;
  connected?: boolean;
  away?: boolean;
}

export interface TableSummary {
  id: string;
  code: string;
  game: MinigameCode;
  economy: EconomyMode;
  stake: number;
  seats: number;
  filled: number;
  status: "waiting" | "playing" | "ended";
  /** Nhãn luật hiện ngoài sảnh, vd "🎲 Cổ điển · 40 vòng". */
  rules: string | null;
  spot?: TableSpot;
  /** Bàn gắn chỗ: playerId người thật theo từng ghế để cả phòng vẽ họ ngồi đúng ghế. */
  players?: (string | null)[];
}

export interface TableView extends TableSummary {
  venue: MinigameVenue;
  hostId: string;
  seatList: SeatView[];
  mySeat: number | null;
  view: unknown;
  result: GameResult | null;
  deadline: number | null;
  turn: number;
  actors: number[];
  notice?: string;
}

export interface LobbyAck {
  ok: boolean;
  error?: string;
  tables: TableSummary[];
  games: {
    code: MinigameCode;
    name: string;
    economy: EconomyMode[];
    players: [number, number];
    presets: { key: string; name: string; xu: boolean }[];
    defaultPreset: string | null;
    /** Mục bàn Chơi vui được chỉnh thêm và các giá trị cho phép. */
    tweaks: Record<string, unknown[]>;
  }[];
  stakes: number[];
  myTableId: string | null;
  moleEnabled?: boolean;
  /** Các phòng Cung Giải Trí đang mở và số người trong mỗi phòng. */
  rooms?: { room: number; people: number }[];
}
