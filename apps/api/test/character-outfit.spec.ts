import { describe, expect, it, vi } from "vitest";
import { ENERGY_CONFIG } from "@avoria/game-config";
import { CharacterService } from "../src/modules/character/character.service";

describe("CharacterService", () => {
  it("trả outfit mà không lộ equipment nội bộ", async () => {
    const now = new Date();
    const player = {
      id: "p",
      username: "user",
      displayName: "User",
      level: 1,
      currentXp: 0n,
      energy: 100,
      maxEnergy: 100,
      energyUpdatedAt: now,
      reputation: 0,
      foodEnergyToday: 0,
      foodEnergyResetAt: null,
      digestUntil: null,
      character: {
        appearanceSetAt: now,
        gender: "MALE",
        skinTone: "#f1c7a5",
        hairStyle: "short",
        hairColor: "#2a211d",
        equipment: [],
      },
      wallet: null,
      home: null,
    };
    const tx = { buildJob: { findMany: vi.fn().mockResolvedValue([]) } };
    const prisma = {
      $transaction: vi.fn((callback) => callback(tx)),
      player: { findUnique: vi.fn().mockResolvedValue(player) },
    };
    const config = { get: vi.fn().mockResolvedValue({ data: ENERGY_CONFIG }) };
    const profile = await new CharacterService(
      prisma as never,
      config as never,
    ).getMyProfile("p");
    expect(profile.character).not.toHaveProperty("equipment");
    expect(profile.character?.outfit).toEqual({
      top: { style: "tee", color: "#f4f1ea" },
      bottom: { style: "shorts", color: "#8a6a48" },
      shoes: { style: "sandals", color: "#3f6fa8" },
    });
  });
  it("lưu ngoại hình và chỉ thêm đồ mặc định còn thiếu trong transaction", async () => {
    const tx = {
      character: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        update: vi.fn().mockResolvedValue({ id: "c1" }),
      },
      characterEquipment: {
        createMany: vi.fn().mockResolvedValue({ count: 3 }),
      },
    };
    const prisma = { $transaction: vi.fn((callback) => callback(tx)) };
    const service = new CharacterService(prisma as never, {} as never);
    await service.updateAppearance("player", {
      gender: "female",
      skin: "#f1c7a5",
      hair: "bob",
      hairColor: "#2a211d",
    });
    expect(tx.character.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { playerId: "player", appearanceSetAt: null },
      }),
    );
    expect(tx.character.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          gender: "FEMALE",
          skinTone: "#f1c7a5",
          hairStyle: "bob",
          hairColor: "#2a211d",
        },
      }),
    );
    expect(tx.characterEquipment.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skipDuplicates: true,
        data: expect.arrayContaining([
          expect.objectContaining({ slot: "top", itemCode: "top_tee" }),
        ]),
      }),
    );
  });

  it("từ chối màu ngoài danh mục trước khi ghi outfit", async () => {
    const prisma = { $transaction: vi.fn() };
    const service = new CharacterService(prisma as never, {} as never);
    await expect(
      service.updateOutfit("player", {
        top: { style: "tee", color: "#000000" },
        bottom: { style: "shorts", color: "#8a6a48" },
        shoes: { style: "sandals", color: "#3f6fa8" },
      }),
    ).rejects.toThrow();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
