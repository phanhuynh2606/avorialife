import { randomUUID } from "node:crypto";
import { getDatabaseClient } from "@avoria/database";
import {
  POIS,
  POI_SERVICE,
  testConfigReader,
  DEFAULT_GAMEPLAY_CONFIG,
} from "@avoria/game-config";
import { PET_CHANGED_CHANNEL } from "@avoria/contracts";
import { describe, expect, it } from "vitest";
import { PetsService } from "../src/modules/pets/pets.service";
import type { RedisTokenService } from "../src/modules/auth/services/redis-token.service";
import type { GameConfigService } from "../src/modules/game-config/game-config.service";

describe.skipIf(!process.env.RUN_DB_TESTS)("PET-001 trên PostgreSQL", () => {
  const db = getDatabaseClient();

  it("khóa giới hạn nhận nuôi và chó canh, bảo vệ ledger và chủ sở hữu", async () => {
    const identity = randomUUID();
    const account = await db.account.create({
      data: {
        email: `${identity}@pets.test`,
        passwordHash: "test",
        player: {
          create: {
            username: identity,
            displayName: identity,
            level: 20,
            mood: 40,
            wallet: { create: { gold: 25_000n } },
          },
        },
      },
      include: { player: true },
    });
    const ownerId = account.player!.id;
    const clinic = POIS.find((poi) => poi.services?.includes(POI_SERVICE.VET))!;
    const values = new Map([
      [`presence:${ownerId}`, JSON.stringify({ zoneId: "city", ...clinic.at })],
    ]);
    const published: [string, string][] = [];
    const cache: Pick<RedisTokenService, "get" | "set" | "del" | "publish"> = {
      get: async (key) => values.get(key) ?? null,
      set: async (key, value, _ttl, nx) => {
        if (nx && values.has(key)) return false;
        values.set(key, value);
        return true;
      },
      del: async (key) => {
        values.delete(key);
      },
      publish: async (channel, value) => published.push([channel, value]),
    };
    const reader = testConfigReader(DEFAULT_GAMEPLAY_CONFIG);
    const service = new PetsService(
      db,
      reader as GameConfigService,
      cache as RedisTokenService,
    );
    const concurrent = await Promise.allSettled([
      service.adopt(ownerId, { species: "shiba", guard: true }, "guard-1"),
      service.adopt(ownerId, { species: "shiba", guard: true }, "guard-2"),
      service.adopt(ownerId, { species: "tabby_cat" }, "cat"),
    ]);
    expect(
      concurrent.filter(({ status }) => status === "fulfilled"),
    ).toHaveLength(2);
    const extras = await Promise.allSettled([
      service.adopt(ownerId, { species: "white_rabbit" }, "rabbit"),
      service.adopt(ownerId, { species: "corgi" }, "corgi"),
    ]);
    expect(extras.filter(({ status }) => status === "fulfilled")).toHaveLength(
      1,
    );
    const owned = (await service.list(ownerId)).pets;
    expect(owned).toHaveLength(3);
    expect(owned.filter(({ role }) => role === "guard")).toHaveLength(1);
    expect(
      await db.ledgerTransaction.count({
        where: { playerId: ownerId, reason: "PET_BUY" },
      }),
    ).toBe(3);

    const cat = owned.find(({ species }) => species === "tabby_cat")!;
    await expect(service.walk(ownerId, randomUUID())).rejects.toThrow(
      "Không tìm thấy thú cưng",
    );
    await service.walk(ownerId, cat.id);
    expect((await service.list(ownerId)).walkingPetId).toBe(cat.id);
    await service.walk(ownerId, null);
    expect((await service.list(ownerId)).walkingPetId).toBeNull();

    await service.feed(ownerId, cat.id, "meal");
    await service.feed(ownerId, cat.id, "meal");
    expect(
      await db.ledgerTransaction.count({
        where: { playerId: ownerId, reason: "PET_FOOD" },
      }),
    ).toBe(1);
    await service.pet(ownerId, cat.id, "pet");
    await expect(service.pet(ownerId, cat.id, "another-pet")).rejects.toThrow();
    expect(
      await db.pet.findUniqueOrThrow({ where: { id: cat.id } }),
    ).toMatchObject({ affection: 5 });
    expect(
      await db.player.findUniqueOrThrow({ where: { id: ownerId } }),
    ).toMatchObject({ mood: 42 });

    const { pets, energy } = DEFAULT_GAMEPLAY_CONFIG;
    const threshold = pets.bondLevels[pets.buffMinBond - 1]!;
    const recoverInterval = energy.NATURAL_RECOVER_MINUTES * 60_000;
    const previousRecovery = new Date(Date.now() - recoverInterval * 10.5);
    await db.player.update({ where: { id: ownerId }, data: { energy: 0, energyUpdatedAt: previousRecovery } });
    await db.pet.update({
      where: { id: cat.id },
      data: { affection: threshold - pets.affectionPerPet, fedSince: previousRecovery, lastPettedAt: null, pettedToday: 0 },
    });
    published.length = 0;
    const petted = await service.pet(ownerId, cat.id, "open-buff");
    expect(petted.affection).toBe(threshold);
    expect(await db.player.findUniqueOrThrow({ where: { id: ownerId } })).toMatchObject({
      energy: 10,
      energyUpdatedAt: petted.lastPettedAt,
    });
    expect(published).toEqual([[PET_CHANGED_CHANNEL, ownerId]]);
  });

  it("vuốt ve thú đang đói tăng thân thiết và ghi lượt, không tăng Tâm trạng", async () => {
    const identity = randomUUID();
    const account = await db.account.create({
      data: {
        email: `${identity}@pets.test`,
        passwordHash: "test",
        player: {
          create: {
            username: identity,
            displayName: identity,
            level: 20,
            mood: 40,
            pets: {
              create: {
                species: "tabby_cat",
                name: "Mướp",
                fedUntil: new Date(Date.now() - 60_000),
              },
            },
          },
        },
      },
      include: { player: { include: { pets: true } } },
    });
    try {
      const owner = account.player!;
      const pet = owner.pets[0]!;
      const reader = testConfigReader(DEFAULT_GAMEPLAY_CONFIG);
      const service = new PetsService(db, reader as GameConfigService);

      await service.pet(owner.id, pet.id, "hungry-pet");

      expect(
        await db.player.findUniqueOrThrow({ where: { id: owner.id } }),
      ).toMatchObject({ mood: 40 });
      expect(
        await db.pet.findUniqueOrThrow({ where: { id: pet.id } }),
      ).toMatchObject({
        affection: 5,
        pettedToday: 1,
        lastPettedAt: expect.any(Date),
      });
    } finally {
      await db.account.delete({ where: { id: account.id } });
    }
  });
  it("cho ăn bằng cá trong túi cộng thân, đủ bậc thì nhận quà 1 lần/ngày", async () => {
    const identity = randomUUID();
    const account = await db.account.create({
      data: {
        email: `${identity}@pets.test`,
        passwordHash: "test",
        player: {
          create: {
            username: identity,
            displayName: identity,
            level: 20,
            pets: { create: { species: "tabby_cat", name: "Mướp", affection: 99 } },
            inventoryItems: {
              create: {
                slotIndex: 0,
                quantity: 2,
                itemDefinition: {
                  connectOrCreate: {
                    where: { code: "fish_ro_dong" },
                    create: { code: "fish_ro_dong", name: "Cá Rô Đồng", type: "MATERIAL" },
                  },
                },
              },
            },
          },
        },
      },
      include: { player: { include: { pets: true } } },
    });
    try {
      const owner = account.player!;
      const pet = owner.pets[0]!;
      const reader = testConfigReader(DEFAULT_GAMEPLAY_CONFIG);
      const service = new PetsService(db, reader as GameConfigService);

      await expect(service.feed(owner.id, pet.id, "feed-wrong", false, "crop_carrot")).rejects.toThrow();
      await service.feed(owner.id, pet.id, "feed-fish", false, "fish_ro_dong");
      const fed = await db.pet.findUniqueOrThrow({ where: { id: pet.id } });
      expect(fed.affection).toBe(99 + DEFAULT_GAMEPLAY_CONFIG.pets.feedItemAffection);
      expect(fed.fedUntil!.getTime()).toBeGreaterThan(Date.now());
      // Bữa món nhà làm thứ hai trong ngày vẫn no nhưng không cộng thân nữa
      await service.feed(owner.id, pet.id, "feed-fish-2", false, "fish_ro_dong");
      expect((await db.pet.findUniqueOrThrow({ where: { id: pet.id } })).affection).toBe(fed.affection);

      const { gifts } = await service.gift(owner.id, pet.id);
      expect(gifts.length).toBeGreaterThan(0);
      await expect(service.gift(owner.id, pet.id)).rejects.toThrow("đã tặng quà");

      // Đổi tên cần vé; có vé thì trừ đúng 1
      const ticket = DEFAULT_GAMEPLAY_CONFIG.pets.renameTicket;
      await expect(service.rename(owner.id, pet.id, "Mướp Mập", "rn-1")).rejects.toThrow(ticket.name);
      await db.inventoryItem.create({
        data: {
          player: { connect: { id: owner.id } },
          slotIndex: 1,
          quantity: 1,
          itemDefinition: {
            connectOrCreate: {
              where: { code: ticket.code },
              create: { code: ticket.code, name: ticket.name, type: "MATERIAL" },
            },
          },
        },
      });
      await service.rename(owner.id, pet.id, "Mướp Mập", "rn-2");
      expect((await db.pet.findUniqueOrThrow({ where: { id: pet.id } })).name).toBe("Mướp Mập");
      expect((await service.list(owner.id)).renameTickets).toBe(0);
    } finally {
      await db.account.delete({ where: { id: account.id } });
    }
  });
});
