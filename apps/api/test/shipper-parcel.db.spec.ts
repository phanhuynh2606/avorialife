import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  SHIPPER_ACTION,
  SHIPPER_HANDOFF,
  ShipperDeliverySchema,
} from "@avoria/contracts";
import { getDatabaseClient, sweepShipperParcels } from "@avoria/database";
import { shipperParcelRoute, shipperPathKey } from "@avoria/domain";
import {
  POIS,
  SHIPPER_MISSION,
  SHIPPER_PRACTICE_STEP,
  SHIPPER_VEHICLE_TIER,
  type ConfigDomain,
  type Point,
} from "@avoria/game-config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { RedisTokenService } from "../src/modules/auth/services/redis-token.service";
import { GameConfigService } from "../src/modules/game-config/game-config.service";
import { ShipperParcelService } from "../src/modules/shipper/shipper-parcel.service";
import { ShipperService } from "../src/modules/shipper/shipper.service";

describe.skipIf(process.env.RUN_DB_TESTS !== "1")(
  "Gửi quà Crab trên PostgreSQL",
  () => {
    const db = getDatabaseClient();
    const config = new (class extends GameConfigService {
      override async get<D extends ConfigDomain>(
        domain: D,
        version?: number | null,
      ) {
        const value = await super.get(domain, version);
        return domain === "shipper"
          ? { ...value, data: { ...value.data, incidentChance: 0 } }
          : value;
      }
    })(db);
    beforeAll(() => config.seedDefaults(), 30_000);
    afterAll(() => db.$disconnect());

    async function fixture() {
      const start = new Date("2026-12-08T02:00:00.000Z");
      const { data: cfg } = await config.get("shipper");
      const makePlayer = (gold = 0n) => {
        const id = randomUUID();
        return db.player.create({
          data: {
            id,
            level: 30,
            username: id,
            displayName: id,
            account: { create: { email: `${id}@test.dev`, passwordHash: "x" } },
            wallet: { create: { gold } },
            home: { create: {} },
            activeVehicle: "bicycle",
            vehicles: { create: { kind: "bicycle" } },
          },
        });
      };
      const initialXu = 10_000n;
      const [sender, recipient, driver] = await Promise.all([
        makePlayer(initialXu),
        makePlayer(),
        makePlayer(),
      ]);
      const [playerAId, playerBId] = [sender.id, recipient.id].sort() as [
        string,
        string,
      ];
      await db.friendship.create({
        data: {
          playerAId,
          playerBId,
          requestedBy: sender.id,
          state: "ACCEPTED",
        },
      });
      const code = `test-carrot-${sender.id}`;
      await db.inventoryItem.create({
        data: {
          player: { connect: { id: sender.id } },
          slotIndex: 0,
          quantity: 10,
          itemDefinition: { create: { code, name: "Cà rốt", type: "CROP" } },
        },
      });
      await db.shipperProfile.create({
        data: {
          playerId: driver.id,
          registeredAt: start,
          gearIssuedAt: start,
          firstTripCompleted: true,
          missionStep: SHIPPER_MISSION.COMPLETE,
          tutorialStep: SHIPPER_PRACTICE_STEP.COMPLETE,
        },
      });
      const cityVisit = randomUUID();
      await db.shipperShift.create({
        data: { playerId: driver.id, cityVisit },
      });
      const { data: vehicles } = await config.get("vehicles");
      const speed = vehicles[SHIPPER_VEHICLE_TIER.MOTORBIKE]!.speed;
      const pickup = POIS.find(({ at }) =>
        shipperParcelRoute(at, cfg, speed),
      )!.at;
      const route = shipperParcelRoute(pickup, cfg, speed)!;
      const paths = new Map<string, string[]>();
      const visits = new Map([
        [
          sender.id,
          {
            ...pickup,
            zoneId: "city",
            cityVisit: randomUUID(),
            vehicle: "bicycle",
          },
        ],
        [
          driver.id,
          { ...pickup, zoneId: "city", cityVisit, vehicle: "bicycle" },
        ],
      ]);
      const redis = {
        get: async (key: string) =>
          key.startsWith("presence:") && visits.has(key.slice(9))
            ? JSON.stringify(visits.get(key.slice(9)))
            : null,
        set: async () => true,
        del: async () => undefined,
        readHash: async () => ({}),
        readList: async (key: string) => paths.get(key) ?? [],
      } as unknown as RedisTokenService;
      const parcels = new ShipperParcelService(db, config, redis);
      const shipper = new ShipperService(db, config, redis);
      const place = (key = randomUUID(), now = start) =>
        parcels.place(
          sender.id,
          {
            itemCode: code,
            recipientId: recipient.id,
            maxTotalXu: route.fareXu + route.feeXu,
          },
          key,
          now,
        );
      const gold = async (playerId: string) =>
        (await db.wallet.findUniqueOrThrow({ where: { playerId } })).gold;
      const quantity = async () =>
        (await db.inventoryItem.findFirst({ where: { playerId: sender.id } }))
          ?.quantity;
      const mail = (id: string) =>
        db.mail.findMany({ where: { dedupeKey: `shipper-parcel:${id}` } });
      function stop(id: string, point: Point, now: Date) {
        paths.set(
          shipperPathKey(id),
          Array.from({ length: cfg.arrivalBufferSize }, (_, i) =>
            JSON.stringify({
              ...point,
              at: +now - i * cfg.arrivalSampleMs,
              meters: 0,
              cityVisit,
              vehicle: "bicycle",
            }),
          ),
        );
      }
      return {
        sender,
        recipient,
        driver,
        route,
        place,
        gold,
        quantity,
        mail,
        stop,
        cfg,
        initialXu,
        start,
        parcels,
        shipper,
        visits,
      };
    }

    it("thu đúng một lần và hủy song song chỉ hoàn cước cùng món một lần", async () => {
      const f = await fixture();
      const key = randomUUID();
      const [a, b] = await Promise.all([f.place(key), f.place(key)]);
      expect(a.id).toBe(b.id);
      expect(await f.quantity()).toBe(9);
      expect(await f.gold(f.sender.id)).toBe(
        f.initialXu - BigInt(a.fareXu + a.feeXu),
      );
      await Promise.all([
        f.parcels.cancel(f.sender.id, a.id, f.start),
        f.parcels.cancel(f.sender.id, a.id, f.start),
      ]);
      expect(await f.gold(f.sender.id)).toBe(f.initialXu - BigInt(a.feeXu));
      expect(await f.quantity()).toBe(10);
      expect(
        await db.ledgerTransaction.count({ where: { referenceId: a.id } }),
      ).toBe(2);
    });

    it("đơn không có người nhận chỉ chuyển vào Hộp thư sau thời gian BOT chạy và thắng mọi retry", async () => {
      const f = await fixture();
      const order = await f.place();
      const due = new Date(Date.parse(order.offerUntil) + f.route.botTravelMs);
      await sweepShipperParcels(db, new Date(+due - 1));
      expect(await f.mail(order.id)).toHaveLength(0);
      await Promise.all([
        sweepShipperParcels(db, due),
        sweepShipperParcels(db, due),
      ]);
      const messages = await f.mail(order.id);
      expect(messages).toHaveLength(1);
      expect(messages[0]).toMatchObject({
        playerId: f.recipient.id,
        title: "Shipper Crab đã giao",
        attachments: { items: [{ name: "Cà rốt", quantity: 1 }] },
      });
      expect(await f.gold(f.sender.id)).toBe(
        f.initialXu - BigInt(order.fareXu + order.feeXu),
      );
    });

    it("hiện đơn trong ca, giao qua hai thẻ chặng, lưu sao và trả đúng cước", async () => {
      const f = await fixture();
      const parcel = await f.place();
      const action = SHIPPER_ACTION;
      let now = f.start;
      const command = (
        step: (typeof action)[keyof typeof action],
        gesture?: {
          step: typeof SHIPPER_HANDOFF.TAKE | typeof SHIPPER_HANDOFF.GIVE;
        },
      ) =>
        f.shipper.command(
          f.driver.id,
          step,
          parcel.id,
          randomUUID(),
          now,
          gesture,
        );
      expect(
        (await f.shipper.getBoard(f.driver.id, now)).offers.map(({ id }) => id),
      ).toContain(parcel.id);
      await command(action.ACCEPT);
      for (const [point, step] of [
        [f.visits.get(f.sender.id)!, SHIPPER_HANDOFF.TAKE],
        [f.route.dropoff, SHIPPER_HANDOFF.GIVE],
      ] as const) {
        now = new Date(
          +now + f.cfg.arrivalHoldSeconds * 1000 + f.cfg.arrivalSampleMs,
        );
        f.stop(parcel.id, point, now);
        await command(action.ARRIVE);
        const result = await command(action.HANDOFF, { step });
        if (step === SHIPPER_HANDOFF.GIVE)
          expect(ShipperDeliverySchema.parse(result)).toMatchObject({
            fareXu: parcel.fareXu,
            rewardXu: parcel.fareXu,
            stars: expect.any(Number),
          });
      }
      expect(await f.gold(f.driver.id)).toBe(BigInt(parcel.fareXu));
      expect(await f.mail(parcel.id)).toEqual([
        expect.objectContaining({ playerId: f.recipient.id }),
      ]);
    });

    it("chặn người gửi, người nhận và lượt thứ tư trong ngày Việt Nam; hủy tiếp tục chuyển BOT", async () => {
      const f = await fixture();
      let now = f.start;
      const A = SHIPPER_ACTION;
      for (let i = 0; i < f.cfg.parcel.pairDailyLimit; i++) {
        const parcel = await f.place(randomUUID(), now);
        for (const { id } of [f.sender, f.recipient])
          await expect(
            f.shipper.command(id, A.ACCEPT, parcel.id, randomUUID(), now),
          ).rejects.toThrow("mình gửi hoặc nhận");
        await f.shipper.command(
          f.driver.id,
          A.ACCEPT,
          parcel.id,
          randomUUID(),
          now,
        );
        await f.shipper.command(
          f.driver.id,
          A.CANCEL,
          parcel.id,
          randomUUID(),
          now,
        );
        await sweepShipperParcels(db, now);
        const due = new Date(+now + f.route.botTravelMs);
        await sweepShipperParcels(db, due);
        expect(await f.mail(parcel.id)).toEqual([
          expect.objectContaining({ title: "Shipper Crab đã giao" }),
        ]);
        now = new Date(+due + f.cfg.cancelCooldownSeconds * 1000);
      }
      const extra = await f.place(randomUUID(), now);
      await expect(
        f.shipper.command(f.driver.id, A.ACCEPT, extra.id, randomUUID(), now),
      ).rejects.toThrow("đủ số đơn");
      expect(await f.gold(f.driver.id)).toBe(0n);
      const nextDay = new Date("2026-12-08T17:00:00.000Z");
      const next = await f.place(randomUUID(), nextDay);
      await expect(
        f.shipper.command(
          f.driver.id,
          A.ACCEPT,
          next.id,
          randomUUID(),
          nextDay,
        ),
      ).resolves.toEqual({ orderId: next.id });
    });

    it("khóa cùng dòng đơn khi người gửi hủy đúng lúc tài xế nhận", async () => {
      const f = await fixture();
      const order = await f.place();
      const [accepted, cancelled] = await Promise.allSettled([
        f.shipper.command(
          f.driver.id,
          SHIPPER_ACTION.ACCEPT,
          order.id,
          randomUUID(),
          f.start,
        ),
        f.parcels.cancel(f.sender.id, order.id, f.start),
      ]);
      expect(
        [accepted, cancelled].filter(({ status }) => status === "fulfilled"),
      ).toHaveLength(1);
      const didCancel = cancelled.status === "fulfilled";
      const row = await db.shipperParcel.findUniqueOrThrow({
        where: { id: order.id },
      });
      expect(row.orderId).toBe(didCancel ? null : order.id);
      expect(await f.quantity()).toBe(didCancel ? 10 : 9);
      expect(await f.gold(f.sender.id)).toBe(
        f.initialXu - BigInt(order.feeXu + (didCancel ? 0 : order.fareXu)),
      );
    });
  },
);
