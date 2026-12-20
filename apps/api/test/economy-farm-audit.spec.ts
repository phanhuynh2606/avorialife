import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@avoria/database";
import {
  ATTENDANCE_FUN_TICKET_CODE,
  DEFAULT_GAMEPLAY_CONFIG,
  QuestEvents,
  testConfigReader,
} from "@avoria/game-config";
import { addInventoryItem, convertLegacyFunTickets } from "../src/common/inventory";
import { PrismaFarmingRepository } from "../src/modules/farming/repositories/prisma-farming.repository";
import type { GameConfigService } from "../src/modules/game-config/game-config.service";
import { GiftcodeService } from "../src/modules/giftcode/giftcode.service";
import { InventoryService } from "../src/modules/inventory/inventory.service";
import { KitchenService } from "../src/modules/kitchen/kitchen.service";
import { MailService } from "../src/modules/mail/mail.service";
import { MarketService } from "../src/modules/market/market.service";
import type { QuestService } from "../src/modules/quest/quest.service";

const config = testConfigReader(DEFAULT_GAMEPLAY_CONFIG) as GameConfigService;
const now = new Date("2026-12-05T10:00:00Z");

function database<T>(tx: T) {
  return {
    $transaction: (run: (transaction: T) => unknown) => run(tx),
  } as unknown as PrismaClient;
}

describe("Giao dịch kinh tế và nông trại", () => {
  it("đọc lượng hàng hoàn sau khi đã khóa chung với lượt mua", async () => {
    const calls: string[] = [];
    const tx = {
      $queryRaw: vi.fn(() => calls.push("lock")),
      marketListing: {
        findUnique: vi.fn(() => {
          calls.push("read");
          return {
            id: "listing",
            status: "ACTIVE",
            sellerId: "seller",
            quantity: 3,
            npcPrice: 5n,
            itemCode: "crop",
            itemName: "Cây",
            itemType: "CROP",
          };
        }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      mail: { create: vi.fn() },
    };
    const market = new MarketService(database(tx), config, {} as QuestService);

    await market.cancel("seller", "listing");

    expect(calls).toEqual(["lock", "read"]);
    expect(tx.mail.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          attachments: { items: [expect.objectContaining({ quantity: 3 })] },
        }),
      }),
    );
  });

  it("giữ giá bán NPC nếu luồng chuyển đồ không cung cấp giá hiện hành", async () => {
    const upsert = vi.fn().mockResolvedValue({ id: "def", maxStack: 99 });
    const tx = {
      $queryRaw: vi.fn(),
      itemDefinition: { upsert },
      inventoryItem: {
        findMany: vi.fn().mockResolvedValue([{ id: "stack", quantity: 1 }]),
        update: vi.fn(),
      },
    };
    await addInventoryItem(
      tx as unknown as Parameters<typeof addInventoryItem>[0],
      "buyer",
      { code: "crop", name: "Cây", type: "CROP" },
      1,
      DEFAULT_GAMEPLAY_CONFIG.inventory,
    );
    expect(upsert.mock.calls[0]?.[0].update).not.toHaveProperty(
      "sellPriceGold",
    );
  });

  it("không phát thư nếu giftcode vừa bị tắt trong lúc đổi", async () => {
    const gift = { id: "gift", disabled: false, maxUses: 2 };
    const create = vi.fn();
    const tx = {
      $queryRaw: vi.fn(),
      giftCode: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce(gift)
          .mockResolvedValueOnce({ ...gift, disabled: true }),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      giftCodeRedemption: {
        findUnique: vi.fn().mockResolvedValue(null),
        create,
      },
    };
    await expect(
      new GiftcodeService(database(tx), config).redeem("player", "QUA", now),
    ).rejects.toThrow(/ngừng sử dụng/);
    expect(tx.giftCode.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "gift", disabled: false, used: { lt: 2 } },
      }),
    );
    expect(create).not.toHaveBeenCalled();
  });

  it("tính Phiếu Nghỉ trong rương khi nhận đính kèm", async () => {
    const { code, max } =
      DEFAULT_GAMEPLAY_CONFIG.quest.weeklyRewards.restTicket;
    const aggregate = vi.fn(
      ({ where }: { where: { storageType?: string } }) => ({
        _sum: { quantity: where.storageType ? 0 : max },
      }),
    );
    const tx = {
      $queryRaw: vi.fn(),
      player: {
        findUnique: vi.fn().mockResolvedValue({}),
        findUniqueOrThrow: vi.fn().mockResolvedValue({ inventoryCapacity: 30 }),
      },
      inventoryItem: { aggregate, findMany: vi.fn().mockResolvedValue([]) },
      itemDefinition: { upsert: vi.fn() },
      mail: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: "mail",
            kind: "SYSTEM",
            attachments: { items: [{ code, quantity: 1 }] },
          },
        ]),
        update: vi.fn(),
      },
    };
    const result = await new MailService(database(tx), config).claimAll(
      "player",
      now,
    );
    expect(result.mails).toMatchObject([
      { items: [], remaining: [{ code, quantity: 1 }] },
    ]);
    expect(tx.itemDefinition.upsert).not.toHaveBeenCalled();
  });

  it("từ chối ô cũ và không chuyển ngược đồ nếu stack đích vượt maxStack", async () => {
    const tx = {
      $queryRaw: vi.fn(),
      buildJob: { findMany: vi.fn().mockResolvedValue([]) },
      player: {
        findUnique: vi.fn().mockResolvedValue({}),
        findUniqueOrThrow: vi
          .fn()
          .mockResolvedValue({
            inventoryCapacity: 30,
            home: { houseLevel: 2 },
          }),
      },
      inventoryItem: { findUnique: vi.fn(), update: vi.fn() },
    };
    const src = { id: "src", quantity: 4, itemDefinitionId: "def" };
    const dst = {
      id: "dst",
      quantity: 99,
      itemDefinitionId: "def",
      itemDefinition: { maxStack: 50 },
    };
    tx.inventoryItem.findUnique
      .mockResolvedValueOnce(src)
      .mockResolvedValueOnce(dst)
      .mockResolvedValueOnce(src)
      .mockResolvedValueOnce(dst);
    const inventory = new InventoryService(database(tx), config);
    const request = {
      sourceStorage: "INVENTORY",
      sourceSlot: 0,
      sourceItemId: src.id,
      targetStorage: "CHEST",
      targetSlot: 0,
      targetItemId: dst.id,
    } as const;
    await expect(
      inventory.moveItem("player", { ...request, targetItemId: null }, "stale"),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      inventory.moveItem("player", request, "full"),
    ).resolves.toEqual({ moved: 0 });
    expect(tx.inventoryItem.update).not.toHaveBeenCalled();
  });

  it("không nhận hoặc hủy mẻ khác khi cùng lò đã được dùng lại", async () => {
    const tx = {
      $queryRaw: vi.fn(),
      player: { findUnique: vi.fn().mockResolvedValue({ level: 3 }) },
      cookingJob: {
        findUnique: vi
          .fn()
          .mockResolvedValue({ id: "new-job", finishAt: now, result: {} }),
        delete: vi.fn(),
      },
    };
    const kitchen = new KitchenService(database(tx), config);
    const selection = { stove: 0, jobId: "old-job" };

    for (const act of [
      kitchen.collect.bind(kitchen),
      kitchen.cancel.bind(kitchen),
    ]) {
      await expect(act("player", selection, "key", now)).rejects.toMatchObject({
        status: 409,
      });
    }
    expect(tx.cookingJob.delete).not.toHaveBeenCalled();
  });

  it("khóa túi trước khi đọc stack hạt giống", async () => {
    const calls: string[] = [];
    const read = vi.fn(() => {
      calls.push("read");
      return [];
    });
    const tx = {
      $queryRaw: vi.fn(() => calls.push("lock")),
      home: { findUnique: vi.fn().mockResolvedValue({ id: "home" }) },
      inventoryItem: {
        findFirst: async () => read()[0],
        findMany: read,
      },
    };
    const farm = new PrismaFarmingRepository(database(tx), config);

    await expect(
      farm.plantCrop({
        playerId: "player",
        plotIndex: 0,
        cropKey: "seed_wheat",
        plantedAt: now,
        harvestDueAt: now,
        energyCost: 1,
        configVersion: 1,
        weatherVersion: 1,
        hasBug: false,
        hasWeed: false,
      }),
    ).rejects.toThrow();
    expect(calls).toEqual(["lock", "read"]);
  });

  it("cộng nhiệm vụ trong giao dịch của ô đã gieo, không đợi xong lô", async () => {
    const track = vi.fn();
    const tx = {
      $queryRaw: vi.fn(),
      player: {
        findUnique: vi
          .fn()
          .mockResolvedValue({
            energy: 100,
            maxEnergy: 100,
            energyUpdatedAt: now,
          }),
        update: vi.fn(),
      },
      home: { findUnique: vi.fn().mockResolvedValue({ id: "home" }) },
      inventoryItem: {
        findMany: vi
          .fn()
          .mockResolvedValue([{ id: "seed-stack", quantity: 1 }]),
        delete: vi.fn(),
      },
      farmPlot: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: vi.fn().mockResolvedValue({ status: "GROWING" }),
      },
    };
    const farm = new PrismaFarmingRepository(database(tx), config, {
      track,
    } as unknown as QuestService);
    await farm.plantCrop({
      playerId: "player",
      plotIndex: 0,
      cropKey: "seed_wheat",
      plantedAt: now,
      harvestDueAt: now,
      energyCost: 0,
      configVersion: 1,
      weatherVersion: 1,
      hasBug: false,
      hasWeed: false,
    });
    expect(track).toHaveBeenCalledExactlyOnceWith(
      "player",
      QuestEvents.PLANT,
      1,
      undefined,
      tx,
    );
  });

  it("không phát nông sản khi sâu hoặc cỏ đã đổi sau lúc tính sản lượng", async () => {
    const track = vi.fn();
    const updateMany = vi.fn().mockResolvedValue({ count: 0 });
    const upsert = vi.fn();
    const tx = {
      $queryRaw: vi.fn(),
      home: { findUnique: vi.fn().mockResolvedValue({ id: "home" }) },
      farmPlot: { updateMany },
      itemDefinition: { upsert },
    };
    const farm = new PrismaFarmingRepository(database(tx), config, {
      track,
    } as unknown as QuestService);
    await expect(
      farm.harvestCrop({
        playerId: "player",
        plotIndex: 0,
        productCode: "crop_corn",
        productName: "Bắp",
        sellXuPerUnit: 1,
        quantity: 1,
        stolenCount: 0,
        expectedDueAt: now,
        expectedPlantedAt: now,
        expectedHasBug: true,
        expectedHasWeed: false,
        energyCost: 1,
        xpGained: 1,
        now,
      }),
    ).rejects.toThrow(/đã thay đổi/);
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ hasBug: true, hasWeed: false }),
      }),
    );
    expect(upsert).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
  });

  // Ví và sổ cái giả cho applyLedger: lần đọc đầu là số dư cũ, lần sau là số dư sau khi cộng
  const walletTx = (tickets: number) => ({
    ledgerTransaction: { create: vi.fn().mockResolvedValue({ id: "lt" }) },
    wallet: {
      findUniqueOrThrow: vi
        .fn()
        .mockResolvedValueOnce({ gold: 0n, gems: 0, tickets: 0 })
        .mockResolvedValueOnce({ gold: 0n, gems: 0, tickets }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    ledgerEntry: { create: vi.fn().mockResolvedValue({}) },
  });
  const legacyTicket = {
    code: ATTENDANCE_FUN_TICKET_CODE,
    name: "Phiếu Giải Trí",
    type: "MATERIAL" as const,
    quantity: 10,
  };

  it("Phiếu Giải Trí cũ trong túi: khoá rồi đếm lại, xoá đồ và cộng ví; hết phiếu thì không ghi gì", async () => {
    const calls: string[] = [];
    const tx = {
      ...walletTx(10),
      $queryRaw: vi.fn(() => calls.push("lock")),
      inventoryItem: {
        aggregate: vi
          .fn()
          .mockResolvedValueOnce({ _sum: { quantity: 10 } })
          .mockResolvedValueOnce({ _sum: { quantity: 10 } })
          .mockResolvedValueOnce({ _sum: { quantity: null } }),
        deleteMany: vi.fn(() => calls.push("delete")),
      },
      ledgerTransaction: {
        create: vi.fn(() => {
          calls.push("ledger");
          return Promise.resolve({ id: "lt" });
        }),
      },
    };

    await expect(convertLegacyFunTickets(tx as never, "player")).resolves.toBe(10);
    expect(calls).toEqual(["lock", "delete", "ledger"]);
    expect(tx.inventoryItem.deleteMany).toHaveBeenCalledWith({
      where: { playerId: "player", itemDefinition: { code: ATTENDANCE_FUN_TICKET_CODE } },
    });
    expect(tx.wallet.updateMany).toHaveBeenCalledWith({
      where: { playerId: "player" },
      data: { tickets: { increment: 10 } },
    });
    expect(tx.ledgerEntry.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ currency: "TICKET", direction: "CREDIT", amount: 10n }),
    });

    // Chạy lại khi đã hết phiếu: chỉ đếm, không khoá, không ghi sổ cái
    calls.length = 0;
    await expect(convertLegacyFunTickets(tx as never, "player")).resolves.toBe(0);
    expect(calls).toEqual([]);
    expect(tx.ledgerTransaction.create).toHaveBeenCalledTimes(1);
  });

  it("Phiếu Giải Trí cũ trong thư cộng thẳng vào ví, không thêm vào túi", async () => {
    const tx = {
      $queryRaw: vi.fn(),
      player: {
        findUnique: vi.fn().mockResolvedValue({}),
        findUniqueOrThrow: vi.fn().mockResolvedValue({ inventoryCapacity: 30 }),
      },
      inventoryItem: { aggregate: vi.fn(), findMany: vi.fn().mockResolvedValue([]) },
      itemDefinition: { upsert: vi.fn() },
      mail: {
        findFirst: vi.fn().mockResolvedValue({
          id: "mail",
          kind: "SYSTEM",
          claimedAt: null,
          expiresAt: new Date("2027-01-01T00:00:00Z"),
          attachments: { items: [legacyTicket] },
        }),
        update: vi.fn().mockResolvedValue({}),
      },
      ...walletTx(10),
    };

    const result = await new MailService(database(tx), config).claim("player", "mail", now);

    expect(result).toMatchObject({ tickets: 10, items: [], complete: true });
    expect(tx.wallet.updateMany).toHaveBeenCalledWith({
      where: { playerId: "player" },
      data: { tickets: { increment: 10 } },
    });
    expect(tx.ledgerTransaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ idempotencyKey: "mail:mail:tickets", reason: "MAIL_CLAIM" }),
    });
    expect(tx.itemDefinition.upsert).not.toHaveBeenCalled();
    expect(tx.mail.update.mock.calls[0]![0].data).toMatchObject({ attachments: {}, claimedAt: now });
  });
});
