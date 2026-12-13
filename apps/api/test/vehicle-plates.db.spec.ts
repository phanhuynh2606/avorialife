import { randomUUID } from "node:crypto";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { createDatabaseClient } from "@avoria/database";
import {
  isExclusivePlate,
  PLATE_CAPACITY,
  POIS,
  VEHICLES,
} from "@avoria/game-config";

import { RedisTokenService } from "../src/modules/auth/services/redis-token.service";
import { VehicleService } from "../src/modules/city/vehicle.service";
import { GameConfigService } from "../src/modules/game-config/game-config.service";

const { draw } = vi.hoisted(() => ({ draw: vi.fn(() => 88888) }));
vi.mock("node:crypto", async (original) => ({
  ...(await original<typeof import("node:crypto")>()),
  randomInt: draw,
}));

// The rollover fixture fills one real series. Only run it on a dedicated local database.
const url = new URL(process.env.DATABASE_URL || "postgresql://localhost/");
const isolated =
  ["localhost", "127.0.0.1"].includes(url.hostname) &&
  url.pathname === "/plates_review";
describe.skipIf(!process.env.RUN_DB_TESTS || !isolated)(
  "Biển số trên PostgreSQL",
  () => {
    const db = createDatabaseClient();
    const redis = new RedisTokenService();
    const config = new GameConfigService(db);
    const service = new VehicleService(db, redis, config);
    const owner = randomUUID();
    const other = randomUUID();
    const third = randomUUID();
    const ids = [owner, other, third];
    const shop = POIS.find((p) => p.code === VEHICLES.motorbike!.soldAt)!;

    beforeAll(async () => {
      expect(await db.playerVehicle.count()).toBe(0);
      vi.spyOn(config, "get").mockResolvedValue({ version: 1, data: VEHICLES });
      vi.spyOn(redis, "get").mockResolvedValue(
        JSON.stringify({ zoneId: "city", ...shop.at }),
      );
      vi.spyOn(redis, "publish").mockResolvedValue(1);
      for (const id of ids) {
        await db.account.create({
          data: {
            id,
            email: id + "@example.invalid",
            passwordHash: "disabled",
            player: { create: { id, username: id, displayName: id } },
          },
        });
      }
    });
    afterEach(async () => {
      draw.mockClear().mockReturnValue(88888);
      await db.playerVehicle.deleteMany({ where: { playerId: { in: ids } } });
    }, 15000);
    afterAll(async () => {
      await db.account.deleteMany({ where: { id: { in: ids } } });
      await db.$disconnect();
      await redis.onModuleDestroy();
    });

    it("lỗi bấm biển hoàn tác cả tiền, sổ giao dịch và xe mới", async () => {
      const vehicle = VEHICLES.motorbike!;
      const gold = BigInt(vehicle.priceXu);
      await db.player.update({
        where: { id: owner },
        data: { level: vehicle.unlockLevel, wallet: { create: { gold } } },
      });
      vi.spyOn(redis, "set").mockResolvedValue(true);
      vi.spyOn(redis, "del").mockResolvedValue(undefined);
      draw.mockImplementationOnce(() => {
        throw new Error("plate unavailable");
      });
      await expect(
        service.buy(owner, "motorbike", randomUUID()),
      ).rejects.toThrow("plate unavailable");
      const player = await db.player.findUniqueOrThrow({
        where: { id: owner },
        include: { wallet: true, vehicles: true, ledgerTransactions: true },
      });
      expect(player.wallet?.gold).toBe(gold);
      expect(player.vehicles).toHaveLength(0);
      expect(player.ledgerTransactions).toHaveLength(0);
      expect(player.activeVehicle).toBeNull();
    });

    it("bốn lượt đồng thời trên một xe chỉ cấp một lần", async () => {
      await db.playerVehicle.create({
        data: { playerId: owner, kind: "motorbike" },
      });
      const results = await Promise.all(
        Array.from({ length: 4 }, () =>
          service.registerPlate(owner, "motorbike"),
        ),
      );
      for (const result of results) expect(result).toEqual(results[0]);
      expect(results[0]!.vehicles[0]!.plate).toBe("29-H1 888.88");
    });

    it("hai series cùng bấm ngũ quý, chỉ một xe nhận và xe kia vẫn được cấp", async () => {
      await db.playerVehicle.createMany({
        data: [
          { playerId: owner, kind: "motorbike" },
          { playerId: other, kind: "ebike" },
        ],
      });
      const results = await Promise.all([
        service.registerPlate(owner, "motorbike"),
        service.registerPlate(other, "ebike"),
      ]);
      const plates = results.map((result) => result.vehicles[0]!.plate);
      expect(plates.every(Boolean)).toBe(true);
      expect(plates.filter((p) => p?.endsWith("888.88"))).toHaveLength(1);
    });

    it("rollback trả số lại và unique index khớp với config trên mọi số", async () => {
      await expect(
        db.$transaction(
          async (tx) => {
            // Copy the real constraints and indexes without changing any player records.
            await tx.$executeRaw`CREATE TEMP TABLE plate_check (LIKE player_vehicles INCLUDING ALL) ON COMMIT DROP`;
            const rejected = await tx.$queryRaw<{ n: string }[]>`
        WITH inserted AS (
          INSERT INTO plate_check(player_id, kind, plate_prefix, plate_number, registered_at)
          SELECT prefix, n, prefix, n, now()
          FROM (VALUES ('30A'),('30B')) series(prefix)
          CROSS JOIN (SELECT lpad(i::text,5,'0') n FROM generate_series(0,${PLATE_CAPACITY}::int-1) i) numbers
          ON CONFLICT DO NOTHING RETURNING plate_number
        ) SELECT plate_number AS n FROM inserted GROUP BY plate_number HAVING count(*) = 1 ORDER BY n`;
            const expected = Array.from({ length: PLATE_CAPACITY }, (_, i) =>
              String(i).padStart(5, "0"),
            ).filter(isExclusivePlate);
            expect(rejected.map((row) => row.n)).toEqual(expected);
            await tx.playerVehicle.create({
              data: {
                playerId: owner,
                kind: "motorbike",
                platePrefix: "29-H1",
                plateNumber: "88888",
                registeredAt: new Date(),
              },
            });
            throw new Error("rollback plate");
          },
          { timeout: 30000 },
        ),
      ).rejects.toThrow("rollback plate");
      expect(await db.playerVehicle.count({ where: { playerId: owner } })).toBe(
        0,
      );
      await db.playerVehicle.create({
        data: { playerId: other, kind: "ebike" },
      });
      expect(
        (await service.registerPlate(other, "ebike")).vehicles[0]!.plate,
      ).toBe("29-MĐ1 888.88");
    }, 35000);

    it("cấp ô cuối, chuyển series và bỏ qua series đã đầy", async () => {
      await db.$executeRaw`INSERT INTO player_vehicles(player_id,kind,plate_prefix,plate_number,registered_at)
      SELECT ${owner}, 'fixture-' || i, '29-H1', lpad(i::text,5,'0'), now()
      FROM generate_series(0,${PLATE_CAPACITY}::int-1) i WHERE i <> 42`;
      await db.playerVehicle.createMany({
        data: [
          { playerId: other, kind: "motorbike" },
          { playerId: other, kind: "adventure" },
        ],
      });
      const last = await service.registerPlate(other, "motorbike");
      expect(last.vehicles.find((v) => v.kind === "motorbike")?.plate).toBe(
        "29-H1 000.42",
      );
      draw.mockReturnValue(42);
      const next = await service.registerPlate(other, "adventure");
      expect(next.vehicles.find((v) => v.kind === "adventure")?.plate).toBe(
        "29-H2 000.42",
      );
      draw.mockClear().mockReturnValue(43);
      await db.playerVehicle.create({
        data: { playerId: third, kind: "motorbike" },
      });
      const result = await service.registerPlate(third, "motorbike");
      expect(result.vehicles.find((v) => v.kind === "motorbike")?.plate).toBe(
        "29-H2 000.43",
      );
      expect(draw).toHaveBeenCalledTimes(64);
    }, 30000);
  },
);
