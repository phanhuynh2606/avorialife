import { randomUUID } from "node:crypto";
import { getDatabaseClient, LedgerReason } from "@avoria/database";
import { LICENSE_CENTER_POI } from "@avoria/game-config";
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
