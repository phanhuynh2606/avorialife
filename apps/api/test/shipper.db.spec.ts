import { randomUUID } from "node:crypto";
import { SHIPPER_ACTION, SHIPPER_CUSTOMER_REFUSAL, SHIPPER_GOODS_SOURCE, SHIPPER_HANDOFF, SHIPPER_STATUS, ShipperDeliverySchema } from "@avoria/contracts";
import { getDatabaseClient, LedgerReason, Prisma } from "@avoria/database";
import { shipperPathKey } from "@avoria/domain";
import { DAY_MS, getGameDayStart, HOUR_MS, moodXp, POIS, SHIPPER_KIND, SHIPPER_MISSION, SHIPPER_PRACTICE_STEP, SHIPPER_TIRED_MESSAGE, SHIPPER_VEHICLE_TIER, shipperDailyXuCap } from "@avoria/game-config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { RedisTokenService } from "../src/modules/auth/services/redis-token.service";
import { countInventoryItem } from "../src/common/inventory";
import { GameConfigService } from "../src/modules/game-config/game-config.service";
import { InventoryService } from "../src/modules/inventory/inventory.service";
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

    it("giữ trần Xu và mốc XP khi giao song song, làm mới qua ngày Việt Nam", async () => {
      const key = randomUUID();
      const account = await db.account.create({ data: { email: `${key}@t.dev`, passwordHash: "x" } });
      const day = +getGameDayStart() + DAY_MS;
      const { id: playerId } = await db.player.create({
        data: {
          accountId: account.id, username: key, displayName: key,
          level: 18, activeVehicle: "bicycle", vehicles: { create: { kind: "bicycle" } },
          wallet: { create: {} },
          shipperProfile: { create: {
            registeredAt: new Date(day), gearIssuedAt: new Date(day), firstTripCompleted: true,
            missionStep: SHIPPER_MISSION.COMPLETE, tutorialStep: SHIPPER_PRACTICE_STEP.COMPLETE,
          } },
        },
      });
      const { data: shipper } = await config.get("shipper");
      const { data: energy } = await config.get("energy");
      const { at: point, code: dropoffPoi, zoneId } = POIS.find((poi) => poi.code === "quan_an_vat")!;
      const cityVisit = "test-visit";
      data.set(`presence:${playerId}`, JSON.stringify({ ...point, zoneId, cityVisit }));
      const cap = shipperDailyXuCap(shipper, 18);
      const seeded = randomUUID();
      await db.shipperOrder.create({ data: {
        id: seeded, playerId, status: SHIPPER_STATUS.COMPLETED, onboardingMission: SHIPPER_MISSION.M1,
        acceptedAt: new Date(day - 90_000), deadlineAt: new Date(day + 1_000), completedAt: new Date(day),
        offer: {}, firstTripReward: shipper.firstTrip,
        deliveryReceipt: {
          orderId: seeded, rewardXu: cap - 1, fareXu: cap - 1, xpGained: 0, reputationGained: 0,
          firstTrip: false, remainingGold: cap - 1, level: 18,
        },
      } });

      const milestones = new Map([[5, 50], [10, 100], [20, 200]]);
      for (const [start, daysOrders] of [[day, 21], [day + DAY_MS, 6]] as const) {
        expect(await service.getBoard(playerId, new Date(start))).toMatchObject({
          completedToday: 0, dailyXu: { earned: start === day ? cap - 1 : 0, cap },
        });
        for (let nth = 1; nth <= daysOrders; nth++) {
          const id = randomUUID();
          const at = new Date(start + nth * 90_000);
          const acceptedAt = new Date(+at - 30_000);
          await db.shipperOrder.create({
            data: {
              id, playerId, status: SHIPPER_STATUS.CARRYING, acceptedAt, pickedUpAt: acceptedAt,
              deadlineAt: new Date(+at + 60_000), firstTripReward: shipper.firstTrip,
              offer: {
                id, kind: SHIPPER_KIND.AGRI, minVehicleTier: SHIPPER_VEHICLE_TIER.BICYCLE, vip: false,
                pickupPoi: "cho_troi", dropoffPoi, distanceM: 100, durationSeconds: 90,
                rewardXu: 60, goodsXu: 0, item: null, xp: shipper.normal.xp, reputation: 5,
              },
            },
          });
          paths.set(shipperPathKey(id), Array.from({ length: 5 }, (_, i) => JSON.stringify({
            ...point, cityVisit, at: +at - i * 500, meters: 0,
          })));
          const before = await db.player.findUniqueOrThrow({ where: { id: playerId } });
          const bonus = milestones.get(nth);
          const cmd = (deliveryKey: string) => service.command(playerId, SHIPPER_ACTION.DELIVER, id, deliveryKey, at);
          const deliveryKeys = Array.from({ length: bonus || nth === 1 ? 4 : 1 }, () => randomUUID());
          const results = await Promise.allSettled(deliveryKeys.map(cmd));
          const fulfilled = results.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
          expect(fulfilled).toHaveLength(1);
          const receipt = ShipperDeliverySchema.parse(fulfilled[0]);
          if (start === day) {
            expect(receipt).toMatchObject({ rewardXu: nth === 1 ? 1 : 0, tipXu: 0, bonusXu: 0 });
          } else {
            expect(receipt.fareXu).toBe(60);
          }
          expect(receipt.dailyXpMilestone).toEqual(bonus ? { orders: nth, xp: bonus } : undefined);
          expect(receipt.xpGained).toBe(moodXp(shipper.normal.xp, before.mood, before.level, energy.needs) + (bonus ?? 0));
          const after = await db.player.findUniqueOrThrow({ where: { id: playerId } });
          expect(after.currentXp - before.currentXp).toBe(BigInt(receipt.xpGained));
        }
      }
      const lateId = randomUUID();
      const deadline = day + DAY_MS + HOUR_MS;
      const late = new Date(deadline + 1);
      await db.shipperOrder.create({ data: {
        id: lateId, playerId, status: SHIPPER_STATUS.CARRYING, acceptedAt: new Date(deadline - 90_000),
        pickedUpAt: new Date(deadline - 60_000), deadlineAt: new Date(deadline), firstTripReward: shipper.firstTrip,
        offer: {
          id: lateId, kind: SHIPPER_KIND.AGRI, minVehicleTier: SHIPPER_VEHICLE_TIER.BICYCLE, vip: false,
          pickupPoi: "cho_troi", dropoffPoi, distanceM: 100, durationSeconds: 90,
          rewardXu: 60, goodsXu: 0, item: null, xp: shipper.normal.xp, reputation: 5,
        },
      } });
      paths.set(shipperPathKey(lateId), Array.from({ length: 5 }, (_, i) => JSON.stringify({
        ...point, cityVisit, at: +late - i * 500, meters: 0,
      })));
      const keys = [randomUUID(), randomUUID()];
      const lateResults = await Promise.allSettled(keys.map((key) =>
        service.command(playerId, SHIPPER_ACTION.ARRIVE, lateId, key, late)));
      expect(lateResults.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
      expect(await db.shipperOrder.findUnique({ where: { id: lateId } })).toMatchObject({
        status: SHIPPER_STATUS.FAILED, endReason: SHIPPER_CUSTOMER_REFUSAL,
        deliveryReceipt: { orderId: lateId, endReason: SHIPPER_CUSTOMER_REFUSAL },
      });
      expect(await db.ledgerTransaction.count({ where: { referenceId: lateId } })).toBe(0);

      for (const goodsXu of [0, 40]) {
        const id = randomUUID();
        const hardDeadline = new Date(deadline + 90_000);
        await db.shipperOrder.create({ data: {
          id, playerId, status: SHIPPER_STATUS.CARRYING, acceptedAt: new Date(deadline - 90_000),
          pickedUpAt: new Date(deadline - 60_000), deadlineAt: new Date(deadline), firstTripReward: shipper.firstTrip,
          offer: {
            id, kind: SHIPPER_KIND.AGRI, minVehicleTier: SHIPPER_VEHICLE_TIER.BICYCLE, vip: false,
            pickupPoi: "cho_troi", dropoffPoi, distanceM: 100, durationSeconds: 90,
            rewardXu: 60 + goodsXu, goodsXu, item: null, xp: shipper.normal.xp, reputation: 5,
          },
        } });
        const board = await service.getBoard(playerId, hardDeadline);
        expect(board.cooldownUntil).toBeNull();
        if (goodsXu) {
          expect(board.active).toMatchObject({ id, status: SHIPPER_STATUS.RETURNING });
          const returnDeadline = new Date(+hardDeadline + 90_000);
          expect((await service.getBoard(playerId, returnDeadline)).active).toBeNull();
        } else {
          expect(board.active).toBeNull();
        }
        expect(await db.shipperOrder.findUnique({ where: { id } })).toMatchObject({
          status: SHIPPER_STATUS.FAILED, endReason: SHIPPER_CUSTOMER_REFUSAL,
        });
        expect(await db.ledgerTransaction.count({ where: { referenceId: id } })).toBe(0);
      }
    }, 30_000);

    it("khóa riêng hàng quán trong túi và trả đúng stack khi hủy", async () => {
      const key = randomUUID();
      const account = await db.account.create({
        data: { email: `${key}@t.dev`, passwordHash: "x" },
      });
      const at = new Date();
      const { id: playerId } = await db.player.create({
        data: {
          accountId: account.id,
          username: key,
          displayName: key,
          level: 18,
          activeVehicle: "bicycle",
          inventoryCapacity: 2,
          vehicles: { create: { kind: "bicycle" } },
          shipperProfile: { create: {
            registeredAt: at, gearIssuedAt: at,
            missionStep: SHIPPER_MISSION.COMPLETE, tutorialStep: SHIPPER_PRACTICE_STEP.COMPLETE,
          } },
        },
      });
      const board = await service.getBoard(playerId, at);
      const quoted = board.offers.find((offer) => offer.kind === SHIPPER_KIND.AGRI && offer.item)!;
      const item = quoted.item!;
      const order = {
        ...quoted, goodsSource: SHIPPER_GOODS_SOURCE.MERCHANT,
        rewardXu: quoted.rewardXu - quoted.goodsXu, goodsXu: 0,
      };
      await db.shipperProfile.update({ where: { playerId }, data: { board: [order] } });
      const definition = await db.itemDefinition.upsert({
        where: { code: item.code }, create: { code: item.code, name: item.name, type: "CROP" }, update: {},
      });
      await db.inventoryItem.create({
        data: { playerId, itemDefinitionId: definition.id, slotIndex: 0, quantity: item.quantity },
      });
      await service.command(playerId, SHIPPER_ACTION.ACCEPT, order.id, randomUUID(), at);
      await db.shipperOrder.update({ where: { id: order.id }, data: { incident: Prisma.DbNull } });
      const pickupAt = new Date(+at + 2_000);
      const point = POIS.find((poi) => poi.code === order.pickupPoi)!;
      const cityVisit = "cargo-visit";
      data.set("presence:" + playerId, JSON.stringify({ ...point.at, zoneId: point.zoneId, cityVisit }));
      const arrival = { status: SHIPPER_STATUS.ACTIVE, waypoint: null };
      const arrive = () => service.command(playerId, SHIPPER_ACTION.ARRIVE, order.id, randomUUID(), pickupAt, undefined, undefined, arrival);
      const take = () => service.command(playerId, SHIPPER_ACTION.HANDOFF, order.id, randomUUID(), pickupAt, { step: SHIPPER_HANDOFF.TAKE });
      await expect(arrive()).rejects.toThrow("Hãy dừng xe đủ thời gian");
      await expect(take()).rejects.toThrow("đã dừng");
      paths.set(shipperPathKey(order.id), Array.from({ length: 5 }, (_, i) => JSON.stringify({
        ...point.at, cityVisit, at: +pickupAt - i * 500, meters: 0,
      })));
      await Promise.all([arrive(), arrive()]);
      expect((await service.getBoard(playerId, pickupAt)).active?.handoff?.actions).toEqual([SHIPPER_HANDOFF.TAKE]);
      const takes = await Promise.allSettled([take(), take()]);
      expect(takes.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
      await arrive();
      expect((await db.shipperOrder.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(SHIPPER_STATUS.CARRYING);
      const inventory = new InventoryService(db, config, redis as RedisTokenService);
      const { bag } = await inventory.list(playerId);
      expect(bag.items).toMatchObject([{ slot: 0, code: item.code, quantity: item.quantity }]);
      expect(bag.deliveryItems).toMatchObject([{ slot: 1, code: item.code, quantity: item.quantity, isTradeable: false }]);
      await expect(inventory.moveItem(playerId, {
        sourceStorage: "INVENTORY", sourceSlot: 1, targetStorage: "INVENTORY", targetSlot: 0,
      }, randomUUID())).rejects.toThrow("Hàng đang giao");
      await expect(db.$transaction((tx) => countInventoryItem(tx, playerId, item.code, true))).resolves.toBe(item.quantity);
      await service.command(playerId, SHIPPER_ACTION.CANCEL, order.id, randomUUID(), pickupAt);
      expect((await inventory.list(playerId)).bag).toEqual({ ...bag, deliveryItems: [] });
    });

    it.each([
      { label: "08:00 cao điểm", hour: 8, peak: true, availableAtDelivery: 100 },
      { label: "15:00 giờ thường", hour: 15, peak: false, availableAtDelivery: 1 },
    ])("khóa người chơi, rollback thiếu hàng và chỉ trả thưởng một lần ($label)", async ({ hour, peak, availableAtDelivery }) => {
      // Realtime trên DB dùng chung quét hạn đơn theo giờ thật, ngoài đồng hồ của test.
      const day = +getGameDayStart() + DAY_MS;
      const at = new Date(day + hour * HOUR_MS);
      const deliveryAt = new Date(+at + 29_000);
      const midnight = new Date(day + DAY_MS);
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
          shipperProfile: { create: {
            registeredAt: at, gearIssuedAt: at,
            missionStep: SHIPPER_MISSION.COMPLETE, tutorialStep: SHIPPER_PRACTICE_STEP.COMPLETE,
          } },
        },
      });
      const playerId = player.id;
      const { data: shipper } = await config.get("shipper");
      const { data: energy } = await config.get("energy");
      const board = await service.getBoard(player.id, at);
      expect(board.demand?.peak).toBe(peak);
      const quoted = board.offers.find(
        (offer) => offer.kind === SHIPPER_KIND.AGRI,
      )!;
      const order = {
        ...quoted, goodsSource: SHIPPER_GOODS_SOURCE.GARDEN,
        rewardXu: quoted.rewardXu - quoted.goodsXu + 37, goodsXu: 37,
      };
      await db.shipperProfile.update({
        where: { playerId },
        data: { board: board.offers.map((offer) => offer.id === order.id ? order : offer) },
      });
      const item = order.item!;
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

      const definition = await db.itemDefinition.upsert({
        where: { code: item.code },
        create: { code: item.code, name: item.name, type: "CROP" },
        update: {},
      });
      const slot = { playerId, itemDefinitionId: definition.id, quantity: item.quantity, slotIndex: 0 };
      await expect(cmd(SHIPPER_ACTION.ACCEPT, order.id)).rejects.toThrow(
        `Túi đồ chưa có đủ ${item.quantity} × ${item.name}`,
      );
      const stocked = await db.inventoryItem.create({ data: slot });
      await db.player.update({ where: { id: playerId }, data: { energy: 0, energyUpdatedAt: at } });
      expect((await service.getBoard(playerId, at)).tired).toBe(true);
      await expect(cmd(SHIPPER_ACTION.ACCEPT, order.id)).rejects.toThrow(SHIPPER_TIRED_MESSAGE);
      expect(await db.shipperOrder.count({ where: { playerId } })).toBe(0);
      await db.player.update({ where: { id: playerId }, data: { energy: 100, energyUpdatedAt: at } });
      const accepts = await Promise.all(
        Array.from({ length: 6 }, () => cmd(SHIPPER_ACTION.ACCEPT, order.id)),
      );
      expect(accepts).toEqual(Array.from({ length: 6 }, () => ({ orderId: order.id })));
      expect(await db.shipperOrder.count({ where: { playerId } })).toBe(1);
      // Giả lập ca đã kết thúc khi đơn còn đang chạy, không phụ thuộc presence Redis thật.
      const shift = await db.shipperShift.create({
        data: { playerId, cityVisit: "test-visit", startedAt: at, endedAt: pickupAt },
      });
      await db.shipperOrder.update({
        where: { id: order.id },
        data: { handoff: Prisma.DbNull, incident: Prisma.DbNull, shiftId: shift.id },
      });
      await expect(cmd(SHIPPER_ACTION.ACCEPT, randomUUID())).rejects.toThrow(
        "đang có đơn",
      );
      await expect(cmd(SHIPPER_ACTION.DELIVER, order.id)).rejects.toThrow(
        "chưa đón",
      );
      standAt(order.pickupPoi, pickupAt);
      await cmd(SHIPPER_ACTION.PICKUP, order.id, randomUUID(), pickupAt);
      await db.inventoryItem.delete({ where: { id: stocked.id } });
      standAt(order.dropoffPoi, deliveryAt);
      await expect(cmd(SHIPPER_ACTION.DELIVER, order.id, randomUUID(), deliveryAt)).rejects.toThrow(
        `Túi đồ chưa có đủ ${item.quantity} × ${item.name}`,
      );
      expect(await db.ledgerTransaction.count({ where: { playerId } })).toBe(0);
      expect(
        await db.shipperOrder.findUnique({ where: { id: order.id } }),
      ).toMatchObject({ status: "CARRYING" });

      await db.inventoryItem.create({ data: slot });
      await expect(cmd(SHIPPER_ACTION.DELIVER, order.id, randomUUID(), deliveryAt)).rejects.toMatchObject(
        { code: "P2025" },
      );
      expect(await db.inventoryItem.count({ where: { playerId } })).toBe(1);
      expect(await db.ledgerTransaction.count({ where: { playerId } })).toBe(0);
      await db.wallet.create({ data: { playerId } });
      await db.player.update({
        where: { id: playerId },
        data: { energy: availableAtDelivery, energyUpdatedAt: deliveryAt },
      });

      const deliveryKeys = Array.from({ length: 6 }, () => randomUUID());
      const result = await Promise.allSettled(
        deliveryKeys.map((key) => cmd(SHIPPER_ACTION.DELIVER, order.id, key, deliveryAt)),
      );
      expect(result.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const replayKey = deliveryKeys[result.findIndex((r) => r.status === "fulfilled")]!;
      const saved = await db.shipperOrder.findUniqueOrThrow({
        where: { id: order.id },
      });
      const receipt = ShipperDeliverySchema.parse(saved.deliveryReceipt);
      expect(saved.deliveryKey).toBe(replayKey);
      data.delete(
        `idempotency:shipper-deliver:${order.id}:${player.id}:${replayKey}`,
      );
      await expect(
        cmd(SHIPPER_ACTION.DELIVER, order.id, replayKey, deliveryAt),
      ).resolves.toEqual(receipt);

      expect(receipt).toMatchObject({
        firstTrip: true,
        xpGained: 94,
        reputationGained: 25,
        stars: 5,
        tipXu: expect.any(Number),
        fareXu: 60,
        bonusXu: 200,
        platformFeeXu: 6,
        rewardXu: 303,
      });
      expect(saved).toMatchObject({ stars: receipt.stars, review: receipt.review });
      expect(saved.fareMultiplier).toBe(board.demand?.multiplier);
      expect(
        await db.ledgerTransaction.count({
          where: { playerId, reason: LedgerReason.SHIPPER_REWARD },
        }),
      ).toBe(1);
      expect(await db.ledgerTransaction.count({
        where: { playerId, reason: LedgerReason.SHIPPER_TIP },
      })).toBe(1);
      expect(await db.ledgerTransaction.count({
        where: { playerId, reason: { in: [LedgerReason.SHIPPER_BONUS, LedgerReason.SHIPPER_PLATFORM_FEE] } },
      })).toBe(2);
      expect((await db.shipperShift.findUniqueOrThrow({ where: { id: shift.id } })).report).toMatchObject({
        completedOrders: 1, fareXu: 60, tipXu: 12, bonusXu: 200,
        platformFeeXu: 6, distanceM: Math.round(order.distanceM), averageStars: 5, netXu: 266,
      });
      expect(await db.inventoryItem.count({ where: { playerId } })).toBe(0);
      const spent = Math.min(shipper.energyPerOrder, availableAtDelivery);
      expect(
        await db.player.findUnique({ where: { id: playerId } }),
      ).toMatchObject({
        currentXp: 94n, reputation: 25,
        energy: availableAtDelivery - spent, hunger: energy.needs.max - spent * energy.needs.hunger.perEnergy,
      });
      expect(
        await db.shipperProfile.findUnique({ where: { playerId } }),
      ).toMatchObject({ reputation: 25, firstTripCompleted: true });
      expect(
        (await service.getBoard(player.id, deliveryAt)).completedToday,
      ).toBe(1);
      const nextBoard = await service.getBoard(player.id, midnight);
      expect(nextBoard.completedToday).toBe(0);
      expect(nextBoard.averageRating).toBe(5);
      await db.player.update({ where: { id: playerId }, data: { energy: 100, energyUpdatedAt: midnight } });
      const merchant = {
        ...order, goodsSource: SHIPPER_GOODS_SOURCE.MERCHANT,
        rewardXu: order.rewardXu - order.goodsXu, goodsXu: 0,
      };
      // Giữ bảng còn hiệu lực khi đơn hết hạn để kiểm tra nhận đơn thay thế.
      const expiring = { ...merchant, id: randomUUID(), durationSeconds: 30 };
      const replacement = { ...merchant, id: randomUUID() };
      await db.shipperProfile.update({
        where: { playerId },
        data: { board: [expiring, replacement] },
      });
      await cmd(SHIPPER_ACTION.ACCEPT, expiring.id, randomUUID(), midnight);
      const expiry = new Date(
        midnight.getTime() + expiring.durationSeconds * 1_000,
      );
      await expect(
        cmd(SHIPPER_ACTION.ACCEPT, expiring.id, randomUUID(), expiry),
      ).rejects.toThrow("Bảng đơn đã đổi");
      await expect(
        cmd(SHIPPER_ACTION.ACCEPT, replacement.id, randomUUID(), expiry),
      ).resolves.toEqual({ orderId: replacement.id });
      expect(
        await db.shipperOrder.findUnique({ where: { id: expiring.id } }),
      ).toMatchObject({ status: "EXPIRED" });
      expect(
        await db.shipperOrder.findUnique({ where: { id: replacement.id } }),
      ).toMatchObject({ status: "ACTIVE" });
      await cmd(SHIPPER_ACTION.CANCEL, replacement.id, randomUUID(), expiry);
    });
  },
);
