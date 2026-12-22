import { z } from "zod";

export const FISHING_RESULT = {
  HOOKED: "hooked",
  EARLY: "early",
  LATE: "late",
  CATCH: "catch",
  JUNK: "junk",
  SNAPPED: "snapped",
  ESCAPED: "escaped",
} as const;

export const ANALYTICS_EVENT = {
  FISHING_CAST: "fishing_cast",
  FISHING_HOOK: "fishing_hook",
  FISHING_REEL: "fishing_reel",
  TUTORIAL_STEP: "tutorial_step",
  SESSION_START: "session_start",
  LEVEL_UP: "level_up",
  DAILY_CLAIM: "daily_claim",
  FRIEND_ADD: "friend_add",
  FARM_HELP: "farm_help",
  STEAL: "steal",
  ZONE_JOIN: "zone_join",
} as const;

export const PLAY_PULSE_LIMIT_MS = 75_000;
const castId = z.string().uuid();
const empty = z.object({}).strict();
export const AnalyticsEventSchema = z.discriminatedUnion("name", [
  z.object({
    name: z.literal(ANALYTICS_EVENT.FISHING_CAST),
    payload: z
      .object({ castId, deadlineMs: z.number().int().positive() })
      .strict(),
  }),
  z.object({
    name: z.literal(ANALYTICS_EVENT.FISHING_HOOK),
    payload: z
      .object({
        castId,
        result: z.enum([
          FISHING_RESULT.HOOKED,
          FISHING_RESULT.EARLY,
          FISHING_RESULT.LATE,
        ]),
      })
      .strict(),
  }),
  z.object({
    name: z.literal(ANALYTICS_EVENT.FISHING_REEL),
    payload: z
      .object({
        castId,
        result: z.enum([
          FISHING_RESULT.CATCH,
          FISHING_RESULT.JUNK,
          FISHING_RESULT.SNAPPED,
          FISHING_RESULT.ESCAPED,
        ]),
        fish: z.string().min(1).max(100).nullable(),
        valueXu: z.number().int().nonnegative(),
      })
      .strict(),
  }),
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
        clock: z.enum(["online", "missing"]).optional(),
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

export interface ActivityPeriod {
  start: Date | string;
  end: Date | string;
  players: number;
  seconds: number;
  income: { label: string; xu: string; perHour: number | null }[];
  fishing: {
    casts: number;
    hooked: number;
    reels: number;
    caught: number;
    early: number;
    late: number;
    snapped: number;
    escaped: number;
    junk: number;
    pending: number;
    abandoned: number;
    perCast: number | null;
    perHook: number | null;
  };
}

export interface AdminAnalyticsOverview {
  activity: ActivityPeriod[];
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
