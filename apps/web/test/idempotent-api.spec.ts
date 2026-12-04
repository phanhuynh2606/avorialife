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
      .mockResolvedValueOnce(new Response(null, { status: 502 }))
      .mockResolvedValueOnce(Response.json({ data: { ok: true } }))
      .mockResolvedValueOnce(Response.json({ data: { ok: true } }));
    vi.stubGlobal("fetch", fetch);
    const { idempotentApi } = await import("../src/lib/api");
    const buy = () => idempotentApi("v1/shop/buy", { method: "POST", body: '{"code":"a"}' });

    await expect(buy()).rejects.toMatchObject({ status: 0 });
    await expect(buy()).rejects.toMatchObject({ status: 502 });
    await expect(buy()).resolves.toEqual({ ok: true });
    await buy();
    const keys = fetch.mock.calls.map(keyOf);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[1]).toBe(keys[2]);
    expect(keys[3]).not.toBe(keys[2]);
  });
});
