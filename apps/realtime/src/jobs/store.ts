import { applyLedger, type PrismaClient } from "@avoria/database";
import { JOBS_CONFIG as J, getGameDayStart } from "@avoria/game-config";

export interface JobToday {
  shifts: number;
  xu: number;
}

export interface JobStore {
  level(playerId: string): Promise<number>;
  today(playerId: string, now: Date): Promise<JobToday>;
  /** Trả Xu một ca trong transaction có khóa người chơi: hết ca/chạm trần thì trả bớt hoặc 0, không vượt khi gọi song song. */
  pay(playerId: string, xu: number, key: string, now: Date): Promise<{ paid: number; today: JobToday }>;
}

type Db = Pick<PrismaClient, "$transaction" | "player" | "ledgerTransaction">;
type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

async function countToday(db: Tx | Db, playerId: string, now: Date): Promise<JobToday> {
  const rows = await db.ledgerTransaction.findMany({
    where: { playerId, reason: "JOB_REWARD", createdAt: { gte: getGameDayStart(now) } },
    select: { entries: { select: { amount: true } } },
  });
  return { shifts: rows.length, xu: rows.reduce((t, r) => t + r.entries.reduce((u, e) => u + Number(e.amount), 0), 0) };
}

export function createPrismaJobStore(db: Db): JobStore {
  return {
    async level(playerId) {
      return (await db.player.findUnique({ where: { id: playerId }, select: { level: true } }))?.level ?? 0;
    },
    today: (playerId, now) => countToday(db, playerId, now),
    pay(playerId, xu, key, now) {
      return db.$transaction(async (tx: Tx) => {
        await tx.$queryRaw`SELECT id FROM players WHERE id = ${playerId} FOR UPDATE`;
        const today = await countToday(tx, playerId, now);
        const paid = today.shifts >= J.shiftsPerDay ? 0 : Math.max(0, Math.min(xu, J.dailyXuCap - today.xu));
        if (paid <= 0) return { paid: 0, today };
        await applyLedger(tx, playerId, [{ currency: "GOLD", delta: BigInt(paid) }], "JOB_REWARD", { type: "job", id: key }, `job:${key}`);
        return { paid, today: { shifts: today.shifts + 1, xu: today.xu + paid } };
      });
    },
  };
}
