import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  GUILD_ACTION,
  GUILD_PERIOD,
  type GuildAction,
} from "@avoria/contracts";
import { Prisma, PrismaClient } from "@avoria/database";
import { guildPeriods, guildPreviousPeriods } from "@avoria/domain";
import {
  GUILD_BADGE,
  GUILD_CONFIG,
  GUILD_CROP,
  POI_SERVICE,
  POIS,
} from "@avoria/game-config";
import { GameConfigService } from "../src/modules/game-config/game-config.service";
import { GuildService } from "../src/modules/guild/guild.service";
import { MailService } from "../src/modules/mail/mail.service";
import { RedisTokenService } from "../src/modules/auth/services/redis-token.service";
import { PrismaFarmingRepository } from "../src/modules/farming/repositories/prisma-farming.repository";
import { MarketService } from "../src/modules/market/market.service";
import { QuestService } from "../src/modules/quest/quest.service";

describe.skipIf(!process.env.RUN_DB_TESTS)(
  "Guild PostgreSQL transactions",
  () => {
    const db = new PrismaClient();
    const config = new GameConfigService(db);
    const guilds = new GuildService(db, config);
    const mailbox = new MailService(db, config);
    const suffix = randomUUID().slice(0, 8);
    const name = `Ruộng ${suffix}`;
    const tag = suffix.slice(0, 5).toUpperCase();
    const players: string[] = [];
    const accounts: string[] = [];
    const guildIds: string[] = [];
    let leader: string;
    let applicant: string;
    let outsider: string;
    let guildId: string;
    const act = (id: string, action: GuildAction, key = randomUUID()) =>
      guilds.action(id, action, key);

    async function addPlayer(level = GUILD_CONFIG.unlockLevel) {
      const identity = `guild_${suffix}_${players.length}`;
      const account = await db.account.create({
        data: { email: `${identity}@guild.test`, passwordHash: "test" },
      });
      accounts.push(account.id);
      const player = await db.player.create({
        data: {
          accountId: account.id,
          username: identity,
          displayName: identity,
          level,
          notificationPreferences: {
            create: { cropsReady: false, eventStart: false },
          },
          wallet: { create: { gold: 100_000n } },
        },
      });
      players.push(player.id);
      return player.id;
    }

    beforeAll(async () => {
      await config.seedDefaults();
      leader = await addPlayer();
      applicant = await addPlayer();
      outsider = await addPlayer(GUILD_CONFIG.unlockLevel - 1);
    });

    afterAll(async () => {
      try {
        if (!players.length) return;
        await db.$transaction(async (tx) => {
          await tx.guild.deleteMany({ where: { id: { in: guildIds } } });
          await tx.marketTrade.deleteMany({
            where: { buyerId: { in: players } },
          });
          await tx.$executeRaw`ALTER TABLE ledger_entries DISABLE TRIGGER ledger_entries_append_only`;
          await tx.$executeRaw`ALTER TABLE ledger_transactions DISABLE TRIGGER ledger_transactions_append_only`;
          await tx.$executeRaw`DELETE FROM ledger_entries WHERE transaction_id IN (SELECT id FROM ledger_transactions WHERE player_id IN (${Prisma.join(players)}))`;
          await tx.ledgerTransaction.deleteMany({
            where: { playerId: { in: players } },
          });
          await tx.$executeRaw`ALTER TABLE ledger_transactions ENABLE TRIGGER ledger_transactions_append_only`;
          await tx.$executeRaw`ALTER TABLE ledger_entries ENABLE TRIGGER ledger_entries_append_only`;
          await tx.account.deleteMany({ where: { id: { in: accounts } } });
        });
      } finally {
        await db.$disconnect();
      }
    });

    it("charges creation once, rejects duplicate names and enforces moderation and eligibility", async () => {
      await expect(
        act(outsider, { kind: GUILD_ACTION.CREATE, name, tag }),
      ).rejects.toThrow(/cấp/);
      const banned = `mute${suffix}`;
      await db.chatBannedWord.create({ data: { word: banned } });
      try {
        await expect(
          act(leader, {
            kind: GUILD_ACTION.CREATE,
            name: `HTX ${banned}`,
            tag,
          }),
        ).rejects.toThrow(/bị cấm/);
      } finally {
        await db.chatBannedWord.delete({ where: { word: banned } });
      }
      ({ guildId } = await act(leader, {
        kind: GUILD_ACTION.CREATE,
        name,
        tag,
      }));
      guildIds.push(guildId);
      const otherTag = tag.slice(0, 4) + (tag.endsWith("0") ? "1" : "0");
      await expect(
        act(applicant, {
          kind: GUILD_ACTION.CREATE,
          name: name.toUpperCase(),
          tag: otherTag,
        }),
      ).rejects.toThrow(/đã được sử dụng/);
      expect(
        (await db.wallet.findUniqueOrThrow({ where: { playerId: leader } }))
          .gold,
      ).toBe(50_000n);
      expect(
        await db.ledgerTransaction.count({
          where: { playerId: leader, reason: "GUILD_CREATE" },
        }),
      ).toBe(1);
    });

    it("approves membership, serializes concurrent donations and retains daily totals", async () => {
      await act(applicant, { kind: GUILD_ACTION.APPLY, guildId });
      await act(leader, {
        kind: GUILD_ACTION.REVIEW,
        playerId: applicant,
        approve: true,
      });
      const donations = await Promise.allSettled(
        Array.from({ length: 2 }, () =>
          act(leader, {
            kind: GUILD_ACTION.DONATE,
            xu: GUILD_CONFIG.donationLimitXu,
          }),
        ),
      );
      expect(
        donations.filter((item) => item.status === "fulfilled"),
      ).toHaveLength(1);
      expect((await guilds.status(leader)).guild).toMatchObject({
        donatedTodayXu: 20_000,
        fundXu: "20000",
        members: expect.arrayContaining([
          expect.objectContaining({ playerId: leader, points: "200" }),
        ]),
      });
    });

    it("awards care points and pays a harvest once across distinct retry keys", async () => {
      const crop = GUILD_CROP.DIAMOND_RICE;
      await expect(
        act(applicant, { kind: GUILD_ACTION.PLANT, slot: 0, cropCode: crop }),
      ).rejects.toThrow(/quyền/);
      await act(leader, { kind: GUILD_ACTION.PLANT, slot: 0, cropCode: crop });
      const plot = await db.guildFarmPlot.findUniqueOrThrow({
        where: { guildId_slot: { guildId, slot: 0 } },
      });
      const { id: plotId, harvestSeq } = plot;
      const care: GuildAction = { kind: GUILD_ACTION.CARE, plotId, harvestSeq };
      for (let count = 0; count < GUILD_CONFIG.careLimit; count++)
        await act(applicant, care);
      await expect(act(applicant, care)).rejects.toThrow(/hết lượt/);
      await db.guildFarmPlot.update({
        where: { id: plotId },
        data: { readyAt: new Date(0) },
      });
      const harvest: GuildAction = {
        kind: GUILD_ACTION.HARVEST,
        plotId,
        harvestSeq,
      };
      const results = await Promise.allSettled([
        act(leader, harvest),
        act(applicant, harvest),
      ]);
      expect(
        results.filter((item) => item.status === "fulfilled"),
      ).toHaveLength(1);
      const mail = await db.mail.findUniqueOrThrow({
        where: {
          dedupeKey: `guild-harvest:${plotId}:${harvestSeq}:${applicant}`,
        },
      });
      expect(mail.attachments).toEqual({ xu: 2_250 });
      expect(
        await db.mail.count({ where: { playerId: applicant, kind: "GUILD" } }),
      ).toBe(1);
      expect((await guilds.status(leader)).guild?.fundXu).toBe("20250");
      const periods = guildPeriods(new Date());
      expect(
        await db.guildScore.findMany({
          where: {
            guildId,
            OR: [
              { period: GUILD_PERIOD.WEEKLY, periodKey: periods.weekly },
              { period: GUILD_PERIOD.MONTHLY, periodKey: periods.monthly },
            ],
          },
          select: { points: true },
        }),
      ).toEqual([{ points: 300n }, { points: 300n }]);
      await mailbox.claim(applicant, mail.id);
      expect(
        await db.ledgerTransaction.count({
          where: { playerId: applicant, reason: "GUILD_REWARD" },
        }),
      ).toBe(1);

      await act(leader, { kind: GUILD_ACTION.PLANT, slot: 0, cropCode: crop });
      await db.guildFarmPlot.update({
        where: { id: plotId },
        data: { readyAt: new Date(0) },
      });
      await expect(act(leader, harvest)).rejects.toThrow(/đã kết thúc|đã đổi/);
      await act(leader, { ...harvest, harvestSeq: harvestSeq + 1 });
      expect((await guilds.status(leader)).guild?.fundXu).toBe("22750");
    });

    it("blocks open-period claims, awards each closed period once and retains player honors", async () => {
      const current = guildPeriods(new Date());
      const ended = guildPreviousPeriods(new Date());
      await expect(
        act(leader, {
          kind: GUILD_ACTION.CLAIM,
          period: GUILD_PERIOD.WEEKLY,
          periodKey: current.weekly,
        }),
      ).rejects.toThrow(/chưa kết thúc/);
      await db.guildScore.createMany({
        data: [
          {
            guildId,
            period: GUILD_PERIOD.WEEKLY,
            periodKey: ended.weekly,
            points: 5_000_000n,
          },
          {
            guildId,
            period: GUILD_PERIOD.MONTHLY,
            periodKey: ended.monthly,
            points: 5_000_000n,
          },
        ],
      });
      const weekly: GuildAction = {
        kind: GUILD_ACTION.CLAIM,
        period: GUILD_PERIOD.WEEKLY,
        periodKey: ended.weekly,
      };
      await expect(act(applicant, weekly)).rejects.toThrow(/quyền/);
      await Promise.all([act(leader, weekly), act(leader, weekly)]);
      await act(leader, {
        kind: GUILD_ACTION.CLAIM,
        period: GUILD_PERIOD.MONTHLY,
        periodKey: ended.monthly,
      });
      expect((await guilds.status(leader)).guild).toMatchObject({
        badge: GUILD_BADGE.GOLD,
        titleName: "HTX Phú Nông Đệ Nhất",
        fundXu: "152750",
      });
      expect(
        (
          await guilds.leaderboard({
            period: GUILD_PERIOD.WEEKLY,
            periodKey: ended.weekly,
          })
        ).standings[0],
      ).toMatchObject({ claimed: true });
      await act(applicant, { kind: GUILD_ACTION.LEAVE });
      expect((await guilds.status(applicant)).honors).toHaveLength(2);
      await expect(
        act(applicant, { kind: GUILD_ACTION.APPLY, guildId }),
      ).rejects.toThrow(/thời gian chờ/);
    });

    it("applies the seller discount and guild XP through the real transaction paths", async () => {
      // Đặt level 5 trực tiếp để chỉ đo phúc lợi của cấp này.
      await db.guild.update({ where: { id: guildId }, data: { level: 5 } });
      await db.player.update({ where: { id: leader }, data: { mood: 50 } });
      const buyer = await addPlayer();
      const home = await db.home.create({ data: { playerId: leader } });
      await db.farmPlot.create({
        data: {
          homeId: home.id,
          plotIndex: 0,
          status: "GROWING",
          harvestDueAt: new Date(0),
        },
      });
      const farm = new PrismaFarmingRepository(db, config);
      const harvest = await farm.harvestCrop({
        playerId: leader,
        plotIndex: 0,
        cropKey: "seed_wheat",
        family: "Ngũ cốc",
        masteryGold: 0,
        productCode: "crop_wheat",
        productName: "Lúa Mì",
        sellXuPerUnit: 5,
        quantity: 10,
        stolenCount: 0,
        expectedDueAt: new Date(0),
        expectedPlantedAt: null,
        expectedHasBug: false,
        expectedHasWeed: false,
        energyCost: 0,
        xpGained: 100,
        now: new Date(),
      });
      expect(harvest.guildXpBonus).toBe(8);
      expect(harvest.currentXp).toBe(108n);

      const redis = new RedisTokenService();
      const marketPoi = POIS.find((p) =>
        p.services?.includes(POI_SERVICE.MARKET),
      );
      if (!marketPoi) throw new Error("Không tìm thấy vị trí Chợ Trời");
      vi.spyOn(redis, "get").mockImplementation(async (key) =>
        key.startsWith("presence:")
          ? JSON.stringify({ zoneId: marketPoi.zoneId, ...marketPoi.at })
          : null,
      );
      vi.spyOn(redis, "set").mockResolvedValue(true);
      vi.spyOn(redis, "del").mockResolvedValue(undefined);
      try {
        const market = new MarketService(
          db,
          config,
          new QuestService(db, config),
          redis,
        );
        const listing = await market.list(
          leader,
          { itemCode: "crop_wheat", quantity: 10, unitPrice: 10 },
          randomUUID(),
        );
        await market.buy(buyer, listing.id, 10, randomUUID());
        const trade = await db.marketTrade.findFirstOrThrow({
          where: { listingId: listing.id },
        });
        expect(trade.fee).toBe(3n);
        expect(
          (
            await db.ledgerEntry.findFirstOrThrow({
              where: {
                transaction: {
                  playerId: leader,
                  referenceId: listing.id,
                  reason: "MARKET_FEE",
                },
              },
            })
          ).amount,
        ).toBe(3n);
      } finally {
        redis.onModuleDestroy();
      }
    });
  },
);
