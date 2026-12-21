import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient, type Prisma } from "@avoria/database";
import {
  RESTAURANT,
  RETAIL,
  BARISTA,
  DEFAULT_GAMEPLAY_CONFIG,
  getGameDayKey,
  pickDailyQuests,
  testConfigReader,
} from "@avoria/game-config";
import { addInventoryItem } from "../src/common/inventory";
import { QuestService } from "../src/modules/quest/quest.service";

const now = new Date("2026-12-10T03:00:00Z");
const config = DEFAULT_GAMEPLAY_CONFIG;

describe.skipIf(!process.env.RUN_DB_TESTS)("Chuyên Cần trên PostgreSQL", () => {
  const db = new PrismaClient();
  afterAll(() => db.$disconnect());

  async function withPlayer(
    test: (
      tx: Prisma.TransactionClient,
      playerId: string,
      service: QuestService,
    ) => Promise<void>,
  ) {
    const rollback = new Error("rollback fixture");
    try {
      await db.$transaction(async (tx) => {
        const username = `quest_${randomUUID().slice(0, 8)}`;
        const player = await tx.player.create({
          data: {
            username,
            displayName: username,
            level: 15,
            createdAt: new Date("2026-12-07T03:00:00Z"),
            account: {
              create: { email: `${username}@test.dev`, passwordHash: "test" },
            },
            wallet: { create: {} },
          },
        });
        const service = new QuestService(
          {
            player: tx.player,
            shipperProfile: tx.shipperProfile,
            careerShift: tx.careerShift,
            shipperShift: tx.shipperShift,
            $transaction: (
              action: (transaction: Prisma.TransactionClient) => unknown,
            ) => action(tx),
          } as unknown as PrismaClient,
          testConfigReader(config) as ConstructorParameters<
            typeof QuestService
          >[1],
        );
        await test(tx, player.id, service);
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
  }

  it("Việc làm giữ riêng hai nghề và chỉ hiện 10 ca thật mới nhất", async () => {
    await withPlayer(async (tx, playerId, service) => {
      expect(await service.careers(playerId)).toMatchObject({
        driver: null,
        barista: null,
      });
      await tx.careerProgress.create({
        data: { playerId, career: BARISTA, points: 300 },
      });
      await tx.careerProgress.create({
        data: { playerId, career: RESTAURANT, points: 50 },
      });
      await tx.careerProgress.create({
        data: { playerId, career: RETAIL, points: 50 },
      });
      await tx.shipperProfile.create({
        data: { playerId, registeredAt: now, completedTotal: 40 },
      });
      await tx.shipperShift.create({
        data: {
          playerId,
          cityVisit: "fixture",
          endedAt: now,
          completedOrders: 2,
          fareXu: 100,
          platformFeeXu: 10,
        },
      });
      await tx.careerShift.createMany({
        data: Array.from({ length: 13 }, (_, i) => ({
          playerId,
          career: BARISTA,
          endsAt: i === 12 ? null : now,
          closedAt: new Date(+now + i * 1000),
          paid: i,
          snapshot: { cup: { completed: 1, quit: false } },
        })),
      });
      const board = await service.careers(playerId);
      expect(board.restaurant).toMatchObject({
        points: 50,
        pay: 109,
        title: "Phục vụ",
        history: [],
      });
      expect(board.retail).toMatchObject({
        points: 50,
        pay: 109,
        rank: 2,
        history: [],
      });
      expect(board.driver).toMatchObject({
        points: 40,
        history: [{ net: 90, completed: 2 }],
      });
      expect(board.barista).toMatchObject({
        rank: 3,
        points: 300,
        remaining: 900,
        pay: 217,
      });
      expect(board.barista?.history.map((row) => row.net)).toEqual([
        11, 10, 9, 8, 7, 6, 5, 4, 3, 2,
      ]);
    });
  });

  it("mốc 3 Chuyên Cần cộng Phiếu Giải Trí dùng được vào ví đúng một lần", async () => {
    await withPlayer(async (tx, playerId, service) => {
      for (const day of [7, 8, 9]) {
        const dayKey = getGameDayKey(new Date(`2026-12-0${day}T03:00:00Z`));
        const daily = pickDailyQuests(playerId, dayKey, config.quest, 15);
        await tx.questProgress.createMany({
          data: daily.map((q) => ({
            playerId,
            questCode: q.code,
            periodKey: dayKey,
            progress: q.target,
          })),
        });
      }
      await expect(
        service.claimWeekly(playerId, "w_attend_3", now),
      ).resolves.toMatchObject({ mailed: [] });
      await expect(
        tx.wallet.findUnique({ where: { playerId } }),
      ).resolves.toMatchObject({ tickets: 10 });
      expect(await tx.inventoryItem.count({ where: { playerId } })).toBe(0);
      await expect(
        service.claimWeekly(playerId, "w_attend_3", now),
      ).rejects.toThrow(/Đã nhận thưởng/);
      expect(await tx.ledgerTransaction.count({ where: { playerId } })).toBe(1);
    });
  });

  it("Phiếu Nghỉ chỉ tự dùng một lần cho từng ngày đã qua", async () => {
    await withPlayer(async (tx, playerId, service) => {
      const rest = config.quest.weeklyRewards.attendance.find(
        (m) => m.points === 5,
      )!.items[0]!;
      await addInventoryItem(
        tx,
        playerId,
        { ...rest, isTradeable: false },
        1,
        config.inventory,
      );
      const first = await service.weekly(playerId, now);
      expect(first.restTickets).toBe(0);
      expect(first.attendance.points).toBe(1);
      expect(first.attendance.days[0]).toMatchObject({
        day: "2026-12-07",
        rested: true,
      });
      expect(first.attendance.days.at(-1)).toMatchObject({
        day: "2026-12-10",
        rested: false,
      });
      const repeat = await service.weekly(playerId, now);
      expect(repeat.attendance).toEqual(first.attendance);
      expect(
        await tx.questProgress.count({
          where: { playerId, questCode: "w_rest" },
        }),
      ).toBe(1);
    });
  });
});
