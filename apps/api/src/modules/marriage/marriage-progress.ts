import { applyLedger, type PlayerBlock, type Prisma } from "@avoria/database";
import { addIntimacy, coupleXp, marriagePair } from "@avoria/domain";
import {
  getGameDayStart,
  MARRIAGE_DAILY_QUEST,
  type GameplayConfig,
} from "@avoria/game-config";
import { lockPlayerRow, grantXp } from "../../common/player-state";

type Tx = Prisma.TransactionClient;
type Config = GameplayConfig["marriage"];

export async function lockMarriagePair(tx: Tx, a: string, b: string) {
  const pair = marriagePair(a, b);
  await lockPlayerRow(tx, pair.playerAId);
  if (a !== b) await lockPlayerRow(tx, pair.playerBId);
  return pair;
}

export async function findPairBlock(
  tx: Tx,
  a: string,
  b: string,
): Promise<PlayerBlock | null> {
  return tx.playerBlock.findFirst({
    where: {
      OR: [
        { blockerId: a, blockedId: b },
        { blockerId: b, blockedId: a },
      ],
    },
  });
}

export async function trackIntimacy(
  tx: Tx,
  actor: string,
  owner: string,
  kind: keyof Config["intimacy"],
  config: Config,
  now: Date,
) {
  const where = { playerAId_playerBId: marriagePair(actor, owner) };
  const friendship = await tx.friendship.findUnique({ where });
  if (friendship?.state !== "ACCEPTED") return;
  const { earned, ...daily } = addIntimacy(
    friendship,
    config.intimacy[kind],
    config.intimacyDailyCap,
    now,
  );
  if (earned)
    await tx.friendship.update({
      where,
      data: { ...daily, intimacy: { increment: earned } },
    });
}

export async function trackCoupleCare(
  tx: Tx,
  marriageId: string,
  actor: string,
  owner: string,
  config: Config,
  now: Date,
) {
  const { playerAId, playerBId } = marriagePair(actor, owner);
  const day = getGameDayStart(now);
  const where = { marriageId_day: { marriageId, day } };
  const count = actor === playerAId ? "countA" : "countB";
  const progress = await tx.marriageDaily.upsert({
    where,
    create: { marriageId, day, [count]: 1 },
    update: { [count]: { increment: 1 } },
  });
  const reward = config.dailyQuest;
  if (
    progress.rewardedAt ||
    !progress.countA ||
    !progress.countB ||
    progress.countA + progress.countB < reward.target
  )
    return progress[count];

  await tx.marriageDaily.update({ where, data: { rewardedAt: now } });
  await tx.marriage.update({
    where: { id: marriageId },
    data: { intimacy: { increment: reward.intimacy } },
  });
  for (const playerId of [playerAId, playerBId]) {
    await applyLedger(
      tx,
      playerId,
      [
        { currency: "GOLD", delta: BigInt(reward.rewardXu) },
        { currency: "TICKET", delta: BigInt(reward.rewardTickets) },
      ],
      "MARRIAGE_REWARD",
      { type: MARRIAGE_DAILY_QUEST, id: marriageId },
      `${marriageId}:${day.toISOString()}:${playerId}`,
    );
    await grantXp(
      tx,
      playerId,
      coupleXp(reward.baseXp, config.coupleXpBonusPct),
    );
  }
  return progress[count];
}
