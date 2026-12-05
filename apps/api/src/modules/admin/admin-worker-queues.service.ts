import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleDestroy,
} from "@nestjs/common";
import {
  OPS_QUEUE_JOB_STATES,
  OPS_WORKER_QUEUE,
  type OpsWorkerQueue,
} from "@avoria/contracts";
import { PrismaClient } from "@avoria/database";
import { ErrorCode, Queue } from "bullmq";
import type { AdminPayload } from "./admin-rbac";
import { writeAudit } from "./audit";

const QUEUE_NAMES = Object.values(OPS_WORKER_QUEUE);
const FAILED_JOB_LIMIT = 20;

@Injectable()
export class AdminWorkerQueuesService implements OnModuleDestroy {
  private readonly logger = new Logger(AdminWorkerQueuesService.name);
  private readonly queues = new Map<string, Queue>();

  constructor(private readonly db: PrismaClient) {}

  async list(): Promise<OpsWorkerQueue[]> {
    return Promise.all(
      QUEUE_NAMES.map(async (name) => {
        const queue = this.getQueue(name);
        const [counts, failed, workers] = await Promise.all([
          queue.getJobCounts(...OPS_QUEUE_JOB_STATES),
          queue.getFailed(0, FAILED_JOB_LIMIT - 1),
          queue.getWorkersCount(),
        ]);
        return {
          name,
          workers,
          counts: {
            waiting: counts.waiting ?? 0,
            active: counts.active ?? 0,
            delayed: counts.delayed ?? 0,
            failed: counts.failed ?? 0,
            completed: counts.completed ?? 0,
          },
          failedJobs: failed.flatMap((job) =>
            job?.id === undefined
              ? []
              : [
                  {
                    id: job.id,
                    name: job.name,
                    failedReason: job.failedReason,
                    attemptsMade: job.attemptsMade,
                    timestamp: job.timestamp,
                  },
                ],
          ),
        };
      }),
    );
  }

  async retry(
    admin: Pick<AdminPayload, "sub">,
    name: string,
    id: string,
    reason: string,
  ): Promise<{ queued: true }> {
    const job = await this.getQueue(name).getJob(id);
    if (!job) throw new NotFoundException("Không tìm thấy job.");
    if (!(await job.isFailed())) {
      throw new ConflictException("Job không còn ở trạng thái lỗi.");
    }

    try {
      await job.retry();
    } catch (error) {
      if (error instanceof Error && "code" in error) {
        if (error.code === ErrorCode.JobNotExist) {
          throw new NotFoundException("Không tìm thấy job.");
        }
        if (
          error.code === ErrorCode.JobNotInState ||
          error.code === ErrorCode.JobLockNotExist
        ) {
          throw new ConflictException("Job không còn ở trạng thái lỗi.");
        }
      }
      throw error;
    }
    // Redis và PostgreSQL không chung transaction: chỉ ghi audit khi job đã thật sự vào lại hàng đợi
    await writeAudit(this.db, {
      admin,
      action: "ops.queue_retry",
      targetType: "WorkerJob",
      targetId: `${name}/${id}`,
      reason,
      before: { status: "failed" },
      after: { status: "waiting" },
    });
    return { queued: true };
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([...this.queues.values()].map((queue) => queue.close()));
  }

  private getQueue(name: string): Queue {
    if (!QUEUE_NAMES.some((allowed) => allowed === name)) {
      throw new NotFoundException("Không tìm thấy hàng đợi worker.");
    }
    const cached = this.queues.get(name);
    if (cached) return cached;

    const queue = new Queue(name, {
      skipMetasUpdate: true,
      connection: {
        host: process.env.REDIS_HOST || "localhost",
        port: Number(process.env.REDIS_PORT || 6379),
        password: process.env.REDIS_PASSWORD || undefined,
        username: process.env.REDIS_USERNAME || undefined,
        maxRetriesPerRequest: 1,
        lazyConnect: true,
        connectTimeout: 5000,
        commandTimeout: 5000,
      },
    });
    queue.on("error", () =>
      this.logger.warn(`Lỗi kết nối BullMQ cho ${name}.`),
    );
    this.queues.set(name, queue);
    // Bỏ kết nối khởi tạo lỗi để lần làm mới sau có thể kết nối lại.
    void queue.waitUntilReady().catch(() => {
      this.queues.delete(name);
      return queue.close().catch(() => {
        this.logger.warn(`Không đóng được kết nối BullMQ cho ${name}.`);
      });
    });
    return queue;
  }
}
