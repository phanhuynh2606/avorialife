import { MARRIAGE_ZONE_CHANNEL } from "@avoria/contracts";
import type { MarriageProposal, Prisma, PrismaClient } from "@avoria/database";
import type { GameplayConfig } from "@avoria/game-config";
import type { RedisTokenService } from "../auth/services/redis-token.service";
import type { GameConfigService } from "../game-config/game-config.service";
import { sendMail } from "../mail/mail.service";
import { lockMarriagePair } from "./marriage-progress";

type Tx = Prisma.TransactionClient;

export async function refundMarriageProposal(
  tx: Tx,
  p: MarriageProposal,
  mail: GameplayConfig["mail"],
  now: Date,
) {
  await sendMail(
    tx,
    p.senderId,
    {
      kind: "SYSTEM",
      title: "Hoàn phí cầu hôn",
      attachments: { xu: p.feeXu },
      dedupeKey: `marriage:proposal:${p.id}`,
      keepUntilClaimed: true,
    },
    mail,
    now,
  );
  await tx.marriageProposal.update({
    where: { id: p.id },
    data: { closedAt: now },
  });
}

export async function announceMarriage(
  db: PrismaClient,
  redis: RedisTokenService | undefined,
  id: string,
) {
  if (!redis) return;
  await db.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM marriages WHERE id = ${id} AND announced_at IS NULL FOR UPDATE`;
    if (!locked.length) return;
    const marriage = await tx.marriage.findFirst({
      where: { id, announcedAt: null },
    });
    if (!marriage) return;
    const { playerAId, playerBId, ringCode } = marriage;
    let celebration;
    if (!marriage.divorcedAt) {
      const [a, b] = await Promise.all([
        tx.player.findUniqueOrThrow({
          where: { id: playerAId },
          select: { displayName: true },
        }),
        tx.player.findUniqueOrThrow({
          where: { id: playerBId },
          select: { displayName: true },
        }),
      ]);
      celebration = {
        marriageId: id,
        nameA: a.displayName,
        nameB: b.displayName,
        ringCode,
      };
    }
    const receivers = await redis.publish(
      MARRIAGE_ZONE_CHANNEL,
      JSON.stringify({
        playerIds: [playerAId, playerBId],
        celebration,
      }),
    );
    if (receivers)
      await tx.marriage.update({
        where: { id },
        data: { announcedAt: new Date() },
      });
  });
}

export async function sweepMarriageDelivery(
  db: PrismaClient,
  config: GameConfigService,
  redis: RedisTokenService | undefined,
  onError: (error: unknown) => void,
) {
  const now = new Date();
  const expired = await db.marriageProposal.findMany({
    where: { closedAt: null, expiresAt: { lte: now } },
    orderBy: { expiresAt: "asc" },
    take: 50,
  });
  if (expired.length) {
    const { data: mail } = await config.get("mail");
    for (const p of expired)
      await db
        .$transaction(async (tx) => {
          await lockMarriagePair(tx, p.playerAId, p.playerBId);
          const fresh = await tx.marriageProposal.findUnique({
            where: { id: p.id },
          });
          if (fresh && !fresh.closedAt)
            await refundMarriageProposal(tx, fresh, mail, now);
        })
        .catch((error: unknown) => onError(error));
  }
  if (redis) {
    const pending = await db.marriage.findMany({
      where: { announcedAt: null },
      select: { id: true },
      orderBy: { marriedAt: "asc" },
      take: 50,
    });
    for (const { id } of pending)
      await announceMarriage(db, redis, id).catch((error: unknown) =>
        onError(error),
      );
  }
}
