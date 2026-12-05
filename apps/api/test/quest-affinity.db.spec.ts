import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@avoria/database";
import { AFFINITY_CONFIG } from "@avoria/game-config";
import { gainServiceAffinity } from "../src/common/affinity";

describe.skipIf(!process.env.RUN_DB_TESTS)(
  "Trần Độ thân trong PostgreSQL",
  () => {
    const db = new PrismaClient();
    let accountId: string | undefined;
    let playerId: string;

    beforeAll(async () => {
      const username = `npc_${randomUUID().slice(0, 8)}`;
      const account = await db.account.create({
        data: { email: `${username}@test.dev`, passwordHash: "test" },
      });
      accountId = account.id;
      const player = await db.player.create({
        data: { accountId, username, displayName: username },
      });
      playerId = player.id;
    });

    afterAll(async () => {
      try {
        if (accountId) await db.account.delete({ where: { id: accountId } });
      } finally {
        await db.$disconnect();
      }
    });

    it("giữ đúng trần khi thao tác song song và chỉ làm mới lúc 00:00 giờ Việt Nam", async () => {
      const before = new Date("2026-12-06T16:59:59.999Z");
      const after = new Date("2026-12-06T17:00:00.000Z");
      const cap = AFFINITY_CONFIG.serviceDailyCap;
      // Giá trị DATE đọc từ DB là 00:00 UTC, dù bản cũ ghi mốc 17:00 UTC.
      await db.npcAffinity.create({
        data: {
          playerId,
          npcCode: "bac_si_tam",
          points: 1,
          todayGain: 1,
          day: new Date("2026-12-05T00:00:00Z"),
        },
      });
      const gains = await Promise.all(
        Array.from({ length: cap + 2 }, () =>
          gainServiceAffinity(db, playerId, "npc_bs_tam", before),
        ),
      );
      expect(gains.reduce((sum, gain) => sum + gain, 0)).toBe(cap - 1);
      expect(await gainServiceAffinity(db, playerId, "npc_bs_tam", after)).toBe(
        1,
      );
      expect(
        await gainServiceAffinity(db, playerId, "npc_bs_tam", before),
      ).toBe(0);
      await expect(
        db.npcAffinity.findFirstOrThrow({ where: { playerId } }),
      ).resolves.toMatchObject({ points: cap + 1, todayGain: 1 });
    });
  },
);
