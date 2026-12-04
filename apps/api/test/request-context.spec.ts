import { describe, it, expect, vi } from "vitest";
import { requestContext } from "../src/common/request-context";
import { writeAudit } from "../src/modules/admin/audit";

// Audit lấy mã request từ ngữ cảnh: các chỗ gọi writeAudit không phải truyền tay
describe("Mã request cho audit", () => {
  const run = (headers: Record<string, string>) =>
    new Promise<{ header: string; audit: any }>((resolve) => {
      const res = { header: "", setHeader: (_: string, v: string) => (res.header = v) };
      const db = { auditLog: { create: vi.fn() } };
      requestContext({ headers }, res, async () => {
        await writeAudit(db as any, { admin: { sub: "a1" }, action: "x" });
        resolve({ header: res.header, audit: db.auditLog.create.mock.calls[0]![0].data });
      });
    });

  it("giữ X-Request-Id hợp lệ của client và ghi vào audit", async () => {
    const { header, audit } = await run({ "x-request-id": "req_12345678" });
    expect(header).toBe("req_12345678");
    expect(audit.correlationId).toBe("req_12345678");
  });

  it("mã lạ thì tự sinh mã mới", async () => {
    const { header, audit } = await run({ "x-request-id": "<script>" });
    expect(header).not.toBe("<script>");
    expect(audit.correlationId).toBe(header);
  });
});
