import { describe, expect, it, vi } from "vitest";

vi.mock("@avoria/database", async (orig) => ({ ...(await orig<object>()), applyLedger: vi.fn().mockResolvedValue({ gold: 1000n }) }));
import { applyLedger } from "@avoria/database";
import { CHARACTERS_CONFIG, type CharactersConfig } from "@avoria/game-config";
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
    playerPreset: { findUnique: vi.fn().mockResolvedValue(null) },
  };
  const prisma = { $transaction: vi.fn((cb) => cb(tx)) };
  const config = { get: vi.fn().mockResolvedValue({ data: cfg }) };
  const quest = { track: vi.fn() };
  return { tx, quest, svc: new CharacterService(prisma as never, config as never, quest as never) };
}

describe("chọn nhân vật", () => {
  it("lần đầu chọn miễn phí, lưu màu riêng nhân vật đổi màu được, không tính nhiệm vụ", async () => {
    const { tx, quest, svc } = setup(CHARACTERS_CONFIG, { preset: "male_01", colors: {}, appearanceSetAt: null, presetChangedAt: null });
    const look = await svc.setLook("p", { preset: "male_01", colors: red });
    expect(look).toEqual({ preset: "male_01", colors: red });
    expect(tx.character.update.mock.calls[0][0].data.colors).toEqual({ male_01: red });
    expect(quest.track).not.toHaveBeenCalled();
  });

  it("nhân vật không đổi màu được thì bỏ màu gửi lên, dùng màu mặc định", async () => {
    const { svc } = setup(CHARACTERS_CONFIG, { preset: "male_01", colors: {}, appearanceSetAt: null, presetChangedAt: null });
    const look = await svc.setLook("p", { preset: "male_02", colors: red });
    expect(look.colors).toEqual(CHARACTERS_CONFIG.presets.male_02!.defaultColors);
  });

  it("nhân vật tính phí chưa mua thì không chọn được", async () => {
    const cfg = structuredClone(CHARACTERS_CONFIG);
    cfg.presets.male_02!.priceXu = 5000;
    const { svc } = setup(cfg, { preset: "male_01", colors: {}, appearanceSetAt: new Date(), presetChangedAt: null });
    await expect(svc.setLook("p", { preset: "male_02", colors: red })).rejects.toThrow("chưa mua");
  });

  it("lần đầu tạo nhân vật chọn được giới tính khác mặc định; sau đó khóa theo giới tính", async () => {
    const first = setup(CHARACTERS_CONFIG, { preset: "male_01", colors: {}, appearanceSetAt: null, presetChangedAt: null });
    await expect(first.svc.setLook("p", { preset: "female_01", colors: red })).resolves.toMatchObject({ preset: "female_01" });

    const locked = setup(CHARACTERS_CONFIG, { preset: "male_01", colors: {}, appearanceSetAt: new Date(), presetChangedAt: null }, 10);
    await expect(locked.svc.setLook("p", { preset: "female_01", colors: red })).rejects.toThrow("giới tính");

    const cfg = structuredClone(CHARACTERS_CONFIG);
    cfg.presets.female_02!.priceXu = 1200;
    const buyLocked = setup(cfg, { preset: "male_01", colors: {}, appearanceSetAt: new Date(), presetChangedAt: null }, 10);
    await expect(buyLocked.svc.buyPreset("p", "female_02")).rejects.toThrow("giới tính");
  });

  it("đổi nhân vật trong thời gian chờ thì bị chặn", async () => {
    const cfg = structuredClone(CHARACTERS_CONFIG);
    cfg.change.cooldownSec = 3600;
    const now = new Date();
    const { svc } = setup(cfg, { preset: "male_01", colors: {}, appearanceSetAt: now, presetChangedAt: new Date(now.getTime() - 60_000) });
    await expect(svc.setLook("p", { preset: "male_02", colors: red }, now)).rejects.toThrow("59 phút");
  });

  it("mua nhân vật tính phí: trừ đúng giá, khoá sổ tiền theo người chơi + nhân vật", async () => {
    const cfg = structuredClone(CHARACTERS_CONFIG);
    cfg.presets.female_02!.priceXu = 5000;
    const { tx, svc } = setup(cfg, {});
    (tx as Record<string, unknown>).playerPreset = { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn() };
    const res = await svc.buyPreset("p", "female_02");
    expect(res).toEqual({ preset: "female_02", remainingGold: 1000 });
    const call = vi.mocked(applyLedger).mock.calls[0]!;
    expect(call[2]).toEqual([{ currency: "GOLD", delta: -5000n }]);
    expect(call[5]).toBe("preset:p:female_02");
  });
});
