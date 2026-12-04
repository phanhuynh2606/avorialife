import { randomUUID } from "node:crypto";
import Redis from "ioredis";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  MARRIAGE_ZONE_CHANNEL,
  MarriageStateSchema,
  MarriageZoneSignalSchema,
} from "@avoria/contracts";
import { getDatabaseClient } from "@avoria/database";
import { marriagePair } from "@avoria/domain";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  MARRIAGE_RING,
  PARK_POI_CODE,
  POIS,
} from "@avoria/game-config";
import { addInventoryItem, countInventoryItem } from "../src/common/inventory";
import { RedisTokenService } from "../src/modules/auth/services/redis-token.service";
import { PrismaFarmingRepository } from "../src/modules/farming/repositories/prisma-farming.repository";
import { GameConfigService } from "../src/modules/game-config/game-config.service";
import { LivestockService } from "../src/modules/livestock/livestock.service";
import { MailService } from "../src/modules/mail/mail.service";
import { MarriageService } from "../src/modules/marriage/marriage.service";
import { QuestService } from "../src/modules/quest/quest.service";
import { SocialService } from "../src/modules/social/social.service";

describe.skipIf(!process.env.RUN_DB_TESTS || !process.env.REDIS_URL)(
  "Marriage on PostgreSQL and Redis",
  () => {
    const db = getDatabaseClient();
    const config = new GameConfigService(db);
    const redis = new RedisTokenService();
    const livestock = new LivestockService(db, config);
    const marriage = new MarriageService(db, config, livestock, redis);
    const social = new SocialService(
      db,
      config,
      new QuestService(db, config),
      new PrismaFarmingRepository(db, config),
    );
    const tag = randomUUID().slice(0, 8);
    const itemCode = `marriage_crop_${tag}`;
    const participants: {
      id: string;
      username: string;
      accountId: string;
      homeId: string;
    }[] = [];
    let a: (typeof participants)[number];
    let b: (typeof participants)[number];
    let c: (typeof participants)[number];
    const published: unknown[] = [];
    let subscriber: Redis;

    async function createPlayer(name: string) {
      const username = `m_${tag}_${name}`;
      const account = await db.account.create({
        data: { email: `${username}@t.dev`, passwordHash: "x" },
      });
      const player = await db.player.create({
        data: {
          accountId: account.id,
          username,
          displayName: username,
          level: 30,
          energy: 0,
          energyUpdatedAt: new Date(),
          wallet: { create: { gold: 200_000n } },
        },
      });
      const home = await db.home.create({ data: { playerId: player.id } });
      const fixture = {
        id: player.id,
        username,
        accountId: account.id,
        homeId: home.id,
      };
      participants.push(fixture);
      return fixture;
    }

    beforeAll(async () => {
      await config.seedDefaults();
      [a, b, c] = await Promise.all([
        createPlayer("a"),
        createPlayer("b"),
        createPlayer("c"),
      ]);
      await db.friendship.createMany({
        data: [b.id, c.id].map((id) => ({
          ...marriagePair(a.id, id),
          requestedBy: a.id,
          state: "ACCEPTED",
          intimacy: 100,
        })),
      });
      subscriber = new Redis(process.env.REDIS_URL!);
      await subscriber.subscribe(MARRIAGE_ZONE_CHANNEL);
      subscriber.on("message", (_channel, body) => {
        const event = MarriageZoneSignalSchema.safeParse(JSON.parse(body));
        if (event.success) published.push(event.data);
      });
    }, 30_000);

    afterAll(async () => {
      marriage.onModuleDestroy();
      subscriber?.disconnect();
      await redis.onModuleDestroy();
      const ids = participants.map((p) => p.id);
      await db.$transaction(async (tx) => {
        await tx.marriageCommand.deleteMany({
          where: { playerId: { in: ids } },
        });
        await tx.marriageProposal.deleteMany({
          where: { playerAId: { in: ids } },
        });
        const spouses = { playerAId: { in: ids } };
        await tx.marriageChestItem.deleteMany({ where: { marriage: spouses } });
        await tx.marriageDaily.deleteMany({ where: { marriage: spouses } });
        await tx.marriage.deleteMany({ where: spouses });
        await tx.$executeRaw`ALTER TABLE ledger_entries DISABLE TRIGGER ledger_entries_append_only`;
        await tx.$executeRaw`ALTER TABLE ledger_transactions DISABLE TRIGGER ledger_transactions_append_only`;
        await tx.ledgerEntry.deleteMany({
          where: { transaction: { playerId: { in: ids } } },
        });
        await tx.ledgerTransaction.deleteMany({
          where: { playerId: { in: ids } },
        });
        await tx.$executeRaw`ALTER TABLE ledger_entries ENABLE TRIGGER ledger_entries_append_only`;
        await tx.$executeRaw`ALTER TABLE ledger_transactions ENABLE TRIGGER ledger_transactions_append_only`;
        await tx.account.deleteMany({
          where: { id: { in: participants.map((p) => p.accountId) } },
        });
        await tx.itemDefinition.deleteMany({ where: { code: itemCode } });
      });
      await db.$disconnect();
    }, 30_000);

    async function proposal(sender: string, partner: string, key: string) {
      const input = { partnerId: partner, ringCode: MARRIAGE_RING.SILVER };
      // A Redis eviction or process restart must not duplicate a durable command.
      await marriage.propose(sender, input, key);
      await redis.del(`idempotency:marriage-propose:${sender}:${key}`);
      await marriage.propose(sender, input, key);
      return db.marriageProposal.findFirstOrThrow({
        where: {
          ...marriagePair(sender, partner),
          closedAt: null,
        },
      });
    }

    it("requires intimacy and counts a farm visit at most once per day", async () => {
      const pair = marriagePair(a.id, c.id);
      const where = { playerAId_playerBId: pair };
      await db.friendship.update({ where, data: { intimacy: 98 } });
      const input = { partnerId: c.id, ringCode: MARRIAGE_RING.SILVER };
      await expect(
        marriage.propose(a.id, input, "too-early"),
      ).rejects.toMatchObject({ status: 400 });
      await Promise.all([
        social.visit(a.id, c.username),
        social.visit(a.id, c.username),
      ]);
      expect(await db.friendship.findUniqueOrThrow({ where })).toMatchObject({
        intimacy: 100,
        intimacyToday: 2,
      });
      await db.playerBlock.create({
        data: { blockerId: c.id, blockedId: a.id },
      });
      try {
        await expect(
          marriage.propose(a.id, input, "blocked"),
        ).rejects.toMatchObject({ status: 403 });
      } finally {
        await db.playerBlock.delete({
          where: { blockerId_blockedId: { blockerId: c.id, blockedId: a.id } },
        });
      }
    });

    it("refunds the exact ring fee by non-expiring mail after rejection, cancellation and expiration", async () => {
      const rejected = await proposal(a.id, c.id, "reject-propose");
      await expect(
        marriage.reply(b.id, rejected.id, "reject", "outsider"),
      ).rejects.toMatchObject({ status: 404 });
      await expect(
        marriage.reply(a.id, rejected.id, "reject", "wrong-role"),
      ).rejects.toMatchObject({ status: 403 });
      await marriage.reply(c.id, rejected.id, "reject", "reject");
      const canceled = await proposal(a.id, c.id, "cancel-propose");
      await marriage.reply(a.id, canceled.id, "cancel", "cancel");
      const expired = await proposal(a.id, c.id, "expire-propose");
      await db.marriageProposal.update({
        where: { id: expired.id },
        data: { expiresAt: new Date(Date.now() - 1_000) },
      });
      const acceptKey = "accept-expired";
      await expect(marriage.reply(c.id, expired.id, "accept", acceptKey))
        .resolves.toEqual({ ok: true, proposalExpired: true });
      await redis.del(`idempotency:marriage-accept:${c.id}:${acceptKey}`);
      await expect(marriage.reply(c.id, expired.id, "accept", acceptKey))
        .resolves.toEqual({ ok: true, proposalExpired: true });
      const expiredForSweep = await proposal(a.id, c.id, "expire-sweep");
      await db.marriageProposal.update({
        where: { id: expiredForSweep.id },
        data: { expiresAt: new Date(Date.now() - 1_000) },
      });
      marriage.onModuleInit();
      try {
        await vi.waitFor(async () => {
          const mails = await db.mail.findMany({
            where: {
              playerId: a.id,
              dedupeKey: { startsWith: "marriage:proposal:" },
            },
          });
          expect(mails).toHaveLength(4);
          for (const mail of mails) {
            expect(mail.attachments).toEqual({ xu: 15_000 });
            expect(mail.expiresAt.getUTCFullYear()).toBe(9999);
          }
        });
      } finally {
        marriage.onModuleDestroy();
      }
      expect(
        (await db.wallet.findUniqueOrThrow({ where: { playerId: a.id } })).gold,
      ).toBe(140_000n);
      await new MailService(db, config).claimAll(a.id);
      expect(
        (await db.wallet.findUniqueOrThrow({ where: { playerId: a.id } })).gold,
      ).toBe(200_000n);
    }, 20_000);

    it("commits at most one wedding, grants daily rewards once and returns each deposit to its owner", async () => {
      const ab = await proposal(a.id, b.id, "wed-ab");
      const ac = await proposal(a.id, c.id, "wed-ac");
      await marriage.reply(b.id, ab.id, "accept", "accept-ab");
      await marriage.reply(c.id, ac.id, "accept", "accept-ac");
      await expect(marriage.wed(a.id, ab.id, "far")).rejects.toMatchObject({
        status: 400,
      });
      const park = POIS.find((p) => p.code === PARK_POI_CODE)!;
      for (const p of participants)
        await redis.set(
          `presence:${p.id}`,
          JSON.stringify({ zoneId: "city", ...park.at }),
          60,
        );
      const attempts = await Promise.allSettled([
        marriage.wed(b.id, ab.id, "b-wed"),
        marriage.wed(c.id, ac.id, "c-wed"),
      ]);
      expect(
        attempts.filter((attempt) => attempt.status === "fulfilled"),
      ).toHaveLength(1);
      const active = await db.marriage.findFirstOrThrow({
        where: { id: { in: [ab.id, ac.id] }, divorcedAt: null },
      });
      const partner = active.id === ab.id ? b : c;
      const jilted = active.id === ab.id ? c : b;
      expect(
        (await db.player.findUniqueOrThrow({ where: { id: a.id } })).spouseId,
      ).toBe(partner.id);
      expect(
        (await db.player.findUniqueOrThrow({ where: { id: partner.id } }))
          .spouseId,
      ).toBe(a.id);
      expect(
        (await db.player.findUniqueOrThrow({ where: { id: jilted.id } }))
          .spouseId,
      ).toBeNull();
      expect(
        await db.playerTitle.count({
          where: {
            playerId: { in: [a.id, partner.id] },
            titleCode: MARRIAGE_RING.SILVER,
          },
        }),
      ).toBe(2);
      await vi.waitFor(() =>
        expect(published).toContainEqual(
          expect.objectContaining({
            celebration: expect.objectContaining({ marriageId: active.id }),
          }),
        ),
      );

      await db.farmPlot.createMany({
        data: Array.from({ length: 5 }, (_, plotIndex) => ({
          homeId: partner.homeId,
          plotIndex,
          status: "GROWING",
          hasBug: true,
          cropKey: "seed_wheat",
          harvestDueAt: new Date(Date.now() + 90_000),
          configVersion: 1,
        })),
      });
      await db.barn.create({ data: { homeId: a.homeId, type: "CHICKEN" } });
      const inv = DEFAULT_GAMEPLAY_CONFIG.inventory;
      const feed = DEFAULT_GAMEPLAY_CONFIG.livestock.CHICKEN!.feed!;
      await db.$transaction(async (tx) => {
        await addInventoryItem(
          tx,
          partner.id,
          {
            code: feed.code,
            name: feed.name,
            type: "ANIMAL_FEED",
            isTradeable: false,
          },
          3,
          inv,
        );
        await addInventoryItem(
          tx,
          a.id,
          { code: itemCode, name: "Nông sản test", type: "CROP" },
          10,
          inv,
        );
        await addInventoryItem(
          tx,
          partner.id,
          { code: itemCode, name: "Nông sản test", type: "CROP" },
          10,
          inv,
        );
      });
      const careXp = DEFAULT_GAMEPLAY_CONFIG.energy.CARE_PLOT_XP;
      for (let i = 0; i < 5; i++)
        expect(
          await social.help(a.id, partner.username, i, "CURE_BUG"),
        ).toMatchObject({
          xpGained: careXp + (i === 4 ? 1 : 0),
          remainingEnergy: 0,
        });
      expect((await marriage.state(a.id)).marriage?.daily).toEqual({
        mine: 5,
        theirs: 0,
        rewarded: false,
      });
      const fill = { type: "CHICKEN", useCrops: false } as const;
      await expect(
        marriage.deposit(
          partner.id,
          { itemCode: feed.code, quantity: 1 },
          "nontradeable",
        ),
      ).rejects.toMatchObject({ status: 400 });
      await marriage.feed(partner.id, fill, "coop-feed");
      await redis.del(`idempotency:marriage-feed:${partner.id}:coop-feed`);
      await marriage.feed(partner.id, fill, "coop-feed");
      const state = MarriageStateSchema.parse(await marriage.state(a.id));
      expect(state.marriage).toMatchObject({
        intimacy: 120,
        daily: { mine: 5, theirs: 1, rewarded: true },
      });
      expect(await countInventoryItem(db, partner.id, feed.code)).toBe(0);
      expect(
        (await db.barn.findFirstOrThrow({ where: { homeId: a.homeId } }))
          .feedPortions,
      ).toBe(3);
      expect(
        await db.ledgerTransaction.count({
          where: { referenceId: active.id, reason: "MARRIAGE_REWARD" },
        }),
      ).toBe(2);
      for (const p of [a, partner]) {
        expect(
          (await db.wallet.findUniqueOrThrow({ where: { playerId: p.id } }))
            .tickets,
        ).toBe(5);
        expect(
          await db.player.findUniqueOrThrow({ where: { id: p.id } }),
        ).toMatchObject({
          energy: 0,
          currentXp: BigInt(110 + (p.id === a.id ? careXp * 5 + 1 : careXp)),
        });
      }

      await Promise.all([
        marriage.deposit(a.id, { itemCode, quantity: 4 }, "deposit-a"),
        marriage.deposit(partner.id, { itemCode, quantity: 5 }, "deposit-b"),
      ]);
      const slot = await db.marriageChestItem.findFirstOrThrow({
        where: { marriageId: active.id, depositedBy: a.id },
      });
      await marriage.withdraw(
        partner.id,
        { slotId: slot.id, quantity: 1 },
        "withdraw",
      );
      await marriage.divorce(partner.id, "divorce");
      await redis.del(`idempotency:marriage-divorce:${partner.id}:divorce`);
      await marriage.divorce(partner.id, "divorce");
      expect(
        await db.marriageChestItem.count({ where: { marriageId: active.id } }),
      ).toBe(0);
      expect((await marriage.state(a.id)).marriage).toBeNull();
      for (const [p, quantity] of [
        [a, 3],
        [partner, 5],
      ] as const) {
        const mails = await db.mail.findMany({
          where: {
            playerId: p.id,
            dedupeKey: { startsWith: `marriage:divorce:${active.id}:` },
          },
        });
        expect(mails).toHaveLength(1);
        expect(mails[0]?.attachments).toMatchObject({
          items: [{ code: itemCode, quantity }],
        });
      }
    }, 30_000);
  },
);
