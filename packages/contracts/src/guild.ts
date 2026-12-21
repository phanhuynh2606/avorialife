import { z } from "zod";

export const KIOSK_ACTION = {
  RENT: "rent",
  STOCK: "stock",
  COLLECT: "collect",
} as const;
const slot = z.number().int().positive();
export const KioskActionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal(KIOSK_ACTION.RENT), slot }).strict(),
  z.object({ kind: z.literal(KIOSK_ACTION.COLLECT), slot }).strict(),
  z
    .object({
      kind: z.literal(KIOSK_ACTION.STOCK),
      slot,
      code: z.string().min(1).max(100),
      quantity: z.number().int().positive().max(10000),
    })
    .strict(),
]);
export type KioskAction = z.infer<typeof KioskActionSchema>;
export interface KioskStatus {
  rentXu: number;
  capXu: number;
  taxPercent: number;
  guestsPerHour: number;
  stalls: {
    slot: number;
    name: string;
    mine: boolean;
    gross: number;
    due: number;
    remaining: number;
  }[];
  goods: { code: string; name: string; quantity: number; price: number }[];
}
export const GuildRoutes = {
  KIOSKS: "kiosks",
  BASE: "v1/guild",
  LEADERBOARD: "leaderboard",
  ACTIONS: "actions",
} as const;
export const GUILD_ROLE = {
  LEADER: "LEADER",
  OFFICER: "OFFICER",
  MEMBER: "MEMBER",
} as const;
export const GUILD_PERIOD = { WEEKLY: "weekly", MONTHLY: "monthly" } as const;
export const GuildPeriodSchema = z.enum([
  GUILD_PERIOD.WEEKLY,
  GUILD_PERIOD.MONTHLY,
]);
const role = z.enum([GUILD_ROLE.LEADER, GUILD_ROLE.OFFICER, GUILD_ROLE.MEMBER]);
const id = z.string().uuid();
const periodKey = z
  .string()
  .regex(/^\d{4}-(?:W(?:0[1-9]|[1-4]\d|5[0-3])|0[1-9]|1[0-2])$/);
export const GuildLeaderboardQuerySchema = z.object({
  period: GuildPeriodSchema,
  periodKey: periodKey.optional(),
});
export type GuildLeaderboardQuery = z.infer<typeof GuildLeaderboardQuerySchema>;

export const GUILD_ACTION = {
  CREATE: "create",
  APPLY: "apply",
  REVIEW: "review",
  LEAVE: "leave",
  ROLE: "role",
  KICK: "kick",
  DONATE: "donate",
  UPGRADE: "upgrade",
  PLANT: "plant",
  CARE: "care",
  HARVEST: "harvest",
  CLAIM: "claim",
} as const;
export const GuildActionSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal(GUILD_ACTION.CREATE),
    name: z.string().trim().min(3).max(24),
    tag: z
      .string()
      .trim()
      .regex(/^[A-Z0-9]{2,5}$/),
  }),
  z.object({ kind: z.literal(GUILD_ACTION.APPLY), guildId: id }),
  z.object({
    kind: z.literal(GUILD_ACTION.REVIEW),
    playerId: id,
    approve: z.boolean(),
  }),
  z.object({ kind: z.literal(GUILD_ACTION.LEAVE) }),
  z.object({ kind: z.literal(GUILD_ACTION.ROLE), playerId: id, role }),
  z.object({ kind: z.literal(GUILD_ACTION.KICK), playerId: id }),
  z.object({
    kind: z.literal(GUILD_ACTION.DONATE),
    xu: z.number().int().positive().max(1_000_000_000),
  }),
  z.object({ kind: z.literal(GUILD_ACTION.UPGRADE) }),
  z.object({
    kind: z.literal(GUILD_ACTION.PLANT),
    slot: z.number().int().nonnegative().max(23),
    cropCode: z.string().min(1).max(64),
  }),
  z.object({
    kind: z.literal(GUILD_ACTION.CARE),
    plotId: id,
    harvestSeq: z.number().int().positive(),
  }),
  z.object({
    kind: z.literal(GUILD_ACTION.HARVEST),
    plotId: id,
    harvestSeq: z.number().int().positive(),
  }),
  z.object({
    kind: z.literal(GUILD_ACTION.CLAIM),
    period: GuildPeriodSchema,
    periodKey,
  }),
]);
export type GuildAction = z.infer<typeof GuildActionSchema>;
export type GuildRole = z.infer<typeof role>;

interface GuildSummary {
  id: string;
  name: string;
  tag: string;
  level: number;
  badge: string | null;
  titleName: string | null;
}

export interface GuildDirectoryEntry extends GuildSummary {
  memberCount: number;
  memberLimit: number;
  applied: boolean;
}

export interface GuildLeaderboard {
  currentKey: string;
  previousKey: string;
  periodKey: string;
  standings: {
    rank: number;
    guild: GuildSummary;
    points: string;
    claimed: boolean;
  }[];
}

export interface GuildStatus {
  unlockLevel: number;
  createCostXu: number;
  leaveAvailableAt: string | null;
  honors: {
    id: string;
    periodKey: string;
    badge: string | null;
    titleName: string | null;
    guildName: string;
  }[];
  guild:
    | (GuildSummary & {
        role: GuildRole;
        fundXu: string;
        donatedTodayXu: number;
        donationLimitXu: number;
        careToday: number;
        careLimit: number;
        memberLimit: number;
        plotCount: number;
        marketDiscountBps: number;
        farmXpBonusBps: number;
        upgradeCostXu: number | null;
        members: {
          playerId: string;
          name: string;
          points: string;
          role: GuildRole;
        }[];
        applications: { playerId: string; name: string }[];
        plots: {
          id: string;
          slot: number;
          cropCode: string;
          cropName: string;
          readyAt: string;
          harvestSeq: number;
        }[];
        crops: {
          code: string;
          name: string;
          growthSeconds: number;
          costXu: number;
          harvestXu: number;
          score: number;
        }[];
      })
    | null;
}
