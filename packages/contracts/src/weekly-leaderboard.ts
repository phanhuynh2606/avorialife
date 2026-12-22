import { z } from "zod";

/** Hai BXH tuần cá nhân (UPG-04); `GET v1/leaderboards/:board`. */
export const WeeklyBoardSchema = z.enum(["farmer", "arcade"]);
export type WeeklyBoardCode = z.infer<typeof WeeklyBoardSchema>;

const entry = z.object({
  rank: z.number().int().positive(),
  name: z.string(),
  score: z.number().int().positive(),
});

export const WeeklyLeaderboardSchema = z.object({
  board: WeeklyBoardSchema,
  weekStart: z.string().datetime(),
  weekEnd: z.string().datetime(),
  minScore: z.number().int().positive(),
  entries: z.array(entry).max(10),
  /** Hạng của người đang hỏi; chưa có điểm trong tuần thì null. */
  me: entry.pick({ rank: true, score: true }).nullable(),
});
export type WeeklyLeaderboard = z.infer<typeof WeeklyLeaderboardSchema>;

/** Huy hiệu BXH tuần trên bảng tên 3D; mỗi người tối đa một huy hiệu. */
export const WeeklyNameBadgeSchema = z.object({
  board: z.enum(["shipper", ...WeeklyBoardSchema.options]),
  rank: z.number().int().positive().max(10),
});
export type WeeklyNameBadge = z.infer<typeof WeeklyNameBadgeSchema>;
