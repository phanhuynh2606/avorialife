import { PlayerProfileSchema } from "@avoria/contracts";
import { randomUUID } from "node:crypto";
import { describe, it, expect, afterAll } from "vitest";
import {
  Prisma,
  PrismaClient,
  InsufficientBalanceError,
} from "@avoria/database";
import {
  starterOutfit,
  testConfigReader,
  DEFAULT_GAMEPLAY_CONFIG,
  palettesFor,
} from "@avoria/game-config";
import { CharacterService } from "../src/modules/character/character.service";

describe.skipIf(!process.env.RUN_DB_TESTS)("Tủ đồ trên PostgreSQL", () => {
  const db = new PrismaClient();
  const cfg = structuredClone(DEFAULT_GAMEPLAY_CONFIG);
  const service = new CharacterService(db, testConfigReader(cfg) as never);
  const accountId = randomUUID();
  afterAll(async () => {
    try {
      await db.$transaction(async (tx) => {
        // Chỉ dọn sổ của tài khoản thử trong giao dịch như test hôn nhân.
        await tx.$executeRaw`ALTER TABLE ledger_transactions DISABLE TRIGGER ledger_transactions_append_only`;
        await tx.$executeRaw`ALTER TABLE ledger_entries DISABLE TRIGGER ledger_entries_append_only`;
        await tx.ledgerEntry.deleteMany({
          where: { transaction: { player: { accountId } } },
        });
        await tx.ledgerTransaction.deleteMany({
          where: { player: { accountId } },
        });
        await tx.$executeRaw`ALTER TABLE ledger_entries ENABLE TRIGGER ledger_entries_append_only`;
        await tx.$executeRaw`ALTER TABLE ledger_transactions ENABLE TRIGGER ledger_transactions_append_only`;
        await tx.account.deleteMany({ where: { id: accountId } });
      });
    } finally {
      await db.$disconnect();
    }
  });
  it("khóa người chơi, trừ một lần, giữ đồ ngừng bán và kế thừa áo dài", async () => {
    const username = "td" + accountId.slice(0, 8);
    await db.account.create({
      data: {
        id: accountId,
        email: username + "@test.dev",
        passwordHash: "test",
      },
    });
    const { id } = await db.player.create({
      data: {
        accountId,
        username,
        displayName: username,
        character: { create: {} },
        wallet: { create: { gold: 0 } },
      },
    });
    const starter = starterOutfit("nu");
    const next = { ...starter, items: [...starter.items, "hat-cap"] };
    await expect(service.setOutfit(id, next)).rejects.toThrow("chưa sở hữu");
    await service.setOutfit(id, starter);
    await expect(service.setOutfit(id, starterOutfit("nam"))).rejects.toThrow(
      "giới tính",
    );
    const buy = () =>
      service.buyWardrobe(id, { kind: "item", code: "hat-cap" }, randomUUID());
    await expect(buy()).rejects.toThrow("cấp");
    await db.player.update({ where: { id }, data: { level: 20 } });
    await expect(buy()).rejects.toBeInstanceOf(InsufficientBalanceError);
    await db.wallet.update({ where: { playerId: id }, data: { gold: 10000 } });
    const results = await Promise.allSettled([buy(), buy()]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(
      (await db.wallet.findUniqueOrThrow({ where: { playerId: id } })).gold,
    ).toBe(9700n);
    const palette = palettesFor("hat-cap")[1]!.id;
    const dyed = { ...next, colors: { "hat-cap": palette } };
    await expect(service.setOutfit(id, dyed)).rejects.toThrow("chưa sở hữu");
    await service.buyWardrobe(
      id,
      { kind: "palette", code: "hat-cap", palette },
      randomUUID(),
    );
    cfg.wardrobe.items["hat-cap"]!.enabled = false;
    await service.setOutfit(id, dyed);
    await db.playerPreset.create({
      data: { playerId: id, preset: "female_01_aodai" },
    });
    const set = cfg.wardrobe.presets["mai-xuan"]!;
    await service.setOutfit(id, {
      body: set.body,
      items: set.items,
      colors: set.colors,
    });
    await expect(
      service.buyWardrobe(
        id,
        { kind: "preset", code: "mai-xuan" },
        randomUUID(),
      ),
    ).rejects.toThrow("Đã sở hữu");
    await db.character.update({
      where: { playerId: id },
      data: { preset: "female_01_aodai", outfit: Prisma.DbNull },
    });
    const profile = await service.getMyProfile(id);
    expect(
      PlayerProfileSchema.parse(JSON.parse(JSON.stringify(profile))).character
        ?.wardrobe.presets,
    ).toContain("mai-xuan");
    expect(profile.character?.outfit.items).toContain("aodai-mai");
    const result = await service.buyWardrobe(
      id,
      { kind: "preset", code: "ngan-ha" },
      randomUUID(),
    );
    expect(result.wardrobe.items).toContain("dress-galaxy");
    expect(result.wardrobe.palettes).toContain("earrings-dew:lam");
  });
});
