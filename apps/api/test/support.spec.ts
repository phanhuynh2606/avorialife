import { describe, it, expect, vi } from "vitest";
import { ConflictException, NotFoundException } from "@nestjs/common";
import { SupportCreateSchema } from "@avoria/contracts";
import { SupportService } from "../src/modules/support/support.service";

const admin = { sub: "a1", email: "a@x", role: "OWNER", typ: "admin" } as const;
const config = { get: vi.fn().mockResolvedValue({ data: { adminExpireDays: 30, expireDays: 7 } }) };
const row = (o: Record<string, unknown> = {}) => ({
  id: "t1", playerId: "p_1", category: "lost_item", status: "NEW", title: "Mất hạt giống", body: "Hôm qua mất 10 hạt",
  imageTypes: [], adminReply: null, compensation: null, createdAt: new Date(), updatedAt: new Date(),
  player: { displayName: "Ba" }, ...o,
});
const mailTx = () => ({
  create: vi.fn(async ({ data }: any) => ({ id: "m1", ...data })),
  upsert: vi.fn(async ({ create }: any) => ({ id: "m1", ...create })),
});

describe("Phiếu hỗ trợ", () => {
  it("giới hạn dữ liệu cảnh và chỉ trả ở chi tiết Admin", async () => {
    const diagnostics = {
      build: "local", zone: "city", x: -2, y: 3, quality: "Cao", fps: 60,
      frameP95Ms: 22, stutterCount: 0, gpu: "test", backend: "WebGL2",
      width: 375, height: 812, dpr: 2,
    };
    const ticket = { ...row({ category: "bug" }), images: [], diagnostics };
    const parsed = SupportCreateSchema.parse({ ...ticket, diagnostics: { ...diagnostics, chat: "private" } });
    expect(parsed.diagnostics).toEqual(diagnostics);
    expect(SupportCreateSchema.safeParse({ ...ticket, category: "account" }).success).toBe(false);
    expect(SupportCreateSchema.safeParse({ ...ticket, diagnostics: { ...diagnostics, gpu: "x".repeat(257) } }).success).toBe(false);
    const db = { supportTicket: { findUnique: async () => ticket, findFirst: async () => ticket } };
    type Dependencies = ConstructorParameters<typeof SupportService>;
    const svc = new SupportService(db as unknown as Dependencies[0], config as unknown as Dependencies[1]);
    expect((await svc.adminDetail("t1")).diagnostics).toEqual(diagnostics);
    expect(await svc.detail("p_1", "t1")).not.toHaveProperty("diagnostics");
  });

  it("chặn quá 3 phiếu/ngày", async () => {
    const tx = { $queryRaw: vi.fn(), supportTicket: { count: vi.fn().mockResolvedValue(3), create: vi.fn() } };
    const svc = new SupportService({ $transaction: (cb: any) => cb(tx) } as any, config as any);
    await expect(
      svc.create("p_1", { category: "bug", title: "Lỗi xe", body: "Xe không chạy được", images: [] }),
    ).rejects.toThrow(/tối đa 3/);
    expect(tx.$queryRaw).toHaveBeenCalled();
    expect(tx.supportTicket.create).not.toHaveBeenCalled();
  });

  it("người chơi chỉ đọc được phiếu của mình", async () => {
    const findFirst = vi.fn(async ({ where }: any) => (where.playerId === "p_1" ? { ...row(), images: [] } : null));
    const svc = new SupportService({ supportTicket: { findFirst } } as any, config as any);
    await expect(svc.detail("p_2", "t1")).rejects.toBeInstanceOf(NotFoundException);
    expect((await svc.detail("p_1", "t1")).id).toBe("t1");
  });

  it("dùng phiếu cuối trang làm cursor khi còn phiếu hỗ trợ", async () => {
    const rows = Array.from({ length: 51 }, (_, index) => row({ id: `t${index + 1}` }));
    const findMany = vi.fn().mockResolvedValueOnce(rows).mockResolvedValueOnce(rows.slice(50));
    const svc = new SupportService(
      { supportTicket: { findMany } } as unknown as ConstructorParameters<typeof SupportService>[0],
      config as unknown as ConstructorParameters<typeof SupportService>[1],
    );

    const first = await svc.adminList({ status: "NEW" });
    expect(first.items).toHaveLength(50);
    expect(first.nextCursor).toBe("t50");
    expect(findMany).toHaveBeenNthCalledWith(1, expect.objectContaining({
      where: { status: "NEW", category: undefined },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 51,
    }));

    const second = await svc.adminList({ status: "NEW", cursor: first.nextCursor ?? undefined });
    expect(second.items.map((ticket) => ticket.id)).toEqual(["t51"]);
    expect(second.nextCursor).toBeNull();
    expect(findMany).toHaveBeenNthCalledWith(2, expect.objectContaining({
      where: { status: "NEW", category: undefined },
      cursor: { id: "t50" },
      skip: 1,
    }));
  });

  it("trả lời mới thì gửi thư báo, lưu lại cùng câu thì không gửi nữa", async () => {
    let current = row();
    const tx = {
      $queryRaw: vi.fn(),
      supportTicket: {
        findUnique: vi.fn(async () => current),
        update: vi.fn(async ({ data }: any) => (current = { ...current, ...data })),
      },
      mail: mailTx(),
      auditLog: { create: vi.fn() },
    };
    const svc = new SupportService({ $transaction: (cb: any) => cb(tx) } as any, config as any);
    await svc.adminUpdate(admin, "t1", { status: "IN_PROGRESS", adminReply: "Đang kiểm tra", reason: "nhận phiếu" });
    await svc.adminUpdate(admin, "t1", { status: "DONE", adminReply: "Đang kiểm tra", reason: "xong" });
    expect(tx.mail.create).toHaveBeenCalledTimes(1);
    expect(tx.auditLog.create).toHaveBeenCalledTimes(2);
  });

  it("đền bù 1 lần/phiếu: lần 2 báo đã đền bù, không gửi thư thứ hai", async () => {
    // Giả lập điều kiện compensation IS NULL của DB: chỉ lần giữ chỗ đầu tiên cập nhật được
    let compensated = false;
    const tx = {
      supportTicket: {
        updateMany: vi.fn(async () => {
          if (compensated) return { count: 0 };
          compensated = true;
          return { count: 1 };
        }),
        count: vi.fn().mockResolvedValue(1),
        findUniqueOrThrow: vi.fn(async () => row()),
      },
      mail: mailTx(),
      auditLog: { create: vi.fn() },
    };
    const svc = new SupportService({ $transaction: (cb: any) => cb(tx) } as any, config as any);
    const gift = { xu: 500, items: [] };
    await svc.compensate(admin, "t1", gift, "hoàn hạt bị mất");
    await expect(svc.compensate(admin, "t1", gift, "lại")).rejects.toBeInstanceOf(ConflictException);
    expect(tx.mail.upsert).toHaveBeenCalledTimes(1);
    expect(tx.mail.upsert.mock.calls[0]![0].create.attachments).toEqual(gift);
  });
});
