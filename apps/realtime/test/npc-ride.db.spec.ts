import { randomUUID } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import jwt from "jsonwebtoken";
import { io, type Socket } from "socket.io-client";
import { afterAll, describe, expect, it, vi } from "vitest";
import {
  REALTIME_PROTOCOL_VERSION,
  RealtimeEvents,
  RIDE_DESTINATION,
  RIDE_MODE,
  RIDE_PHASE,
  SHIPPER_STATUS,
  type RideDriver,
  type RideQuote,
  type RideReply,
  type RideState,
  type ZoneSnapshotEvent,
} from "@avoria/contracts";
import {
  bookNpcRide,
  createDatabaseClient,
  npcRideEligibility,
  settleNpcRide,
} from "@avoria/database";
import { npcRideFare, npcRideRoute } from "@avoria/domain";
import {
  CITY_MAP_POIS,
  cityCurbStop,
  DEFAULT_GAMEPLAY_CONFIG,
  SHIPPER_CONFIG,
  SPAWN_POINT,
} from "@avoria/game-config";
import { createMemoryChatRateLimiter } from "../src/chat-rate-limiter";
import { createRealtimeServer, presenceKey } from "../src/server";

const url = new URL(process.env.DATABASE_URL ?? "postgresql://localhost");
const run =
  process.env.RUN_DB_TESTS === "1" &&
  ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
const config = SHIPPER_CONFIG.npcRide;
const beforeMidnight = new Date("2026-12-07T16:59:59Z");
const midnight = new Date("2026-12-07T17:00:00Z");

describe.skipIf(!run)("Crab NPC với PostgreSQL", () => {
  const db = createDatabaseClient();
  afterAll(() => db.$disconnect());

  async function makePlayer(level = 16, gold = 1000n) {
    const suffix = randomUUID().slice(0, 10);
    const acc = await db.account.create({
      data: {
        email: `crab-${suffix}@test.local`,
        passwordHash: "test",
        player: {
          create: {
            username: `crab_${suffix}`,
            displayName: `Crab ${suffix}`,
            level,
            wallet: { create: { gold } },
          },
        },
      },
      include: { player: true },
    });
    return acc.player!.id;
  }
  const ride = (playerId: string, now = beforeMidnight) => ({
    id: randomUUID(),
    playerId,
    config,
    mode: RIDE_MODE.DRIVER,
    quotedFree: false,
    fareXu: npcRideFare(400, config),
    now,
    expiresAt: new Date(+now + 60_000),
  });
  const balance = async (playerId: string) =>
    (await db.wallet.findUniqueOrThrow({ where: { playerId } })).gold;

  it("dùng đúng 3 lượt miễn phí và làm mới vào 00:00 UTC+7", async () => {
    const playerId = await makePlayer(15);
    for (let i = 3; i > 0; i--) {
      expect(
        await npcRideEligibility(db, playerId, beforeMidnight, config),
      ).toBe(i);
      const next = ride(playerId);
      await bookNpcRide(db, { ...next, quotedFree: true });
      await settleNpcRide(db, playerId, next.id, beforeMidnight, 0, null);
    }
    expect(await npcRideEligibility(db, playerId, beforeMidnight, config)).toBe(
      0,
    );
    expect(await npcRideEligibility(db, playerId, midnight, config)).toBe(3);
    await bookNpcRide(db, {
      ...ride(playerId, midnight),
      mode: RIDE_MODE.INSTANT,
      fareXu: 600,
    });
    expect(await balance(playerId)).toBe(400n);
    expect(await npcRideEligibility(db, playerId, midnight, config)).toBe(3);
  });

  it("chỉ hoàn lượt miễn phí hoặc toàn bộ cước khi hệ thống gián đoạn, client disconnect giữ luật cũ", async () => {
    const freePlayer = await makePlayer(10);
    const freeRide = { ...ride(freePlayer), quotedFree: true, fareXu: 0 };
    await bookNpcRide(db, freeRide);
    expect(await npcRideEligibility(db, freePlayer, beforeMidnight, config)).toBe(2);
    await Promise.all([
      settleNpcRide(db, freePlayer, freeRide.id, midnight, 0, null, true),
      settleNpcRide(db, freePlayer, freeRide.id, midnight, 0, null, true),
    ]);
    expect(await npcRideEligibility(db, freePlayer, beforeMidnight, config)).toBe(3);
    expect(await db.npcRide.findUniqueOrThrow({ where: { id: freeRide.id } })).toMatchObject({
      free: true,
      freeRefunded: true,
      refundedXu: 0,
    });

    const clientPlayer = await makePlayer(10);
    const clientRide = { ...ride(clientPlayer), quotedFree: true, fareXu: 0 };
    await bookNpcRide(db, clientRide);
    const cooldownAt = new Date(+midnight + config.rideCancelCooldownSeconds * 1000);
    await settleNpcRide(db, clientPlayer, clientRide.id, midnight, 0, cooldownAt);
    expect(await db.npcRide.count({ where: { playerId: clientPlayer, free: true, freeRefunded: false } })).toBe(1);
    expect(await db.npcRide.findUniqueOrThrow({ where: { id: clientRide.id } })).toMatchObject({
      freeRefunded: false,
      cooldownAt,
    });

    const paidPlayer = await makePlayer();
    const paidRide = ride(paidPlayer);
    await bookNpcRide(db, paidRide);
    await Promise.all([
      settleNpcRide(db, paidPlayer, paidRide.id, midnight, 0, null, true),
      settleNpcRide(db, paidPlayer, paidRide.id, midnight, 0, null, true),
    ]);
    expect(await balance(paidPlayer)).toBe(1000n);
    expect(await db.npcRide.findUniqueOrThrow({ where: { id: paidRide.id } })).toMatchObject({
      freeRefunded: false,
      refundedXu: paidRide.fareXu,
    });
    expect(await db.ledgerTransaction.count({ where: { playerId: paidPlayer, reason: "NPC_RIDE_REFUND" } })).toBe(1);
  });

  it("trừ tiền đúng một lần, hoàn một lần theo quãng đã đi và chặn đặt lại trong thời gian chờ", async () => {
    const playerId = await makePlayer();
    const trip = ride(playerId);
    const [first, retry, other] = await Promise.allSettled([
      bookNpcRide(db, trip),
      bookNpcRide(db, trip),
      bookNpcRide(db, { ...trip, id: randomUUID() }),
    ]);
    const results = [first, retry, other];
    expect(
      results.filter(
        (result) => result.status === "fulfilled" && result.value !== null,
      ),
    ).toHaveLength(1);
    const open = await db.npcRide.findFirstOrThrow({
      where: { playerId, endedAt: null },
    });
    expect(await balance(playerId)).toBe(700n);
    const cooldown = new Date(
      +midnight + config.rideCancelCooldownSeconds * 1000,
    );
    await Promise.all(
      [0, 1].map(() =>
        settleNpcRide(
          db,
          playerId,
          open.id,
          midnight,
          npcRideFare(150, config),
          cooldown,
        ),
      ),
    );
    expect(await balance(playerId)).toBe(825n);
    expect(
      await db.ledgerTransaction.count({
        where: { playerId, reason: "NPC_RIDE_FARE" },
      }),
    ).toBe(1);
    expect(
      await db.ledgerTransaction.count({
        where: { playerId, reason: "NPC_RIDE_REFUND" },
      }),
    ).toBe(1);
    await expect(bookNpcRide(db, ride(playerId, midnight))).rejects.toThrow(
      "thời gian chờ",
    );
  });

  it("không đặt được khi có đơn Crab hoặc đang thi", async () => {
    const playerId = await makePlayer();
    const order = await db.shipperOrder.create({
      data: {
        id: randomUUID(),
        playerId,
        offer: {},
        firstTripReward: {},
        acceptedAt: beforeMidnight,
        deadlineAt: midnight,
      },
    });
    await expect(bookNpcRide(db, ride(playerId))).rejects.toThrow(
      "đơn Crab hoặc bài thi",
    );
    await db.shipperOrder.update({
      where: { id: order.id },
      data: { status: SHIPPER_STATUS.COMPLETED },
    });
    await db.drivingExamAttempt.create({
      data: { playerId, license: "A1", requestKey: randomUUID(), snapshot: {} },
    });
    await expect(bookNpcRide(db, ride(playerId))).rejects.toThrow(
      "đơn Crab hoặc bài thi",
    );
    expect(await balance(playerId)).toBe(1000n);
  });

  it("chặn báo giá khi đang lái, phát xe cho người gần và chốt cước khi ngắt kết nối giữa đường", async () => {
    const playerId = await makePlayer();
    const secret = "npc-ride-test";
    const server = http.createServer();
    const presence = new Map<string, string>();
    const checkpoints = new Map<
      string,
      { zoneId: string; x: number; y: number }
    >();
    const rt = createRealtimeServer(server, {
      jwtSecret: secret,
      origins: ["*"],
      npcRide: {
        db,
        config: {
          get: async () => ({
            ...SHIPPER_CONFIG,
            npcRide: {
              ...config,
              driverDistanceM: { min: 20, max: 60 },
              pickupWaitSeconds: { min: 0.2, max: 4 },
              driverSpeedMps: 35,
              boardSeconds: 0.2,
            },
          }),
        },
      },
      presence: {
        set: async (key, value) => presence.set(key, value),
        del: async (key) => presence.delete(key),
      },
      checkpoints: {
        load: async (id) => checkpoints.get(id) ?? null,
        save: async (id, zoneId, x, y) => checkpoints.set(id, { zoneId, x, y }),
      },
      chat: {
        getModerationState: async () => ({
          accountStatus: "ACTIVE",
          chatMutedUntil: null,
        }),
        getChatConfig: async () => DEFAULT_GAMEPLAY_CONFIG.chat,
        getBannedWords: async () => [],
        saveLog: async () => ({ id: randomUUID(), createdAt: new Date() }),
      },
      rateLimiter: createMemoryChatRateLimiter(),
      vehicles: {
        load: async () => ({ kind: "bicycle", fuelM: 0 }),
        burn: async () => {},
      },
    });
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const join = async (id: string) => {
      const token = jwt.sign({ sub: id, playerId: id, username: id }, secret);
      const socket = io(
        `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
        { auth: { token }, transports: ["websocket"] },
      );
      const snapshot = new Promise<ZoneSnapshotEvent>((resolve) =>
        socket.once(RealtimeEvents.ZONE_SNAPSHOT, resolve),
      );
      socket.emit(RealtimeEvents.ZONE_JOIN, {
        protocolVersion: REALTIME_PROTOCOL_VERSION,
      });
      return { socket, self: (await snapshot).self };
    };
    const command = <T>(socket: Socket, event: string, data: unknown) =>
      socket.timeout(2500).emitWithAck(event, data) as Promise<RideReply<T>>;
    const viewer = await join(randomUUID());
    const { socket, self } = await join(playerId);
    try {
      const move = (riding: boolean, sequence: number) =>
        socket.emit(RealtimeEvents.PLAYER_MOVE, {
          targetX: self.x,
          targetY: self.y,
          riding,
          sequence,
          clientTimestamp: Date.now(),
        });
      const checkRiding = (riding: boolean) =>
        vi.waitFor(() =>
          expect(
            JSON.parse(presence.get(presenceKey(playerId))!),
          ).toMatchObject({ riding }),
        );
      const poi = CITY_MAP_POIS.find((item) => item.code === "tiem_may")!;
      const route = npcRideRoute(self, cityCurbStop(poi.at, poi.code)!);
      const target = { kind: RIDE_DESTINATION.POI, code: poi.code };
      move(true, 1);
      await checkRiding(true);
      expect(
        await command(socket, RealtimeEvents.RIDE_QUOTE, target),
      ).toMatchObject({
        ok: false,
        error: expect.stringContaining("xuống xe"),
      });
      move(false, 2);
      await checkRiding(false);
      await new Promise((resolve) => setTimeout(resolve, 425));
      const quote = await command<RideQuote>(
        socket,
        RealtimeEvents.RIDE_QUOTE,
        target,
      );
      expect(quote.ok && quote.value.pickupSeconds).toEqual(expect.any(Number));
      if (!quote.ok) throw new Error(quote.error);
      const seen = vi.fn();
      viewer.socket.on(RealtimeEvents.RIDE_DRIVER, (driver: RideDriver) => {
        if (driver.pose) seen(driver.id);
      });
      const pickup = vi.fn<(state: RideState) => void>();
      const firstTravel = new Promise<RideState>((resolve) =>
        socket.on(RealtimeEvents.RIDE_STATE, (state: RideState) => {
          if (state.phase === RIDE_PHASE.PICKUP) pickup(state);
          if (state.phase === RIDE_PHASE.RIDING) resolve(state);
        }),
      );
      expect(
        await command(socket, RealtimeEvents.RIDE_BOOK, {
          quoteId: quote.value.id,
          mode: RIDE_MODE.DRIVER,
        }),
      ).toMatchObject({ ok: true });
      const travel = await firstTravel;
      expect(pickup).toHaveBeenCalledWith(expect.objectContaining({ route }));
      expect(seen).toHaveBeenCalledWith(travel.id);
      socket.disconnect();
      await vi.waitFor(async () =>
        expect(
          await db.npcRide.findUnique({ where: { id: travel.id } }),
        ).toMatchObject({
          refundedXu: quote.value.driverXu - config.minimumXu,
          freeRefunded: false,
          cooldownAt: expect.any(Date),
        }),
      );
      expect(checkpoints.get(playerId)).toMatchObject({
        x: travel.pose!.x,
        y: travel.pose!.y,
      });
    } finally {
      socket.close();
      viewer.socket.close();
      await rt.io.close();
    }
  }, 10_000);
});
