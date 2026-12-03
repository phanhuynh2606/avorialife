import { describe, it, expect, vi } from "vitest";
import { FeedbackService } from "../src/modules/feedback/feedback.service";

const player = { displayName: "Ba" };
const row = (o: Record<string, unknown> = {}) => ({
  id: "f1", playerId: "p_1", category: "bug", status: "NEW", title: "Lỗi xe", body: "Xe không chạy được",
  imageTypes: [], votes: 0, adminReply: null, rewardXu: 0, createdAt: new Date(), updatedAt: new Date(), player, ...o,
});

describe("Góp ý", () => {
  it("chặn quá 3 góp ý/ngày", async () => {
    const prisma = { feedback: { count: vi.fn().mockResolvedValue(3), create: vi.fn() } };
    const svc = new FeedbackService(prisma as any, {} as any);
    await expect(svc.create("p_1", { category: "bug", title: "Lỗi xe", body: "Xe không chạy được", images: [] })).rejects.toThrow(/tối đa 3/);
    expect(prisma.feedback.create).not.toHaveBeenCalled();
  });

  it("vote bấm lại là bỏ vote, đếm lại từ bảng vote", async () => {
    const votes = new Set<string>();
    const tx = {
      feedback: { findUnique: vi.fn().mockResolvedValue({ id: "f1" }), update: vi.fn() },
      feedbackVote: {
        deleteMany: vi.fn(async ({ where }: any) => ({ count: votes.delete(where.playerId) ? 1 : 0 })),
        createMany: vi.fn(async ({ data }: any) => void votes.add(data[0].playerId)),
        count: vi.fn(async () => votes.size),
      },
    };
    const svc = new FeedbackService({ $transaction: (cb: any) => cb(tx) } as any, {} as any);
    expect(await svc.toggleVote("p_2", "f1")).toEqual({ votes: 1, votedByMe: true });
    expect(await svc.toggleVote("p_2", "f1")).toEqual({ votes: 0, votedByMe: false });
  });

  it("Admin thưởng Xu chỉ gửi thư 1 lần và ghi audit", async () => {
    let current = row();
    const tx = {
      feedback: {
        findUnique: vi.fn(async () => current),
        update: vi.fn(async ({ data }: any) => (current = { ...current, ...data })),
      },
      mail: { create: vi.fn(async ({ data }: any) => ({ id: "m1", ...data })), upsert: vi.fn(async ({ create }: any) => ({ id: "m1", ...create })) },
      auditLog: { create: vi.fn() },
    };
    const prisma = { $transaction: (cb: any) => cb(tx), feedbackVote: { findMany: vi.fn().mockResolvedValue([]) } };
    const config = { get: vi.fn().mockResolvedValue({ data: { adminExpireDays: 30, expireDays: 7 } }) };
    const svc = new FeedbackService(prisma as any, config as any);
    const admin = { sub: "a1", email: "a@x", role: "OWNER", typ: "admin" } as const;
    const res = await svc.adminUpdate(admin, "f1", { status: "DONE", rewardXu: 200, reason: "đã sửa" });
    expect(res.rewardXu).toBe(200);
    await svc.adminUpdate(admin, "f1", { status: "DONE", rewardXu: 500, reason: "lại" });
    expect(tx.mail.create.mock.calls.length + tx.mail.upsert.mock.calls.length).toBe(1);
    expect(tx.auditLog.create).toHaveBeenCalledTimes(2);
  });
});
