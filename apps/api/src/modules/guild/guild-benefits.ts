import type { Prisma } from "@avoria/database";
import type { GameConfigService } from "../game-config/game-config.service";

export async function guildBenefits(
  tx: Prisma.TransactionClient,
  playerId: string,
  config: GameConfigService,
) {
  const member = await tx.guildMember.findUnique({
    where: { playerId },
    select: { guild: { select: { level: true } } },
  });
  if (!member) return;
  return (await config.get("guild")).data.levels[member.guild.level - 1];
}
