import { randomUUID } from "node:crypto";
import { getDatabaseClient } from "@avoria/database";
import {
  DAY_MS,
  DEFAULT_GAMEPLAY_CONFIG,
  getGameDayStart,
  testConfigReader,
  type GameplayConfig,
} from "@avoria/game-config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { GameConfigService } from "../src/modules/game-config/game-config.service";
import { PrismaFarmingRepository } from "../src/modules/farming/repositories/prisma-farming.repository";
import type { QuestService } from "../src/modules/quest/quest.service";
import { SocialService } from "../src/modules/social/social.service";
import { StealService } from "../src/modules/social/steal.service";

// Chạy: RUN_DB_TESTS=1 pnpm --filter @avoria/api exec vitest run test/steal-depth.db.spec.ts (DB đã migrate đủ)
describe.skipIf(!process.env.RUN_DB_TESTS)(
  "UPG-06 Trộm có chiều sâu trên PostgreSQL",
  () => {
    const db = getDatabaseClient();
    const cfg = DEFAULT_GAMEPLAY_CONFIG;
    const tag = randomUUID();
    const short = tag.slice(0, 8);
    const accounts: string[] = [];
    const players: string[] = [];
    type Who = { id: string; username: string; displayName: string };
    let owner: Who;
    let thief: Who;
    let other: Who;

    // Chó bắt chắc chắn (chance 1) hoặc không bao giờ (chance 0); trời không mưa để ô khô chắc chắn cần tưới
    const reader = (catchChance: number) =>
      testConfigReader({
        ...cfg,
        steal: {
          ...cfg.steal,
          dog: {
            ...cfg.steal.dog,
            tiers: cfg.steal.dog.tiers.map((tier) => ({
              ...tier,
              catchChance,
            })),
          },
        },
        weather: {
          ...cfg.weather,
          weights: { ...cfg.weather.weights, RAINY: 0 },
        },
      } as GameplayConfig) as GameConfigService;

    beforeAll(async () => {
      const make = async (
        name: string,
        label: string,
        gold: bigint,
      ): Promise<Who> => {
        const account = await db.account.create({
          data: {
            email: `${tag}.${name}@steal.test`,
            passwordHash: "test",
            player: {
              create: {
                username: `${short}${name}`,
                displayName: `${label} ${short}`,
                level: 11,
                energy: 100,
                energyUpdatedAt: new Date(),
                wallet: { create: { gold } },
              },
            },
          },
          include: { player: true },
        });
        accounts.push(account.id);
        players.push(account.player!.id);
        const { id, username, displayName } = account.player!;
        return { id, username, displayName };
      };
      owner = await make("chu", "Chủ vườn", 0n);
      thief = await make("trom", "Kẻ trộm", 1000n);
      other = await make("khac", "Người khác", 1000n);
      const homeId = (await db.home.create({ data: { playerId: owner.id } }))
        .id;
      const now = Date.now();
      for (const plotIndex of [0, 1, 2, 3])
        await db.farmPlot.create({
          data: {
            homeId,
            plotIndex,
            cropKey: "seed_potato",
            status: "GROWING",
            plantedAt: new Date(now - 7200_000),
            harvestDueAt: new Date(now - 60_000),
            hasWater: true,
          },
        });
      await db.pet.create({
        data: {
          ownerId: owner.id,
          species: "shiba",
          name: "Cậu Vàng",
          role: "guard",
          fedUntil: new Date(now + 3600_000),
        },
      });
    }, 60_000);

    afterAll(async () => {
      await db.$executeRawUnsafe(
        `ALTER TABLE ledger_entries DISABLE TRIGGER ledger_entries_append_only`,
      );
      await db.$executeRawUnsafe(
        `ALTER TABLE ledger_transactions DISABLE TRIGGER ledger_transactions_append_only`,
      );
      for (const id of players) {
        await db.$executeRaw`DELETE FROM ledger_entries WHERE transaction_id IN (SELECT id FROM ledger_transactions WHERE player_id=${id})`;
        await db.$executeRaw`DELETE FROM ledger_transactions WHERE player_id=${id}`;
      }
      await db.$executeRawUnsafe(
        `ALTER TABLE ledger_entries ENABLE TRIGGER ledger_entries_append_only`,
      );
      await db.$executeRawUnsafe(
        `ALTER TABLE ledger_transactions ENABLE TRIGGER ledger_transactions_append_only`,
      );
      for (const id of accounts) await db.account.delete({ where: { id } });
    }, 60_000);

    const notoriety = async (id: string) =>
      (await db.player.findUniqueOrThrow({ where: { id } })).notoriety;
    const xp = async (id: string) =>
      (await db.player.findUniqueOrThrow({ where: { id } })).currentXp;
    const gold = async (id: string) =>
      (await db.wallet.findUniqueOrThrow({ where: { playerId: id } })).gold;
    const theftRow = (actorId: string, createdAt = new Date()) =>
      db.farmInteraction.create({
        data: {
          ownerId: owner.id,
          actorId,
          kind: "STEAL",
          createdAt,
          detail: {
            spot: "plot:9",
            cycle: createdAt.toISOString(),
            itemCode: "crop_potato",
            quantity: 1,
          },
        },
      });

    it("tha thứ 1 lần trong 3 ngày; trả đũa phạt ×2 đúng người trộm trong 3 ngày; Tai tiếng +1/−1 không âm", async () => {
      const calm = new StealService(db, reader(0));
      const strict = new StealService(db, reader(1));

      // Trộm thành công: +1 Tai tiếng, nhật ký có dòng còn hạn chọn
      expect(
        await calm.stealFrom(thief.id, owner.username, { plotIndex: 0 }),
      ).toMatchObject({
        caught: false,
        itemCode: "crop_potato",
      });
      expect(await notoriety(thief.id)).toBe(1);
      expect(await notoriety(owner.id)).toBe(0);
      const log = await calm.log(owner.id);
      expect(log[0]).toMatchObject({
        kind: "STEAL",
        actor: { id: thief.id },
        id: expect.any(String),
        response: null,
        respond: { forgiveXp: 10, retaliateFineMultiplier: 2 },
      });
      const theftId = log[0]!.id;

      // Người không phải chủ vườn không chọn được (kể cả chính kẻ trộm)
      await expect(
        calm.respond(thief.id, theftId, "FORGIVE", "self"),
      ).rejects.toMatchObject({ status: 404 });
      await expect(
        calm.respond(other.id, theftId, "FORGIVE", "other"),
      ).rejects.toMatchObject({ status: 404 });

      // Tha thứ: +10 EXP cho nạn nhân, kẻ trộm nhận thư, dòng nhật ký ghi nguồn XP
      const xpBefore = await xp(owner.id);
      const now = new Date();
      await expect(
        calm.respond(owner.id, theftId, "FORGIVE", "forgive-1"),
      ).resolves.toMatchObject({
        response: "FORGIVE",
        xpGained: 10,
      });
      expect((await xp(owner.id)) - xpBefore).toBe(10n);
      expect(
        await db.mail.findFirst({ where: { playerId: thief.id } }),
      ).toMatchObject({
        kind: "SYSTEM",
        title: `${owner.displayName} đã tha thứ cho bạn`,
      });
      expect(
        await db.farmInteraction.findUniqueOrThrow({ where: { id: theftId } }),
      ).toMatchObject({
        response: "FORGIVE",
        respondedAt: expect.any(Date),
        detail: { forgiveXp: 10 },
      });
      expect((await calm.log(owner.id))[0]).toMatchObject({
        response: "FORGIVE",
        respond: null,
      });

      // Lần 2 (khác khóa, khác lựa chọn) bị 409, không cộng thêm EXP, không gửi thêm thư
      await expect(
        calm.respond(owner.id, theftId, "RETALIATE", "again"),
      ).rejects.toMatchObject({ status: 409 });
      expect((await xp(owner.id)) - xpBefore).toBe(10n);
      expect(await db.mail.count({ where: { playerId: thief.id } })).toBe(1);

      // Quá 3 ngày thì bị chặn
      const old = await theftRow(
        other.id,
        new Date(now.getTime() - 4 * DAY_MS),
      );
      await expect(
        calm.respond(owner.id, old.id, "FORGIVE", "old"),
      ).rejects.toMatchObject({
        status: 409,
        response: expect.objectContaining({ code: "STEAL_RESPONSE_EXPIRED" }),
      });
      expect(
        (await calm.log(owner.id)).find((r) => r.id === old.id)?.respond,
      ).toBeNull();

      // Trả đũa: đúng người trộm đó bị chó bắt trong 3 ngày → phạt ×2 (105 → 210), chủ vườn nhận nửa.
      // Dòng trộm này ghi vào hôm qua (ngày game) để không ăn vào trần 3 lượt/vườn/ngày của kẻ trộm
      const hit = await theftRow(
        thief.id,
        new Date(getGameDayStart(now).getTime() - 60_000),
      );
      await expect(
        calm.respond(owner.id, hit.id, "RETALIATE", "hit"),
      ).resolves.toMatchObject({ response: "RETALIATE" });
      const fine = BigInt(
        Math.min(
          cfg.steal.fineBase + cfg.steal.finePerLevel * 11,
          cfg.steal.fineMax,
        ),
      );
      expect(fine).toBe(105n);
      const [thief0, owner0] = await Promise.all([
        gold(thief.id),
        gold(owner.id),
      ]);
      expect(
        await strict.stealFrom(thief.id, owner.username, { plotIndex: 1 }),
      ).toMatchObject({ caught: true, fine: 210 });
      expect(thief0 - (await gold(thief.id))).toBe(fine * 2n);
      expect((await gold(owner.id)) - owner0).toBe(fine);
      expect(await notoriety(thief.id)).toBe(1);

      // Người trộm khác không bị ảnh hưởng: phạt như cũ ×1
      const [other0, owner1] = await Promise.all([
        gold(other.id),
        gold(owner.id),
      ]);
      expect(
        await strict.stealFrom(other.id, owner.username, { plotIndex: 2 }),
      ).toMatchObject({ caught: true, fine: 105 });
      expect(other0 - (await gold(other.id))).toBe(fine);
      expect((await gold(owner.id)) - owner1).toBe(fine / 2n);

      // Ngày thứ 4 sau khi trả đũa: hết hiệu lực, phạt về ×1
      await db.farmInteraction.update({
        where: { id: hit.id },
        data: { respondedAt: new Date(Date.now() - 4 * DAY_MS) },
      });
      const thief1 = await gold(thief.id);
      expect(
        await strict.stealFrom(thief.id, owner.username, { plotIndex: 3 }),
      ).toMatchObject({ caught: true, fine: 105 });
      expect(thief1 - (await gold(thief.id))).toBe(fine);
      expect(await notoriety(thief.id)).toBe(1);

      // Giúp bạn bớt Tai tiếng, không xuống dưới 0; hàng đợi Giúp nhanh không ghi lượt thăm
      const [a, b] = [owner.id, thief.id].sort();
      await db.friendship.create({
        data: {
          playerAId: a!,
          playerBId: b!,
          requestedBy: owner.id,
          state: "ACCEPTED",
        },
      });
      const at = Date.now();
      for (const plotIndex of [5, 6])
        await db.farmPlot.create({
          data: {
            homeId: (
              await db.home.findUniqueOrThrow({ where: { playerId: owner.id } })
            ).id,
            plotIndex,
            cropKey: "seed_potato",
            status: "GROWING",
            plantedAt: new Date(at - 1200_000),
            harvestDueAt: new Date(at + 2400_000),
            hasWater: false,
          },
        });
      const repo = new PrismaFarmingRepository(db, reader(0));
      const social = new SocialService(
        db,
        reader(0),
        { track: vi.fn() } as unknown as QuestService,
        repo,
      );
      expect(await social.helpQueue(thief.id)).toMatchObject({
        seconds: 8,
        friends: [
          {
            player: { id: owner.id },
            tasks: [
              { plotIndex: 5, action: "WATER" },
              { plotIndex: 6, action: "WATER" },
            ],
          },
        ],
      });
      await social.help(thief.id, owner.username, 5, "WATER");
      expect(await notoriety(thief.id)).toBe(0);
      await social.help(thief.id, owner.username, 6, "WATER");
      expect(await notoriety(thief.id)).toBe(0);
      expect((await social.helpQueue(thief.id)).friends).toHaveLength(0);
      expect(
        await db.farmInteraction.count({
          where: { actorId: thief.id, ownerId: owner.id, kind: "VISIT" },
        }),
      ).toBe(0);

      // Thẻ bạn lấy bậc Tai tiếng từ config
      await db.player.update({
        where: { id: thief.id },
        data: { notoriety: 16 },
      });
      expect(
        (await social.friends(owner.id)).friends.find((f) => f.id === thief.id),
      ).toMatchObject({
        notoriety: 16,
        notorietyTier: { index: 2, name: "Khét tiếng" },
      });

      // Hai lần bấm song song (2 khóa khác nhau) trên cùng một dòng: chỉ một lần được tính
      const race = await theftRow(other.id);
      const xpRace = await xp(owner.id);
      const twice = await Promise.allSettled([
        calm.respond(owner.id, race.id, "FORGIVE", "x"),
        calm.respond(owner.id, race.id, "FORGIVE", "y"),
      ]);
      expect(twice.map((r) => r.status).sort()).toEqual([
        "fulfilled",
        "rejected",
      ]);
      expect(twice.find((r) => r.status === "rejected")).toMatchObject({
        reason: { status: 409 },
      });
      expect((await xp(owner.id)) - xpRace).toBe(10n);
      expect(await db.mail.count({ where: { playerId: other.id } })).toBe(1);
    }, 120_000);
  },
);
