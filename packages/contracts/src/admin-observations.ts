import { z } from "zod";

export const ADMIN_OBSERVATIONS = {
  MARKET: "observe/market",
  JOBS: "observe/jobs",
  GUILDS: "observe/guilds",
  GAMES: "observe/games",
} as const;

export const ADMIN_REPORT_PAGE_SIZE = 25;
const page = z.coerce
  .number()
  .int()
  .min(1)
  .max(Math.floor(2_147_483_647 / ADMIN_REPORT_PAGE_SIZE))
  .default(1);
export const AdminMarketQuerySchema = z
  .object({
    page,
    view: z.enum(["listings", "trades", "outliers"]).default("listings"),
  })
  .strict();
export type AdminMarketQuery = z.infer<typeof AdminMarketQuerySchema>;

export const AdminGuildQuerySchema = z
  .object({
    page,
    guildId: z.string().uuid().optional(),
    view: z.enum(["guilds", "members", "awards"]).default("guilds"),
  })
  .strict()
  .refine(({ view, guildId }) => view === "guilds" || !!guildId);
export type AdminGuildQuery = z.infer<typeof AdminGuildQuerySchema>;

export interface AdminPage<T> {
  rows: T[];
  hasMore: boolean;
}

export interface AdminMarketListing {
  itemCode: string;
  itemName: string;
  seller: string;
  quantity: number;
  unitPrice: string;
  expiresAt: string;
}

export interface AdminMarketTrade {
  itemCode: string;
  itemName: string | null;
  buyer: string | null;
  seller: string | null;
  npc: boolean;
  quantity: number;
  unitPrice: string;
  npcPrice: string | null;
  flagged: boolean;
  outlier: boolean;
  createdAt: string;
}

export interface AdminMarketReport {
  xu24h: string;
  xu7d: string;
  results:
    | ({ view: "listings" } & AdminPage<AdminMarketListing>)
    | ({ view: "trades" | "outliers" } & AdminPage<AdminMarketTrade>);
}

export interface AdminJobRow {
  code: string;
  name: string;
  shifts: number;
  xu: string;
  xuPerHour: number | null;
  benchmark: boolean;
}

export interface AdminJobsReport {
  jobs: AdminJobRow[];
  sideJobs: AdminJobRow[];
  exams: { license: string; passed: number; failed: number }[];
}

export type AdminGuildReport =
  | ({ view: "guilds" } & AdminPage<{
      id: string;
      name: string;
      tag: string;
      members: number;
      points: string;
    }>)
  | ({ view: "members"; name: string } & AdminPage<{
      name: string;
      points: string;
      joinedAt: string;
    }>)
  | ({ view: "awards"; name: string } & AdminPage<{
      period: string;
      periodKey: string;
      rank: number;
      fundXu: number;
      titleName: string | null;
      claimedAt: string;
    }>);

export interface AdminGamesReport {
  games: {
    code: string;
    name: string;
    played: number;
    forfeited: number;
    refunded: number;
  }[];
  boards: {
    name: string;
    unit: string;
    rows: { name: string; score: number }[];
  }[];
}
