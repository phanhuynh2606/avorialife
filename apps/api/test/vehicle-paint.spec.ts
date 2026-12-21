import { describe, expect, it, vi } from "vitest";
import { FACTORY_PAINT, VEHICLES, VEHICLE_UPGRADES_CONFIG, paintPrice } from "@avoria/game-config";
import { VehicleUpgradeRequestSchema } from "@avoria/contracts";
import { VehicleService } from "../src/modules/city/vehicle.service";

function fixture(kind = "bicycle") {
  const cache = new Map<string, string>();
  const owned = { kind, customization: null, upgrades: null as unknown };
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
      findUniqueOrThrow: vi.fn().mockResolvedValue({ vehicles: [owned], level: 45 }),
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
  const config = { get: async (domain: string) => ({ data: domain === "vehicleUpgrades" ? VEHICLE_UPGRADES_CONFIG : VEHICLES }) };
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
  return { tx, buy, cache, service };
}
describe("Nâng cấp xe", () => {
  const upgrade = (service: VehicleService, key: string, group: "engine" | "charge" = "engine") =>
    service.upgrade("owner", { kind: "car", currency: "GOLD", group }, key);

  it("không nhận Kim cương để nâng cấp", () => {
    expect(VehicleUpgradeRequestSchema.safeParse({ kind: "car", currency: "GEMS", group: "engine" }).success).toBe(false);
  });

  it("chặn thiếu cấp hoặc thiếu Xu trước khi đổi xe", async () => {
    const { service, tx } = fixture("car");
    tx.player.findUniqueOrThrow.mockResolvedValueOnce({ level: 15 });
    await expect(upgrade(service, "level")).rejects.toThrow("Cần cấp 16");
    expect(tx.ledgerTransaction.create).not.toHaveBeenCalled();
    tx.wallet.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(upgrade(service, "funds")).rejects.toThrow("không đủ");
    expect(tx.playerVehicle.update).not.toHaveBeenCalled();
  });

  it("hai yêu cầu đồng thời cùng khóa chỉ trừ một lần", async () => {
    const { service, tx } = fixture("car");
    tx.wallet.findUniqueOrThrow.mockResolvedValue({ gold: 2750n, gems: 0, tickets: 0 });
    const results = await Promise.allSettled([upgrade(service, "race"), upgrade(service, "race")]);
    expect(results.some(r => r.status === "fulfilled")).toBe(true);
    expect(tx.ledgerEntry.create).toHaveBeenCalledTimes(1);
    expect(tx.playerVehicle.update).toHaveBeenCalledTimes(1);
  });

  it("lên đúng cấp kế tiếp, trừ ví một lần dù gửi lặp", async () => {
    const { service, tx } = fixture("car");
    tx.wallet.findUniqueOrThrow.mockResolvedValue({ gold: 100000n, gems: 0, tickets: 0 });
    await upgrade(service, "a");
    await upgrade(service, "a");
    expect(tx.ledgerEntry.create).toHaveBeenCalledTimes(1);
    expect(tx.playerVehicle.update).toHaveBeenCalledWith({
      where: { playerId_kind: { playerId: "owner", kind: "car" } },
      data: { upgrades: { engine: 1 } },
    });
  });

  it("chặn khi đã tối đa và khi đang chạy Crab", async () => {
    const { service, tx } = fixture("car");
    tx.playerVehicle.findUnique.mockResolvedValue({ kind: "car", upgrades: { engine: 3 } });
    await expect(upgrade(service, "max")).rejects.toThrow("tối đa");
    tx.playerVehicle.findUnique.mockResolvedValue({ kind: "car", upgrades: null });
    tx.shipperOrder.findFirst.mockResolvedValue({ id: "trip" });
    await expect(upgrade(service, "crab", "charge")).rejects.toThrow("Crab");
    expect(tx.ledgerEntry.create).not.toHaveBeenCalled();
  });
});

describe("Sơn xe", () => {
  it("tính phí từ giá đã công bố", () => {
    expect(paintPrice(VEHICLES.bicycle!).GOLD).toBe(500);
    expect(
      paintPrice({ ...VEHICLES.car!, priceXu: 101, priceGems: 21 }),
    ).toEqual({ GOLD: 6, GEMS: 2 });
  });
  it("chỉ đổi kiểu mâm ô tô cũng tính đúng một lần phí", async () => {
    const { service, tx } = fixture("car");
    const customization = { ...FACTORY_PAINT, rimStyle: 3 };
    const request = { kind: "car", currency: "GOLD", customization } as const;
    await service.paint("owner", request, "rim");
    await service.paint("owner", request, "rim");
    expect(tx.playerVehicle.update).toHaveBeenCalledWith({
      where: { playerId_kind: { playerId: "owner", kind: "car" } },
      data: { customization },
    });
    expect(tx.ledgerEntry.create).toHaveBeenCalledTimes(1);
    expect(tx.ledgerEntry.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        amount: BigInt(paintPrice(VEHICLES.car!).GOLD),
      }),
    });
    await expect(
      service.paint("owner", { ...request, kind: "bicycle" }, "bike"),
    ).rejects.toThrow(/không hợp lệ/);
    await expect(
      service.paint(
        "owner",
        { ...request, customization: { ...customization, rimStyle: 5 } },
        "bad",
      ),
    ).rejects.toThrow(/không hợp lệ/);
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
