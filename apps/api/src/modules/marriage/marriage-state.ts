import type { MarriageState } from "@avoria/contracts";
import type { Prisma, PrismaClient } from "@avoria/database";
import { coupleXp } from "@avoria/domain";
import { getGameDayStart } from "@avoria/game-config";
import type { GameConfigService } from "../game-config/game-config.service";

const person = {
  id: true,
  username: true,
  displayName: true,
} satisfies Prisma.PlayerSelect;
export const member = (id: string) => ({
  OR: [{ playerAId: id }, { playerBId: id }],
});
export const partnerId = (
  id: string,
  pair: { playerAId: string; playerBId: string },
) => (pair.playerAId === id ? pair.playerBId : pair.playerAId);

export async function readMarriageState(
  db: PrismaClient,
  config: GameConfigService,
  id: string,
): Promise<MarriageState> {
  const now = new Date();
  const [{ data: cfg }, player, friends, proposals, marriage] =
    await Promise.all([
      config.get("marriage"),
      db.player.findUniqueOrThrow({
        where: { id },
        select: { level: true },
      }),
      db.friendship.findMany({
        where: { ...member(id), state: "ACCEPTED" },
        include: {
          playerA: { select: { ...person, level: true, spouseId: true } },
          playerB: { select: { ...person, level: true, spouseId: true } },
        },
      }),
      db.marriageProposal.findMany({
        where: { ...member(id), closedAt: null, expiresAt: { gt: now } },
        orderBy: { expiresAt: "asc" },
      }),
      db.marriage.findFirst({
        where: { ...member(id), divorcedAt: null },
        include: {
          daily: { where: { day: getGameDayStart(now) } },
          chest: {
            orderBy: { id: "asc" },
            include: { item: { select: { name: true } } },
          },
        },
      }),
    ]);
  const ids = new Set(proposals.map((p) => partnerId(id, p)));
  if (marriage) ids.add(partnerId(id, marriage));
  const people = new Map(
    (
      await db.player.findMany({
        where: { id: { in: [...ids] } },
        select: person,
      })
    ).map((p) => [p.id, p]),
  );
  const partner = marriage && people.get(partnerId(id, marriage));
  const barns = partner
    ? await db.barn.findMany({
        where: { home: { playerId: partner.id } },
        select: { type: true },
      })
    : [];
  const day = marriage?.daily[0];
  return {
    level: player.level,
    pairs: friends.map((f) => {
      const { spouseId, ...other } = f.playerAId === id ? f.playerB : f.playerA;
      return { ...other, intimacy: f.intimacy, available: spouseId === null };
    }),
    proposals: proposals.flatMap((p) => {
      const other = people.get(partnerId(id, p));
      return other
        ? [
            {
              id: p.id,
              partner: other,
              incoming: p.senderId !== id,
              ringCode: p.ringCode,
              accepted: !!p.acceptedAt,
              expiresAt: p.expiresAt.toISOString(),
            },
          ]
        : [];
    }),
    marriage:
      marriage && partner
        ? {
            partner,
            ringCode: marriage.ringCode,
            intimacy: marriage.intimacy,
            barnTypes: barns.map((barn) => barn.type),
            daily: {
              mine:
                (id === marriage.playerAId ? day?.countA : day?.countB) ?? 0,
              theirs:
                (id === marriage.playerAId ? day?.countB : day?.countA) ?? 0,
              rewarded: !!day?.rewardedAt,
            },
            chest: marriage.chest.map(
              ({ id, item, itemCode, quantity, depositedBy }) => ({
                id,
                name: item.name,
                itemCode,
                quantity,
                depositedBy,
              }),
            ),
          }
        : null,
    settings: {
      unlockLevel: cfg.unlockLevel,
      minIntimacy: cfg.minIntimacy,
      sharedChestSlots: cfg.sharedChestSlots,
      dailyTarget: cfg.dailyQuest.target,
      rings: cfg.rings,
      dailyReward: {
        intimacy: cfg.dailyQuest.intimacy,
        xu: cfg.dailyQuest.rewardXu,
        tickets: cfg.dailyQuest.rewardTickets,
        xp: coupleXp(cfg.dailyQuest.baseXp, cfg.coupleXpBonusPct),
      },
      coupleXpBonusPct: cfg.coupleXpBonusPct,
      coupleCareEnergy: cfg.coupleCareEnergy,
    },
  };
}
