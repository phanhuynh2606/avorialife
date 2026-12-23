import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { PlaqueRequestSchema } from "@avoria/contracts";
import { getDatabaseClient } from "@avoria/database";
import {
  DECOR_CONFIG,
  DECOR_OFFERS,
  DEFAULT_BANNED_WORDS,
  DEFAULT_GAMEPLAY_CONFIG,
  testConfigReader,
  type GameplayConfig,
} from "@avoria/game-config";
import type { GameConfigService } from "../src/modules/game-config/game-config.service";
import { DecorService } from "../src/modules/home/decor.service";
import { ShopService } from "../src/modules/shop/shop.service";

it.skipIf(!process.env.RUN_DB_TESTS)("mua, đặt, xoay và cất đồ giữ đúng số Xu, số món và điểm", async () => {
  const db = getDatabaseClient();
  const config = testConfigReader(DEFAULT_GAMEPLAY_CONFIG) as unknown as GameConfigService;
  const shop = new ShopService(db, config);
  const decor = new DecorService(db, config);
  const offer = Object.values(DECOR_OFFERS)[0]!;
  const tag = randomUUID().slice(0, 10);
  const { id } = await db.player.create({
    data: {
      account: { create: { email: tag + "@garden.test", passwordHash: "test" } },
      username: "cay" + tag, displayName: "Cây " + tag, level: offer.unlockLevel,
      energyUpdatedAt: new Date(), wallet: { create: { gold: BigInt(offer.price) } },
    },
  });
  const request = { offerId: offer.id, quantity: 1 };
  const place = { itemCode: offer.itemCode, x: 2, z: -9, rot: 0 };
  await expect(decor.place(id, place)).rejects.toThrow("Trong túi không có");
  expect(await shop.buyItem(id, request, "first")).toMatchObject({ remainingGold: 0 });
  await expect(shop.buyItem(id, request, "first")).rejects.toThrow();
  await expect(decor.place(id, { ...place, x: -10, z: -9 })).rejects.toThrow("Chỗ này");
  const [placed] = await decor.place(id, place);
  expect(await decor.place(id, { ...place, id: placed!.id, rot: 1 })).toMatchObject([{ rot: 1 }]);
  expect((await decor.collection(id)).points).toBe(DECOR_CONFIG.pointsPerItem);
  expect(await decor.remove(id, placed!.id)).toEqual([]);
  expect((await decor.collection(id)).points).toBe(DECOR_CONFIG.pointsPerItem);
  expect(await db.inventoryItem.aggregate({ where: { playerId: id }, _sum: { quantity: true } }))
    .toMatchObject({ _sum: { quantity: 1 } });
});

it("chỉ nhận chữ khắc hợp lệ và nội dung cũ", () => {
  const request = { inscription: "Vườn An Nhiên", previous: null };
  expect(PlaqueRequestSchema.parse(request)).toEqual(request);
  expect(PlaqueRequestSchema.safeParse({ ...request, costXu: 0 }).success).toBe(
    false,
  );
  expect(
    PlaqueRequestSchema.safeParse({ ...request, inscription: "<b>" }).success,
  ).toBe(false);
});

it.skipIf(!process.env.RUN_DB_TESTS)(
  "chấm điểm và trừ Xu đúng một lần",
  async () => {
    const db = getDatabaseClient();
    const service = new DecorService(
      db,
      testConfigReader(
        DEFAULT_GAMEPLAY_CONFIG as GameplayConfig,
      ) as unknown as GameConfigService,
    );
    const tag = randomUUID().slice(0, 10);
    const codes = Object.keys(DECOR_CONFIG.items);
    const { id } = await db.player.create({
      data: {
        account: {
          create: { email: tag + "@garden.test", passwordHash: "test" },
        },
        displayName: "Hoa " + tag,
        username: "hoa" + tag,
        energyUpdatedAt: new Date(),
        wallet: { create: { gold: 600n } },
        decorPlacements: {
          create: codes.slice(0, 28).map((itemCode, x) => ({ itemCode, x, z: 2 })),
        },
      },
    });
    const partial = await service.collection(id);
    expect(partial.points).toBe(420);
    expect(partial.sets.flatMap((s) => s.missing).sort()).toEqual(
      codes.slice(28).map((code) => DECOR_CONFIG.items[code]!.name).sort(),
    );
    // Món thứ 28 vừa đặt vừa nằm trong kho vẫn chỉ tính một lần.
    for (const [slotIndex, code] of codes.slice(27).entries()) {
      await db.inventoryItem.create({
        data: {
          player: { connect: { id } },
          slotIndex,
          quantity: 2,
          itemDefinition: {
            connectOrCreate: {
              where: { code },
              create: {
                code,
                name: DECOR_CONFIG.items[code]!.name,
                type: "MATERIAL",
                isTradeable: false,
              },
            },
          },
        },
      });
    }
    expect(await service.collection(id)).toMatchObject({
      points: 540,
      maxPoints: 540,
      costXu: 500,
    });
    const buy = { inscription: "An Nhiên", previous: null };
    await expect(
      service.engrave(
        id,
        { ...buy, inscription: DEFAULT_BANNED_WORDS[0]! },
        "bad",
      ),
    ).rejects.toThrow("không phù hợp");
    const results = await Promise.allSettled([
      service.engrave(id, buy, "buy"),
      service.engrave(id, buy, "buy"),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await service.collection(id)).toMatchObject({
      inscription: buy.inscription,
      costXu: 100,
    });
    const rename = { previous: buy.inscription, inscription: "Vườn Mây" };
    await expect(service.engrave(id, rename, "buy")).rejects.toThrow();
    await service.engrave(id, rename, "rename");
    await expect(
      service.engrave(
        id,
        { previous: rename.inscription, inscription: "Hết Xu" },
        "poor",
      ),
    ).rejects.toThrow();
    expect((await service.collection(id)).inscription).toBe(rename.inscription);
    expect(
      (await db.wallet.findUniqueOrThrow({ where: { playerId: id } })).gold,
    ).toBe(0n);
    expect(await db.ledgerTransaction.count({ where: { playerId: id } })).toBe(
      2,
    );
  },
  30000,
);
