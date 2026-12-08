import { Queue, Worker, type ConnectionOptions } from "bullmq";
import { OPS_WORKER_QUEUE } from "@avoria/contracts";
import { sweepShipperParcels, type PrismaClient } from "@avoria/database";

const QUEUE = OPS_WORKER_QUEUE.SHIPPER_PARCELS;

export async function startShipperParcelWorker(
  connection: ConnectionOptions,
  db: PrismaClient,
) {
  const queue = new Queue(QUEUE, { connection });
  const worker = new Worker(QUEUE, () => sweepShipperParcels(db), {
    connection,
  });
  worker.on("failed", (job, error) =>
    console.error(`[Worker][Crab Parcels] ${job?.id}:`, error),
  );
  worker.on("error", (error) => console.error("[Worker][Crab Parcels]", error));
  // Deadline lưu trong DB để lần khởi động sau vẫn giao được đơn tồn.
  await queue.upsertJobScheduler(
    QUEUE,
    { every: 5_000 },
    {
      name: QUEUE,
      opts: {
        attempts: 3,
        backoff: { type: "exponential", delay: 5_000 },
        removeOnComplete: true,
        removeOnFail: 100,
      },
    },
  );
}
