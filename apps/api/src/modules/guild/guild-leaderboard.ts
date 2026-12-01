import { BadRequestException, ConflictException } from "@nestjs/common";
import {
  GUILD_PERIOD,
  type GuildLeaderboard,
  type GuildLeaderboardQuery,
} from "@avoria/contracts";
import type { Guild, Prisma } from "@avoria/database";
import {
  guildPeriodStart,
  guildPeriods,
  guildPreviousPeriods,
} from "@avoria/domain";
import type { GameConfigService } from "../game-config/game-config.service";

type Tx = Prisma.TransactionClient;
type Period = GuildLeaderboardQuery["period"];
const PAGE_SIZE = 30;

export const guildSummaryFields = {
  id: true,
  name: true,
  tag: true,
  level: true,
  badge: true,
  titleName: true,
} as const;

function standings(tx: Tx, period: Period, periodKey: string, take: number) {
  return tx.guildScore.findMany({
    where: { period, periodKey },
    orderBy: [{ points: "desc" }, { guildId: "asc" }],
    take,
    include: { guild: { select: guildSummaryFields } },
  });
}

export async function guildLeaderboard(
  tx: Tx,
  query: GuildLeaderboardQuery,
  now = new Date(),
): Promise<GuildLeaderboard> {
  const { period } = query;
  const currentKey = guildPeriods(now)[period];
  const previousKey = guildPreviousPeriods(now)[period];
  const periodKey = query.periodKey ?? currentKey;
  if (!guildPeriodStart(period, periodKey) || periodKey > currentKey)
    throw new BadRequestException("Kỳ xếp hạng không hợp lệ");
  const rows = await standings(tx, period, periodKey, PAGE_SIZE);
  const awards = await tx.guildAward.findMany({
    where: {
      period,
      periodKey,
      guildId: { in: rows.slice(0, 3).map((row) => row.guildId) },
    },
    select: { guildId: true },
  });
  const claimed = new Set(awards.map((award) => award.guildId));
  return {
    currentKey,
    previousKey,
    periodKey,
    standings: rows.map(({ guild, points }, index) => ({
      rank: index + 1,
      guild,
      points: points.toString(),
      claimed: claimed.has(guild.id),
    })),
  };
}

export async function claimGuildAward(
  tx: Tx,
  guild: Guild,
  period: Period,
  periodKey: string,
  config: GameConfigService,
) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(28, 1)`;
  const now = new Date();
  const start = guildPeriodStart(period, periodKey);
  if (!start || periodKey >= guildPeriods(now)[period])
    throw new BadRequestException(
      "Kỳ xếp hạng chưa kết thúc hoặc không hợp lệ",
    );

  const key = { guildId: guild.id, period, periodKey };
  if (
    await tx.guildAward.findUnique({ where: { guildId_period_periodKey: key } })
  )
    return;
  const rewards = (await config.getAt("guild", start)).data.rewards;
  const rows = await standings(tx, period, periodKey, rewards[period].length);
  const index = rows.findIndex((row) => row.guildId === guild.id);
  const reward = rewards[period][index];
  if (!reward)
    throw new ConflictException("HTX không nằm trong Top 3 của kỳ này");

  const badge = "badge" in reward ? reward.badge : null;
  const title = "titleCode" in reward ? reward : null;
  const members = await tx.guildMember.findMany({
    where: { guildId: guild.id },
    select: { playerId: true },
  });

  await tx.guildAward.create({
    data: {
      ...key,
      rank: index + 1,
      fundXu: reward.fundXu,
      badge,
      titleCode: title?.titleCode,
      titleName: title?.titleName,
      recipients: { createMany: { data: members } },
    },
  });
  await tx.guild.update({
    where: { id: guild.id },
    data: {
      fundXu: { increment: reward.fundXu },
      ...(badge &&
      period === GUILD_PERIOD.WEEKLY &&
      (!guild.badgePeriod || guild.badgePeriod < periodKey)
        ? { badge, badgePeriod: periodKey }
        : {}),
      ...(title && (!guild.titlePeriod || guild.titlePeriod < periodKey)
        ? {
            titleCode: title.titleCode,
            titleName: title.titleName,
            titlePeriod: periodKey,
          }
        : {}),
    },
  });
}
