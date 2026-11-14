import { describe, expect, it, vi } from "vitest";
import { FarmNpcController } from "../src/modules/shop/farm-npc.controller";

describe("NPC vườn", () => {
  it("từ chối suất mua không thuộc danh mục NPC", async () => {
    const shop = {
      getFarmNpcItems: vi.fn().mockResolvedValue([]),
      buyItem: vi.fn(),
    };
    const controller = new FarmNpcController(shop as never, {} as never);
    await expect(
      controller.buy(
        { playerId: "p" } as never,
        { offerId: "drink", quantity: 1 },
        "key",
      ),
    ).rejects.toThrow();
    expect(shop.buyItem).not.toHaveBeenCalled();
  });

  it("chuyển mua hợp lệ sang cửa hàng với idempotency key", async () => {
    const shop = {
      getFarmNpcItems: vi.fn().mockResolvedValue([{ id: "seed_wheat" }]),
      buyItem: vi.fn().mockResolvedValue({ ok: true }),
    };
    const controller = new FarmNpcController(shop as never, {} as never);
    const body = { offerId: "seed_wheat", quantity: 1 };
    await expect(
      controller.buy({ playerId: "p" } as never, body, "key"),
    ).resolves.toEqual({ ok: true });
    expect(shop.buyItem).toHaveBeenCalledWith("p", body, "key");
  });
});
