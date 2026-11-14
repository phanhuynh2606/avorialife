import { describe, expect, it, vi } from "vitest";
import { CharacterService } from "../src/modules/character/character.service";

describe("CharacterService", () => {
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
