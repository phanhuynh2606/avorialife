import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import {
  OPS_BROADCAST_STATUS,
  OpsBroadcastWriteSchema,
} from "@avoria/contracts";
import { getDatabaseClient } from "@avoria/database";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  parseConfigPayload,
} from "@avoria/game-config";
import { deliverBroadcastBatch } from "../src/mail-broadcast.worker";

const input = {
  title: "Thư test vận hành",
  body: "Nội dung",
  targetFilter: { minLevel: 777, maxLevel: 777, activeSinceDays: 7 },
  rewardXu: 1000,
  rewardItems: [],
  reason: "Kiểm tra gửi thư",
};

it("caps each mail at 1,000 Xu and five items and requires a reason", () => {
  expect(OpsBroadcastWriteSchema.safeParse(input).success).toBe(true);
  for (const change of [
    { rewardXu: 1001 },
    {
      rewardItems: Array.from({ length: 6 }, (_, index) => ({
        code: `item_${index}`,
        quantity: 1,
      })),
    },
    { reason: "    " },
  ]) {
    expect(
      OpsBroadcastWriteSchema.safeParse({ ...input, ...change }).success,
    ).toBe(false);
  }
});

describe.skipIf(!process.env.RUN_OPS_DB_TESTS)(
  "broadcast batch on PostgreSQL",
  () => {
    const db = getDatabaseClient();
    afterAll(() => db.$disconnect());

    it("resumes a partial delivery and deduplicates overlapping workers", async () => {
      const fixture = randomUUID();
      const admin = await db.adminUser.create({
        data: {
          email: `mail-${fixture}@t.dev`,
          totpSecret: "x",
          passwordHash: "x",
        },
      });
      const accounts = Array.from({ length: 103 }, (_, index) => ({
        id: randomUUID(),
        email: `mail-${fixture}-${index}@t.dev`,
        passwordHash: "x",
      }));
      const players = accounts.map((account, index) => ({
        accountId: account.id,
        username: `mail-${fixture}-${index}`,
        displayName: `mail-${fixture}-${index}`,
        level: index === 101 ? 776 : 777,
        ...(index === 102 ? { lastActiveAt: new Date(0) } : {}),
      }));
      const itemCode = `broadcast_item_${fixture.replaceAll("-", "")}`;
      try {
        await db.account.createMany({ data: accounts });
        await db.player.createMany({ data: players });
        await db.itemDefinition.create({
          data: { code: itemCode, name: "Vật phẩm test", type: "MATERIAL" },
        });
        const inventory = await db.configVersion.findFirst({
          where: { domain: "inventory", status: "PUBLISHED" },
          orderBy: { version: "desc" },
          select: { payload: true },
        });
        const quantity =
          5 *
          (inventory
            ? parseConfigPayload("inventory", inventory.payload)
            : DEFAULT_GAMEPLAY_CONFIG.inventory
          ).MAX_STACK;
        const broadcast = await db.mailBroadcast.create({
          data: {
            ...input,
            rewardItems: [{ code: itemCode, quantity }],
            createdBy: admin.id,
          },
        });
        await expect(deliverBroadcastBatch(db, broadcast.id)).resolves.toBe(
          true,
        );
        await expect(
          db.mailBroadcast.findUnique({ where: { id: broadcast.id } }),
        ).resolves.toMatchObject({
          status: OPS_BROADCAST_STATUS.PROCESSING,
          totalRecipients: 101,
          sentCount: 100,
        });
        await Promise.all([
          deliverBroadcastBatch(db, broadcast.id),
          deliverBroadcastBatch(db, broadcast.id),
        ]);
        const mails = await db.mail.findMany({
          where: {
            dedupeKey: { startsWith: `broadcast:${broadcast.id}:player:` },
          },
        });
        expect(mails).toHaveLength(101);
        expect(new Set(mails.map((mail) => mail.playerId)).size).toBe(101);
        expect(mails[0]).toMatchObject({
          kind: "ADMIN",
          attachments: { xu: 1000, items: [{ code: itemCode, quantity }] },
        });
        await expect(
          db.mailBroadcast.findUnique({ where: { id: broadcast.id } }),
        ).resolves.toMatchObject({
          status: OPS_BROADCAST_STATUS.COMPLETED,
          totalRecipients: 101,
          sentCount: 101,
          completedAt: expect.any(Date),
        });

        const malformed = await db.mailBroadcast.create({
          data: {
            ...input,
            rewardItems: [{ code: itemCode, quantity: quantity + 1 }],
            createdBy: admin.id,
          },
        });
        await expect(deliverBroadcastBatch(db, malformed.id)).resolves.toBe(
          false,
        );
        await expect(
          db.mailBroadcast.findUnique({ where: { id: malformed.id } }),
        ).resolves.toMatchObject({
          status: OPS_BROADCAST_STATUS.FAILED,
          sentCount: 0,
        });
      } finally {
        await db.itemDefinition.deleteMany({ where: { code: itemCode } });
        await db.mailBroadcast.deleteMany({ where: { createdBy: admin.id } });
        await db.account.deleteMany({
          where: { id: { in: accounts.map(({ id }) => id) } },
        });
        await db.adminUser.delete({ where: { id: admin.id } });
      }
    });
  },
);
