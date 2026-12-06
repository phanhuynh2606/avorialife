import { randomUUID } from "node:crypto";
import { getDatabaseClient, LedgerReason } from "@avoria/database";
import { LICENSE_CENTER_POI } from "@avoria/game-config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { RedisTokenService } from "../src/modules/auth/services/redis-token.service";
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
  },
);
