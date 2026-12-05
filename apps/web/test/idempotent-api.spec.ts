import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

const keyOf = (call: unknown[]) => (call[1] as RequestInit & { headers: Record<string, string> }).headers["Idempotency-Key"];

describe("idempotentApi", () => {
  it("bấm lại sau lỗi mạng/5xx gửi cùng key, server trả lời rõ thì lần sau key mới", async () => {
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(Response.json({ code: "IDEMPOTENCY_PENDING" }, { status: 409 }))
      .mockResolvedValueOnce(new Response(null, { status: 502 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(Response.json({ data: { ok: true } }))
      .mockResolvedValueOnce(Response.json({ data: { ok: true } }));
    vi.stubGlobal("fetch", fetch);
    const { idempotentApi } = await import("../src/lib/api");
    const buy = () => idempotentApi("v1/livestock/animals/buy", { method: "POST", body: '{"species":"CHICKEN"}' });

    await expect(buy()).rejects.toMatchObject({ status: 0 });
    await expect(buy()).rejects.toMatchObject({ status: 409, code: "IDEMPOTENCY_PENDING" });
    await expect(buy()).rejects.toMatchObject({ status: 502 });
    await expect(buy()).rejects.toMatchObject({ status: 0 });
    await expect(buy()).resolves.toEqual({ ok: true });
    await buy();
    const keys = fetch.mock.calls.map(keyOf);
    expect(keys.slice(0, 5)).toEqual(Array(5).fill(keys[0]));
    expect(keys[5]).not.toBe(keys[0]);
  });
});
