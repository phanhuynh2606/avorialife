import { describe, expect, it, vi } from "vitest";

vi.mock("@avoria/database", async (orig) => ({ ...(await orig<object>()), applyLedger: vi.fn().mockResolvedValue({ gold: 1000n }) }));
import { applyLedger } from "@avoria/database";
import { CHARACTERS_CONFIG, DEFAULT_GAMEPLAY_CONFIG, testConfigReader, type CharactersConfig } from "@avoria/game-config";
import { CharacterService } from "../src/modules/character/character.service";

const red = { top: "#ff0000", bottom: "#000000", hair: "#111111" };

function setup(cfg: CharactersConfig, character: object, level = 1) {
  const tx = {
    $queryRaw: vi.fn(),
    player: { findUnique: vi.fn().mockResolvedValue({ id: "p", level }) },
    character: {
      findUniqueOrThrow: vi.fn().mockResolvedValue(character),
      update: vi.fn(async ({ data }) => ({ ...character, ...data })),
    },
    playerPreset: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn() },
    wallet: { findUniqueOrThrow: vi.fn().mockResolvedValue({ gold: 1000n }) },
  };
  const prisma = { $transaction: vi.fn((cb) => cb(tx)) };
  const config = { get: async (domain: string) => ({ data: domain === "wardrobe" ? DEFAULT_GAMEPLAY_CONFIG.wardrobe : cfg }) };
  const quest = { track: vi.fn() };
  return { tx, quest, svc: new CharacterService(prisma as never, config as never, quest as never) };
}

describe("chọn nhân vật", () => {
  it("hồ sơ hiện tên danh hiệu đang dùng, kể cả khi cấu hình cũ chưa có danh hiệu của Quầy Đổi Quà", async () => {
    const outfit = "male_01_aodai";
    const player = {
      id: "p", level: 10, currentXp: 0n, energy: 100, maxEnergy: 100,
      energyUpdatedAt: new Date(), activeTitle: "ky_thu_pho", pets: [],
      vehicles: [{ kind: "ebike", fuelM: 200, upgrades: {engine: 1, tires: 3}, customization: {paint: 2, rim: 1, finish: 0, stripe: 0}, platePrefix: "29-MĐ1", plateNumber: "00345", registeredAt: new Date(0) }],
      wardrobe: [], character: { preset: "male_01", colors: { male_01: red, [outfit]: red, missing: red } },
    };
    const prisma = {
      $transaction: (callback: (tx: object) => unknown) => callback({ buildJob: { findMany: async () => [] } }),
      player: { findUnique: async () => ({ ...player }) },
      playerPreset: { findMany: async () => [] },
    };
    const config = structuredClone(DEFAULT_GAMEPLAY_CONFIG);
    config.characters.presets[outfit]!.recolor = true;
    config.retention.titles = config.retention.titles.filter((title) => title.code !== player.activeTitle);
    const svc = new CharacterService(prisma as never, testConfigReader(config) as never);
    await expect(svc.getMyProfile("p")).resolves.toMatchObject({
      player: {
        activeTitleName: "Kỳ Thủ Phố",
        vehicles: [{ kind: "ebike", fuelM: 200, upgrades: {engine: 1, tires: 3}, upgradePrices: {engine: {GOLD: 500}, tires: null}, customization: {paint: 2, rim: 1, rimStyle: 0}, paintPrice: {GOLD: 250, GEMS: 1}, plate: "29-MĐ1 003.45", registeredAt: new Date(0).toISOString() }],
      },
      character: { colors: red, savedColors: { male_01: red, [outfit]: red } },
    });
  });

  it("lần đầu chọn miễn phí, lưu màu riêng nhân vật đổi màu được, không tính nhiệm vụ", async () => {
    const { tx, quest, svc } = setup(CHARACTERS_CONFIG, { preset: "male_01", colors: {}, appearanceSetAt: null, presetChangedAt: null });
    const look = await svc.setLook("p", { preset: "male_01", colors: red });
    expect(look).toEqual({ preset: "male_01", colors: red });
    expect(tx.character.update.mock.calls[0][0].data.colors).toEqual({ male_01: red });
    expect(quest.track).not.toHaveBeenCalled();
  });

  it("nhân vật không đổi màu được thì bỏ màu gửi lên, dùng màu mặc định", async () => {
    const cfg = structuredClone(CHARACTERS_CONFIG);
    cfg.presets.male_02!.enabled = true;
    const { svc } = setup(cfg, { preset: "male_01", colors: {}, appearanceSetAt: null, presetChangedAt: null });
    const look = await svc.setLook("p", { preset: "male_02", colors: red });
    expect(look.colors).toEqual(cfg.presets.male_02!.defaultColors);
  });

  it("nhân vật tính phí chưa mua thì không chọn được", async () => {
    const { svc } = setup(CHARACTERS_CONFIG, { preset: "male_01", colors: {}, appearanceSetAt: new Date(), presetChangedAt: null }, 6);
    await expect(svc.setLook("p", { preset: "male_01_aodai", colors: red })).rejects.toThrow("chưa mua");
  });

  it("lần đầu tạo nhân vật chọn được nhân vật gốc bất kỳ; sau đó chỉ mặc được đồ của đúng nhân vật gốc", async () => {
    const first = setup(CHARACTERS_CONFIG, { preset: "male_01", colors: {}, appearanceSetAt: null, presetChangedAt: null });
    await expect(first.svc.setLook("p", { preset: "female_01", colors: red })).resolves.toMatchObject({ preset: "female_01" });
    await expect(first.svc.setLook("p", { preset: "female_01_aodai", colors: red })).rejects.toThrow("nhân vật cơ bản");
    await expect(first.svc.buyPreset("p", "female_01_aodai")).rejects.toThrow("nhân vật cơ bản");

    // female_02 không thể mặc hoặc mua đồ của female_01 (female_01_aodai)
    const f2 = setup(CHARACTERS_CONFIG, { preset: "female_02", colors: {}, appearanceSetAt: new Date(), presetChangedAt: null }, 10);
    await expect(f2.svc.setLook("p", { preset: "female_01_aodai", colors: red })).rejects.toThrow("không dành cho nhân vật");
    await expect(f2.svc.buyPreset("p", "female_01_aodai")).rejects.toThrow("không dành cho nhân vật");

    // female_01 đang mặc áo dài vẫn đổi về đồ gốc female_01 được
    const f1Back = setup(CHARACTERS_CONFIG, { preset: "female_01_aodai", colors: {}, appearanceSetAt: new Date(), presetChangedAt: null }, 10);
    await expect(f1Back.svc.setLook("p", { preset: "female_01", colors: red })).resolves.toMatchObject({ preset: "female_01" });
  });

  it("đổi nhân vật trong thời gian chờ thì bị chặn", async () => {
    const cfg = structuredClone(CHARACTERS_CONFIG);
    cfg.change.cooldownSec = 3600;
    const now = new Date();
    const { tx, svc } = setup(cfg, { preset: "male_01", colors: {}, appearanceSetAt: now, presetChangedAt: new Date(now.getTime() - 60_000) }, 6);
    tx.playerPreset.findUnique.mockResolvedValue({ playerId: "p", preset: "male_01_aodai" });
    await expect(svc.setLook("p", { preset: "male_01_aodai", colors: red }, now)).rejects.toThrow("59 phút");
  });

  it("mua đúng giá và gửi lại vẫn thành công mà không trừ Xu hay tạo quyền sở hữu lần nữa", async () => {
    const cfg = structuredClone(CHARACTERS_CONFIG);
    // Giá áo dài lấy theo tủ đồ để không mua rẻ hơn qua API cũ.
    const { tx, svc } = setup(cfg, { preset: "female_01", colors: {}, appearanceSetAt: new Date(), presetChangedAt: null }, 6);
    vi.mocked(applyLedger).mockClear();
    tx.playerPreset.findUnique.mockResolvedValueOnce(null).mockResolvedValue({ playerId: "p", preset: "female_01_aodai" });
    const res = await svc.buyPreset("p", "female_01_aodai");
    expect(res).toEqual({ preset: "female_01_aodai", remainingGold: 1000 });
    await expect(svc.buyPreset("p", "female_01_aodai")).resolves.toEqual(res);
    expect(applyLedger).toHaveBeenCalledTimes(1);
    expect(tx.playerPreset.create).toHaveBeenCalledExactlyOnceWith({
      data: { playerId: "p", preset: "female_01_aodai" },
    });
    const call = vi.mocked(applyLedger).mock.calls[0]!;
    expect(call[2]).toEqual([{ currency: "GOLD", delta: -3800n }]);
    expect(call[5]).toBe("preset:p:female_01_aodai");
  });
});
