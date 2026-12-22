import { randomUUID } from "node:crypto";
import { PrismaClient, type Prisma } from "@avoria/database";
import {
  CHEF_TITLE,
  DEFAULT_GAMEPLAY_CONFIG,
  testConfigReader,
} from "@avoria/game-config";
import { DiscoveryBookSchema } from "@avoria/contracts";
import { expect, it } from "vitest";
import { addInventoryItem } from "../src/common/inventory";
import type { GameConfigService } from "../src/modules/game-config/game-config.service";
import { KitchenService } from "../src/modules/kitchen/kitchen.service";
import { RetentionService } from "../src/modules/retention/retention.service";

const url = process.env.KITCHEN_TEST_DATABASE_URL;
it.skipIf(!url)(
  "tinh thông theo món, giữ giờ hai lò, không cộng khi hủy hoặc nhận lặp",
  async () => {
    const db = new PrismaClient({ datasourceUrl: url });
    const rollback = new Error("rollback fixture");
    try {
      await db.$transaction(
        async (tx) => {
          // Run all service transactions inside the fixture so shared item definitions also roll back.
          const scoped = Object.assign(Object.create(tx), {
            $transaction: (
              run: (t: Prisma.TransactionClient) => Promise<unknown>,
            ) => run(tx),
          }) as PrismaClient;
          const config = testConfigReader(
            DEFAULT_GAMEPLAY_CONFIG,
          ) as GameConfigService;
          const kitchen = new KitchenService(scoped, config);
          const book = new RetentionService(scoped, config);
          const name = "cook" + randomUUID().slice(0, 10);
          const { id: playerId } = await tx.player.create({
            data: {
              username: name,
              displayName: name,
              level: 20,
              inventoryCapacity: 100,
              account: {
                create: {
                  email: name + "@example.invalid",
                  passwordHash: "fixture",
                },
              },
              home: { create: { houseLevel: 3 } },
              wallet: { create: {} },
            },
          });
          const { cooking, inventory } = DEFAULT_GAMEPLAY_CONFIG;
          const { names } = await kitchen.getKitchen(playerId);
          for (const recipe of Object.values(cooking.recipes)) {
            for (const code of recipe.ingredients.flatMap((ingredient) => ingredient.codes)) {
              expect(names[code], code).toBeTruthy();
              expect(names[code]).not.toBe(code);
            }
          }
          const dish = Object.values(cooking.recipes)[0]!;
          const ingredient = dish.ingredients[0]!;
          const key = { playerId, itemCode: dish.code };
          await addInventoryItem(
            tx,
            playerId,
            { code: ingredient.codes[0]!, name: "Lúa mì", type: "CROP" },
            ingredient.quantity * 4,
            inventory,
          );
          await tx.collectionEntry.create({
            data: { ...key, count: cooking.dishGold - 1 },
          });
          const now = new Date();
          const first = await kitchen.cook(playerId, dish.code, "first", now);
          const second = await kitchen.cook(playerId, dish.code, "second", now);
          expect(+first.finishAt - +now).toBe(43000);
          const balance = await tx.wallet.findUniqueOrThrow({
            where: { playerId },
          });
          const done = new Date(+first.finishAt + 1);
          expect(
            await kitchen.collect(playerId, first, "collect", done),
          ).toMatchObject({ xpGained: dish.xp });
          expect(
            (await tx.wallet.findUniqueOrThrow({ where: { playerId } })).gold,
          ).toBe(balance.gold);
          await expect(
            kitchen.collect(playerId, first, "repeat", done),
          ).rejects.toThrow();
          const view = await kitchen.getKitchen(playerId, done);
          expect(view.stoves[second.stove]?.cooking?.finishAt).toEqual(
            second.finishAt,
          );
          expect(view.recipes[0]).toMatchObject({
            cookSeconds: 41,
            mastery: { count: 600, tier: 3 },
          });
          expect(view.recipes[1]?.mastery.count).toBe(0);
          const next = await kitchen.cook(playerId, dish.code, "next", done);
          expect(+next.finishAt - +done).toBe(41000);
          await kitchen.cancel(playerId, next, "cancel", done);
          const title = { playerId, titleCode: CHEF_TITLE.code };
          expect(await tx.playerTitle.count({ where: title })).toBe(1);
          await tx.playerTitle.delete({ where: { playerId_titleCode: title } });
          const data = DiscoveryBookSchema.parse(
            await book.collection(playerId),
          );
          expect(data.pages?.dishes[0]?.mastery.count).toBe(600);
          await book.collection(playerId);
          expect(await tx.playerTitle.count({ where: title })).toBe(1);
          throw rollback;
        },
        { timeout: 60000 },
      );
    } catch (error) {
      if (error !== rollback) throw error;
    } finally {
      await db.$disconnect();
    }
  },
  75000,
);
