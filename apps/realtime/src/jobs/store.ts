import type { CareerIntent, CareerView } from "@avoria/contracts";
import { businessBoard } from "./business";
import { barista, startDiningPair } from "./barista";
import { applyLedger, countToday, trackStoryQuest, type JobToday, type PrismaClient } from "@avoria/database";
import { RESTAURANT, DEFAULT_GAMEPLAY_CONFIG, JOBS_CONFIG as J, SIDE_QUESTS, getGameWeekKey, type JobCode, type JobsConfig, type QuestConfig } from "@avoria/game-config";
import type { ConfigSource, MinigameConfigSource } from "../minigame/config-source";

// Mặc định cho test; production truyền nguồn đọc bản Published để Admin sửa cốt truyện là ăn ngay
const DEFAULT_QUEST: ConfigSource<QuestConfig> = { get: async () => DEFAULT_GAMEPLAY_CONFIG.quest };

export type { JobToday } from "@avoria/database";

export interface JobPayResult {
  paid: number;
  tickets: number;
  cleanStreetAdded: number;
  today: JobToday;
}

export interface JobStore {
  friends?(id:string): Promise<NonNullable<CareerView["friends"]>>;
  pair?(a:string,b:string,chef:boolean,r:JobsConfig["career"]):Promise<readonly [CareerView,CareerView]>;
  replace?(id:string,shift:string,r:JobsConfig["career"]):Promise<CareerView>;
  career?(playerId: string, rules: JobsConfig["career"], intent?: CareerIntent): Promise<CareerView>;
  config?: ConfigSource<JobsConfig>;
  level(playerId: string): Promise<number>;
  today(playerId: string, now: Date): Promise<JobToday>;
  /** Trả Xu + Phiếu Giải Trí (+ điểm Phố Sạch nếu Dọn rác) trong 1 transaction có khóa người chơi. */
  pay(playerId: string, job: JobCode, xu: number, key: string, now: Date, startedAt: Date): Promise<JobPayResult>;
}

type Db = Pick<PrismaClient, "$transaction" | "careerShift" | "sideJobShift" | "player" | "ledgerTransaction" | "ledgerEntry" | "cleanStreetContribution" | "questProgress">;
type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

export function createPrismaJobStore(
  db: Db,
  config: MinigameConfigSource,
  questConfig: ConfigSource<QuestConfig> = DEFAULT_QUEST,
  jobConfig?: ConfigSource<JobsConfig>,
): JobStore {
  return {
    config: jobConfig,
    pair: (a, b, chef, r) => startDiningPair(db, a, b, chef, r),
    replace: (id, shift, r) => barista(db, id, r, undefined, Date.now, shift),
    friends: (id) =>
      db.player.findMany({
        where: {
          careerProgress: { some: { career: RESTAURANT, trained: true } },
          OR: [
            { friendsA: { some: { playerBId: id, state: "ACCEPTED" } } },
            { friendsB: { some: { playerAId: id, state: "ACCEPTED" } } },
          ],
          blocking: { none: { blockedId: id } },
          blockedBy: { none: { blockerId: id } },
        },
        select: { id: true, displayName: true },
      }),
    async career(playerId, r, intent) {
      if (intent?.action !== "business")
        return barista(db, playerId, r, intent);
      // Reconcile abandoned counters before allocating a new week or displaying vacancies.
      const expired = await db.careerShift.findMany({
        where: {
          leaseId: { not: null },
          closedAt: null,
          endsAt: { lte: new Date() },
        },
        select: { playerId: true },
        take: r.business.maxShops,
      });
      for (const row of expired) await barista(db, row.playerId, r);
      const view = await barista(db, playerId, r);
      view.business = await businessBoard(db, playerId, r, intent.command);
      return view;
    },
    async level(playerId) {
      return (
        (
          await db.player.findUnique({
            where: { id: playerId },
            select: { level: true },
          })
        )?.level ?? 0
      );
    },
    today: (playerId, now) => countToday(db, playerId, now),
    async pay(playerId, job, xu, key, now, startedAt) {
      const { dailyCap } = (await config.get()).economy.ticket;
      const result = await db.$transaction(async (tx: Tx): Promise<JobPayResult> => {
        await tx.$queryRaw`SELECT id FROM players WHERE id = ${playerId} FOR UPDATE`;
        const idempotencyKey = `job:${key}`;
        const previous = await tx.ledgerTransaction.findUnique({
          where: { playerId_idempotencyKey: { playerId, idempotencyKey } },
          select: { entries: { select: { currency: true, amount: true } } },
        });
        const today = await countToday(tx, playerId, now);
        if (previous) {
          return {
            paid: Number(
              previous.entries.find((entry) => entry.currency === "GOLD")
                ?.amount ?? 0n,
            ),
            tickets: Number(
              previous.entries.find((entry) => entry.currency === "TICKET")
                ?.amount ?? 0n,
            ),
            cleanStreetAdded:
              job === "cleanup" ? J.cleanStreet.pointsPerShift : 0,
            today,
          };
        }
        if (today.shifts >= J.shiftsPerDay) {
          return { paid: 0, tickets: 0, cleanStreetAdded: 0, today };
        }
        const paid = Math.max(0, Math.min(xu, J.dailyXuCap - today.xu));
        const tickets = Math.max(
          0,
          Math.min(J.ticketPerShift, dailyCap - today.tickets),
        );
        const entries = [
          ...(paid > 0
            ? [{ currency: "GOLD" as const, delta: BigInt(paid) }]
            : []),
          ...(tickets > 0
            ? [{ currency: "TICKET" as const, delta: BigInt(tickets) }]
            : []),
        ];
        if (entries.length === 0) {
          return { paid: 0, tickets: 0, cleanStreetAdded: 0, today };
        }
        await applyLedger(
          tx,
          playerId,
          entries,
          "JOB_REWARD",
          { type: "job", id: key },
          idempotencyKey,
          now,
        );
        // Cùng transaction với tiền công: thử lại cùng key trả kết quả cũ ở trên, không đếm lần 2
        const { story } = await questConfig.get();
        await trackStoryQuest(
          tx,
          playerId,
          [...story, ...SIDE_QUESTS],
          "job_done",
          1,
          job,
        );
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
          today: {
            shifts: today.shifts + 1,
            xu: today.xu + paid,
            tickets: today.tickets + tickets,
          },
        };
      });
      // Ngoài transaction trả công: lỗi ghi thống kê không được làm mất Xu của người chơi.
      if (result.paid || result.tickets)
        await db.sideJobShift
          .createMany({
            data: { id: key, playerId, job, startedAt, endedAt: now, paid: result.paid },
            skipDuplicates: true,
          })
          .catch((error: unknown) => console.error("[Realtime] Không lưu được thống kê ca làm thêm", error));
      return result;
    },
  };
}
