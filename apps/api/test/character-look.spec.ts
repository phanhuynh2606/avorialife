import { describe, expect, it, vi } from "vitest";
import { DEFAULT_GAMEPLAY_CONFIG, starterOutfit, testConfigReader } from "@avoria/game-config";
import { CharacterService } from "../src/modules/character/character.service";

describe("nhân vật", () => {
  it("hồ sơ hiện tên danh hiệu đang dùng, kể cả khi cấu hình cũ chưa có danh hiệu của Quầy Đổi Quà", async () => {
    const outfit = starterOutfit("nu");
    const player = {
      id: "p", level: 10, currentXp: 0n, energy: 100, maxEnergy: 100,
      energyUpdatedAt: new Date(), activeTitle: "ky_thu_pho", pets: [],
      vehicles: [{ kind: "ebike", fuelM: 200, upgrades: {engine: 1, tires: 3}, customization: {paint: 2, rim: 1, finish: 0, stripe: 0}, platePrefix: "29-MĐ1", plateNumber: "00345", registeredAt: new Date(0) }],
      wardrobe: [], character: { outfit },
    };
    const prisma = {
      $transaction: (callback: (tx: object) => unknown) => callback({ buildJob: { findMany: async () => [] } }),
      player: { findUnique: async () => ({ ...player }) },
    };
    const config = structuredClone(DEFAULT_GAMEPLAY_CONFIG);
    config.retention.titles = config.retention.titles.filter((title) => title.code !== player.activeTitle);
    const svc = new CharacterService(prisma as never, testConfigReader(config) as never);
    await expect(svc.getMyProfile("p")).resolves.toMatchObject({
      player: {
        activeTitleName: "Kỳ Thủ Phố",
        vehicles: [{ kind: "ebike", fuelM: 200, upgrades: {engine: 1, tires: 3}, upgradePrices: {engine: {GOLD: 500}, tires: null}, customization: {paint: 2, rim: 1, rimStyle: 0}, paintPrice: {GOLD: 250, GEMS: 1}, plate: "29-MĐ1 003.45", registeredAt: new Date(0).toISOString() }],
      },
      character: { outfit, wardrobe: { items: outfit.items, presets: [] } },
    });
  });

  it("chọn nam hoặc nữ một lần, sau đó đổi đồ được nhưng không đổi được giới tính", async () => {
    let character: { outfit: unknown; appearanceSetAt: Date | null } = { outfit: null, appearanceSetAt: null };
    const tx = {
      $queryRaw: vi.fn(),
      player: { findUnique: vi.fn().mockResolvedValue({ id: "p", level: 1 }) },
      playerWardrobe: { findMany: async () => [] },
      character: {
        findUniqueOrThrow: async () => character,
        update: vi.fn(async ({ data }: { data: object }) => (character = { ...character, ...data })),
      },
    };
    const prisma = { $transaction: (callback: (db: typeof tx) => unknown) => callback(tx) };
    const svc = new CharacterService(prisma as never, testConfigReader(DEFAULT_GAMEPLAY_CONFIG) as never);
    await svc.setOutfit("p", starterOutfit("nu"));
    expect(character).toEqual({ outfit: starterOutfit("nu"), appearanceSetAt: expect.any(Date) });
    await expect(svc.setOutfit("p", starterOutfit("nam"))).rejects.toThrow("giới tính");
    await svc.setOutfit("p", starterOutfit("nu"));
    expect(tx.character.update).toHaveBeenCalledTimes(2);
  });
});
