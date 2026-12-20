import { Injectable } from "@nestjs/common";
import {
  type WeeklyBoardCode,
  type WeeklyLeaderboard,
} from "@avoria/contracts";
import {
  listWeeklyLeaders,
  weeklyStandingOf,
  type PrismaClient,
} from "@avoria/database";
import { getGameWeekWindow, WEEKLY_BOARD_MIN_SCORE } from "@avoria/game-config";

@Injectable()
export class LeaderboardService {
  constructor(private readonly prisma: PrismaClient) {}

  /** BXH tuần game (giờ VN) của một bảng: Top 10 và hạng của người đang hỏi; chỉ danh dự, không thưởng. */
  async weekly(
    board: WeeklyBoardCode,
    playerId: string,
    now = new Date(),
  ): Promise<WeeklyLeaderboard> {
    const { start, end } = getGameWeekWindow(now);
    const [leaders, me] = await Promise.all([
      listWeeklyLeaders(this.prisma, board, start),
      weeklyStandingOf(this.prisma, board, playerId, start),
    ]);
    return {
      board,
      weekStart: start.toISOString(),
      weekEnd: end.toISOString(),
      minScore: WEEKLY_BOARD_MIN_SCORE,
      entries: leaders.map(({ name, score }, index) => ({
        rank: index + 1,
        name,
        score,
      })),
      me,
    };
  }
}
