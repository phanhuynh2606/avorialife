import { randomUUID } from "node:crypto";
import { PrismaClient } from "@avoria/database";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  ACHIEVEMENTS,
  testConfigReader,
} from "@avoria/game-config";
import { expect, it } from "vitest";
import { RetentionController } from "../src/modules/retention/retention.controller";
import { RetentionService } from "../src/modules/retention/retention.service";
import type { GameConfigService } from "../src/modules/game-config/game-config.service";

const url = process.env.ACH_TEST_DATABASE_URL;
it.skipIf(!url)(
  "chặn khi chưa đủ, nhận song song và thử lại chỉ cấp một lần",
  async () => {
    const db = new PrismaClient({ datasourceUrl: url });
    const service = new RetentionService(
      db,
      testConfigReader(DEFAULT_GAMEPLAY_CONFIG) as GameConfigService,
    );
    const name = "achievement" + randomUUID().slice(0, 10);
    try {
      const player = await db.player.create({
        data: {
          username: name,
          displayName: name,
          level: 4,
          inventoryCapacity: 0,
          account: {
            create: {
              email: name + "@example.invalid",
              passwordHash: "fixture",
            },
          },
          wallet: { create: {} },
        },
      });
      const id = player.id;
      const controller = new RetentionController(service);
      const user = { playerId: id, username: name, sub: player.accountId };

      const { code, target, rewardXu, title } = ACHIEVEMENTS[2];
      const claim = () => controller.claimAchievement(user, { code });
      await expect(claim()).rejects.toThrow(/Chưa đạt/);
      await db.cropMastery.create({
        data: { playerId: id, cropKey: "fixture", harvests: target },
      });
      const { cooking, livestock } = DEFAULT_GAMEPLAY_CONFIG;
      const dish = Object.values(cooking.recipes)[0]!.code;
      const product = Object.values(livestock).find((l) => l.product)!.product!
        .code;
      await db.collectionEntry.createMany({
        data: [
          { playerId: id, itemCode: dish, count: 12 },
          { playerId: id, itemCode: product, count: 31 },
        ],
      });
      await db.shipperProfile.create({
        data: { playerId: id, completedTotal: 130 },
      });
      const history = await controller.achievements(user);
      expect(history).toHaveLength(15);
      expect(history[3]?.progress).toBe(31);
      expect(history[5]?.progress).toBe(12);
      expect(history[14]?.progress).toBe(130);
      const results = await Promise.all([claim(), claim()]);
      for (const rows of [...results, await claim()])
        expect(rows[2]).toMatchObject({ claimed: true, progress: target });
      expect(
        await db.ledgerTransaction.count({
          where: { playerId: id, idempotencyKey: `achv:${code}` },
        }),
      ).toBe(1);
      expect(
        await db.wallet.findUnique({ where: { playerId: id } }),
      ).toMatchObject({ gold: BigInt(rewardXu), gems: 0 });
      expect(
        await db.playerTitle.count({
          where: { playerId: id, titleCode: title.code },
        }),
      ).toBe(1);
    } finally {
      await db.$disconnect();
    }
  },
);
