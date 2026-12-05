import { applyLedger, earnedTicketsToday, trackStoryQuest, type PrismaClient } from "@avoria/database";
import { DAY_MS, DEFAULT_GAMEPLAY_CONFIG, JOBS_CONFIG as J, SIDE_QUESTS, getGameDayStart, getGameWeekKey, type JobCode, type QuestConfig } from "@avoria/game-config";
import type { ConfigSource, MinigameConfigSource } from "../minigame/config-source";

// Mặc định cho test; production truyền nguồn đọc bản Published để Admin sửa cốt truyện là ăn ngay
const DEFAULT_QUEST: ConfigSource<QuestConfig> = { get: async () => DEFAULT_GAMEPLAY_CONFIG.quest };

export interface JobToday {
  shifts: number;
  xu: number;
  tickets: number;
}

export interface JobPayResult {
  paid: number;
  tickets: number;
  cleanStreetAdded: number;
  today: JobToday;
}

export interface JobStore {
  level(playerId: string): Promise<number>;
  today(playerId: string, now: Date): Promise<JobToday>;
  /** Trả Xu + Phiếu Giải Trí (+ điểm Phố Sạch nếu Dọn rác) trong 1 transaction có khóa người chơi. */
  pay(playerId: string, job: JobCode, xu: number, key: string, now: Date): Promise<JobPayResult>;
}

type Db = Pick<PrismaClient, "$transaction" | "player" | "ledgerTransaction" | "ledgerEntry" | "cleanStreetContribution" | "questProgress">;
type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

async function countToday(db: Tx | Db, playerId: string, now: Date): Promise<JobToday> {
  const dayStart = getGameDayStart(now);
  const [rows, tickets] = await Promise.all([
    db.ledgerTransaction.findMany({
      where: { playerId, reason: "JOB_REWARD", createdAt: { gte: dayStart, lt: new Date(dayStart.getTime() + DAY_MS) } },
      select: { entries: { where: { currency: "GOLD" }, select: { amount: true } } },
    }),
    earnedTicketsToday(db, playerId, dayStart),
  ]);
  return {
    shifts: rows.length,
    xu: rows.reduce((t, r) => t + r.entries.reduce((u, e) => u + Number(e.amount), 0), 0),
    tickets,
  };
}

export function createPrismaJobStore(
  db: Db,
  config: MinigameConfigSource,
  questConfig: ConfigSource<QuestConfig> = DEFAULT_QUEST,
): JobStore {
  return {
    async level(playerId) {
      return (await db.player.findUnique({ where: { id: playerId }, select: { level: true } }))?.level ?? 0;
    },
    today: (playerId, now) => countToday(db, playerId, now),
    async pay(playerId, job, xu, key, now) {
      const { dailyCap } = (await config.get()).economy.ticket;
      return db.$transaction(async (tx: Tx) => {
        await tx.$queryRaw`SELECT id FROM players WHERE id = ${playerId} FOR UPDATE`;
        const idempotencyKey = `job:${key}`;
        const previous = await tx.ledgerTransaction.findUnique({
          where: { playerId_idempotencyKey: { playerId, idempotencyKey } },
          select: { entries: { select: { currency: true, amount: true } } },
        });
        const today = await countToday(tx, playerId, now);
        if (previous) {
          return {
            paid: Number(previous.entries.find((entry) => entry.currency === "GOLD")?.amount ?? 0n),
            tickets: Number(previous.entries.find((entry) => entry.currency === "TICKET")?.amount ?? 0n),
            cleanStreetAdded: job === "cleanup" ? J.cleanStreet.pointsPerShift : 0,
            today,
          };
        }
        if (today.shifts >= J.shiftsPerDay) {
          return { paid: 0, tickets: 0, cleanStreetAdded: 0, today };
        }
        const paid = Math.max(0, Math.min(xu, J.dailyXuCap - today.xu));
        const tickets = Math.max(0, Math.min(J.ticketPerShift, dailyCap - today.tickets));
        const entries = [
          ...(paid > 0 ? [{ currency: "GOLD" as const, delta: BigInt(paid) }] : []),
          ...(tickets > 0 ? [{ currency: "TICKET" as const, delta: BigInt(tickets) }] : []),
        ];
        if (entries.length === 0) {
          return { paid: 0, tickets: 0, cleanStreetAdded: 0, today };
        }
        await applyLedger(tx, playerId, entries, "JOB_REWARD", { type: "job", id: key }, idempotencyKey, now);
        // Cùng transaction với tiền công: thử lại cùng key trả kết quả cũ ở trên, không đếm lần 2
        const { story } = await questConfig.get();
        await trackStoryQuest(tx, playerId, [...story, ...SIDE_QUESTS], "job_done", 1, job);
        let cleanStreetAdded = 0;
        if (job === "cleanup") {
          cleanStreetAdded = J.cleanStreet.pointsPerShift;
          const weekKey = getGameWeekKey(now);
          await tx.cleanStreetContribution.upsert({
            where: { weekKey_playerId: { weekKey, playerId } },
            create: { weekKey, playerId, points: cleanStreetAdded },
            update: { points: { increment: cleanStreetAdded } },
          });
        }
        return {
          paid,
          tickets,
          cleanStreetAdded,
          today: { shifts: today.shifts + 1, xu: today.xu + paid, tickets: today.tickets + tickets },
        };
      });
    },
  };
}
