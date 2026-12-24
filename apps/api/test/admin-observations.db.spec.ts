import { randomUUID } from "node:crypto";
import { PrismaClient } from "@avoria/database";
import { afterAll, describe, expect, it } from "vitest";
import { AdminObservationsService } from "../src/modules/admin/admin-observations.service";

describe.runIf(process.env["RUN_DB_TESTS"] === "1")(
  "Báo cáo Admin trên Postgres",
  () => {
    const db = new PrismaClient();
    const id = randomUUID();
    const name = `bc${id.slice(0, 8)}`;
    const email = `${name}@example.invalid`;
    // Mốc riêng trong quá khứ để dữ liệu của bài khác không lẫn vào cửa sổ 7 ngày.
    const now = new Date("2020-01-10T00:00:00Z");
    const ago = (seconds: number) => new Date(+now - seconds * 1000);

    afterAll(async () => {
      await db.minigameMatch.deleteMany({ where: { tableId: id } });
      await db.player.deleteMany({ where: { id } });
      await db.account.deleteMany({ where: { email } });
      await db.$disconnect();
    });

    it("tính Xu/giờ ca làm thêm, bỏ ca học việc và đếm ván Đuổi Chuột Đồng bỏ dở", async () => {
      await db.player.create({
        data: {
          id,
          username: name,
          displayName: name,
          account: { create: { email, passwordHash: "fixture" } },
        },
      });
      await db.sideJobShift.create({
        data: {
          id,
          playerId: id,
          job: "snip",
          startedAt: ago(100),
          endedAt: ago(40),
          paid: 60,
        },
      });
      await db.careerShift.create({
        data: {
          id,
          playerId: id,
          career: "barista",
          startedAt: ago(100),
          closedAt: ago(40),
          snapshot: {},
        },
      });
      for (const status of ["SETTLED", "REFUNDED"] as const)
        await db.minigameMatch.create({
          data: {
            tableId: id,
            game: "mole",
            venue: "x",
            economy: "free_chips",
            stake: 0,
            status,
            startedAt: ago(100),
            endedAt: ago(40),
          },
        });

      const service = new AdminObservationsService(db);
      const { jobs, sideJobs } = await service.jobs(now);
      expect(jobs).toEqual([]);
      expect(sideJobs).toEqual([
        {
          code: "snip",
          name: "Gội đầu / cắt tóc",
          shifts: 1,
          xu: "60",
          xuPerHour: 3600,
          benchmark: false,
        },
      ]);
      expect((await service.games(now)).games).toEqual([
        {
          code: "mole",
          name: "Đuổi Chuột Đồng",
          played: 2,
          forfeited: 1,
          refunded: 0,
        },
      ]);
    });
  },
);
