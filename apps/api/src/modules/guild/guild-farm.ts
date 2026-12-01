import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import {
  GUILD_ACTION,
  GUILD_PERIOD,
  GUILD_ROLE,
  type GuildAction,
} from "@avoria/contracts";
import type { Guild, GuildMember, Prisma } from "@avoria/database";
import { guildHarvestShares, guildPeriods } from "@avoria/domain";
import type { GuildConfig, VersionedConfig } from "@avoria/game-config";
import type { GameConfigService } from "../game-config/game-config.service";
import { sendMail } from "../mail/mail.service";

type Tx = Prisma.TransactionClient;
type FarmAction = Extract<GuildAction, { kind: "plant" | "care" | "harvest" }>;

export function guildCrop(config: GuildConfig, code: string) {
  return Object.entries(config.crops).find(([key]) => key === code)?.[1];
}

async function score(tx: Tx, guildId: string, now: Date, points: number) {
  const keys = guildPeriods(now);
  for (const period of [GUILD_PERIOD.WEEKLY, GUILD_PERIOD.MONTHLY]) {
    const key = { guildId, period, periodKey: keys[period] };
    await tx.guildScore.upsert({
      where: { guildId_period_periodKey: key },
      create: { ...key, points },
      update: { points: { increment: points } },
    });
  }
}

export async function guildFarmAction(
  tx: Tx,
  guild: Guild,
  member: GuildMember,
  action: FarmAction,
  current: VersionedConfig<"guild">,
  config: GameConfigService,
) {
  if (action.kind === GUILD_ACTION.PLANT) {
    const crop = guildCrop(current.data, action.cropCode);
    const level = current.data.levels[guild.level - 1];
    if (!crop || !level || action.slot >= level.plots)
      throw new BadRequestException("Giống hoặc ô đất không hợp lệ");
    if (guild.fundXu < BigInt(crop.costXu))
      throw new ConflictException("Quỹ HTX không đủ Xu");
    const existing = await tx.guildFarmPlot.findUnique({
      where: { guildId_slot: { guildId: guild.id, slot: action.slot } },
    });
    if (existing?.cropCode) throw new ConflictException("Ô đất đang có cây");
    const data = {
      cropCode: action.cropCode,
      configVersion: current.version,
      readyAt: new Date(Date.now() + crop.growthSeconds * 1000),
    };
    await tx.guildFarmPlot.upsert({
      where: { guildId_slot: { guildId: guild.id, slot: action.slot } },
      update: { ...data, harvestSeq: { increment: 1 } },
      create: { ...data, guildId: guild.id, slot: action.slot, harvestSeq: 1 },
    });
    await tx.guild.update({
      where: { id: guild.id },
      data: { fundXu: { decrement: crop.costXu } },
    });
    return;
  }

  await tx.$queryRaw`SELECT id FROM guild_farm_plots WHERE id = ${action.plotId} AND guild_id = ${guild.id} FOR UPDATE`;
  const plot = await tx.guildFarmPlot.findFirst({
    where: { id: action.plotId, guildId: guild.id },
  });
  if (!plot) throw new NotFoundException("Không tìm thấy ô đất HTX");
  if (
    plot.harvestSeq !== action.harvestSeq ||
    !plot.cropCode ||
    !plot.readyAt
  ) {
    throw new ConflictException("Vụ cây đã kết thúc hoặc đã đổi");
  }
  // Claim khóa độc quyền cùng khóa này để kỳ cũ chốt sau mọi lượt đã ghi điểm.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(28, 1)`;
  const now = new Date();
  if (action.kind === GUILD_ACTION.CARE) {
    if (now >= plot.readyAt)
      throw new ConflictException("Cây đã sẵn sàng để thu hoạch");
    const key = { playerId: member.playerId, dayKey: guildPeriods(now).day };
    const daily = await tx.guildDaily.findUnique({
      where: { playerId_dayKey: key },
    });
    if ((daily?.careCount ?? 0) >= current.data.careLimit)
      throw new ConflictException("Đã hết lượt chăm sóc hôm nay");
    await tx.guildDaily.upsert({
      where: { playerId_dayKey: key },
      create: { ...key, careCount: 1 },
      update: { careCount: { increment: 1 } },
    });
    const contribution = { plotId: plot.id, playerId: member.playerId };
    const points = current.data.careContributionPoints;
    await tx.guildCropContribution.upsert({
      where: { plotId_playerId: contribution },
      create: { ...contribution, points },
      update: { points: { increment: points } },
    });
    await tx.guildMember.update({
      where: { playerId: member.playerId },
      data: { points: { increment: points } },
    });
    await score(tx, guild.id, now, current.data.careScore);
    return;
  }

  if (now < plot.readyAt) throw new ConflictException("Cây chưa chín");
  const cropRules = (await config.get("guild", plot.configVersion)).data;
  const crop = guildCrop(cropRules, plot.cropCode);
  if (!crop) throw new Error("Thiếu config giống cây của vụ HTX");
  const contributions = await tx.guildCropContribution.findMany({
    where: { plotId: plot.id },
  });
  const payout = guildHarvestShares(
    crop.harvestXu,
    cropRules.fundHarvestPercent,
    contributions,
  );
  const mailConfig = (await config.get("mail")).data;
  for (const { playerId, xu } of payout.shares) {
    if (xu === 0) continue;
    await sendMail(
      tx,
      playerId,
      {
        kind: "GUILD",
        title: `Chia thưởng HTX · ${crop.name}`,
        body: guild.name,
        attachments: { xu },
        dedupeKey: `guild-harvest:${plot.id}:${plot.harvestSeq}:${playerId}`,
      },
      mailConfig,
      now,
    );
  }
  await tx.guildCropContribution.deleteMany({ where: { plotId: plot.id } });
  await tx.guildFarmPlot.update({
    where: { id: plot.id },
    data: { cropCode: null, readyAt: null, configVersion: null },
  });
  await tx.guild.update({
    where: { id: guild.id },
    data: { fundXu: { increment: payout.fund } },
  });
  await score(tx, guild.id, now, crop.score);
}

export function canManageGuild(role: GuildMember["role"]) {
  return role === GUILD_ROLE.LEADER || role === GUILD_ROLE.OFFICER;
}
