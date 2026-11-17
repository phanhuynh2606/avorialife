import { describe, it, expect, vi } from "vitest";
import {
  cleanupExpiredChatData,
  registerChatRetentionScheduler,
  runChatRetentionJob,
} from "../src/chat-retention.worker";

describe("Chat retention cleanup worker (Task 54 / R5)", () => {
  it("xóa theo batch chat_logs > 30 ngày và chat_reports > 180 ngày, chạy lại idempotent", async () => {
    const now = new Date("2026-11-17T03:00:00Z");
    const day = 86_400_000;
    const logs = [
      { id: "l1", createdAt: new Date(now.getTime() - 35 * day) },
      { id: "l2", createdAt: new Date(now.getTime() - 31 * day) },
      { id: "l3", createdAt: new Date(now.getTime() - 10 * day) },
    ];
    const reports = [
      { id: "r1", createdAt: new Date(now.getTime() - 185 * day) },
      { id: "r2", createdAt: new Date(now.getTime() - 100 * day) },
    ];

    const db: any = {
      configVersion: { findFirst: vi.fn(async () => null) },
      chatLog: {
        findMany: vi.fn(async ({ where, take }: any) =>
          logs.filter((x) => x.createdAt < where.createdAt.lt).slice(0, take),
        ),
        deleteMany: vi.fn(async ({ where }: any) => {
          const ids = new Set(where.id.in);
          let count = 0;
          for (let i = logs.length - 1; i >= 0; i--) {
            if (ids.has(logs[i]!.id)) {
              logs.splice(i, 1);
              count++;
            }
          }
          return { count };
        }),
      },
      chatReport: {
        findMany: vi.fn(async ({ where, take }: any) =>
          reports
            .filter((x) => x.createdAt < where.createdAt.lt)
            .slice(0, take),
        ),
        deleteMany: vi.fn(async ({ where }: any) => {
          const ids = new Set(where.id.in);
          let count = 0;
          for (let i = reports.length - 1; i >= 0; i--) {
            if (ids.has(reports[i]!.id)) {
              reports.splice(i, 1);
              count++;
            }
          }
          return { count };
        }),
      },
    };

    const res1 = await cleanupExpiredChatData(db, {
      now,
      batchSize: 1,
      maxBatches: 10,
    });
    expect(res1).toEqual({
      deletedLogs: 2,
      deletedReports: 1,
      truncatedLogs: false,
      truncatedReports: false,
    });
    expect(logs.map((l) => l.id)).toEqual(["l3"]);
    expect(reports.map((r) => r.id)).toEqual(["r2"]);

    // Chạy lại lần 2 không lỗi, xóa 0
    const res2 = await cleanupExpiredChatData(db, { now });
    expect(res2.deletedLogs).toBe(0);
    expect(res2.deletedReports).toBe(0);
  });

  it("tôn trọng maxBatches và cấu hình scheduler không trùng khi restart", async () => {
    const now = new Date("2026-11-17T03:00:00Z");
    const oldLogs = Array.from({ length: 5 }, (_, i) => ({
      id: `l${i}`,
      createdAt: new Date(now.getTime() - 40 * 86_400_000),
    }));
    const db: any = {
      configVersion: { findFirst: vi.fn(async () => null) },
      chatLog: {
        findMany: vi.fn(async ({ take }: any) => oldLogs.slice(0, take)),
        deleteMany: vi.fn(async ({ where }: any) => {
          const n = where.id.in.length;
          oldLogs.splice(0, n);
          return { count: n };
        }),
      },
      chatReport: {
        findMany: vi.fn(async () => []),
        deleteMany: vi.fn(async () => ({ count: 0 })),
      },
    };

    const res = await cleanupExpiredChatData(db, {
      now,
      batchSize: 2,
      maxBatches: 2,
    });
    expect(res.deletedLogs).toBe(4);
    expect(res.truncatedLogs).toBe(true);

    // Chạy tiếp lượt sau dọn nốt phần còn lại
    const res2 = await cleanupExpiredChatData(db, {
      now,
      batchSize: 2,
      maxBatches: 2,
    });
    expect(res2.deletedLogs).toBe(1);
    expect(res2.truncatedLogs).toBe(false);

    const queue = { upsertJobScheduler: vi.fn(async () => undefined) } as any;
    await registerChatRetentionScheduler(queue);
    await registerChatRetentionScheduler(queue);
    expect(queue.upsertJobScheduler).toHaveBeenCalledTimes(2);
    expect(queue.upsertJobScheduler.mock.calls[0]![0]).toBe(
      "chat-retention-daily",
    );
    expect(queue.upsertJobScheduler.mock.calls[0]![1]).toEqual({
      pattern: "0 3 * * *",
      tz: "Asia/Ho_Chi_Minh",
    });
  });

  it("runChatRetentionJob tự xếp lượt tiếp theo khi còn backlog và dừng khi hết", async () => {
    const now = new Date("2026-11-17T03:00:00Z");
    const oldLogs = Array.from({ length: 5 }, (_, i) => ({
      id: `b${i}`,
      createdAt: new Date(now.getTime() - 40 * 86_400_000),
    }));
    const db: any = {
      configVersion: { findFirst: vi.fn(async () => null) },
      chatLog: {
        findMany: vi.fn(async ({ take }: any) => oldLogs.slice(0, take)),
        deleteMany: vi.fn(async ({ where }: any) => {
          const n = where.id.in.length;
          oldLogs.splice(0, n);
          return { count: n };
        }),
      },
      chatReport: {
        findMany: vi.fn(async () => []),
        deleteMany: vi.fn(async () => ({ count: 0 })),
      },
    };
    const queue = { add: vi.fn(async () => undefined) } as any;

    // Lượt 1: maxBatches=2, batchSize=2 -> xóa 4, còn 1 -> enqueue lượt tiếp theo
    const r1 = await runChatRetentionJob(db, queue, "job_1", {
      now,
      batchSize: 2,
      maxBatches: 2,
    });
    expect(r1.truncatedLogs).toBe(true);
    expect(queue.add).toHaveBeenCalledTimes(1);

    // Lượt 2: xóa nốt 1 dòng -> hết backlog -> không enqueue thêm
    const r2 = await runChatRetentionJob(db, queue, "job_2", {
      now,
      batchSize: 2,
      maxBatches: 2,
    });
    expect(r2.truncatedLogs).toBe(false);
    expect(queue.add).toHaveBeenCalledTimes(1);
  });
});
