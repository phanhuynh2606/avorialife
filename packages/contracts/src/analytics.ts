import { z } from "zod";

export const ANALYTICS_EVENT = {
  TUTORIAL_STEP: "tutorial_step",
  SESSION_START: "session_start",
  LEVEL_UP: "level_up",
  DAILY_CLAIM: "daily_claim",
  FRIEND_ADD: "friend_add",
  FARM_HELP: "farm_help",
  STEAL: "steal",
  ZONE_JOIN: "zone_join",
} as const;

const empty = z.object({}).strict();
export const AnalyticsEventSchema = z.discriminatedUnion("name", [
  z.object({
    name: z.literal(ANALYTICS_EVENT.TUTORIAL_STEP),
    payload: z.object({ n: z.number().int().min(1).max(11) }).strict(),
  }),
  z.object({ name: z.literal(ANALYTICS_EVENT.SESSION_START), payload: empty }),
  z.object({
    name: z.literal(ANALYTICS_EVENT.LEVEL_UP),
    payload: z
      .object({
        level: z.number().int().min(2),
        playtime: z.number().int().nonnegative(),
      })
      .strict(),
  }),
  z.object({
    name: z.literal(ANALYTICS_EVENT.DAILY_CLAIM),
    payload: z.object({ count: z.number().int().positive() }).strict(),
  }),
  z.object({ name: z.literal(ANALYTICS_EVENT.FRIEND_ADD), payload: empty }),
  z.object({ name: z.literal(ANALYTICS_EVENT.FARM_HELP), payload: empty }),
  z.object({ name: z.literal(ANALYTICS_EVENT.STEAL), payload: empty }),
  z.object({ name: z.literal(ANALYTICS_EVENT.ZONE_JOIN), payload: empty }),
]);
export type AnalyticsEvent = z.infer<typeof AnalyticsEventSchema>;

export const ADMIN_ANALYTICS_OVERVIEW = "analytics/overview";
export const AdminAnalyticsQuerySchema = z
  .object({
    days: z.coerce.number().int().min(1).max(90).default(30),
  })
  .strict();
export type AdminAnalyticsQuery = z.infer<typeof AdminAnalyticsQuerySchema>;

interface AnalyticsRate {
  count: number;
  rate: number | null;
  warning: boolean;
}

export interface AdminAnalyticsOverview {
  days: number;
  ftue: (AnalyticsRate & { step: number; label: string })[];
  retention: (AnalyticsRate & { day: number; eligible: number })[];
  levels: {
    level: number;
    reached: number;
    medianSeconds: number | null;
    warning: boolean;
  }[];
  daily: AnalyticsRate & { activePlayerDays: number };
  economy: {
    faucet: string;
    sink: string;
    ratio: number | null;
    warning: boolean;
    reasons: { reason: string; faucet: string; sink: string }[];
  };
}
