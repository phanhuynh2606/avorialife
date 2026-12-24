import { Injectable, NotFoundException } from "@nestjs/common";
import {
  ADMIN_REPORT_PAGE_SIZE,
  GUILD_PERIOD,
  type AdminGamesReport,
  type AdminGuildQuery,
  type AdminGuildReport,
  type AdminJobsReport,
  type AdminMarketQuery,
  type AdminMarketReport,
  type AdminMarketTrade,
  type AdminPage,
} from "@avoria/contracts";
import {
  DrivingExamPhase,
  listWeeklyLeaders,
  Prisma,
  PrismaClient,
} from "@avoria/database";
import {
  BARISTA,
  DAY_MS,
  JOB_CODES,
  getGameWeekKey,
  getGameWeekStart,
  JOBS_CONFIG,
  MINIGAME_CONFIG,
  RESTAURANT,
  RETAIL,
  WEEKLY_BOARD_STYLES,
  WEEKLY_BOARDS,
} from "@avoria/game-config";

const PAGE_SIZE = ADMIN_REPORT_PAGE_SIZE;
const paging = (page: number) => ({
  skip: (page - 1) * PAGE_SIZE,
  take: PAGE_SIZE + 1,
});
const asPage = <T>(rows: T[]): AdminPage<T> => ({
  rows: rows.slice(0, PAGE_SIZE),
  hasMore: rows.length > PAGE_SIZE,
});
const character = { displayName: true } as const;
const careerNames: Readonly<Record<string, string>> = {
  [BARISTA]: "Pha chế",
  [RESTAURANT]: "Nhà hàng",
  [RETAIL]: "Bán hàng",
};
const sideJobNames: Readonly<Record<string, { name: string } | undefined>> =
  Object.fromEntries(JOB_CODES.map((code) => [code, JOBS_CONFIG[code]]));
const outlier = Prisma.sql`(l.npc_price > 0 AND (t.unit_price::numeric >= l.npc_price::numeric * 2 OR t.unit_price::numeric * 2 <= l.npc_price))`;

@Injectable()
export class AdminObservationsService {
  constructor(private readonly prisma: PrismaClient) {}

  // Một số bảng chỉ có index lịch sử theo từng người; chặn truy vấn toàn hệ thống giữ DB quá lâu.
  private bounded<T>(read: (db: Prisma.TransactionClient) => Promise<T>) {
    return this.prisma.$transaction(
      async (db) => {
        await db.$executeRaw`SET LOCAL statement_timeout = 4000`;
        return read(db);
      },
      { timeout: 9000 },
    );
  }

  public market(query: AdminMarketQuery): Promise<AdminMarketReport> {
    return this.bounded((db) => this.readMarket(db, query));
  }

  private async readMarket(
    db: Prisma.TransactionClient,
    { page, view }: AdminMarketQuery,
  ): Promise<AdminMarketReport> {
    const now = new Date();
    const day = new Date(+now - DAY_MS);
    const week = new Date(+now - 7 * DAY_MS);
    const recent = Prisma.sql`t.created_at >= ${week} AND t.created_at <= ${now}`;
    const totals = db.$queryRaw<{ xu24h: string; xu7d: string }[]>`
      SELECT coalesce(sum(t.unit_price::numeric * t.quantity) FILTER (WHERE t.created_at >= ${day}), 0)::text AS "xu24h",
             coalesce(sum(t.unit_price::numeric * t.quantity), 0)::text AS "xu7d"
      FROM market_trades t WHERE ${recent}
    `;
    if (view === "listings") {
      const [[sum], rows] = await Promise.all([
        totals,
        db.marketListing.findMany({
          where: {
            status: "ACTIVE",
            expiresAt: { gt: now },
            quantity: { gt: 0 },
          },
          orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
          ...paging(page),
          select: {
            itemCode: true,
            itemName: true,
            seller: { select: character },
            quantity: true,
            unitPrice: true,
            expiresAt: true,
          },
        }),
      ]);
      return {
        ...sum!,
        results: {
          view,
          ...asPage(
            rows.map((row) => ({
              ...row,
              seller: row.seller.displayName,
              unitPrice: row.unitPrice.toString(),
              expiresAt: row.expiresAt.toISOString(),
            })),
          ),
        },
      };
    }
    const { skip, take } = paging(page);
    const [[sum], rows] = await Promise.all([
      totals,
      db.$queryRaw<
        (Omit<AdminMarketTrade, "createdAt"> & { createdAt: Date })[]
      >`
        SELECT t.item_code AS "itemCode", coalesce(l.item_name, i.name) AS "itemName",
               b.display_name AS buyer, s.display_name AS seller, t.seller_id IS NULL AS npc,
               t.quantity, t.unit_price::text AS "unitPrice", l.npc_price::text AS "npcPrice",
               t.flagged, coalesce(${outlier}, false) AS outlier, t.created_at AS "createdAt"
        FROM market_trades t
        LEFT JOIN market_listings l ON l.id = t.listing_id
        LEFT JOIN item_definitions i ON i.code = t.item_code
        LEFT JOIN players b ON b.id = t.buyer_id
        LEFT JOIN players s ON s.id = t.seller_id
        WHERE ${recent} ${view === "outliers" ? Prisma.sql`AND (t.flagged OR ${outlier})` : Prisma.empty}
        ORDER BY t.created_at DESC, t.id DESC LIMIT ${take} OFFSET ${skip}
      `,
    ]);
    return {
      ...sum!,
      results: {
        view,
        ...asPage(
          rows.map((row) => ({
            ...row,
            createdAt: row.createdAt.toISOString(),
          })),
        ),
      },
    };
  }

  public async jobs(now = new Date()): Promise<AdminJobsReport> {
    const since = new Date(+now - 7 * DAY_MS);
    type Job = { code: string; shifts: number; xu: string; seconds: number };
    const [careers, sideJobs, [shipper], attempts] = await this.bounded((db) =>
      Promise.all([
        db.$queryRaw<Job[]>`
        SELECT career AS code, count(*)::int AS shifts, sum(paid)::text AS xu,
               sum(greatest(0, extract(epoch FROM closed_at - started_at)))::float8 AS seconds
        FROM career_shifts WHERE closed_at BETWEEN ${since} AND ${now}
          AND ends_at IS NOT NULL -- ca học việc không có lương
        GROUP BY career ORDER BY career
      `,
        db.$queryRaw<Job[]>`
        SELECT job AS code, count(*)::int AS shifts, sum(paid)::text AS xu,
               sum(greatest(0, extract(epoch FROM ended_at - started_at)))::float8 AS seconds
        FROM side_job_shifts WHERE ended_at BETWEEN ${since} AND ${now}
        GROUP BY job ORDER BY job
      `,
        db.$queryRaw<Omit<Job, "code">[]>`
        SELECT count(*)::int AS shifts,
               coalesce(sum(fare_xu::bigint + tip_xu + bonus_xu + compensation_xu - platform_fee_xu), 0)::text AS xu,
               coalesce(sum(greatest(0, extract(epoch FROM ended_at - started_at))), 0)::float8 AS seconds
        FROM shipper_shifts WHERE ended_at BETWEEN ${since} AND ${now}
      `,
        db.drivingExamAttempt.groupBy({
          by: ["license", "phase"],
          where: {
            phase: { in: [DrivingExamPhase.PASSED, DrivingExamPhase.FAILED] },
            createdAt: { gte: since, lte: now },
          },
          _count: { _all: true },
          orderBy: { license: "asc" },
        }),
      ]),
    );
    const exams = new Map<string, AdminJobsReport["exams"][number]>();
    for (const row of attempts) {
      const exam = exams.get(row.license) ?? {
        license: row.license,
        passed: 0,
        failed: 0,
      };
      if (row.phase === DrivingExamPhase.PASSED) exam.passed = row._count._all;
      else exam.failed = row._count._all;
      exams.set(row.license, exam);
    }
    const jobRow = (
      { code, shifts, xu, seconds }: Job,
      name: string,
      benchmark = false,
    ) => ({
      code,
      name,
      shifts,
      xu,
      xuPerHour: seconds > 0 ? Math.round((Number(xu) * 3600) / seconds) : null,
      benchmark,
    });
    return {
      jobs: [
        ...(shipper!.shifts
          ? [jobRow({ code: "shipper", ...shipper! }, "Shipper", true)]
          : []),
        ...careers.map((job) =>
          jobRow(job, careerNames[job.code] ?? "Nghề khác"),
        ),
      ],
      sideJobs: sideJobs.map((job) =>
        jobRow(job, sideJobNames[job.code]?.name ?? "Việc khác"),
      ),
      exams: [...exams.values()],
    };
  }

  public async guilds(
    { view, guildId, page }: AdminGuildQuery,
    now = new Date(),
  ): Promise<AdminGuildReport> {
    const periodKey = getGameWeekKey(now);
    if (view === "guilds") {
      const rows = await this.prisma.guild.findMany({
        orderBy: [{ nameKey: "asc" }, { id: "asc" }],
        ...paging(page),
        select: {
          id: true,
          name: true,
          tag: true,
          _count: { select: { members: true } },
          scores: {
            where: { period: GUILD_PERIOD.WEEKLY, periodKey },
            select: { points: true },
          },
        },
      });
      return {
        view,
        ...asPage(
          rows.map(({ id, name, tag, _count, scores }) => ({
            id,
            name,
            tag,
            members: _count.members,
            points: (scores[0]?.points ?? 0n).toString(),
          })),
        ),
      };
    }
    const guild = await this.prisma.guild.findUnique({
      where: { id: guildId },
      select: { id: true, name: true },
    });
    if (!guild) throw new NotFoundException("Không tìm thấy hợp tác xã");
    if (view === "members") {
      const rows = await this.prisma.guildMember.findMany({
        where: { guildId: guild.id },
        orderBy: [{ joinedAt: "asc" }, { playerId: "asc" }],
        ...paging(page),
        select: { player: { select: character }, points: true, joinedAt: true },
      });
      return {
        view,
        name: guild.name,
        ...asPage(
          rows.map(({ player, points, joinedAt }) => ({
            name: player.displayName,
            points: points.toString(),
            joinedAt: joinedAt.toISOString(),
          })),
        ),
      };
    }
    const rows = await this.prisma.guildAward.findMany({
      where: {
        guildId: guild.id,
        claimedAt: { gte: new Date(+now - 90 * DAY_MS), lte: now },
      },
      orderBy: [{ claimedAt: "desc" }, { id: "desc" }],
      ...paging(page),
      select: {
        period: true,
        periodKey: true,
        rank: true,
        fundXu: true,
        titleName: true,
        claimedAt: true,
      },
    });
    return {
      view,
      name: guild.name,
      ...asPage(
        rows.map((row) => ({ ...row, claimedAt: row.claimedAt.toISOString() })),
      ),
    };
  }

  public async games(now = new Date()): Promise<AdminGamesReport> {
    const since = new Date(+now - 7 * DAY_MS);
    const week = getGameWeekStart(now);
    const [counts, boards] = await Promise.all([
      this.bounded(
        (db) => db.$queryRaw<
          {
            code: string;
            played: number;
            forfeited: number;
            refunded: number;
          }[]
        >`
        SELECT game AS code, count(*)::int AS played,
               count(*) FILTER (WHERE status = 'REFUNDED' AND economy = 'free_chips')::int AS forfeited,
               count(*) FILTER (WHERE status = 'REFUNDED' AND economy <> 'free_chips')::int AS refunded
        FROM minigame_matches
        WHERE status IN ('SETTLED', 'FLAGGED', 'REFUNDED') AND ended_at BETWEEN ${since} AND ${now}
        GROUP BY game ORDER BY forfeited DESC, played DESC, code
      `,
      ),
      Promise.all(
        Object.values(WEEKLY_BOARDS).map(async (board) => ({
          name: WEEKLY_BOARD_STYLES[board].name,
          unit: WEEKLY_BOARD_STYLES[board].score,
          rows: (await listWeeklyLeaders(this.prisma, board, week)).map(
            ({ name, score }) => ({ name, score }),
          ),
        })),
      ),
    ]);
    const games: Readonly<Record<string, { name: string }>> = {
      ...MINIGAME_CONFIG.games,
      quiz: { name: "Đố vui" },
      rhythm: { name: "Gõ nhịp" },
      ring: { name: "Ném vòng" },
      mole: { name: "Đuổi Chuột Đồng" },
    };
    return {
      boards,
      games: counts.map((row) => ({
        ...row,
        name: games[row.code]?.name ?? "Trò khác",
      })),
    };
  }
}
