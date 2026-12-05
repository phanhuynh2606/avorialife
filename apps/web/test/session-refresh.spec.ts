import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("player session refresh", () => {
  it("dừng yêu cầu nếu server xác nhận phiên đã bị thay thế", async () => {
    const fetch = vi.fn().mockResolvedValue(
      Response.json({ code: "SESSION_REPLACED" }, { status: 401 }),
    );
    vi.stubGlobal("fetch", fetch);
    const { api } = await import("../src/lib/api");
    await expect(api("v1/characters/me/look", { method: "PUT" }))
      .rejects.toMatchObject({ code: "SESSION_REPLACED" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("không tiếp tục thao tác bằng phiên của tài khoản khác", async () => {
    const token = (sub: string) => `header.${btoa(JSON.stringify({ sub }))}.signature`;
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ data: { accessToken: token("first") } }))
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(Response.json({ data: { accessToken: token("second") } }));
    vi.stubGlobal("fetch", fetch);
    const { api, login, hasSession } = await import("../src/lib/api");
    await login("first@example.test", "test");
    await expect(api("v1/titles/active", { method: "POST" }))
      .rejects.toMatchObject({ code: "SESSION_REPLACED" });
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(hasSession()).toBe(false);
  });

  it("dùng cùng lock để hai tab không quay cookie đồng thời", async () => {
    let queue = Promise.resolve(true);
    const request = vi.fn((_name: string, run: () => Promise<boolean>) => {
      queue = queue.then(run);
      return queue;
    });
    vi.stubGlobal("navigator", { locks: { request } });
    let finish!: (response: Response) => void;
    const fetch = vi.fn()
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { finish = resolve; }))
      .mockResolvedValueOnce(Response.json({ data: { accessToken: "second-tab" } }));
    vi.stubGlobal("fetch", fetch);
    const firstTab = await import("../src/lib/api");
    vi.resetModules();
    const secondTab = await import("../src/lib/api");
    const first = firstTab.refreshSession();
    const second = secondTab.refreshSession();
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    finish(Response.json({ data: { accessToken: "first-tab" } }));
    await expect(Promise.all([first, second])).resolves.toEqual([true, true]);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[0]?.[0]).toBe(request.mock.calls[1]?.[0]);
  });

  it.each([429, 503])(
    "treats HTTP %i as a recoverable error and allows another attempt",
    async (status) => {
      const fetch = vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status }))
        .mockResolvedValueOnce(
          Response.json({ data: { accessToken: "restored" } }),
        );
      vi.stubGlobal("fetch", fetch);
      const { refreshSession, getAccessToken } = await import("../src/lib/api");

      await expect(refreshSession()).rejects.toMatchObject({ status });
      await expect(refreshSession()).resolves.toBe(true);
      expect(getAccessToken()).toBe("restored");
      expect(fetch).toHaveBeenCalledTimes(2);
    },
  );

  it("shares an in-flight refresh and returns false when the cookie is rejected", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 401 }));
    vi.stubGlobal("fetch", fetch);
    const { refreshSession, hasSession } = await import("../src/lib/api");

    const pending = refreshSession();
    expect(refreshSession()).toBe(pending);
    await expect(pending).resolves.toBe(false);
    expect(hasSession()).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
