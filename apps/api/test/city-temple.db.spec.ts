import { randomUUID } from "node:crypto";
import { getDatabaseClient } from "@avoria/database";
import {
  NGOC_SON_TEMPLE,
  NGOC_SON_TEMPLE_AT,
  testConfigReader,
  DEFAULT_GAMEPLAY_CONFIG,
  getGameDayKey,
} from "@avoria/game-config";
import { describe, expect, it } from "vitest";
import { CityService } from "../src/modules/city/city.service";
import type { RedisTokenService } from "../src/modules/auth/services/redis-token.service";
import type { GameConfigService } from "../src/modules/game-config/game-config.service";

describe.skipIf(!process.env.RUN_DB_TESTS)(
  "UPG-09 lời chúc Đền Ngọc Sơn trên PostgreSQL",
  () => {
    const db = getDatabaseClient();

    it("hai lượt xin cùng lúc chỉ một lượt cộng Thể lực; cột DATE giữ đúng ngày game và sang ngày mới nhận lại được", async () => {
      const identity = randomUUID();
      const account = await db.account.create({
        data: {
          email: `${identity}@temple.test`,
          passwordHash: "test",
          player: {
            create: {
              username: identity,
              displayName: identity,
              energy: 50,
              wallet: { create: { gold: 1_000n } },
            },
          },
        },
        include: { player: true },
      });
      const playerId = account.player!.id;
      try {
        const values = new Map([
          [
            `presence:${playerId}`,
            JSON.stringify({ zoneId: "z1_xom_cho", ...NGOC_SON_TEMPLE_AT }),
          ],
        ]);
        const cache: Pick<RedisTokenService, "get" | "set" | "del"> = {
          get: async (key) => values.get(key) ?? null,
          set: async (key, value, _ttl, nx) => {
            if (nx && values.has(key)) return false;
            values.set(key, value);
            return true;
          },
          del: async (key) => {
            values.delete(key);
          },
        };
        const service = new CityService(
          db,
          testConfigReader(DEFAULT_GAMEPLAY_CONFIG) as GameConfigService,
          cache as RedisTokenService,
          {} as never,
        );
        const now = new Date();
        const dayKey = getGameDayKey(now);

        // Cùng khóa gửi hai lần song song: một lượt chạy, lượt kia chờ (không cộng hai lần)
        const sameKey = await Promise.allSettled([
          service.claimTempleBlessing(playerId, "same", now),
          service.claimTempleBlessing(playerId, "same", now),
        ]);
        // Một lượt thắng, lượt kia nhận 409 (đang xử lý cùng khóa)
        expect(sameKey.map(({ status }) => status).sort()).toEqual([
          "fulfilled",
          "rejected",
        ]);
        expect(
          sameKey.find(({ status }) => status === "rejected"),
        ).toMatchObject({
          status: "rejected",
          reason: { status: 409 },
        });
        const first = sameKey.flatMap((r) =>
          r.status === "fulfilled" ? [r.value] : [],
        )[0]!;
        expect(first).toMatchObject({ energy: 60, dayKey });
        const stored = async () =>
          (
            await db.$queryRawUnsafe<{ day: string }[]>(
              `SELECT last_temple_blessing_day::text AS day FROM players WHERE id = $1`,
              playerId,
            )
          )[0]!.day;
        expect(await stored()).toBe(dayKey);
        await expect(service.templeBlessing(playerId, now)).resolves.toEqual({
          claimedToday: true,
          dayKey,
          blessing: first.blessing,
        });

        // Cùng ngày nhưng đổi khóa: vẫn bị chặn, không cộng thêm Thể lực, không đụng ví
        await expect(
          service.claimTempleBlessing(playerId, "other-key", now),
        ).rejects.toMatchObject({
          status: 409,
          message: "Bạn đã nhận lời chúc hôm nay.",
        });
        expect(
          (await db.player.findUniqueOrThrow({ where: { id: playerId } }))
            .energy,
        ).toBe(60);
        expect(
          (await db.wallet.findUniqueOrThrow({ where: { playerId } })).gold,
        ).toBe(1_000n);

        // Sang ngày game kế tiếp (24 giờ sau): hai khóa khác nhau cùng lúc, updateMany có điều kiện chỉ cho một lượt
        const tomorrow = new Date(now.getTime() + 24 * 3_600_000);
        const nextDay = await Promise.allSettled([
          service.claimTempleBlessing(playerId, "a", tomorrow),
          service.claimTempleBlessing(playerId, "b", tomorrow),
        ]);
        expect(nextDay.map(({ status }) => status).sort()).toEqual([
          "fulfilled",
          "rejected",
        ]);
        expect(
          nextDay.find(({ status }) => status === "rejected"),
        ).toMatchObject({
          status: "rejected",
          reason: { status: 409, message: "Bạn đã nhận lời chúc hôm nay." },
        });
        const next = nextDay.flatMap((r) =>
          r.status === "fulfilled" ? [r.value] : [],
        )[0]!;
        expect(next.dayKey).not.toBe(dayKey);
        expect(await stored()).toBe(next.dayKey);
        expect(NGOC_SON_TEMPLE.blessingEnergy).toBe(10);
      } finally {
        await db.account.delete({ where: { id: account.id } });
      }
    });
  },
);
