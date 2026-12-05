import { randomInt, randomUUID } from "node:crypto";
import {
  SHIPPER_RUNNING,
  ShipperOfferSchema,
  type ShipperOfferEvent,
} from "@avoria/contracts";
import {
  closeShipperShift,
  expireShipperOffer,
  lockShipperPlayer,
  ShipperEndReason,
  ShipperOrderStatus,
  type PrismaClient,
} from "@avoria/database";
import {
  shipperMotionKey,
  shipperPathKey,
  type ShipperPathSample,
} from "@avoria/domain";
import {
  SHIPPER_VEHICLE_TIER,
  shipperClassForVehicle,
  shipperVehicleAllowed,
  type ShipperConfig,
  type VehicleDef,
} from "@avoria/game-config";
import type Redis from "ioredis";
import type { ConfigSource } from "../minigame/config-source";

const { EXPIRED, OFFERED } = ShipperOrderStatus;
const running = { in: [...SHIPPER_RUNNING] };

function hasCityVisit(raw: string | null, visit: string) {
  if (!raw) return false;
  try {
    return JSON.parse(raw)?.cityVisit === visit;
  } catch {
    return false;
  }
}

interface CityDriver {
  cityVisit: string;
  x: number;
  y: number;
  meters: number;
  vehicle: string | null;
}

export function createShipperRuntime(
  db: PrismaClient,
  redis: Redis,
  config: ConfigSource<ShipperConfig>,
  vehicles: ConfigSource<Record<string, VehicleDef>>,
) {
  let sampled = new Map<string, string>();
  let pushed = new Map<string, string>();
  let tracking = new Map<string, { orderId: string; ttl: number }>();
  return {
    async moved(playerId: string, sample: ShipperPathSample) {
      const active = tracking.get(playerId);
      if (active)
        await redis.set(
          shipperMotionKey(active.orderId),
          JSON.stringify(sample),
          "PX",
          active.ttl,
        );
    },

    async tick(
      driver: (playerId: string) => CityDriver | null,
      emit: (playerId: string, offer: ShipperOfferEvent) => void,
      shiftEnded: (playerId: string) => void,
    ) {
      const [cfg, fleet] = await Promise.all([config.get(), vehicles.get()]);
      const [shifts, orders] = await Promise.all([
        db.shipperShift.findMany({ where: { endedAt: null } }),
        db.shipperOrder.findMany({
          where: { OR: [{ status: OFFERED }, { status: running }] },
          select: {
            id: true,
            playerId: true,
            status: true,
            shiftId: true,
            deadlineAt: true,
            offer: true,
          },
        }),
      ]);
      const now = new Date();
      const runningByPlayer = new Map(
        orders.filter((o) => o.status !== OFFERED).map((o) => [o.playerId, o]),
      );
      const offeredByPlayer = new Map(
        orders.filter((o) => o.status === OFFERED).map((o) => [o.playerId, o]),
      );
      const nextSamples = new Map<string, string>();
      const nextTracking = new Map<string, { orderId: string; ttl: number }>();
      const bufferTtl = cfg.arrivalBufferSize * cfg.arrivalSampleMs;
      const nextPushed = new Map<string, string>();
      const pipe = redis.pipeline();

      for (const order of orders) {
        if (order.deadlineAt <= now) {
          await db.$transaction(async (tx) => {
            await lockShipperPlayer(tx, order.playerId);
            if (order.status === OFFERED)
              await expireShipperOffer(tx, order, cfg.skipBackoffSeconds);
            else {
              const expired = await tx.shipperOrder.updateMany({
                where: {
                  id: order.id,
                  deadlineAt: { lte: now },
                  status: running,
                },
                data: {
                  status: EXPIRED,
                  endReason: ShipperEndReason.DEADLINE_PASSED,
                },
              });
              // Đơn bảng cũ đã dùng ID, nên lần mở tiếp theo cần báo giá mới.
              if (expired.count)
                await tx.shipperProfile.updateMany({
                  where: { playerId: order.playerId },
                  data: { boardExpiresAt: null },
                });
            }
          });
          continue;
        }
        const current = driver(order.playerId);
        if (order.status === OFFERED || !current) continue;
        const key = shipperPathKey(order.id);
        if (sampled.get(key) && sampled.get(key) !== current.cityVisit)
          pipe.del(key);
        const sample: ShipperPathSample = {
          at: now.getTime(),
          x: current.x,
          y: current.y,
          meters: current.meters,
          cityVisit: current.cityVisit,
        };
        pipe.lpush(key, JSON.stringify(sample));
        pipe.ltrim(key, 0, cfg.arrivalBufferSize - 1);
        pipe.pexpire(key, bufferTtl);
        nextSamples.set(key, current.cityVisit);
        nextTracking.set(order.playerId, { orderId: order.id, ttl: bufferTtl });
      }
      for (const key of sampled.keys())
        if (!nextSamples.has(key)) pipe.del(key);
      for (const [playerId, active] of tracking) {
        if (nextTracking.get(playerId)?.orderId !== active.orderId)
          pipe.del(shipperMotionKey(active.orderId));
      }
      tracking = nextTracking;
      if (pipe.length) {
        const results = await pipe.exec();
        const error = results?.find(([err]) => err)?.[0];
        if (error) throw error;
      }
      sampled = nextSamples;

      for (const shift of shifts) {
        const current = driver(shift.playerId);
        if (current?.cityVisit !== shift.cityVisit) {
          const closed = await db.$transaction(async (tx) => {
            await lockShipperPlayer(tx, shift.playerId);
            const open = await tx.shipperShift.findFirst({
              where: { id: shift.id, endedAt: null },
            });
            if (!open) return null;
            // Presence giúp giữ ca nếu socket đang ở process khác trong lúc chuyển phiên.
            const presence = await redis.get("presence:" + shift.playerId);
            if (hasCityVisit(presence, shift.cityVisit)) return null;
            return closeShipperShift(tx, open, now, true);
          });
          if (closed) shiftEnded(shift.playerId);
          continue;
        }
        if (!current.vehicle || runningByPlayer.has(shift.playerId)) continue;
        const offered = offeredByPlayer.get(shift.playerId);
        if (offered && offered.deadlineAt > now) {
          const key = offered.id + ":" + current.cityVisit;
          if (pushed.get(shift.id) !== key) {
            const payload = ShipperOfferSchema.safeParse(offered.offer);
            if (!payload.success) continue;
            emit(shift.playerId, {
              offer: payload.data,
              expiresAt: offered.deadlineAt.toISOString(),
              serverNow: now.toISOString(),
            });
          }
          nextPushed.set(shift.id, key);
          continue;
        }
        if (shift.nextOfferAt && shift.nextOfferAt > now) continue;

        const lease = await db.$transaction(async (tx) => {
          await lockShipperPlayer(tx, shift.playerId);
          const open = await tx.shipperShift.findFirst({
            where: { id: shift.id, endedAt: null },
          });
          if (!open || (open.nextOfferAt && open.nextOfferAt > now)) return;
          const present = driver(shift.playerId);
          if (present?.cityVisit !== open.cityVisit || !present.vehicle) return;
          const profile = await tx.shipperProfile.findUnique({
            where: { playerId: shift.playerId },
          });
          const vehicle = fleet[present.vehicle];
          if (
            !profile?.registeredAt ||
            !profile.gearIssuedAt ||
            profile.pausedAt ||
            (profile.cooldownUntil && profile.cooldownUntil > now) ||
            !vehicle ||
            profile.vehicleClass !== shipperClassForVehicle(vehicle)
          )
            return;
          const pending = await tx.shipperOrder.findFirst({
            where: {
              playerId: shift.playerId,
              OR: [{ status: OFFERED }, { status: running }],
            },
            select: { id: true },
          });
          if (pending) return;
          // Dùng báo giá từ bảng đơn cùng ca, cấp ID riêng để hết hạn không ảnh hưởng bảng.
          const parsed = ShipperOfferSchema.array().safeParse(profile.board);
          if (!parsed.success) return;
          const candidates = parsed.data.filter(
            (offer) =>
              offer.minVehicleTier === SHIPPER_VEHICLE_TIER.BICYCLE ||
              shipperVehicleAllowed(offer.minVehicleTier, vehicle),
          );
          if (!candidates.length) return;
          const offer = {
            ...candidates[randomInt(candidates.length)]!,
            id: randomUUID(),
          };
          const issued = new Date();
          const deadlineAt = new Date(
            issued.getTime() + cfg.offerLeaseSeconds * 1000,
          );
          await tx.shipperOrder.create({
            data: {
              id: offer.id,
              playerId: shift.playerId,
              shiftId: shift.id,
              status: OFFERED,
              acceptedAt: issued,
              deadlineAt,
              offer,
              firstTripReward: cfg.firstTrip,
            },
          });
          return {
            offer,
            expiresAt: deadlineAt.toISOString(),
            serverNow: issued.toISOString(),
          };
        });
        if (lease && driver(shift.playerId)?.cityVisit === shift.cityVisit) {
          emit(shift.playerId, lease);
          nextPushed.set(shift.id, lease.offer.id + ":" + shift.cityVisit);
        }
      }
      pushed = nextPushed;
      return cfg.arrivalSampleMs;
    },
  };
}

export type ShipperRuntime = ReturnType<typeof createShipperRuntime>;
