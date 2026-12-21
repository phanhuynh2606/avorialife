import type { Prisma } from "@prisma/client";
import { DAY_MS, getGameDayStart } from "@avoria/game-config";
import { earnedTicketsToday } from "./ledger";

export interface JobToday {
  shifts: number;
  xu: number;
  tickets: number;
}

export async function countToday(
  db: Pick<Prisma.TransactionClient, "ledgerTransaction" | "ledgerEntry">,
  playerId: string,
  now: Date,
): Promise<JobToday> {
  const dayStart = getGameDayStart(now);
  const [rows, tickets] = await Promise.all([
    db.ledgerTransaction.findMany({
      where: {
        playerId,
        reason: "JOB_REWARD",
        NOT: { idempotencyKey: { startsWith: "career:" } },
        createdAt: { gte: dayStart, lt: new Date(dayStart.getTime() + DAY_MS) },
      },
      select: {
        entries: { where: { currency: "GOLD" }, select: { amount: true } },
      },
    }),
    earnedTicketsToday(db, playerId, dayStart),
  ]);
  // Ca có phiếu nhưng không có Xu vẫn tính. Ca không ghi thưởng vào sổ không chiếm lượt.
  return {
    shifts: rows.length,
    xu: rows.reduce(
      (total, row) =>
        total +
        row.entries.reduce((sum, entry) => sum + Number(entry.amount), 0),
      0,
    ),
    tickets,
  };
}
