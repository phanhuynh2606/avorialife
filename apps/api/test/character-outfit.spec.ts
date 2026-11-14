import { describe, expect, it, vi } from "vitest";
import { CharacterService } from "../src/modules/character/character.service";

describe("CharacterService", () => {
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
