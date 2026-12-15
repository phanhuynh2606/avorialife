import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import {
  ApiRoutes,
  SHIPPER_ACTION,
  SHIPPER_CAR_KIND,
  SHIPPER_GOODS_SOURCE,
  SHIPPER_HANDOFF,
  SHIPPER_PROFILE_OP,
  SHIPPER_STATUS,
  ShipperBoardSchema,
  ShipperDeliverySchema,
  ShipperShiftSchema,
  type ShipperAction,
  type ShipperCommand,
  type ShipperHandoffInput,
  type ShipperOffer,
  type ShipperProfileOp,
} from "@avoria/contracts";
import { getDatabaseClient, LedgerReason } from "@avoria/database";
import { shipperPathKey, shipperPracticeId } from "@avoria/domain";
import {
  MAX_LEVEL_CAP,
  POIS,
  SHIPPER_CLASS,
  SHIPPER_GEAR_POI,
  SHIPPER_MISSION,
  SHIPPER_MISSION_STREAK,
  SHIPPER_PRACTICE_PARK,
  SHIPPER_PRACTICE_STEP,
  SHIPPER_REGISTER_POI,
  SHIPPER_VEHICLE_TIER,
  moodXp,
  shipperFareAndFee,
  shipperMissionRoute,
  type Point,
  type ConfigDomain,
} from "@avoria/game-config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ResponseInterceptor } from "../src/common/response.interceptor";
import type { RedisTokenService } from "../src/modules/auth/services/redis-token.service";
import {
  JwtStrategy,
  sessionKey,
} from "../src/modules/auth/strategies/jwt.strategy";
import { GameConfigService } from "../src/modules/game-config/game-config.service";
import { ShipperController } from "../src/modules/shipper/shipper.controller";
import { ShipperService } from "../src/modules/shipper/shipper.service";

describe.skipIf(process.env.RUN_DB_TESTS !== "1")(
  "Luồng Shipper HTTP trên PostgreSQL",
  () => {
    const db = getDatabaseClient();
    const config = new (class extends GameConfigService {
      override async get<D extends ConfigDomain>(
        domain: D,
        version?: number | null,
      ) {
        const published = await super.get(domain, version);
        // Cố định đường đi chính, tình huống và đơn từ vườn có test riêng.
        return domain === "shipper"
          ? {
              ...published,
              data: {
                ...published.data,
                incidentChance: 0,
                gardenOrderShare: 0,
              },
            }
          : published;
      }
    })(db);
    beforeAll(() => config.seedDefaults(), 30_000);
    afterAll(() => db.$disconnect());

    it("chỉ tài xế Ô tô đang lái nhận đơn cồng kềnh và phải chất dỡ đủ lượt", async () => {
      const { data: cfg } = await config.get("shipper");
      const id = randomUUID();
      let now = new Date("2026-12-08T11:00:00.000Z");
      const player = await db.player.create({
        data: {
          account: { create: { email: `${id}@t.dev`, passwordHash: "x" } },
          username: id,
          displayName: id,
          level: MAX_LEVEL_CAP,
          activeVehicle: "car",
          drivingLicenses: ["A1", "B"],
          vehicles: { create: [{ kind: "car" }, { kind: "motorbike" }] },
          wallet: { create: {} },
          shipperProfile: {
            create: {
              registeredAt: now,
              gearIssuedAt: now,
              missionStep: SHIPPER_MISSION.COMPLETE,
              firstTripCompleted: true,
              vehicleClass: SHIPPER_CLASS.MOTO,
            },
          },
        },
      });
      const visit = randomUUID();
      const shift = await db.shipperShift.create({
        data: { playerId: player.id, cityVisit: visit, startedAt: now },
      });
      const route = shipperMissionRoute(SHIPPER_MISSION.M5);
      const offer: ShipperOffer = {
        id,
        kind: SHIPPER_CAR_KIND.BULKY,
        minVehicleTier: SHIPPER_VEHICLE_TIER.CAR,
        vip: false,
        pickupPoi: route.pickupPoi,
        dropoffPoi: route.dropoffPoi,
        distanceM: 300,
        durationSeconds: 300,
        goodsSource: SHIPPER_GOODS_SOURCE.MERCHANT,
        item: null,
        goodsXu: 0,
        rewardXu: 450,
        xp: cfg.normal.xp,
        reputation: cfg.normal.reputation,
        carOrder: { multiplier: 1.8, cargo: "Tủ" },
      };
      await db.shipperOrder.create({
        data: {
          id,
          playerId: player.id,
          shiftId: shift.id,
          status: SHIPPER_STATUS.OFFERED,
          offer,
          acceptedAt: now,
          deadlineAt: new Date(+now + cfg.offerLeaseSeconds * 1000),
          firstTripReward: cfg.firstTrip,
        },
      });
      let vehicle: string | null = "car";
      let sampledVehicle: string | null = "car";
      let point = POIS.find(({ code }) => code === route.pickupPoi)!.at;
      const redis = {
        get: async (key: string) =>
          key === `presence:${player.id}`
            ? JSON.stringify({ cityVisit: visit, zoneId: "city", vehicle })
            : null,
        set: async () => true,
        del: async () => undefined,
        readHash: async () => ({}),
        readList: async (key: string) =>
          key !== shipperPathKey(id)
            ? []
            : Array.from({ length: cfg.arrivalBufferSize }, (_, i) =>
                JSON.stringify({
                  ...point,
                  cityVisit: visit,
                  vehicle: sampledVehicle,
                  at: +now - i * cfg.arrivalSampleMs,
                  meters: 0,
                }),
              ),
      } as unknown as RedisTokenService;
      const service = new ShipperService(db, config, redis);
      const command = (action: ShipperAction, handoff?: ShipperHandoffInput) =>
        service.command(player.id, action, id, randomUUID(), now, handoff);
      const pass = (seconds: number) => {
        now = new Date(+now + seconds * 1000);
      };
      await expect(command(SHIPPER_ACTION.ACCEPT)).rejects.toThrow("Hạng Ô tô");
      await db.shipperProfile.update({
        where: { playerId: player.id },
        data: { vehicleClass: SHIPPER_CLASS.CAR },
      });
      vehicle = null;
      await expect(command(SHIPPER_ACTION.ACCEPT)).rejects.toThrow(
        "đang lái ô tô",
      );
      vehicle = "motorbike";
      await db.player.update({
        where: { id: player.id },
        data: { activeVehicle: vehicle },
      });
      await expect(command(SHIPPER_ACTION.ACCEPT)).rejects.toThrow("chọn ô tô");
      vehicle = "car";
      await db.player.update({
        where: { id: player.id },
        data: { activeVehicle: vehicle },
      });
      await command(SHIPPER_ACTION.ACCEPT);
      const booked = await db.shipperOrder.findUniqueOrThrow({ where: { id } });

      const H = SHIPPER_HANDOFF;
      const handoff = (input: ShipperHandoffInput) =>
        command(SHIPPER_ACTION.HANDOFF, input);
      for (const dropoff of [false, true]) {
        point = POIS.find(
          ({ code }) => code === (dropoff ? route.dropoffPoi : route.pickupPoi),
        )!.at;
        pass(cfg.arrivalHoldSeconds);
        await command(SHIPPER_ACTION.ARRIVE);
        await expect(
          command(dropoff ? SHIPPER_ACTION.DELIVER : SHIPPER_ACTION.PICKUP),
        ).rejects.toThrow("thao tác giao nhận");
        await expect(handoff({ step: H.CAR_READY })).rejects.toThrow(
          "chưa đến lượt",
        );
        const step = dropoff ? H.UNLOAD_BULKY : H.LOAD_BULKY;
        await expect(handoff({ step, index: 1 })).rejects.toThrow();
        await handoff({ step, index: 0 });
        await expect(handoff({ step, index: 1 })).rejects.toThrow("Hãy chờ");
        pass(cfg.carOrders.bulkySeconds);
        sampledVehicle = null;
        await expect(handoff({ step, index: 1 })).rejects.toThrow(
          "dừng xe đủ thời gian",
        );
        sampledVehicle = "car";
        await expect(handoff({ step, index: 0 })).rejects.toThrow(
          "đã được ghi nhận",
        );
        await handoff({ step, index: 1 });
        await expect(handoff({ step: H.CAR_READY })).rejects.toThrow("Hãy chờ");
        pass(cfg.carOrders.bulkySeconds);
        const result = await handoff({ step: H.CAR_READY });
        if (dropoff) {
          const receipt = ShipperDeliverySchema.parse(result);
          expect(receipt.xpConvertedToReputation).toBe(receipt.xpGained);
          const after = await db.player.findUniqueOrThrow({
            where: { id: player.id },
          });
          expect(after.currentXp).toBe(player.currentXp);
          expect(after.reputation - player.reputation).toBe(
            receipt.reputationGained + receipt.xpGained,
          );
          const gross = offer.rewardXu * booked.fareMultiplier!;
          expect(receipt).toMatchObject(
            shipperFareAndFee(gross, 1, cfg.platformFeePct),
          );
          const { data: energy } = await config.get("energy");
          expect(receipt.xpGained).toBe(
            moodXp(cfg.normal.xp, player.mood, player.level, energy.needs),
          );
        }
      }
    });

    it("đăng ký, chạy thử, hoàn tất M1–M4 và giao đơn thường trong ca mới", async () => {
      const { data: cfg } = await config.get("shipper");
      const key = randomUUID();
      const player = await db.player.create({
        data: {
          account: { create: { email: `${key}@t.dev`, passwordHash: "x" } },
          username: key,
          displayName: key,
          level: cfg.unlockLevel,
          activeVehicle: "bicycle",
          vehicles: { create: { kind: "bicycle" } },
          wallet: { create: { gold: BigInt(cfg.registrationFeeXu) } },
        },
      });
      const cityVisit = randomUUID();
      const data = new Map([[sessionKey(player.accountId), cityVisit]]);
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
        async del(key: string) {
          data.delete(key);
        },
        async readList(key: string) {
          return paths.get(key) ?? [];
        },
        async readHash() {
          return {};
        },
      } satisfies Pick<
        RedisTokenService,
        "get" | "set" | "del" | "readList" | "readHash"
      >;
      const service = new ShipperService(
        db,
        config,
        redis as RedisTokenService,
      );
      const secret = randomUUID();
      vi.stubEnv("JWT_ACCESS_SECRET", secret);
      class FixtureModule {}
      Module({
        controllers: [ShipperController],
        providers: [
          { provide: ShipperService, useValue: service },
          {
            provide: JwtStrategy,
            useFactory: () => new JwtStrategy(redis as RedisTokenService),
          },
        ],
      })(FixtureModule);
      const app = await NestFactory.create(FixtureModule, { logger: false });
      app.useGlobalInterceptors(new ResponseInterceptor());
      try {
        await app.listen(0, "127.0.0.1");
        const token = new JwtService({ secret }).sign({
          sub: player.accountId,
          playerId: player.id,
          username: player.username,
          sid: cityVisit,
        });
        const base = `${await app.getUrl()}/${ApiRoutes.SHIPPER.BASE}`;
        const savePresence = (point: Point, zoneId: string, mounted = true) => {
          data.set(
            `presence:${player.id}`,
            JSON.stringify({
              ...point,
              zoneId,
              cityVisit,
              vehicle: mounted ? player.activeVehicle : null,
            }),
          );
        };
        const saveStop = (id: string, point: Point) => {
          paths.set(
            shipperPathKey(id),
            Array.from(
              {
                length:
                  1 +
                  Math.ceil(
                    (cfg.arrivalHoldSeconds * 1000) / cfg.arrivalSampleMs,
                  ),
              },
              (_, i) =>
                JSON.stringify({
                  ...point,
                  cityVisit,
                  at: Date.now() - i * cfg.arrivalSampleMs,
                  meters: 0,
                }),
            ),
          );
        };
        const request = (path: string, body?: object) =>
          fetch(base + path, {
            method: body ? "POST" : "GET",
            headers: {
              authorization: `Bearer ${token}`,
              "content-type": "application/json",
              "idempotency-key": randomUUID(),
            },
            body: body ? JSON.stringify(body) : undefined,
          });
        const send = async (
          path: string,
          body?: object,
          status = body ? 201 : 200,
        ): Promise<unknown> => {
          const response = await request(path, body);
          const result = await response.json();
          expect(response.status, JSON.stringify(result)).toBe(status);
          return status < 400 ? result.data : result.message;
        };
        const board = async () => ShipperBoardSchema.parse(await send(""));
        const profile = (op: ShipperProfileOp) => send(`/profile/${op}`, {});
        const shift = async (receiving: boolean) =>
          ShipperShiftSchema.parse(await send("/shift", { receiving }));
        const command = (
          action: ShipperAction,
          orderId: string,
          details: Partial<ShipperCommand> = {},
          status = 201,
        ) => send(`/${action}`, { orderId, ...details }, status);
        const poi = (code: string) =>
          POIS.find((entry) => entry.code === code)!;
        const arrive = async (offer: ShipperOffer, dropoff: boolean) => {
          const destination = poi(dropoff ? offer.dropoffPoi : offer.pickupPoi);
          const parking = dropoff
            ? destination.shipperDoor?.parking
            : undefined;
          vi.setSystemTime(Date.now() + cfg.arrivalHoldSeconds * 1000);
          savePresence(parking ?? destination.at, destination.zoneId);
          saveStop(offer.id, parking ?? destination.at);
          await command(SHIPPER_ACTION.ARRIVE, offer.id, {
            arrival: {
              status: dropoff ? SHIPPER_STATUS.CARRYING : SHIPPER_STATUS.ACTIVE,
              waypoint: null,
            },
          });
          if (parking) {
            savePresence(destination.at, destination.zoneId, false);
            saveStop(offer.id, destination.at);
          }
        };
        const handoff = async (offer: ShipperOffer, dropoff: boolean) => {
          await arrive(offer, dropoff);
          if (offer.mission === SHIPPER_MISSION.M1 && !dropoff) {
            await expect(
              command(
                SHIPPER_ACTION.HANDOFF,
                offer.id,
                {
                  handoff: { step: SHIPPER_HANDOFF.STRAP },
                },
                400,
              ),
            ).resolves.toBe("Thao tác này chưa đến lượt.");
            expect((await board()).active?.handoff?.inspected).toBe(0);
          }
          for (let i = 0; i < cfg.goodsQuantity * 2 + 4; i++) {
            const { active } = await board();
            const step = active?.handoff?.actions[0];
            expect(step).toBeDefined();
            const view = active!.handoff!;
            let input: ShipperHandoffInput;
            switch (step) {
              case SHIPPER_HANDOFF.INSPECT:
                input = { step, index: view.inspected! };
                break;
              case SHIPPER_HANDOFF.MATCH:
                vi.setSystemTime(view.readyAt!);
                saveStop(offer.id, poi(offer.pickupPoi).at);
                input = { step, index: view.choices!.indexOf(view.ticket!) };
                break;
              case SHIPPER_HANDOFF.PIN:
                input = { step, pin: view.pin! };
                break;
              default:
                input = { step: step! };
            }
            const result = await command(SHIPPER_ACTION.HANDOFF, offer.id, {
              handoff: input,
            });
            const receipt = ShipperDeliverySchema.safeParse(result);
            if (dropoff && receipt.success) return receipt.data;
            if (
              !dropoff &&
              (await board()).active?.status === SHIPPER_STATUS.CARRYING
            )
              return;
          }
          throw new Error("Chặng giao nhận chưa hoàn tất");
        };

        vi.useFakeTimers({ toFake: ["Date"] });
        expect((await fetch(base)).status).toBe(401);
        expect(await board()).toMatchObject({
          registered: false,
          gearIssued: false,
          active: null,
        });
        const office = poi(SHIPPER_REGISTER_POI);
        savePresence(office.at, office.zoneId, false);
        await profile(SHIPPER_PROFILE_OP.REGISTER);
        expect(await board()).toMatchObject({
          registered: true,
          gearIssued: false,
        });
        expect(
          await db.wallet.findUniqueOrThrow({ where: { playerId: player.id } }),
        ).toMatchObject({ gold: 0n });

        const shop = poi(SHIPPER_GEAR_POI);
        savePresence(shop.at, shop.zoneId, false);
        await profile(SHIPPER_PROFILE_OP.GEAR);
        expect(await board()).toMatchObject({
          gearIssued: true,
          practice: { step: SHIPPER_PRACTICE_STEP.MOUNT },
        });
        savePresence(shop.at, shop.zoneId);
        await profile(SHIPPER_PROFILE_OP.PRACTICE);
        expect((await board()).practice?.step).toBe(
          SHIPPER_PRACTICE_STEP.DRIVE,
        );
        savePresence(SHIPPER_PRACTICE_PARK, shop.zoneId);
        saveStop(shipperPracticeId(player.id), SHIPPER_PRACTICE_PARK);
        await profile(SHIPPER_PROFILE_OP.PRACTICE);
        expect((await board()).practice?.step).toBe(SHIPPER_PRACTICE_STEP.PARK);
        await profile(SHIPPER_PROFILE_OP.PRACTICE);
        expect((await board()).practice?.step).toBe(SHIPPER_PRACTICE_STEP.APP);
        const training = await shift(true);
        expect(
          await db.shipperProfile.findUniqueOrThrow({
            where: { playerId: player.id },
          }),
        ).toMatchObject({ tutorialStep: SHIPPER_PRACTICE_STEP.COMPLETE });

        for (const mission of [
          SHIPPER_MISSION.M1,
          SHIPPER_MISSION.M2,
          ...Array<number>(SHIPPER_MISSION_STREAK.count).fill(
            SHIPPER_MISSION.M3,
          ),
          SHIPPER_MISSION.M4,
        ]) {
          const { offers, onboarding } = await board();
          expect(onboarding?.mission).toBe(mission);
          const offer = offers.find((entry) => entry.mission === mission)!;
          await command(SHIPPER_ACTION.ACCEPT, offer.id);
          await handoff(offer, false);
          expect((await handoff(offer, true))?.stars).toBeGreaterThanOrEqual(
            SHIPPER_MISSION_STREAK.stars,
          );
          savePresence(shop.at, shop.zoneId);
        }
        const trainingReport = await shift(false);
        expect(trainingReport).toMatchObject({
          id: training.id,
          endedAt: expect.any(String),
          completedOrders: SHIPPER_MISSION_STREAK.count + 3,
        });
        expect(trainingReport.netXu).toBeGreaterThan(0);
        expect((await board()).onboarding).toMatchObject({
          mission: SHIPPER_MISSION.M5,
          cargoBoxSkin: expect.any(String),
        });

        const regular = await shift(true);
        const wallet = () =>
          db.wallet.findUniqueOrThrow({ where: { playerId: player.id } });
        const before = await wallet();
        const offers = (await board()).offers.filter(
          (entry) =>
            entry.mission === undefined &&
            entry.goodsSource === SHIPPER_GOODS_SOURCE.MERCHANT,
        );
        const [first, second] = offers;
        expect(first?.id).toBeDefined();
        expect(second?.id).toBeDefined();
        const accept = async ({ id }: ShipperOffer) => {
          const response = await request(`/${SHIPPER_ACTION.ACCEPT}`, {
            orderId: id,
          });
          await response.json();
          return response.status;
        };
        const statuses = await Promise.all([accept(first!), accept(second!)]);
        expect([...statuses].sort()).toEqual([201, 409]);
        const offer = offers[statuses.indexOf(201)]!;
        expect(
          await db.shipperOrder.findMany({
            where: { playerId: player.id, id: { in: [first!.id, second!.id] } },
            select: { id: true },
          }),
        ).toEqual([{ id: offer.id }]);
        await handoff(offer, false);
        const receipt = await handoff(offer, true);
        expect(receipt?.rewardXu).toBeGreaterThan(0);
        const report = await shift(false);
        expect(report).toMatchObject({
          id: regular.id,
          endedAt: expect.any(String),
          completedOrders: 1,
          fuelXu: 0,
          netXu: receipt?.rewardXu,
        });
        const entries = await db.ledgerEntry.findMany({
          where: {
            currency: "GOLD",
            transaction: {
              playerId: player.id,
              referenceType: "shipper",
              referenceId: offer.id,
            },
          },
        });
        const paid = entries.reduce(
          (sum, entry) =>
            sum + (entry.direction === "CREDIT" ? entry.amount : -entry.amount),
          0n,
        );
        expect(paid).toBe(BigInt(report.netXu));
        expect((await wallet()).gold - before.gold).toBe(paid);
        expect(
          await db.ledgerTransaction.count({
            where: { playerId: player.id, reason: LedgerReason.SHIPPER_REWARD },
          }),
        ).toBe(SHIPPER_MISSION_STREAK.count + 4);
      } finally {
        vi.useRealTimers();
        vi.unstubAllEnvs();
        await app.close();
      }
    }, 30_000);
  },
);
