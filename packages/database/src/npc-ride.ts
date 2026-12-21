import { RIDE_MODE, SHIPPER_RUNNING, type RideMode } from "@avoria/contracts";
import {
  DAY_MS,
  getGameDayStart,
  type ShipperConfig,
} from "@avoria/game-config";
import type { NpcRide, Prisma, PrismaClient } from "@prisma/client";
import { applyLedger } from "./ledger";
import { lockShipperPlayer } from "./shipper";

type RideConfig = ShipperConfig["npcRide"];
type RideDb = Pick<
  Prisma.TransactionClient,
  "player" | "npcRide" | "shipperOrder" | "drivingExamAttempt"
>;

export class NpcRideBlocked extends Error {}

export function findLiveNpcRide(
  db: Pick<RideDb, "npcRide">,
  playerId: string,
  now: Date,
) {
  return db.npcRide.findFirst({
    where: { playerId, endedAt: null, expiresAt: { gt: now } },
    select: { id: true },
  });
}

export async function npcRideEligibility(
  db: RideDb,
  playerId: string,
  now: Date,
  config: RideConfig,
) {
  const day = getGameDayStart(now);
  const [player, used, order, exam, cooldown] = await Promise.all([
    db.player.findUniqueOrThrow({
      where: { id: playerId },
      select: { level: true },
    }),
    db.npcRide.count({
      where: {
        playerId,
        free: true,
        freeRefunded: false,
        startedAt: { gte: day, lt: new Date(+day + DAY_MS) },
      },
    }),
    db.shipperOrder.findFirst({
      where: { playerId, status: { in: [...SHIPPER_RUNNING] } },
      select: { id: true },
    }),
    db.drivingExamAttempt.findFirst({
      where: {
        playerId,
        OR: [
          { phase: { in: ["THEORY", "SAFETY"] } },
          { phase: "PRACTICE", deadlineAt: { gt: now } },
        ],
      },
      select: { id: true },
    }),
    db.npcRide.findFirst({
      where: { playerId, cooldownAt: { gt: now } },
      select: { id: true },
    }),
  ]);
  if (order || exam)
    throw new NpcRideBlocked(
      "Hãy kết thúc đơn Crab hoặc bài thi trước khi gọi xe.",
    );
  if (cooldown)
    throw new NpcRideBlocked("Hãy chờ hết thời gian chờ sau khi hủy chuyến.");
  return player.level < config.freeBelowLevel
    ? Math.max(0, config.freeTripsPerDay - used)
    : 0;
}

async function closeRide(
  tx: Prisma.TransactionClient,
  ride: NpcRide,
  now: Date,
  finalXu: number,
  cooldownAt: Date | null,
  refundFree = false,
) {
  const refund = ride.chargedXu - Math.min(ride.chargedXu, finalXu);
  await tx.npcRide.update({
    where: { id: ride.id },
    data: { endedAt: now, refundedXu: refund, cooldownAt, freeRefunded: refundFree && ride.free },
  });
  return refund > 0
    ? applyLedger(
        tx,
        ride.playerId,
        [{ currency: "GOLD", delta: BigInt(refund) }],
        "NPC_RIDE_REFUND",
        { type: "npc_ride", id: ride.id },
        `npc-ride:${ride.id}:refund`,
        now,
      )
    : tx.wallet.findUniqueOrThrow({
        where: { playerId: ride.playerId },
        select: { gold: true },
      });
}

export function bookNpcRide(
  db: PrismaClient,
  input: {
    id: string;
    playerId: string;
    mode: RideMode;
    fareXu: number;
    quotedFree: boolean;
    now: Date;
    expiresAt: Date;
    config: RideConfig;
    checkpoint?: { zoneId: string; x: number; y: number };
  },
) {
  const {
    id,
    playerId,
    mode,
    config,
    fareXu,
    quotedFree,
    now,
    expiresAt,
    checkpoint,
  } = input;
  return db.$transaction(async (tx) => {
    await lockShipperPlayer(tx, playerId);
    const existing = await tx.npcRide.findUnique({ where: { id, playerId } });
    if (existing) return null;
    const active = await tx.npcRide.findFirst({
      where: { playerId, endedAt: null },
    });
    if (active) {
      if (active.expiresAt > now)
        throw new NpcRideBlocked("Bạn đang có chuyến Crab.");
      // Tiến độ xe mất khi process dừng, hoàn cước chuyến treo.
      await closeRide(tx, active, now, 0, null, true);
    }
    const free =
      mode === RIDE_MODE.DRIVER &&
      (await npcRideEligibility(tx, playerId, now, config)) > 0;
    if (mode === RIDE_MODE.INSTANT)
      await npcRideEligibility(tx, playerId, now, config);
    if (free !== quotedFree)
      throw new NpcRideBlocked("Lượt miễn phí đã thay đổi. Hãy xem lại giá.");
    const chargedXu = free ? 0 : fareXu;
    await tx.npcRide.create({
      data: {
        id,
        playerId,
        chargedXu,
        free,
        startedAt: now,
        expiresAt,
        endedAt: mode === RIDE_MODE.INSTANT ? now : null,
      },
    });
    const wallet =
      chargedXu > 0
        ? await applyLedger(
            tx,
            playerId,
            [{ currency: "GOLD", delta: BigInt(-chargedXu) }],
            "NPC_RIDE_FARE",
            { type: "npc_ride", id },
            `npc-ride:${id}:fare`,
            now,
          )
        : await tx.wallet.findUniqueOrThrow({
            where: { playerId },
            select: { gold: true },
          });
    if (checkpoint) {
      await tx.characterLocationCheckpoint.upsert({
        where: { playerId },
        create: { playerId, ...checkpoint, inCity: true },
        update: { ...checkpoint, inCity: true, savedAt: now },
      });
    }
    return { balanceXu: Number(wallet.gold) };
  });
}

export function settleNpcRide(
  db: PrismaClient,
  playerId: string,
  id: string,
  now: Date,
  finalXu: number,
  cooldownAt: Date | null,
  refundFree = false,
) {
  return db.$transaction(async (tx) => {
    await lockShipperPlayer(tx, playerId);
    const ride = await tx.npcRide.findUniqueOrThrow({
      where: { id, playerId },
    });
    const wallet = ride.endedAt
      ? await tx.wallet.findUniqueOrThrow({
          where: { playerId },
          select: { gold: true },
        })
      : await closeRide(tx, ride, now, finalXu, cooldownAt, refundFree);
    return Number(wallet.gold);
  });
}

export async function recoverInterruptedNpcRides(
  db: PrismaClient,
  startedBefore: Date,
  now = new Date(),
) {
  for (;;) {
    const interrupted = await db.npcRide.findMany({
      where: { endedAt: null, startedAt: { lt: startedBefore } },
      select: { id: true, playerId: true },
      orderBy: { startedAt: "asc" },
      take: 50,
    });
    if (!interrupted.length) return;
    for (const { id, playerId } of interrupted)
      await settleNpcRide(db, playerId, id, now, 0, null, true);
  }
}
