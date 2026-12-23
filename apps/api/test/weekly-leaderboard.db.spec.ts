import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import {
  addWeeklyScore,
  awardWeeklyBadges,
  getDatabaseClient,
  listWeeklyLeaders,
  readWeeklyBadges,
  weeklyStandingOf,
} from "@avoria/database";
import {
  DAY_MS,
  DEFAULT_GAMEPLAY_CONFIG,
  getGameWeekWindow,
  testConfigReader,
  WEEKLY_BOARDS,
  type GameplayConfig,
} from "@avoria/game-config";
import type { GameConfigService } from "../src/modules/game-config/game-config.service";
import { LeaderboardService } from "../src/modules/leaderboard/leaderboard.service";
import { executeFarmBatch } from "../src/modules/farming/repositories/farm-batch";
import { PrismaFarmingRepository } from "../src/modules/farming/repositories/prisma-farming.repository";

describe.skipIf(!process.env.RUN_DB_TESTS)(
  "UPG-04 BXH tuần cá nhân trên PostgreSQL",
  () => {
    const db = getDatabaseClient();
    const config = testConfigReader(
      DEFAULT_GAMEPLAY_CONFIG as GameplayConfig,
    ) as unknown as GameConfigService;
    const tag = randomUUID();
    const accounts: string[] = [];

    async function makePlayer(label: string) {
      const account = await db.account.create({
        data: {
          email: `${tag}.${label}@weekly.test`,
          passwordHash: "test",
          player: {
            create: {
              username: `${tag.slice(0, 8)}${label}`,
              displayName: `${label} ${tag.slice(0, 4)}`,
              level: 20,
              energy: 100,
              energyUpdatedAt: new Date(),
            },
          },
        },
      });
      accounts.push(account.id);
      return db.player.findUniqueOrThrow({ where: { accountId: account.id } });
    }

    afterAll(async () => {
      // weekly_scores xoá theo người chơi; bản chốt của các tuần thử xa năm 2096 thì dọn riêng
      await db.weeklyRanking.deleteMany({
        where: { weekStart: { gte: new Date(Date.UTC(2096, 0, 1)) } },
      });
      for (const id of accounts) await db.account.delete({ where: { id } });
    }, 60_000);

    it("điểm tính theo tuần game giờ VN: 23:59:59 Chủ nhật thuộc tuần cũ, 00:00 thứ Hai thuộc tuần mới", async () => {
      const [old, fresh] = await Promise.all([
        makePlayer("cu"),
        makePlayer("moi"),
      ]);
      // Tuần đã qua từ lâu: tuần hiện tại có điểm của các tệp test chạy song song.
      const sunday = new Date("2020-12-20T16:59:59Z");
      const monday = new Date("2020-12-20T17:00:00Z");
      const before = getGameWeekWindow(sunday);
      const after = getGameWeekWindow(monday);
      expect(before.end).toEqual(after.start);
      expect(after.previous).toEqual(before.start);
      await addWeeklyScore(db, old.id, WEEKLY_BOARDS.FARMER, sunday, 3);
      await addWeeklyScore(db, fresh.id, WEEKLY_BOARDS.FARMER, monday, 2);
      const board = (week: Date) =>
        listWeeklyLeaders(db, WEEKLY_BOARDS.FARMER, week).then((rows) =>
          rows.map(({ playerId, score }) => [playerId, score]),
        );
      expect(await board(before.start)).toEqual([[old.id, 3]]);
      expect(await board(after.start)).toEqual([[fresh.id, 2]]);
      expect(
        await weeklyStandingOf(
          db,
          WEEKLY_BOARDS.FARMER,
          fresh.id,
          before.start,
        ),
      ).toBeNull();
      // Bảng Cung Giải Trí không nhận điểm thu hoạch
      expect(
        await listWeeklyLeaders(db, WEEKLY_BOARDS.ARCADE, before.start),
      ).toEqual([]);
    });

    it("thu hoạch một ô cộng 1 điểm, thu hoạch cả vườn cộng đúng số ô và chỉ bảng Nông dân có điểm", async () => {
      const { id: playerId } = await makePlayer("nongdan");
      const home = await db.home.create({ data: { playerId } });
      const now = new Date();
      const plantedAt = new Date(+now - 7_200_000);
      const dueAt = new Date(+now - 60_000);
      for (const plotIndex of [0, 1, 2])
        await db.farmPlot.create({
          data: {
            homeId: home.id,
            plotIndex,
            cropKey: "seed_potato",
            status: "GROWING",
            plantedAt,
            harvestDueAt: dueAt,
            hasWater: true,
          },
        });
      const farm = new PrismaFarmingRepository(db, config);
      await farm.harvestCrop({
        playerId,
        plotIndex: 0,
        cropKey: "seed_potato",
        family: "Rau củ",
        masteryGold: 0,
        productCode: "crop_potato",
        productName: "Khoai Tây",
        sellXuPerUnit: 5,
        quantity: 1,
        stolenCount: 0,
        expectedDueAt: dueAt,
        expectedPlantedAt: plantedAt,
        expectedHasBug: false,
        expectedHasWeed: false,
        energyCost: 0,
        xpGained: 0,
        now,
      });
      const week = getGameWeekWindow(now).start;
      expect(
        await weeklyStandingOf(db, WEEKLY_BOARDS.FARMER, playerId, week),
      ).toMatchObject({ score: 1 });
      const batch = await executeFarmBatch(
        db,
        config,
        undefined,
        { playerId, action: "HARVEST" },
        now,
      );
      expect(batch.results.every(({ ok }) => ok)).toBe(true);
      expect(batch.results).toHaveLength(2);
      expect(
        await weeklyStandingOf(db, WEEKLY_BOARDS.FARMER, playerId, week),
      ).toMatchObject({ score: 3 });
      expect(await db.weeklyScore.count({ where: { playerId } })).toBe(1);
      expect(
        await weeklyStandingOf(db, WEEKLY_BOARDS.ARCADE, playerId, week),
      ).toBeNull();
    });

    it("Top 10: điểm giảm dần, hoà điểm thì ai đạt trước xếp trên, cùng lúc thì id tăng dần; hạng của mình tính trên cả bảng", async () => {
      const now = new Date(Date.UTC(2096, 11, 23));
      const { previous } = getGameWeekWindow(now);
      const at = +previous + DAY_MS;
      const top = await Promise.all(
        Array.from({ length: 9 }, (_, i) => makePlayer(`top${i}`)),
      );
      const late = await makePlayer("muon");
      const tied = await Promise.all([
        makePlayer("hoa1"),
        makePlayer("hoa2"),
      ]).then((rows) => rows.sort((a, b) => a.id.localeCompare(b.id)));
      // 9 người top và `late` cùng 5 điểm, đạt lần lượt: `late` đạt sau nên đứng cuối nhóm 5 điểm (vẫn trong Top 10)
      for (const [i, { id }] of top.entries())
        await addWeeklyScore(
          db,
          id,
          WEEKLY_BOARDS.FARMER,
          new Date(at + i * 60_000),
          5,
        );
      await addWeeklyScore(
        db,
        late.id,
        WEEKLY_BOARDS.FARMER,
        new Date(at + 9 * 60_000),
        5,
      );
      // hai người 4 điểm đạt cùng lúc: id nhỏ xếp trên
      for (const { id } of tied)
        await addWeeklyScore(db, id, WEEKLY_BOARDS.FARMER, new Date(at), 4);
      const leaders = await listWeeklyLeaders(
        db,
        WEEKLY_BOARDS.FARMER,
        previous,
      );
      expect(leaders).toHaveLength(10);
      expect(leaders[0]?.playerId).toBe(top[0]!.id);
      expect(leaders.at(-1)?.playerId).toBe(late.id);
      expect(
        await weeklyStandingOf(db, WEEKLY_BOARDS.FARMER, late.id, previous),
      ).toEqual({ rank: 10, score: 5 });
      expect(
        await weeklyStandingOf(db, WEEKLY_BOARDS.FARMER, tied[0]!.id, previous),
      ).toEqual({ rank: 11, score: 4 });
      expect(
        await weeklyStandingOf(db, WEEKLY_BOARDS.FARMER, tied[1]!.id, previous),
      ).toEqual({ rank: 12, score: 4 });
    });

    it("chốt Top 10 tuần trước đúng một lần dù gọi lại hoặc gọi song song; huy hiệu đúng người tuần này và hết khi qua tuần nữa", async () => {
      const now = new Date(Date.UTC(2096, 10, 11));
      const { start, previous, end } = getGameWeekWindow(now);
      const farmers = await Promise.all([
        makePlayer("giai1"),
        makePlayer("giai2"),
        makePlayer("giai3"),
      ]);
      const gamer = await makePlayer("game");
      await addWeeklyScore(
        db,
        farmers[0]!.id,
        WEEKLY_BOARDS.FARMER,
        new Date(+previous + DAY_MS),
        9,
      );
      await addWeeklyScore(
        db,
        farmers[1]!.id,
        WEEKLY_BOARDS.FARMER,
        new Date(+previous + DAY_MS),
        7,
      );
      await addWeeklyScore(
        db,
        farmers[2]!.id,
        WEEKLY_BOARDS.FARMER,
        new Date(+previous + 2 * DAY_MS),
        8,
      );
      await addWeeklyScore(
        db,
        gamer.id,
        WEEKLY_BOARDS.ARCADE,
        new Date(+previous + DAY_MS),
        4,
      );
      // tuần hiện tại có điểm nhưng chưa chốt: không tạo huy hiệu
      await addWeeklyScore(
        db,
        farmers[2]!.id,
        WEEKLY_BOARDS.FARMER,
        new Date(+start + DAY_MS),
        1,
      );

      await Promise.all([
        awardWeeklyBadges(db, now),
        awardWeeklyBadges(db, now),
      ]);
      await awardWeeklyBadges(db, now);
      expect(
        await db.weeklyRanking.count({ where: { weekStart: start } }),
      ).toBe(2);
      expect(await readWeeklyBadges(db, start)).toEqual(
        new Map([
          [farmers[0]!.id, { board: "farmer", rank: 1 }],
          [farmers[2]!.id, { board: "farmer", rank: 2 }],
          [farmers[1]!.id, { board: "farmer", rank: 3 }],
          [gamer.id, { board: "arcade", rank: 1 }],
        ]),
      );
      expect(await readWeeklyBadges(db, end)).toEqual(new Map());
      expect(await readWeeklyBadges(db, previous)).toEqual(new Map());
    });

    it("GET v1/leaderboards/:board trả Top 10 kèm hạng của chính mình", async () => {
      const now = new Date(Date.UTC(2096, 9, 7));
      const { start } = getGameWeekWindow(now);
      const [best, gamer] = await Promise.all([
        makePlayer("best"),
        makePlayer("caothu"),
      ]);
      await addWeeklyScore(
        db,
        best.id,
        WEEKLY_BOARDS.FARMER,
        new Date(+start + DAY_MS),
        6,
      );
      await addWeeklyScore(
        db,
        gamer.id,
        WEEKLY_BOARDS.ARCADE,
        new Date(+start + DAY_MS),
        3,
      );
      const service = new LeaderboardService(db);
      const farm = await service.weekly("farmer", gamer.id, now);
      expect(farm).toMatchObject({
        board: "farmer",
        weekStart: start.toISOString(),
        weekEnd: new Date(+start + 7 * DAY_MS).toISOString(),
        minScore: 1,
        me: null,
      });
      expect(farm.entries).toEqual([
        { rank: 1, name: best.displayName, score: 6 },
      ]);
      const arcade = await service.weekly("arcade", gamer.id, now);
      expect(arcade.me).toEqual({ rank: 1, score: 3 });
      expect(arcade.entries[0]?.name).toBe(gamer.displayName);
    });
  },
);
