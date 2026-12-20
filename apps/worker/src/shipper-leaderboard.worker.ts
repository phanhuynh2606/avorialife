import { Queue, Worker, type ConnectionOptions } from "bullmq";
import { awardShipperWeeklyBadges, awardWeeklyBadges, type PrismaClient } from "@avoria/database";
import { DEFAULT_GAMEPLAY_CONFIG, parseConfigPayload } from "@avoria/game-config";

const QUEUE = "shipper-weekly-badges";

export async function startShipperLeaderboardWorker(connection: ConnectionOptions, db: PrismaClient) {
  const queue = new Queue(QUEUE, { connection });
  const worker = new Worker(QUEUE, async () => {
    const now = new Date();
    const published = await db.configVersion.findFirst({
      where: { domain: "shipper", status: "PUBLISHED" },
      orderBy: { version: "desc" }, select: { payload: true },
    });
    const { minTrips } = published ? parseConfigPayload("shipper", published.payload) : DEFAULT_GAMEPLAY_CONFIG.shipper;
    await awardShipperWeeklyBadges(db, now, minTrips);
    // BXH Nông dân chăm chỉ và Cao thủ Cung Giải Trí chốt cùng lúc, cùng luật tuần (UPG-04).
    await awardWeeklyBadges(db, now);
  }, { connection });
  worker.on("failed", (job, error) => console.error(`[Worker][Shipper] ${job?.id}:`, error));
  worker.on("error", (error) => console.error("[Worker][Shipper] Lỗi queue:", error));
  // Sweep định kỳ để chốt cả khi worker khởi động sau nửa đêm thứ Hai.
  await queue.upsertJobScheduler(QUEUE, { every: 60_000 }, {
    name: QUEUE,
    opts: { attempts: 3, backoff: { type: "exponential", delay: 5_000 }, removeOnComplete: true, removeOnFail: 100 },
  });
}
