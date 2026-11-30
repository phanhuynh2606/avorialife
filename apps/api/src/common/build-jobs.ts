import {
  BUILD_NOTIFICATION_MESSAGE,
  BUILD_NOTIFICATION_PREFIX,
  NOTIFICATION_KIND,
} from "@avoria/contracts";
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
    if (!count) continue;
    if (job.target === "HOUSE")
      await tx.home.update({
        where: { playerId },
        data: { houseLevel: job.toLevel },
      });
    // API có thể chốt công trình trước lượt quét. Giữ toast in-app bằng cùng dedupe key của worker.
    const preference = await tx.notificationPreference.findUnique({
      where: { playerId },
      select: { buildDone: true },
    });
    if (preference?.buildDone !== false) {
      await tx.notificationLog.createMany({
        data: {
          playerId,
          kind: NOTIFICATION_KIND.BUILD_DONE,
          channel: "IN_APP",
          dedupeKey: BUILD_NOTIFICATION_PREFIX + job.id,
          ...BUILD_NOTIFICATION_MESSAGE,
          sentAt: now,
        },
        skipDuplicates: true,
      });
    }
  }
}
