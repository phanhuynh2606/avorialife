import { describe, it, expect } from "vitest";
import { GiftcodeService } from "../src/modules/giftcode/giftcode.service";
import { DEFAULT_GAMEPLAY_CONFIG, testConfigReader } from "@avoria/game-config";

describe("API: GiftcodeService chống dò mã", () => {
  it("sau 10 lần nhập sai thì chặn 429, kể cả mã đúng", async () => {
    const store = new Map<string, number>();
    const redis = {
      get: async (k: string) => (store.has(k) ? String(store.get(k)) : null),
      incr: async (k: string) => {
        store.set(k, (store.get(k) ?? 0) + 1);
        return store.get(k)!;
      },
    };
    const prisma: any = {
      $transaction: (cb: any) =>
        cb({
          $queryRaw: async () => [],
          giftCode: { findUnique: async () => null },
        }),
    };
    const svc = new GiftcodeService(
      prisma,
      testConfigReader(DEFAULT_GAMEPLAY_CONFIG) as any,
      redis as any,
    );
    for (let i = 0; i < 10; i++)
      await expect(svc.redeem("p_1", "SAI")).rejects.toThrow(/không hợp lệ/);
    await expect(svc.redeem("p_1", "DUNG")).rejects.toThrow(/quá nhiều lần/);
    expect(store.get("giftcode:fail:p_1")).toBe(10);
  });
});
