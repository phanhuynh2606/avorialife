import { describe, expect, it, vi } from "vitest";
import { FACTORY_PAINT, VEHICLES, paintPrice } from "@avoria/game-config";
import { VehicleService } from "../src/modules/city/vehicle.service";

function fixture() {
  const cache = new Map<string, string>();
  const owned = { kind: "bicycle", customization: null };
  const tx = {
    $queryRaw: vi.fn(),
    playerVehicle: {
      findUnique: vi.fn().mockResolvedValue(owned),
      update: vi.fn(),
    },
    characterLocationCheckpoint: {
      findUnique: vi.fn().mockResolvedValue({ inCity: false }),
    },
    shipperOrder: { findFirst: vi.fn() },
    ledgerTransaction: {
      create: vi.fn().mockResolvedValue({ id: "transaction" }),
    },
    wallet: {
      findUniqueOrThrow: vi
        .fn()
        .mockResolvedValue({ gold: 500n, gems: 0, tickets: 0 }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    ledgerEntry: { create: vi.fn() },
    player: {
      findUniqueOrThrow: vi.fn().mockResolvedValue({ vehicles: [owned] }),
    },
  };
  const redis = {
    publish: vi.fn().mockResolvedValue(1),
    get: async (k: string) => cache.get(k) ?? null,
    set: async (k: string, v: string, _ttl: number, nx: boolean) => {
      if (nx && cache.has(k)) return false;
      cache.set(k, v);
      return true;
    },
    del: async (k: string) => cache.delete(k),
  };
  const db = { $transaction: (run: (t: typeof tx) => unknown) => run(tx) };
  const config = { get: async () => ({ data: VEHICLES }) };
  const service = new VehicleService(
    db as never,
    redis as never,
    config as never,
  );
  const buy = (finish = 0) =>
    service.paint(
      "owner",
      {
        kind: "bicycle",
        currency: "GOLD",
        customization: { ...FACTORY_PAINT, paint: 1, finish },
      },
      "same",
    );
  return { tx, buy, cache };
}
describe("Sơn xe", () => {
  it("tính phí từ giá đã công bố", () => {
    expect(paintPrice(VEHICLES.bicycle!).GOLD).toBe(500);
    expect(
      paintPrice({ ...VEHICLES.car!, priceXu: 101, priceGems: 21 }),
    ).toEqual({ GOLD: 6, GEMS: 2 });
  });
  it("ghi một lần khi gửi lại", async () => {
    const { tx, buy, cache } = fixture();
    cache.set("presence:owner", JSON.stringify({ zoneId: null }));
    await buy();
    await buy();
    expect(tx.playerVehicle.update).toHaveBeenCalledTimes(1);
    expect(tx.ledgerEntry.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ amount: 500n }),
    });
  });
  it("chặn xe người khác, sai khu vực, đang giao hàng và kiểu sơn ô tô", async () => {
    const { tx, buy, cache } = fixture();
    tx.playerVehicle.findUnique.mockResolvedValueOnce(null);
    await expect(buy()).rejects.toThrow(/sở hữu/);
    await expect(buy(1)).rejects.toThrow(/không hợp lệ/);
    tx.shipperOrder.findFirst.mockResolvedValueOnce({ id: "order" });
    await expect(buy()).rejects.toThrow(/Crab/);
    cache.set("presence:owner", "{}");
    await expect(buy()).rejects.toThrow();
    expect(tx.ledgerTransaction.create).not.toHaveBeenCalled();
  });
  it("không ghi sơn khi thiếu Xu", async () => {
    const { tx, buy } = fixture();
    tx.wallet.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(buy()).rejects.toThrow(/không đủ/);
    expect(tx.playerVehicle.update).not.toHaveBeenCalled();
  });
});
