import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import {
  GUILD_ACTION,
  GUILD_ROLE,
  type GuildAction,
  type KioskAction,
  type GuildDirectoryEntry,
  type GuildLeaderboardQuery,
  type GuildStatus,
} from "@avoria/contracts";
import {
  applyLedger,
  Prisma,
  PrismaClient,
  type Guild,
  type GuildMember,
} from "@avoria/database";
import {
  containsLink,
  guildPeriods,
  maskBannedWords,
  sanitizeChatText,
} from "@avoria/domain";
import {
  HOUR_MS,
  getGameWeekStart,
  type GuildConfig,
  type VersionedConfig,
} from "@avoria/game-config";
import { lockPlayer } from "../../common/player-state";
import { withIdempotency } from "../../common/idempotency";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { GameConfigService } from "../game-config/game-config.service";
import { canManageGuild, guildCrop, guildFarmAction } from "./guild-farm";
import {
  claimGuildAward,
  guildLeaderboard,
  guildSummaryFields,
} from "./guild-leaderboard";

import { runKiosks } from "./kiosks";
type Tx = Prisma.TransactionClient;

function levelOf(config: GuildConfig, level: number) {
  const value = config.levels[level - 1];
  if (!value) throw new Error("Cấp HTX không có trong config");
  return value;
}

function rejoinAt(left: Date | null, config: GuildConfig) {
  return left
    ? new Date(left.getTime() + config.leaveCooldownHours * HOUR_MS)
    : null;
}

async function getLockedGuild(tx: Tx, guildId: string) {
  await tx.$queryRaw`SELECT id FROM guilds WHERE id = ${guildId} FOR UPDATE`;
  const guild = await tx.guild.findUnique({ where: { id: guildId } });
  if (!guild) throw new NotFoundException("Không tìm thấy HTX");
  return guild;
}

async function joinable(tx: Tx, playerId: string, config: GuildConfig) {
  const player = await lockPlayer(tx, playerId);
  if (player.level < config.unlockLevel)
    throw new ForbiddenException(`Mở HTX ở cấp ${config.unlockLevel}`);
  if (await tx.guildMember.findUnique({ where: { playerId } }))
    throw new ConflictException("Người chơi đã thuộc một HTX");
  const available = rejoinAt(player.guildLeftAt, config);
  if (available && available.getTime() > Date.now())
    throw new ConflictException("Vẫn đang trong thời gian chờ đổi HTX");
}

@Injectable()
export class GuildService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    @Optional() private readonly redis?: RedisTokenService,
  ) {}

  kiosks(playerId: string, command?: { action: KioskAction; key: string }) {
    return runKiosks(this.prisma, this.config, playerId, command);
  }

  async kioskNames() {
    const rows = await this.prisma.kioskLease.findMany({
      where: { week: getGameWeekStart() },
      select: { slot: true, guild: { select: { name: true } } },
    });
    return rows.map(({ slot, guild }) => ({ slot, name: guild.name }));
  }

  public async status(
    playerId: string,
    now = new Date(),
  ): Promise<GuildStatus> {
    const [{ data }, player, membership, honors] = await Promise.all([
      this.config.get("guild"),
      this.prisma.player.findUniqueOrThrow({
        where: { id: playerId },
        select: { guildLeftAt: true },
      }),
      this.prisma.guildMember.findUnique({
        where: { playerId },
        include: { guild: true },
      }),
      this.prisma.guildAwardRecipient.findMany({
        where: { playerId },
        take: 12,
        orderBy: { award: { claimedAt: "desc" } },
        select: {
          award: {
            select: {
              id: true,
              periodKey: true,
              badge: true,
              titleName: true,
              guild: { select: { name: true } },
            },
          },
        },
      }),
    ]);
    const available = rejoinAt(player.guildLeftAt, data);
    const status = {
      unlockLevel: data.unlockLevel,
      createCostXu: data.createCostXu,
      leaveAvailableAt:
        available && available > now ? available.toISOString() : null,
      honors: honors.map(({ award }) => ({
        id: award.id,
        periodKey: award.periodKey,
        badge: award.badge,
        titleName: award.titleName,
        guildName: award.guild.name,
      })),
    };
    if (!membership) return { ...status, guild: null };

    const { guild, role } = membership;
    const level = levelOf(data, guild.level);
    const today = { playerId, dayKey: guildPeriods(now).day };
    const [members, applications, plots, daily] = await Promise.all([
      this.prisma.guildMember.findMany({
        where: { guildId: guild.id },
        orderBy: [{ role: "asc" }, { joinedAt: "asc" }],
        include: { player: { select: { displayName: true } } },
      }),
      canManageGuild(role)
        ? this.prisma.guildApplication.findMany({
            where: { guildId: guild.id },
            orderBy: { createdAt: "asc" },
            include: { player: { select: { displayName: true } } },
          })
        : [],
      this.prisma.guildFarmPlot.findMany({
        where: { guildId: guild.id, cropCode: { not: null } },
        orderBy: { slot: "asc" },
      }),
      this.prisma.guildDaily.findUnique({ where: { playerId_dayKey: today } }),
    ]);
    return {
      ...status,
      guild: {
        id: guild.id,
        name: guild.name,
        tag: guild.tag,
        level: guild.level,
        badge: guild.badge,
        titleName: guild.titleName,
        role,
        fundXu: guild.fundXu.toString(),
        donatedTodayXu: daily?.donatedXu ?? 0,
        donationLimitXu: data.donationLimitXu,
        careToday: daily?.careCount ?? 0,
        careLimit: data.careLimit,
        memberLimit: level.memberLimit,
        plotCount: level.plots,
        marketDiscountBps: level.marketDiscountBps,
        farmXpBonusBps: level.farmXpBonusBps,
        upgradeCostXu: data.levels[guild.level]?.upgradeCostXu ?? null,
        members: members.map((m) => ({
          playerId: m.playerId,
          name: m.player.displayName,
          points: m.points.toString(),
          role: m.role,
        })),
        applications: applications.map((a) => ({
          playerId: a.playerId,
          name: a.player.displayName,
        })),
        plots: plots.flatMap((p) =>
          p.cropCode && p.readyAt
            ? [
                {
                  id: p.id,
                  slot: p.slot,
                  cropCode: p.cropCode,
                  cropName: guildCrop(data, p.cropCode)?.name ?? p.cropCode,
                  readyAt: p.readyAt.toISOString(),
                  harvestSeq: p.harvestSeq,
                },
              ]
            : [],
        ),
        crops: Object.entries(data.crops).map(([code, crop]) => ({
          code,
          ...crop,
        })),
      },
    };
  }

  public async directory(
    playerId: string,
    search: string,
  ): Promise<GuildDirectoryEntry[]> {
    const { data } = await this.config.get("guild");
    const rows = await this.prisma.guild.findMany({
      where: {
        members: { some: {} },
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { tag: { contains: search.toUpperCase() } },
        ],
      },
      orderBy: [{ nameKey: "asc" }, { id: "asc" }],
      take: 30,
      select: {
        ...guildSummaryFields,
        _count: { select: { members: true } },
        applications: { where: { playerId }, select: { playerId: true } },
      },
    });
    return rows.map(({ _count, applications, ...guild }) => ({
      ...guild,
      memberCount: _count.members,
      memberLimit: levelOf(data, guild.level).memberLimit,
      applied: applications.length > 0,
    }));
  }

  public leaderboard(query: GuildLeaderboardQuery) {
    return guildLeaderboard(this.prisma, query);
  }

  public async action(playerId: string, action: GuildAction, key: string) {
    const config = await this.config.get("guild");
    return withIdempotency(
      this.redis,
      `guild-${action.kind}`,
      playerId,
      key,
      (ledgerKey) =>
        this.prisma.$transaction(async (tx) => {
          if (action.kind === GUILD_ACTION.CREATE) {
            await joinable(tx, playerId, config.data);
            const name = sanitizeChatText(action.name.normalize("NFC"));
            if (name.length < 3 || name.length > 24 || containsLink(name))
              throw new BadRequestException("Tên HTX không hợp lệ");
            const bannedWords = (
              await tx.chatBannedWord.findMany({ select: { word: true } })
            ).map((row) => row.word);
            if (
              maskBannedWords(name, bannedWords) !== name ||
              maskBannedWords(action.tag, bannedWords) !== action.tag
            ) {
              throw new BadRequestException("Tên hoặc tag HTX chứa từ bị cấm");
            }
            const guild = await tx.guild
              .create({
                data: {
                  name,
                  nameKey: name.toLocaleLowerCase("vi"),
                  tag: action.tag,
                  members: { create: { playerId, role: GUILD_ROLE.LEADER } },
                },
              })
              .catch((error: unknown) => {
                if (
                  error instanceof Prisma.PrismaClientKnownRequestError &&
                  error.code === "P2002"
                ) {
                  throw new ConflictException(
                    "Tên hoặc tag HTX đã được sử dụng",
                  );
                }
                throw error;
              });
            await applyLedger(
              tx,
              playerId,
              [{ currency: "GOLD", delta: -BigInt(config.data.createCostXu) }],
              "GUILD_CREATE",
              { type: "guild", id: guild.id },
              ledgerKey,
            );
            await tx.guildApplication.deleteMany({ where: { playerId } });
            return { ok: true, guildId: guild.id };
          }

          if (action.kind === GUILD_ACTION.APPLY) {
            const guild = await getLockedGuild(tx, action.guildId);
            await joinable(tx, playerId, config.data);
            await this.assertCapacity(tx, guild, config.data);
            await tx.guildApplication.upsert({
              where: { guildId_playerId: { guildId: guild.id, playerId } },
              create: { guildId: guild.id, playerId },
              update: {},
            });
            return { ok: true, guildId: guild.id };
          }

          const beforeLock = await tx.guildMember.findUnique({
            where: { playerId },
            select: { guildId: true },
          });
          if (!beforeLock)
            throw new ForbiddenException("Cần là thành viên HTX");
          const guild = await getLockedGuild(tx, beforeLock.guildId);
          const member = await tx.guildMember.findUnique({
            where: { playerId },
          });
          if (member?.guildId !== guild.id)
            throw new ForbiddenException("Cần là thành viên HTX");
          await this.memberAction(tx, guild, member, action, config, ledgerKey);
          return { ok: true, guildId: guild.id };
        }),
    );
  }

  private async assertCapacity(tx: Tx, guild: Guild, config: GuildConfig) {
    const count = await tx.guildMember.count({ where: { guildId: guild.id } });
    if (count === 0) throw new NotFoundException("HTX đã ngừng hoạt động");
    if (count >= levelOf(config, guild.level).memberLimit)
      throw new ConflictException("HTX đã đủ thành viên");
  }

  private async memberAction(
    tx: Tx,
    guild: Guild,
    member: GuildMember,
    action: Exclude<GuildAction, { kind: "create" | "apply" }>,
    config: VersionedConfig<"guild">,
    ledgerKey: string,
  ) {
    const playerId = member.playerId;
    const now = new Date();
    if (action.kind === GUILD_ACTION.DONATE) {
      const key = { playerId, dayKey: guildPeriods(now).day };
      const daily = await tx.guildDaily.findUnique({
        where: { playerId_dayKey: key },
      });
      const donated = daily?.donatedXu ?? 0;
      if (donated + action.xu > config.data.donationLimitXu)
        throw new ConflictException("Vượt giới hạn góp quỹ hôm nay");
      await applyLedger(
        tx,
        playerId,
        [{ currency: "GOLD", delta: -BigInt(action.xu) }],
        "GUILD_DONATE",
        { type: "guild", id: guild.id },
        ledgerKey,
      );
      await tx.guildDaily.upsert({
        where: { playerId_dayKey: key },
        create: { ...key, donatedXu: action.xu },
        update: { donatedXu: { increment: action.xu } },
      });
      const unit = config.data.donationXuPerPoint;
      const earned =
        Math.floor((donated + action.xu) / unit) - Math.floor(donated / unit);
      await tx.guildMember.update({
        where: { playerId },
        data: { points: { increment: earned } },
      });
      await tx.guild.update({
        where: { id: guild.id },
        data: { fundXu: { increment: action.xu } },
      });
      return;
    }

    if (action.kind === GUILD_ACTION.LEAVE) {
      if (member.role === GUILD_ROLE.LEADER) {
        const count = await tx.guildMember.count({
          where: { guildId: guild.id },
        });
        if (count > 1)
          throw new ConflictException(
            "Hãy chuyển quyền Chủ nhiệm cho thành viên khác trước khi rời HTX",
          );
        await tx.guildApplication.deleteMany({ where: { guildId: guild.id } });
      }
      await this.removeMember(tx, playerId, now);
      return;
    }

    if (
      action.kind === GUILD_ACTION.CARE ||
      action.kind === GUILD_ACTION.HARVEST
    ) {
      return guildFarmAction(tx, guild, member, action, config, this.config);
    }

    if (!canManageGuild(member.role))
      throw new ForbiddenException("Cần quyền Chủ nhiệm hoặc Phó chủ nhiệm");
    if (action.kind === GUILD_ACTION.PLANT)
      return guildFarmAction(tx, guild, member, action, config, this.config);
    if (action.kind === GUILD_ACTION.CLAIM)
      return claimGuildAward(
        tx,
        guild,
        action.period,
        action.periodKey,
        this.config,
      );
    if (action.kind === GUILD_ACTION.REVIEW) {
      const application = await tx.guildApplication.findUnique({
        where: {
          guildId_playerId: { guildId: guild.id, playerId: action.playerId },
        },
      });
      if (!application)
        throw new NotFoundException("Không tìm thấy đơn gia nhập");
      if (action.approve) {
        await joinable(tx, action.playerId, config.data);
        await this.assertCapacity(tx, guild, config.data);
        await tx.guildMember.create({
          data: { guildId: guild.id, playerId: action.playerId },
        });
        await tx.guildApplication.deleteMany({
          where: { playerId: action.playerId },
        });
      } else {
        await tx.guildApplication.delete({
          where: {
            guildId_playerId: { guildId: guild.id, playerId: action.playerId },
          },
        });
      }
      return;
    }

    if (member.role !== GUILD_ROLE.LEADER)
      throw new ForbiddenException("Cần quyền Chủ nhiệm");
    if (action.kind === GUILD_ACTION.UPGRADE) {
      const next = config.data.levels[guild.level];
      if (!next) throw new ConflictException("HTX đã đạt cấp tối đa");
      if (guild.fundXu < BigInt(next.upgradeCostXu))
        throw new ConflictException("Quỹ HTX không đủ Xu");
      await tx.guild.update({
        where: { id: guild.id },
        data: {
          level: { increment: 1 },
          fundXu: { decrement: next.upgradeCostXu },
        },
      });
      return;
    }

    const target = await tx.guildMember.findFirst({
      where: { playerId: action.playerId, guildId: guild.id },
    });
    if (!target || target.playerId === playerId)
      throw new BadRequestException("Thành viên đích không hợp lệ");
    if (action.kind === GUILD_ACTION.KICK) {
      await this.removeMember(tx, target.playerId, now);
      return;
    }
    if (action.role === GUILD_ROLE.LEADER) {
      await tx.guildMember.update({
        where: { playerId },
        data: { role: GUILD_ROLE.OFFICER },
      });
    }
    await tx.guildMember.update({
      where: { playerId: target.playerId },
      data: { role: action.role },
    });
  }

  private async removeMember(tx: Tx, playerId: string, now: Date) {
    await lockPlayer(tx, playerId);
    await tx.guildMember.delete({ where: { playerId } });
    await tx.player.update({
      where: { id: playerId },
      data: { guildLeftAt: now },
    });
  }
}
