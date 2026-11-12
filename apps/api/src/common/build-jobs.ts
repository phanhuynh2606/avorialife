import type { Prisma } from "@avoria/database";

type Tx = Prisma.TransactionClient;

/**
 * Chốt các job xây đã tới giờ (không cần worker): ghi completed_at có điều kiện nên chạy lại
 * hay 2 request song song cũng chỉ chốt 1 lần; cấp nhà đặt bằng giá trị tuyệt đối, không cộng dồn.
 */
export async function settleBuildJobs(tx: Tx, playerId: string, now: Date) {
  const due = await tx.buildJob.findMany({
    where: { playerId, completedAt: null, finishAt: { lte: now } },
  });
  for (const job of due) {
    const { count } = await tx.buildJob.updateMany({
      where: { id: job.id, completedAt: null },
      data: { completedAt: job.finishAt },
    });
    if (count && job.target === "HOUSE")
      await tx.home.update({
        where: { playerId },
        data: { houseLevel: job.toLevel },
      });
  }
}
