import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("player session refresh", () => {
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
