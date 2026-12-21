import type { Prisma } from "@prisma/client";
import { CareerRules, DAY_MS, getGameDayStart } from "@avoria/game-config";
import { earnedTicketsToday } from "./ledger";

// Ca học dùng endsAt null để không tính vào công và thời gian nghỉ của ca thật.
export function careerDeadline(shift: { endsAt: Date | null; startedAt: Date; snapshot: Prisma.JsonValue }) {
  if (shift.endsAt) return shift.endsAt.getTime();
  const rules = CareerRules.parse((shift.snapshot as Prisma.JsonObject).r);
  return shift.startedAt.getTime() + rules.practiceSeconds * 1000;
}

export async function hasLiveCareerShift(tx: Prisma.TransactionClient, playerId: string, now: Date) {
  const shift = await tx.careerShift.findFirst({
    where: { playerId, closedAt: null },
    select: { startedAt: true, endsAt: true, snapshot: true },
  });
  return !!shift && now.getTime() < careerDeadline(shift);
}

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
