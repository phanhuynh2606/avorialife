import type { Prisma } from "@avoria/database";
import { AFFINITY_CONFIG, affinityKey, getGameDayStart } from "@avoria/game-config";

type Tx = Prisma.TransactionClient;

/** +thân từ ghé thăm/dùng dịch vụ NPC, chặn ở serviceDailyCap mỗi ngày game; trả số thân thực cộng. */
export async function gainServiceAffinity(db: Tx, playerId: string, npcCode: string, now = new Date()) {
  const npc = affinityKey(npcCode);
  const day = getGameDayStart(now);
  const row = await db.npcAffinity.findUnique({ where: { playerId_npcCode: { playerId, npcCode: npc } } });
  const today = row?.day?.getTime() === day.getTime() ? row.todayGain : 0;
  if (today >= AFFINITY_CONFIG.serviceDailyCap) return 0;
  await db.npcAffinity.upsert({
    where: { playerId_npcCode: { playerId, npcCode: npc } },
    create: { playerId, npcCode: npc, points: 1, day, todayGain: 1 },
    update: { points: { increment: 1 }, day, todayGain: today + 1 },
  });
  return 1;
}
