import { randomInt, randomUUID } from "node:crypto";
import {
  SHIPPER_RUNNING,
  ShipperOfferSchema,
  type ShipperOffer,
  type ShipperOfferEvent,
} from "@avoria/contracts";
import {
  averageShipperRating,
  closeShipperShift,
  expireShipperOffer,
  removeShipperCargo,
  refuseLateShipperOrder,
  readShipperWeeklyBadges,
  readWeeklyBadges,
  resetShipperMissionStreak,
  lockShipperPlayer,
  ShipperEndReason,
  ShipperOrderStatus,
  type PrismaClient,
} from "@avoria/database";
import {
  SHIPPER_DRIVING_FAULT,
  SHIPPER_RANK,
  blocksShipperIncident,
  makeShipperCarOffer,
  shipperCarEligible,
  shipperDrivingFaults,
  shipperMotionKey,
  shipperOrderExpiresAt,
  shipperPathKey,
  shipperPracticeId,
  shipperRank,
  shipperRatingKey,
  shipperIncidentSpeed,
  ShipperIncidentStateSchema,
  type ShipperDrivingSample,
  type ShipperPathSample,
} from "@avoria/domain";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  SHIPPER_KIND,
  SHIPPER_MISSION,
  SHIPPER_ORANGE_BOX,
  SHIPPER_REGULAR_GREETING,
  SHIPPER_VEHICLE_TIER,
  betterNameBadge,
  shipperClassForVehicle,
  shipperUnlockLevel,
  shipperCareerTier,
  shipperWeekWindow,
  shipperVehicleAllowed,
  type NameBadge,
  type ShipperConfig,
  type VehicleDef,
  WEEKLY_BADGE_BOARDS,
} from "@avoria/game-config";
import type Redis from "ioredis";
import type { ConfigSource } from "../minigame/config-source";
import type { ExamDriver, LicenseRuntime } from "./license-runtime";

const { EXPIRED, FAILED, OFFERED, RETURNING } = ShipperOrderStatus;
const running = { in: [...SHIPPER_RUNNING] };

function offerEvent(offer: ShipperOffer, deadlineAt: Date, now: Date): ShipperOfferEvent {
  return {
    offer,
    fareXu: Math.max(0, offer.rewardXu - offer.goodsXu),
    expiresAt: deadlineAt.toISOString(),
    serverNow: now.toISOString(),
  };
}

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
export type ShipperDuty = { cityVisit?: string; cargoBoxSkin?: string | null; tier?: number; passengerVisit?: string };
const BADGE_REFRESH_MS = 15_000;

interface TrackedOrder {
  orderId: string;
  ttl: number;
  expiresAt: number;
  collisionCooldownMs: number;
  lastCollisionAt: number;
  speedLimit: number | null;
}

export function createShipperRuntime(
  db: PrismaClient,
  redis: Redis,
  config: ConfigSource<ShipperConfig>,
  vehicles: ConfigSource<Record<string, VehicleDef>>,
  license?: LicenseRuntime,
) {
  let sampled = new Map<string, ShipperDrivingSample[]>();
  let pushed = new Map<string, string>();
  let tracking = new Map<string, TrackedOrder>();
  let practiceTtl = 0;
  let practiceDrivers = new Set<string>();
  let badgeWeek = Number.NaN;
  let nextBadgeRefreshAt = 0;
  return {
    license,
    speedLimit: (playerId: string) => tracking.get(playerId)?.speedLimit ?? null,
    async collided(playerId: string, now: number) {
      const active = tracking.get(playerId);
      if (!active || now - active.lastCollisionAt < active.collisionCooldownMs) return;
      active.lastCollisionAt = now;
      const key = shipperRatingKey(active.orderId);
      const results = await redis.multi()
        .hincrby(key, SHIPPER_DRIVING_FAULT.CRASH, 1)
        .pexpireat(key, active.expiresAt)
        .exec();
      const error = results?.find(([err]) => err)?.[0];
      if (error) throw error;
    },
    async moved(playerId: string, sample: ShipperPathSample) {
      if (practiceDrivers.has(playerId))
        await redis.set(shipperMotionKey(shipperPracticeId(playerId)), JSON.stringify(sample), "PX", practiceTtl);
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
      examDriver?: (playerId: string) => ExamDriver | null,
      syncDuty?: (visits: Map<string, ShipperDuty>) => void,
      practicing?: () => Iterable<readonly [string, CityDriver]>,
      syncBadges?: (badges: Map<string, NameBadge>) => void,
      canResumeVisit?: (playerId: string, cityVisit: string) => boolean,
    ) {
      const now = new Date();
      if (syncBadges && +now >= nextBadgeRefreshAt) {
        nextBadgeRefreshAt = +now + BADGE_REFRESH_MS;
        const { start } = shipperWeekWindow(now);
        if (badgeWeek !== +start) {
          badgeWeek = +start;
          syncBadges(new Map());
        }
        void Promise.all([readShipperWeeklyBadges(db, start), readWeeklyBadges(db, start)])
          .then(([shippers, badges]) => {
            if (+shipperWeekWindow(new Date()).start !== +start) return;
            // Mỗi người một huy hiệu: so Vua Shipper với các bảng khác theo hạng, cùng hạng thì Vua Shipper giữ ưu tiên.
            for (const [playerId, rank] of shippers)
              badges.set(playerId, betterNameBadge({ board: WEEKLY_BADGE_BOARDS.SHIPPER, rank }, badges.get(playerId) ?? null));
            syncBadges(badges);
          })
          .catch((error) => console.error("[Realtime] Không đọc được huy hiệu BXH tuần:", error));
      }
      const [cfg, fleet] = await Promise.all([config.get(), vehicles.get()]);
      if (examDriver) await license?.sample(examDriver, fleet).catch((error) => {
        console.error("[Realtime] Không ghi được đường thi bằng lái:", error);
      });
      const [shifts, orders] = await Promise.all([
        db.shipperShift.findMany({
          where: { endedAt: null },
          include: { player: { select: { level: true, shipperProfile: { select: { missionStep: true, completedTotal: true } } } } },
        }),
        db.shipperOrder.findMany({
          where: { OR: [{ status: OFFERED }, { status: running }] },
          select: {
            id: true,
            playerId: true,
            status: true,
            shiftId: true,
            acceptedAt: true,
            deadlineAt: true,
            endReason: true,
            offer: true,
            incident: true,
            pickedUpAt: true,
            handoff: true,
          },
        }),
      ]);
      const duty = new Map<string, ShipperDuty>(shifts.map(({ playerId, cityVisit, player }) => [playerId, {
        cityVisit,
        tier: shipperCareerTier(player?.shipperProfile?.completedTotal ?? 0, cfg.tiers),
        cargoBoxSkin: (player?.shipperProfile?.missionStep ?? SHIPPER_MISSION.M1) >= SHIPPER_MISSION.M5
          ? SHIPPER_ORANGE_BOX.code : null,
      }]));
      const runningByPlayer = new Map(
        orders.filter((o) => o.status !== OFFERED).map((o) => [o.playerId, o]),
      );
      const offeredByPlayer = new Map(
        orders.filter((o) => o.status === OFFERED).map((o) => [o.playerId, o]),
      );
      const nextSamples = new Map<string, ShipperDrivingSample[]>();
      const nextTracking = new Map<string, TrackedOrder>();
      const bufferTtl = cfg.arrivalBufferSize * cfg.arrivalSampleMs;
      const nextPushed = new Map<string, string>();
      const pipe = redis.pipeline();
      practiceTtl = bufferTtl;
      const nearPractice = new Set<string>();
      for (const [playerId, driver] of practicing?.() ?? []) {
        const { cityVisit, x, y, meters } = driver;
        const key = shipperPathKey(shipperPracticeId(playerId));
        nearPractice.add(playerId);
        pipe.lpush(key, JSON.stringify({ at: +now, cityVisit, x, y, meters } satisfies ShipperPathSample));
        pipe.ltrim(key, 0, cfg.arrivalBufferSize - 1);
        pipe.pexpire(key, bufferTtl);
      }
      practiceDrivers = nearPractice;

      for (const order of orders) {
        const expires = shipperOrderExpiresAt(order);
        if (expires <= +now) {
          await db.$transaction(async (tx) => {
            await lockShipperPlayer(tx, order.playerId);
            if (order.status === OFFERED)
              await expireShipperOffer(tx, order, cfg.skipBackoffSeconds);
            else if (order.pickedUpAt && order.status !== RETURNING) {
              const current = await tx.shipperOrder.findUnique({ where: { id: order.id } });
              if (current?.pickedUpAt && current.status !== RETURNING &&
                  SHIPPER_RUNNING.some((status) => status === current.status) && shipperOrderExpiresAt(current) <= +now)
                await refuseLateShipperOrder(tx, current, ShipperOfferSchema.parse(current.offer), now);
            } else {
              const refused = order.endReason === ShipperEndReason.CUSTOMER_REFUSED;
              const expired = await tx.shipperOrder.updateMany({
                where: {
                  id: order.id,
                  deadlineAt: order.deadlineAt,
                  pickedUpAt: order.pickedUpAt,
                  status: order.status,
                },
                data: {
                  status: refused ? FAILED : EXPIRED,
                  endReason: refused ? ShipperEndReason.CUSTOMER_REFUSED : ShipperEndReason.DEADLINE_PASSED,
                },
              });
              // Đơn bảng cũ đã dùng ID, nên lần mở tiếp theo cần báo giá mới.
              if (expired.count) {
                await removeShipperCargo(tx, order);
                await resetShipperMissionStreak(tx, order.playerId, order.offer);
                await tx.shipperProfile.updateMany({
                  where: { playerId: order.playerId },
                  data: { boardExpiresAt: null },
                });
              }
            }
          });
          continue;
        }
        const current = driver(order.playerId);
        if (order.status === OFFERED || !current) continue;
        if (order.pickedUpAt && order.status !== ShipperOrderStatus.RETURNING &&
            order.offer && typeof order.offer === "object" && "kind" in order.offer && order.offer.kind === SHIPPER_KIND.PASSENGER &&
            (order.status !== ShipperOrderStatus.AT_DROPOFF || order.handoff == null ||
              blocksShipperIncident(ShipperIncidentStateSchema.safeParse(order.incident).data ?? null))) {
          duty.set(order.playerId, { ...duty.get(order.playerId), passengerVisit: current.cityVisit });
        }
        const key = shipperPathKey(order.id);
        const previous = sampled.get(key);
        const sameVisit = previous?.[0]?.cityVisit === current.cityVisit;
        if (previous && !sameVisit) pipe.del(key);
        const sample = { ...current, at: now.getTime() };
        const recent = [sample, ...(sameVisit ? previous.slice(0, 2) : [])];
        const faults = shipperDrivingFaults(recent, cfg);
        const expiresAt = expires + bufferTtl;
        if (faults.length) {
          const ratingKey = shipperRatingKey(order.id);
          for (const fault of faults) pipe.hincrby(ratingKey, fault, 1);
          // Giữ lỗi cả chuyến khi mẫu cũ bị cắt khỏi buffer hoặc tài xế kết nối lại.
          pipe.pexpireat(ratingKey, expiresAt);
        }
        pipe.lpush(key, JSON.stringify(sample));
        pipe.ltrim(key, 0, cfg.arrivalBufferSize - 1);
        pipe.pexpire(key, bufferTtl);
        nextSamples.set(key, recent);
        const active = tracking.get(order.playerId);
        const tracked = active?.orderId === order.id ? active : { orderId: order.id, lastCollisionAt: -Infinity };
        nextTracking.set(order.playerId, Object.assign(tracked, {
          ttl: bufferTtl,
          expiresAt,
          collisionCooldownMs: cfg.ratingRules.collisionCooldownMs,
          speedLimit: order.status === ShipperOrderStatus.CARRYING || order.status === ShipperOrderStatus.AT_DROPOFF
            ? shipperIncidentSpeed(order.incident) : null,
        }));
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
      syncDuty?.(duty);

      for (const shift of shifts) {
        const current = driver(shift.playerId);
        if (current?.cityVisit !== shift.cityVisit) {
          if (canResumeVisit?.(shift.playerId, shift.cityVisit)) continue;
          const closed = await db.$transaction(async (tx) => {
            await lockShipperPlayer(tx, shift.playerId);
            const open = await tx.shipperShift.findFirst({
              where: { id: shift.id, endedAt: null },
            });
            if (!open) return null;
            // Presence giúp giữ ca nếu socket đang ở process khác trong lúc chuyển phiên.
            const presence = await redis.get("presence:" + shift.playerId);
            if (hasCityVisit(presence, shift.cityVisit) ||
                canResumeVisit?.(shift.playerId, shift.cityVisit) ||
                driver(shift.playerId)?.cityVisit === shift.cityVisit) return null;
            return closeShipperShift(tx, open, now, true);
          });
          if (closed) shiftEnded(shift.playerId);
          continue;
        }
        if (!current.vehicle || runningByPlayer.has(shift.playerId)) continue;
        const rank = shipperClassForVehicle(fleet[current.vehicle]);
        if (shift.player.level < shipperUnlockLevel(cfg, rank)) continue;
        const offered = offeredByPlayer.get(shift.playerId);
        if (offered && offered.deadlineAt > now) {
          const key = offered.id + ":" + current.cityVisit;
          if (pushed.get(shift.id) !== key) {
            const payload = ShipperOfferSchema.safeParse(offered.offer);
            if (!payload.success || payload.data.mission) continue;
            const profile = await db.shipperProfile.findUnique({ where: { playerId: shift.playerId }, select: { missionStep: true, vehicleClass: true } });
            if (!profile || profile.missionStep < SHIPPER_MISSION.M5) continue;
            if (payload.data.minVehicleTier === SHIPPER_VEHICLE_TIER.CAR &&
                !shipperCarEligible(profile.vehicleClass, fleet[current.vehicle])) continue;
            emit(shift.playerId, offerEvent(payload.data, offered.deadlineAt, now));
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
            profile.missionStep < SHIPPER_MISSION.M5 ||
            profile.pausedAt ||
            (profile.cooldownUntil && profile.cooldownUntil > now) ||
            !vehicle ||
            profile.vehicleClass !== shipperClassForVehicle(vehicle) ||
            shift.player.level < shipperUnlockLevel(cfg, profile.vehicleClass)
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
          const vip = parsed.data.some((offer) => offer.vip) && profile.reputation >= cfg.vipReputation &&
            shipperRank(profile.reputation, await averageShipperRating(tx, shift.playerId, cfg.ratingWindow), cfg) === SHIPPER_RANK.VIP;
          const candidates = parsed.data.filter(
            (offer) =>
              !offer.mission && (!offer.vip || vip) && (
                offer.minVehicleTier === SHIPPER_VEHICLE_TIER.BICYCLE ||
                shipperVehicleAllowed(offer.minVehicleTier, vehicle)
              ),
          );
          if (!candidates.length) return;
          const customerCodes = candidates.flatMap(({ customer }) => customer ? [customer.code] : []);
          const regulars = new Set(customerCodes.length ? (await tx.shipperRegular.findMany({
            where: { playerId: shift.playerId, npcCode: { in: customerCodes }, deliveries: { gte: cfg.regularAfter } },
            select: { npcCode: true },
          })).map(({ npcCode }) => npcCode) : []);
          const preferred = candidates.filter(({ customer }) => customer && regulars.has(customer.code));
          const choices = preferred.length ? preferred : candidates;
          const normal = choices[randomInt(choices.length)]!;
          const selected = makeShipperCarOffer(cfg, profile.vehicleClass, vehicle,
            [normal, ...candidates.filter((candidate) => candidate !== normal)],
            () => randomInt(1_000_000) / 1_000_000) ?? normal;
          const customer = selected.customer && {
            code: selected.customer.code,
            name: selected.customer.name,
            ...(regulars.has(selected.customer.code) && { greeting: SHIPPER_REGULAR_GREETING }),
          };
          const offer = { ...selected, id: randomUUID(), ...(customer && { customer }) };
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
          return offerEvent(offer, deadlineAt, issued);
        });
        const present = driver(shift.playerId);
        if (lease && present?.cityVisit === shift.cityVisit &&
            (lease.offer.minVehicleTier !== SHIPPER_VEHICLE_TIER.CAR ||
              (!!present.vehicle && shipperVehicleAllowed(SHIPPER_VEHICLE_TIER.CAR, fleet[present.vehicle])))) {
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

export function startShipperRuntime(
  runtime: ShipperRuntime,
  ...handlers: Parameters<ShipperRuntime["tick"]>
) {
  let closed = false;
  let timer: ReturnType<typeof setTimeout>;
  let cadence = DEFAULT_GAMEPLAY_CONFIG.shipper.arrivalSampleMs;
  const tick = async () => {
    const started = Date.now();
    try {
      cadence = await runtime.tick(...handlers);
    } catch (error) {
      console.error("[Realtime] Không đồng bộ được ca Shipper:", error);
    }
    if (!closed) timer = setTimeout(tick, Math.max(0, cadence - (Date.now() - started))).unref();
  };
  timer = setTimeout(tick, cadence).unref();
  return () => {
    closed = true;
    clearTimeout(timer);
  };
}
