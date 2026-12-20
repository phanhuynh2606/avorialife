import { Prisma, type PrismaClient } from "@prisma/client";
import { WeeklyBoardSchema } from "@avoria/contracts";
import {
  betterNameBadge,
  getGameWeekStart,
  getGameWeekWindow,
  WEEKLY_BOARD_MIN_SCORE,
  WEEKLY_BOARD_PLACES,
  WEEKLY_BOARDS,
  type NameBadge,
  type WeeklyBoard,
} from "@avoria/game-config";

interface Leader {
  playerId: string;
  name: string;
  score: number;
}

// Prisma stores UTC wall time in TIMESTAMP, so parameters must use the same representation.
const utc = (date: Date) => date.toISOString().slice(0, -1);
const ORDER = Prisma.sql`score DESC, reached_at, player_id`;

/** Cộng điểm tuần trong transaction của hành động (thu hoạch, tất toán ván): hành động được hoàn tác thì điểm cũng bỏ. */
export async function addWeeklyScore(
  tx: Prisma.TransactionClient,
  playerId: string,
  board: WeeklyBoard,
  now: Date,
  amount = 1,
) {
  await tx.$executeRaw`
    INSERT INTO weekly_scores (player_id, board, week_start, score, reached_at)
    VALUES (${playerId}, ${board}, ${utc(getGameWeekStart(now))}::timestamp, ${amount}, ${utc(now)}::timestamp)
    ON CONFLICT (player_id, board, week_start)
    DO UPDATE SET score = weekly_scores.score + ${amount}, reached_at = EXCLUDED.reached_at
  `;
}

/** Top 10 của một bảng trong tuần bắt đầu tại `weekStart`: điểm giảm dần, hoà điểm thì ai đạt trước xếp trên, cùng lúc thì id tăng dần. */
export function listWeeklyLeaders(
  db: PrismaClient,
  board: WeeklyBoard,
  weekStart: Date,
) {
  return db.$queryRaw<Leader[]>`
    SELECT s.player_id AS "playerId", p.display_name AS name, s.score
    FROM weekly_scores s JOIN players p ON p.id = s.player_id
    WHERE s.board = ${board} AND s.week_start = ${utc(weekStart)}::timestamp AND s.score >= ${WEEKLY_BOARD_MIN_SCORE}
    ORDER BY ${ORDER}
    LIMIT ${WEEKLY_BOARD_PLACES}
  `;
}

/** Hạng và điểm của một người trên cả bảng tuần này (không chỉ Top 10); chưa đủ điểm thì null. */
export async function weeklyStandingOf(
  db: PrismaClient,
  board: WeeklyBoard,
  playerId: string,
  weekStart: Date,
) {
  const [row] = await db.$queryRaw<{ rank: number; score: number }[]>`
    SELECT rank, score FROM (
      SELECT player_id, score, ROW_NUMBER() OVER (ORDER BY ${ORDER})::integer AS rank
      FROM weekly_scores
      WHERE board = ${board} AND week_start = ${utc(weekStart)}::timestamp AND score >= ${WEEKLY_BOARD_MIN_SCORE}
    ) ranked
    WHERE player_id = ${playerId}
  `;
  return row ?? null;
}

/** Chốt Top 10 tuần trước của mọi bảng, mỗi tuần một lần; realtime đọc kết quả để gắn huy hiệu. */
export async function awardWeeklyBadges(db: PrismaClient, now: Date) {
  const { start, previous } = getGameWeekWindow(now);
  for (const board of Object.values(WEEKLY_BOARDS)) {
    if (
      await db.weeklyRanking.findUnique({
        where: { board_weekStart: { board, weekStart: start } },
        select: { weekStart: true },
      })
    )
      continue;
    const leaders = await listWeeklyLeaders(db, board, previous);
    try {
      await db.weeklyRanking.create({
        data: {
          board,
          weekStart: start,
          winners: leaders.map(({ playerId }) => playerId),
        },
      });
    } catch (error) {
      // Nhiều worker chạy cùng tuần vẫn chỉ chốt một snapshot, kể cả tuần không có ai đạt điểm.
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== "P2002"
      )
        throw error;
    }
  }
}

/** Huy hiệu của các bảng mới trong tuần bắt đầu tại `weekStart`; mỗi người giữ huy hiệu cao nhất. */
export async function readWeeklyBadges(
  db: PrismaClient,
  weekStart: Date,
): Promise<Map<string, NameBadge>> {
  const rows = await db.weeklyRanking.findMany({
    where: { weekStart },
    select: { board: true, winners: true },
  });
  const badges = new Map<string, NameBadge>();
  for (const { board, winners } of rows) {
    const parsed = WeeklyBoardSchema.safeParse(board);
    if (!parsed.success || !Array.isArray(winners)) continue;
    winners.forEach((id, index) => {
      if (typeof id === "string")
        badges.set(
          id,
          betterNameBadge(
            { board: parsed.data, rank: index + 1 },
            badges.get(id) ?? null,
          ),
        );
    });
  }
  return badges;
}
