import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient, applyLedger, type Prisma } from "@avoria/database";
import {
  ATTENDANCE_FUN_TICKET_CODE,
  DEFAULT_GAMEPLAY_CONFIG,
  testConfigReader,
} from "@avoria/game-config";
import {
  addInventoryItem,
  convertLegacyFunTickets,
  inventoryRoom,
  removeInventoryItem,
} from "../src/common/inventory";
import { InventoryService } from "../src/modules/inventory/inventory.service";
import { MailService, sendMail } from "../src/modules/mail/mail.service";
import type { GameConfigService } from "../src/modules/game-config/game-config.service";

// Phiếu Giải Trí cũ: trước 05/12 mốc Chuyên Cần phát vật phẩm fun_ticket không chi được; nay đổi 1:1 sang ví
const now = new Date("2026-12-21T03:00:00Z");
const config = DEFAULT_GAMEPLAY_CONFIG;
const ticket = config.quest.weeklyRewards.attendance
  .find((m) => m.points === 3)!
  .items.find((i) => i.code === ATTENDANCE_FUN_TICKET_CODE)!;

describe.skipIf(!process.env.RUN_DB_TESTS)("Đối soát Phiếu Giải Trí cũ trên PostgreSQL", () => {
  const db = new PrismaClient();
  afterAll(() => db.$disconnect());

  async function withPlayer(
    test: (
      tx: Prisma.TransactionClient,
      playerId: string,
      services: { inventory: InventoryService; mail: MailService },
    ) => Promise<void>,
  ) {
    const rollback = new Error("rollback fixture");
    try {
      await db.$transaction(async (tx) => {
        const username = `fticket_${randomUUID().slice(0, 8)}`;
        const player = await tx.player.create({
          data: {
            username,
            displayName: username,
            level: 15,
            account: {
              create: { email: `${username}@test.dev`, passwordHash: "test" },
            },
            wallet: { create: { tickets: 2 } },
          },
        });
        const prisma = {
          $transaction: (action: (t: Prisma.TransactionClient) => unknown) =>
            action(tx),
        } as unknown as PrismaClient;
        const reader = testConfigReader(config) as unknown as GameConfigService;
        await test(tx, player.id, {
          inventory: new InventoryService(prisma, reader),
          mail: new MailService(prisma, reader),
        });
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
  }

  const wallet = (tx: Prisma.TransactionClient, playerId: string) =>
    tx.wallet.findUniqueOrThrow({ where: { playerId } });

  it("GET túi đổi 10 phiếu cũ ở túi và rương thành +10 Phiếu trong ví, hết vật phẩm; chạy lại không đổi", async () => {
    await withPlayer(async (tx, playerId, { inventory }) => {
      await addInventoryItem(tx, playerId, { ...ticket, isTradeable: false }, 6, config.inventory);
      const [chest] = await tx.inventoryItem.findMany({ where: { playerId } });
      await tx.inventoryItem.update({
        where: { id: chest!.id },
        data: { storageType: "CHEST", slotIndex: 0 },
      });
      await addInventoryItem(tx, playerId, { ...ticket, isTradeable: false }, 4, config.inventory);

      const view = await inventory.list(playerId, now);

      expect(view.bag.items).toEqual([]);
      expect(view.chest.items).toEqual([]);
      expect(await wallet(tx, playerId)).toMatchObject({ tickets: 12 });
      const ledger = await tx.ledgerTransaction.findMany({
        where: { playerId },
        include: { entries: true },
      });
      expect(ledger).toHaveLength(1);
      expect(ledger[0]).toMatchObject({
        reason: "QUEST_REWARD",
        referenceType: "quest",
        referenceId: "legacy_fun_ticket",
      });
      expect(ledger[0]!.entries).toMatchObject([
        { currency: "TICKET", direction: "CREDIT", amount: 10n, balanceAfter: 12n },
      ]);

      expect(await convertLegacyFunTickets(tx, playerId)).toBe(0);
      expect(await wallet(tx, playerId)).toMatchObject({ tickets: 12 });
      expect(await tx.ledgerTransaction.count({ where: { playerId } })).toBe(1);
    });
  });

  it("không có phiếu cũ thì không ghi gì", async () => {
    await withPlayer(async (tx, playerId) => {
      expect(await convertLegacyFunTickets(tx, playerId)).toBe(0);
      expect(await wallet(tx, playerId)).toMatchObject({ tickets: 2, gold: 0n });
      expect(await tx.ledgerTransaction.count({ where: { playerId } })).toBe(0);
    });
  });

  it("thư có 10 phiếu cũ: nhận ra +10 Phiếu trong ví, không thêm vật phẩm; nhận lại bị từ chối", async () => {
    await withPlayer(async (tx, playerId, { mail }) => {
      const m = await sendMail(
        tx,
        playerId,
        {
          kind: "SYSTEM",
          title: "Quà nhiệm vụ tuần (túi đầy)",
          attachments: { items: [{ ...ticket, isTradeable: false }] },
        },
        config.mail,
        now,
      );

      await expect(mail.claim(playerId, m.id, now)).resolves.toMatchObject({
        xu: 0,
        tickets: 10,
        items: [],
        remaining: [],
        complete: true,
      });
      expect(await wallet(tx, playerId)).toMatchObject({ tickets: 12 });
      expect(await tx.inventoryItem.count({ where: { playerId } })).toBe(0);
      expect(await tx.mail.findUniqueOrThrow({ where: { id: m.id } })).toMatchObject({
        attachments: {},
        claimedAt: now,
      });
      const ledger = await tx.ledgerTransaction.findMany({
        where: { playerId, idempotencyKey: `mail:${m.id}:tickets` },
        include: { entries: true },
      });
      expect(ledger).toHaveLength(1);
      expect(ledger[0]).toMatchObject({ reason: "MAIL_CLAIM" });
      expect(ledger[0]!.entries).toMatchObject([
        { currency: "TICKET", direction: "CREDIT", amount: 10n },
      ]);

      await expect(mail.claim(playerId, m.id, now)).rejects.toThrow(/đã nhận/);
      expect(await wallet(tx, playerId)).toMatchObject({ tickets: 12 });
    });
  });

  it("thư nhận dở dưới bản cũ (đã ghi Xu, phiếu còn lại): nhận tiếp chỉ cộng phiếu, không văng ledger trùng", async () => {
    await withPlayer(async (tx, playerId, { mail }) => {
      const m = await sendMail(
        tx,
        playerId,
        { kind: "SYSTEM", title: "Bồi thường", attachments: { xu: 30 } },
        config.mail,
        now,
      );
      await applyLedger(
        tx, playerId, [{ currency: "GOLD", delta: 30n }], "MAIL_CLAIM",
        { type: "mail", id: m.id }, `mail:${m.id}`,
      );
      await tx.mail.update({
        where: { id: m.id },
        data: { attachments: { items: [{ ...ticket, isTradeable: false }] } },
      });

      await expect(mail.claim(playerId, m.id, now)).resolves.toMatchObject({
        xu: 0,
        tickets: 10,
        complete: true,
      });
      expect(await wallet(tx, playerId)).toMatchObject({ gold: 30n, tickets: 12 });
    });
  });

  it("thư có phiếu và đồ khi túi đầy: phiếu vào ví, đồ nằm lại trong thư, nhận tiếp không cộng phiếu lần hai", async () => {
    await withPlayer(async (tx, playerId, { mail }) => {
      const room = await inventoryRoom(tx, playerId, "crop_wheat", config.inventory);
      const wheat = {
        code: "crop_wheat",
        name: "Lúa Mì",
        type: "CROP" as const,
        sellPriceGold: 5,
        quantity: room + 5,
      };
      const m = await sendMail(
        tx,
        playerId,
        {
          kind: "SYSTEM",
          title: "Quà",
          attachments: { items: [{ ...ticket, isTradeable: false }, wheat] },
        },
        config.mail,
        now,
      );

      await expect(mail.claim(playerId, m.id, now)).resolves.toMatchObject({
        tickets: 10,
        complete: false,
        remaining: [{ code: "crop_wheat", quantity: 5 }],
      });
      expect(await wallet(tx, playerId)).toMatchObject({ tickets: 12 });
      await expect(mail.claim(playerId, m.id, now)).rejects.toThrow(/đầy/);
      expect(await wallet(tx, playerId)).toMatchObject({ tickets: 12 });

      await removeInventoryItem(tx, playerId, "crop_wheat", 10);
      await expect(mail.claim(playerId, m.id, now)).resolves.toMatchObject({
        tickets: 0,
        complete: true,
      });
      expect(await wallet(tx, playerId)).toMatchObject({ tickets: 12 });
      expect(
        await tx.inventoryItem.count({
          where: { playerId, itemDefinition: { code: ATTENDANCE_FUN_TICKET_CODE } },
        }),
      ).toBe(0);
    });
  });
});
