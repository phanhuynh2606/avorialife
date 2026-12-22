import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { getDatabaseClient } from "@avoria/database";
import { marriagePair } from "@avoria/domain";
import {
  parseConfigPayload,
  DEFAULT_GAMEPLAY_CONFIG,
  testConfigReader,
  type GameplayConfig,
} from "@avoria/game-config";
import type { GameConfigService } from "../src/modules/game-config/game-config.service";
import { TreesService } from "../src/modules/trees/trees.service";
import { QuestService } from "../src/modules/quest/quest.service";
import { SocialService } from "../src/modules/social/social.service";
import { PrismaFarmingRepository } from "../src/modules/farming/repositories/prisma-farming.repository";

it("nâng cấu hình cây cũ mà không đổi sản lượng hoặc giá", () => {
  const { trees, harvestEnergy } = DEFAULT_GAMEPLAY_CONFIG.trees;
  const current = parseConfigPayload("trees", { trees, harvestEnergy });
  expect(current).toEqual(DEFAULT_GAMEPLAY_CONFIG.trees);
  expect(() =>
    parseConfigPayload("trees", { ...current, ancientAt: current.wiltAt }),
  ).toThrow();
  expect(() =>
    parseConfigPayload("trees", { ...current, dailyLuck: 11 }),
  ).toThrow();
});

it.skipIf(!process.env.RUN_DB_TESTS)(
  "héo, cứu đúng lứa, giới hạn Lộc và Cổ thụ",
  async () => {
    const db = getDatabaseClient();
    const config = testConfigReader(
      DEFAULT_GAMEPLAY_CONFIG as GameplayConfig,
    ) as unknown as GameConfigService;
    const quest = new QuestService(db, config);
    const service = new TreesService(db, config, quest);
    const social = new SocialService(
      db,
      config,
      quest,
      new PrismaFarmingRepository(db, config),
    );
    const make = () => {
      const tag = randomUUID().slice(0, 10);
      return db.player.create({
        data: {
          account: {
            create: { email: tag + "@orchard.test", passwordHash: "test" },
          },
          username: "vuon" + tag,
          displayName: "Cây " + tag,
          level: 20,
          energy: 100,
          energyUpdatedAt: new Date(),
          wallet: { create: { gold: 30n } },
          home: { create: {} },
        },
      });
    };
    const owner = await make(),
      friend = await make();
    const playerId = owner.id,
      treeCode = "tree_starfruit";
    const where = { playerId_treeCode: { playerId, treeCode } };
    const now = new Date();
    await db.treeSlot.create({
      data: { playerId, treeCode, harvests: 2, readyAt: now },
    });
    const third = await service.harvest(playerId, treeCode, now);
    const slot = await db.treeSlot.findUniqueOrThrow({ where });
    expect(slot).toMatchObject({ harvests: 3, wilted: true, ancient: false });
    const request = { treeCode, readyAt: slot.readyAt.toISOString() };
    await expect(
      service.harvest(playerId, treeCode, slot.readyAt),
    ).rejects.toThrow(/héo/);
    const rescue = () => social.rescueTree(friend.id, owner.username, request);
    await expect(rescue()).rejects.toThrow(/bạn bè/);
    await db.friendship.create({
      data: {
        ...marriagePair(friend.id, playerId),
        state: "ACCEPTED",
        requestedBy: friend.id,
      },
    });
    await db.farmInteraction.createMany({
      data: Array.from({ length: 9 }, () => ({
        actorId: friend.id,
        ownerId: playerId,
        kind: "TREE_RESCUE",
      })),
    });
    const tries = await Promise.allSettled([rescue(), rescue()]);
    expect(tries.filter((t) => t.status === "fulfilled")).toHaveLength(1);
    expect((await db.treeSlot.findUniqueOrThrow({ where })).readyAt).toEqual(
      slot.readyAt,
    );
    await service.harvest(playerId, treeCode, slot.readyAt);
    const fourth = await db.treeSlot.findUniqueOrThrow({ where });
    const fifth = await service.harvest(playerId, treeCode, fourth.readyAt);
    expect(fifth).toMatchObject({
      quantity: third.quantity,
      xpGained: third.xpGained,
    });
    expect(await db.treeSlot.findUniqueOrThrow({ where })).toMatchObject({
      harvests: 5,
      ancient: true,
      wilted: false,
    });
    for (const code of ["tree_apple", "tree_orange"]) {
      await db.treeSlot.create({
        data: {
          playerId,
          treeCode: code,
          wilted: true,
          harvests: 3,
          readyAt: now,
        },
      });
    }
    const apple = { treeCode: "tree_apple", readyAt: now.toISOString() };
    await expect(
      service.revive(playerId, { ...apple, readyAt: request.readyAt }, "old"),
    ).rejects.toThrow();
    await service.revive(playerId, apple, "self");
    const orange = { ...apple, treeCode: "tree_orange" };
    await expect(service.revive(playerId, orange, "poor")).rejects.toThrow();
    expect(
      await social.rescueTree(friend.id, owner.username, orange),
    ).toMatchObject({ luck: 0 });
    expect(
      (await db.player.findUniqueOrThrow({ where: { id: friend.id } }))
        .reputation,
    ).toBe(friend.reputation + 1);
    expect(
      (await db.wallet.findUniqueOrThrow({ where: { playerId } })).gold,
    ).toBe(0n);
    expect(await db.ledgerTransaction.count({ where: { playerId } })).toBe(1);
  },
  60000,
);
