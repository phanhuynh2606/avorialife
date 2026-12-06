import { randomUUID } from "node:crypto";
import { SHIPPER_ACTION, ShipperDeliverySchema } from "@avoria/contracts";
import { getDatabaseClient, LedgerReason } from "@avoria/database";
import { shipperPathKey } from "@avoria/domain";
import { POIS, SHIPPER_KIND } from "@avoria/game-config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { RedisTokenService } from "../src/modules/auth/services/redis-token.service";
import { GameConfigService } from "../src/modules/game-config/game-config.service";
import { ShipperService } from "../src/modules/shipper/shipper.service";

describe.skipIf(!process.env.RUN_SHIPPER_DB_TESTS)(
  "Shipper trên PostgreSQL",
  () => {
    const db = getDatabaseClient();
    const config = new GameConfigService(db);
    const data = new Map<string, string>();
    const paths = new Map<string, string[]>();
    const redis = {
      async get(key: string) {
        return data.get(key) ?? null;
      },
      async set(key: string, value: string, _ttl: number, nx?: boolean) {
        if (nx && data.has(key)) return false;
        data.set(key, value);
        return true;
      },
      async readList(key: string) {
        return paths.get(key) ?? [];
      },
      async readHash() {
        return {};
      },
      async del(key: string) {
        data.delete(key);
      },
    } satisfies Pick<RedisTokenService, "get" | "set" | "del" | "readList" | "readHash">;
    const service = new ShipperService(db, config, redis as RedisTokenService);
    // Dùng DB kiểm thử bỏ đi vì ledger là append-only.
    beforeAll(() => config.seedDefaults());
    afterAll(() => db.$disconnect());

    it("khóa riêng người chơi và rollback khi thiếu hàng; chỉ một giao dịch nhận thưởng", async () => {
      const key = randomUUID();
      const account = await db.account.create({
        data: { email: `${key}@t.dev`, passwordHash: "x" },
      });
      const player = await db.player.create({
        data: {
          accountId: account.id,
          username: key,
          displayName: key,
          level: 18,
          activeVehicle: "bicycle",
          vehicles: { create: { kind: "bicycle" } },
          // Đã đăng ký nghề và nhận đồ nghề (S2-03) để nhận được đơn
          shipperProfile: { create: { registeredAt: new Date(), gearIssuedAt: new Date() } },
        },
      });
      const playerId = player.id;
      const at = new Date("2026-12-01T16:59:30Z");
      const beforeMidnight = new Date("2026-12-01T16:59:59Z");
      const midnight = new Date("2026-12-01T17:00:00Z");
      const board = await service.getBoard(player.id, at);
      const order = board.offers.find(
        (offer) => offer.kind === SHIPPER_KIND.AGRI,
      )!;
      const item = order.item!;
      const another = board.offers.find(
        (offer) => offer.kind === SHIPPER_KIND.FOOD,
      )!;
      const cmd = (
        action: (typeof SHIPPER_ACTION)[keyof typeof SHIPPER_ACTION],
        id: string,
        idem: string = randomUUID(),
        time = at,
      ) => service.command(player.id, action, id, idem, time);
      const pickupAt = new Date(at.getTime() + 2_000);
      const standAt = (code: string, time: Date) => {
        const poi = POIS.find((p) => p.code === code)!;
        const cityVisit = "test-visit";
        data.set("presence:" + player.id, JSON.stringify({ ...poi.at, zoneId: poi.zoneId, cityVisit }));
        paths.set(shipperPathKey(order.id), Array.from({ length: 5 }, (_, i) => JSON.stringify({
          ...poi.at, cityVisit, at: time.getTime() - i * 500, meters: 0,
        })));
      };

      await cmd(SHIPPER_ACTION.ACCEPT, order.id);
      await expect(cmd(SHIPPER_ACTION.ACCEPT, another.id)).rejects.toThrow(
        "đang có đơn",
      );
      await expect(cmd(SHIPPER_ACTION.DELIVER, order.id)).rejects.toThrow(
        "chưa đón",
      );
      standAt(order.pickupPoi, pickupAt);
      await cmd(SHIPPER_ACTION.PICKUP, order.id, randomUUID(), pickupAt);
      standAt(order.dropoffPoi, beforeMidnight);
      await expect(cmd(SHIPPER_ACTION.DELIVER, order.id, randomUUID(), beforeMidnight)).rejects.toThrow(
        `Túi đồ chưa có đủ ${item.quantity} × ${item.name}`,
      );
      expect(await db.ledgerTransaction.count({ where: { playerId } })).toBe(0);
      expect(
        await db.shipperOrder.findUnique({ where: { id: order.id } }),
      ).toMatchObject({ status: "CARRYING" });

      let definition = await db.itemDefinition.findUnique({
        where: { code: item.code },
      });
      if (!definition) {
        definition = await db.itemDefinition.create({
          data: { code: item.code, name: item.name, type: "CROP" },
        });
      }
      await db.inventoryItem.create({
        data: {
          playerId,
          itemDefinitionId: definition.id,
          quantity: item.quantity,
          slotIndex: 0,
        },
      });
      await expect(cmd(SHIPPER_ACTION.DELIVER, order.id, randomUUID(), beforeMidnight)).rejects.toMatchObject(
        { code: "P2025" },
      );
      expect(await db.inventoryItem.count({ where: { playerId } })).toBe(1);
      expect(await db.ledgerTransaction.count({ where: { playerId } })).toBe(0);
      await db.wallet.create({ data: { playerId } });

      const idempotency = randomUUID();
      const competingKey = randomUUID();
      const result = await Promise.allSettled([
        cmd(SHIPPER_ACTION.DELIVER, order.id, idempotency, beforeMidnight),
        cmd(SHIPPER_ACTION.DELIVER, order.id, competingKey, beforeMidnight),
      ]);
      expect(result.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const replayKey =
        result[0]?.status === "fulfilled" ? idempotency : competingKey;
      const saved = await db.shipperOrder.findUniqueOrThrow({
        where: { id: order.id },
      });
      const receipt = ShipperDeliverySchema.parse(saved.deliveryReceipt);
      expect(saved.deliveryKey).toBe(replayKey);
      data.delete(
        `idempotency:shipper-deliver:${order.id}:${player.id}:${replayKey}`,
      );
      await expect(
        cmd(SHIPPER_ACTION.DELIVER, order.id, replayKey, beforeMidnight),
      ).resolves.toEqual(receipt);

      expect(receipt).toMatchObject({
        firstTrip: true,
        xpGained: 94,
        reputationGained: 25,
        stars: 5,
        tipXu: expect.any(Number),
      });
      expect(saved).toMatchObject({ stars: receipt.stars, review: receipt.review });
      expect(
        await db.ledgerTransaction.count({
          where: { playerId, reason: LedgerReason.SHIPPER_REWARD },
        }),
      ).toBe(1);
      expect(await db.ledgerTransaction.count({
        where: { playerId, reason: LedgerReason.SHIPPER_TIP },
      })).toBe(1);
      expect(await db.inventoryItem.count({ where: { playerId } })).toBe(0);
      expect(
        await db.player.findUnique({ where: { id: playerId } }),
      ).toMatchObject({ currentXp: 94n, reputation: 25 });
      expect(
        await db.shipperProfile.findUnique({ where: { playerId } }),
      ).toMatchObject({ reputation: 25, firstTripCompleted: true });
      expect(
        (await service.getBoard(player.id, beforeMidnight)).completedToday,
      ).toBe(1);
      const nextBoard = await service.getBoard(player.id, midnight);
      expect(nextBoard.completedToday).toBe(0);
      expect(nextBoard.averageRating).toBe(5);
      const [expiring, replacement] = nextBoard.offers.filter(
        (offer) => offer.item,
      );
      await cmd(SHIPPER_ACTION.ACCEPT, expiring!.id, randomUUID(), midnight);
      const expiry = new Date(
        midnight.getTime() + expiring!.durationSeconds * 1_000,
      );
      await expect(
        cmd(SHIPPER_ACTION.ACCEPT, expiring!.id, randomUUID(), expiry),
      ).rejects.toThrow("Bảng đơn đã đổi");
      await expect(
        cmd(SHIPPER_ACTION.ACCEPT, replacement!.id, randomUUID(), expiry),
      ).resolves.toEqual({ orderId: replacement!.id });
      expect(
        await db.shipperOrder.findUnique({ where: { id: expiring!.id } }),
      ).toMatchObject({ status: "EXPIRED" });
      expect(
        await db.shipperOrder.findUnique({ where: { id: replacement!.id } }),
      ).toMatchObject({ status: "ACTIVE" });
    });
  },
);
