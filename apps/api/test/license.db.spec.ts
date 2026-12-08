import { randomUUID } from "node:crypto";
import { DRIVING_EXAM_ACTION, DRIVING_EXAM_PHASE } from "@avoria/contracts";
import { getDatabaseClient, LedgerReason } from "@avoria/database";
import {
  DRIVING_STATIONS,
  DRIVING_GROUND,
  DRIVING_CHECK_IN,
  DrivingExamSnapshotSchema,
  drivingCoursePrecinct,
  LICENSE_CENTER_POI,
} from "@avoria/game-config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { RedisTokenService } from "../src/modules/auth/services/redis-token.service";
import { VehicleService } from "../src/modules/city/vehicle.service";
import { GameConfigService } from "../src/modules/game-config/game-config.service";
import { LicenseService } from "../src/modules/license/license.service";

describe.skipIf(!process.env.RUN_SHIPPER_DB_TESTS)(
  "Lệ phí thi bằng trên PostgreSQL",
  () => {
    const db = getDatabaseClient();
    const config = new GameConfigService(db);
    const redis = {
      get: async () =>
        JSON.stringify({
          ...LICENSE_CENTER_POI.at,
          zoneId: LICENSE_CENTER_POI.zoneId,
          cityVisit: "visit",
          interiorCode: DRIVING_GROUND.code,
          riding: false,
          lobby: DRIVING_CHECK_IN,
        }),
    };
    const service = new LicenseService(
      db,
      redis as unknown as RedisTokenService,
      config,
    );
    beforeAll(() => config.seedDefaults());
    afterAll(() => db.$disconnect());

    it("yêu cầu song song cùng key tạo đúng một lượt và một dòng ledger", async () => {
      const key = randomUUID();
      const account = await db.account.create({
        data: { email: `${key}@t.dev`, passwordHash: "x" },
      });
      const player = await db.player.create({
        data: {
          accountId: account.id,
          username: key,
          displayName: key,
          activeVehicle: "motorbike",
          wallet: { create: { gold: 1000 } },
          vehicles: { create: { kind: "motorbike" } },
        },
      });
      const [first, retry] = await Promise.all([
        service.start(player.id, "A1", key),
        service.start(player.id, "A1", key),
      ]);
      expect(retry.id).toBe(first.id);
      expect(
        await db.drivingExamAttempt.count({ where: { playerId: player.id } }),
      ).toBe(1);
      expect(
        await db.ledgerTransaction.count({
          where: { playerId: player.id, reason: LedgerReason.DRIVING_EXAM_FEE },
        }),
      ).toBe(1);
      const { data } = await config.get("shipper");
      expect(
        (await db.wallet.findUniqueOrThrow({ where: { playerId: player.id } }))
          .gold,
      ).toBe(1000n - BigInt(data.drivingExam.feeXu.A1));
    });

    it.each([
      ["A1", "motorbike", "car"],
      ["B", "car", "motorbike"],
    ] as const)(
      "khôi phục lượt %s đã qua lý thuyết nhưng đang chọn sai xe",
      async (license, correct, wrong) => {
        const key = randomUUID();
        const player = await db.player.create({
          data: {
            account: { create: { email: `${key}@t.dev`, passwordHash: "x" } },
            username: key,
            displayName: key,
            activeVehicle: correct,
            wallet: { create: { gold: 100_000 } },
            vehicles: {
              create: [{ kind: correct }, { kind: wrong }, { kind: "bicycle" }],
            },
          },
        });
        const attempt = await service.start(player.id, license, key);
        const row = await db.drivingExamAttempt.findUniqueOrThrow({
          where: { id: attempt.id },
        });
        const { course, questions } = DrivingExamSnapshotSchema.parse(
          row.snapshot,
        );
        const station = DRIVING_STATIONS[license].theory;
        const get = vi
          .spyOn(redis, "get")
          .mockResolvedValueOnce(
            JSON.stringify(
              drivingCoursePrecinct(course.checkpoints[0]!)
                ? {
                    interiorCode: DRIVING_GROUND.code,
                    riding: false,
                    lobby: station,
                  }
                : {
                    ...LICENSE_CENTER_POI.at,
                    zoneId: LICENSE_CENTER_POI.zoneId,
                  },
            ),
          );
        try {
          expect(
            await service.advance(player.id, {
              action: DRIVING_EXAM_ACTION.THEORY,
              attemptId: attempt.id,
              answers: questions.map((question) => question.correct),
            }),
          ).toMatchObject({ phase: DRIVING_EXAM_PHASE.SAFETY });
        } finally {
          get.mockRestore();
        }
        // Mô phỏng lượt đã kẹt trước bản sửa bằng đúng trạng thái đã lưu.
        await db.player.update({
          where: { id: player.id },
          data: { activeVehicle: "bicycle" },
        });
        const garage = new VehicleService(
          db,
          { ...redis, publish: async () => 0 } as unknown as RedisTokenService,
          config,
        );
        await expect(garage.setActive(player.id, wrong)).rejects.toThrow(
          "Hãy chọn xe đúng hạng",
        );
        await expect(garage.setActive(player.id, null)).rejects.toMatchObject({
          status: 409,
        });
        expect(await garage.setActive(player.id, correct)).toMatchObject({
          active: correct,
        });
        expect((await service.board(player.id)).attempts).toContainEqual(
          expect.objectContaining({
            id: attempt.id,
            phase: DRIVING_EXAM_PHASE.SAFETY,
          }),
        );
        await expect(garage.setActive(player.id, wrong)).rejects.toMatchObject({
          status: 409,
        });
        expect(
          await service.advance(player.id, {
            action: DRIVING_EXAM_ACTION.ABANDON,
            attemptId: attempt.id,
          }),
        ).toMatchObject({
          phase: DRIVING_EXAM_PHASE.FAILED,
          result: "abandoned",
        });
      },
    );

    it("yêu cầu đổi xe thứ hai đọc presence sau khi yêu cầu thứ nhất nhả khóa", async () => {
      const key = randomUUID();
      const account = await db.account.create({
        data: { email: `${key}@t.dev`, passwordHash: "x" },
      });
      const player = await db.player.create({
        data: {
          accountId: account.id,
          username: key,
          displayName: key,
          vehicles: { create: { kind: "motorbike" } },
        },
      });
      let release = () => {};
      let began = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      const entered = new Promise<void>((resolve) => {
        began = resolve;
      });
      const get = vi
        .fn(async () => '{"riding":true}')
        .mockImplementationOnce(async () => {
          began();
          await held;
          return '{"riding":false}';
        });
      const vehicles = new VehicleService(
        db,
        { get, publish: async () => 0 } as unknown as RedisTokenService,
        config,
      );
      const equip = vehicles.setActive(player.id, "motorbike");
      await entered;
      const putAway = expect(
        vehicles.setActive(player.id, null),
      ).rejects.toMatchObject({
        status: 409,
        message: "Xuống xe trước khi đổi xe",
      });
      try {
        await vi.waitFor(async () => {
          const [blocked] = await db.$queryRaw<{ waiting: boolean }[]>`
            SELECT EXISTS (
              SELECT 1 FROM pg_stat_activity
              WHERE wait_event_type = 'Lock' AND query LIKE 'SELECT id FROM players WHERE id = % FOR UPDATE'
            ) AS waiting
          `;
          expect(blocked?.waiting).toBe(true);
        });
        expect(get).toHaveBeenCalledTimes(1);
      } finally {
        release();
        await Promise.all([equip, putAway]);
      }
      expect((await vehicles.list(player.id)).active).toBe("motorbike");
    });
  },
);
