import type { Prisma, PrismaClient } from "@prisma/client";

type Db = Prisma.TransactionClient | PrismaClient;
type Objective = { event: string; target: number; filter?: string; distinct?: boolean };
const ONCE = "once";

/**
 * Cộng tiến độ cốt truyện + nhiệm vụ riêng NPC đang nhận (ACTIVE). Dùng chung API và realtime
 * (việc làm thêm chạy ở realtime) để mọi nguồn sự kiện đếm cùng một cách.
 */
export async function trackStoryQuest(
  db: Db,
  playerId: string,
  defs: readonly { code: string; objectives: readonly Objective[] }[],
  event: string,
  amount: number,
  detail?: string,
) {
  const active = await db.questProgress.findMany({
    where: { playerId, periodKey: ONCE, state: "ACTIVE", questCode: { in: defs.map((s) => s.code) } },
  });
  for (const row of active) {
    const def = defs.find((s) => s.code === row.questCode);
    if (!def) continue;
    for (const [k, o] of def.objectives.entries()) {
      if (o.event !== event || (o.filter && o.filter !== detail)) continue;
      const i = k + 1;
      // mục tiêu "khác nhau": dòng đánh dấu `mã#mục#chi tiết` (khóa unique) — đã có thì không đếm lại
      if (o.distinct) {
        if (!detail) continue;
        const mark = await db.questProgress.createMany({
          data: [{ playerId, questCode: `${row.questCode}#${i}#${detail}`, periodKey: ONCE, state: "CLAIMED" }],
          skipDuplicates: true,
        });
        if (mark.count === 0) continue;
      }
      // cộng trong SQL để 2 sự kiện song song không mất lượt
      await db.$executeRaw`UPDATE quest_progress SET steps[${i}] = COALESCE(steps[${i}], 0) + ${o.distinct ? 1 : amount}, updated_at = now() WHERE id = ${row.id}`;
    }
  }
}
