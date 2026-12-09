import { BadRequestException, ConflictException } from "@nestjs/common";
import {
  SHIPPER_CAR_KIND,
  SHIPPER_GOODS_SOURCE,
  SHIPPER_INCIDENT_ACTION as A,
  type ShipperIncidentAction,
  type ShipperOffer,
} from "@avoria/contracts";
import {
  applyLedger,
  addShipperShiftDelivery,
  removeShipperCargo,
  resetShipperMissionStreak,
  ShipperEndReason as E,
  ShipperOrderStatus as O,
  type Prisma,
  type ShipperOrder,
} from "@avoria/database";
import {
  resolveWeatherAt,
  shipperDeadlineSeconds,
  shipperRewardXu,
  shipperStoppedAt,
  ShipperHandoffStateSchema,
  shipperIncidentQuote,
  shipperIncidentView,
  ShipperIncidentStateSchema,
  SHIPPER_INCIDENT_PHASE as P,
  type ShipperIncidentState,
} from "@avoria/domain";
import {
  findCityRoute,
  POIS,
  routeLength,
  SHIPPER_CLASS,
  SHIPPER_INCIDENT as I,
  SHIPPER_KIND,
  SHIPPER_NO_SHOW_CALLS,
  shipperDailyXuCap,
  WEATHER,
  type ShipperClass,
  type ShipperConfig,
  type VehicleDef,
} from "@avoria/game-config";
import { addInventoryItem, countInventoryItem } from "../../common/inventory";
import type { RedisTokenService } from "../auth/services/redis-token.service";
import type { GameConfigService } from "../game-config/game-config.service";
import { assertShipperHandoffPosition } from "./shipper-handoff";
import { getCityVisit, readShipperPath } from "./shipper-shift";
import { earnedShipperXuToday, nextShipperFarePct, nextShipperOfferAt, shipperTripCost } from "./shipper-economy";

type Tx = Prisma.TransactionClient;
type IncidentOrder = Pick<
  ShipperOrder,
  | "id"
  | "playerId"
  | "status"
  | "pickedUpAt"
  | "deadlineAt"
  | "handoff"
  | "incident"
  | "offer"
  | "shiftId"
  | "fuelMetersPerXu"
>;
const ms = (seconds: number) => seconds * 1000;
const findPoi = (code: string) => POIS.find((point) => point.code === code);

function alternateRoute(
  offer: ShipperOffer,
  level: number,
  rank: ShipperClass,
  speed: number,
  cfg: ShipperConfig,
  extra: boolean,
) {
  const from = findPoi(offer.pickupPoi);
  const to = findPoi(offer.dropoffPoi);
  if (!from || !to || speed <= 0) return null;
  const bounds =
    rank === SHIPPER_CLASS.BIKE ? cfg.bikeOrders.routeMeters : cfg.routeMeters;
  const rule = cfg.rules[offer.kind === SHIPPER_CAR_KIND.GROUP ? SHIPPER_KIND.PASSENGER
    : offer.kind === SHIPPER_CAR_KIND.BULKY ? SHIPPER_KIND.AGRI : offer.kind];
  for (const candidate of POIS) {
    if (
      candidate.code === from.code ||
      candidate.code === to.code ||
      candidate.minLevel > level
    )
      continue;
    const outbound = routeLength(findCityRoute(from.at, candidate.at, true));
    const onward = extra
      ? routeLength(findCityRoute(candidate.at, to.at, true))
      : 0;
    const distanceM = outbound + onward;
    if (
      !outbound ||
      (extra && (!onward || distanceM <= offer.distanceM)) ||
      distanceM < bounds.min ||
      distanceM > bounds.max ||
      Math.hypot(candidate.at.x - to.at.x, candidate.at.y - to.at.y) <=
        cfg.arrivalRadiusM * 2
    )
      continue;
    const fare = shipperRewardXu({
      baseXu: rule.baseXu,
      distanceM,
      xuPerMeter: rule.xuPerMeter,
      goodsXu: 0,
      multiplier: offer.carOrder?.multiplier ?? (offer.vip ? cfg.vip.multiplier : 1),
    });
    return {
      poi: candidate.code,
      distanceM,
      rewardXu:
        (rank === SHIPPER_CLASS.BIKE
          ? Math.min(cfg.bikeOrders.maxFeeXu, fare)
          : fare) + offer.goodsXu,
      durationSeconds:
        shipperDeadlineSeconds(distanceM, speed, rule, cfg.timeMultiplier) +
        (offer.kind === SHIPPER_KIND.FOOD ? cfg.prepSeconds : 0),
    };
  }
  return null;
}

export async function syncShipperIncident(
  tx: Tx,
  config: GameConfigService,
  order: IncidentOrder,
  offer: ShipperOffer,
  now: Date,
  cfg: ShipperConfig,
  level: number,
  rank: ShipperClass,
  vehicle?: VehicleDef,
) {
  if (order.incident == null) return null;
  const state = ShipperIncidentStateSchema.parse(order.incident);
  if (state.phase !== P.ARMED) return state;
  const atPickup = state.code === I.BULKY || state.code === I.SLOW_KITCHEN;
  const atDropoff = state.code === I.NO_SHOW || state.code === I.LATE_CUSTOMER;
  if (
    order.status !==
    (atPickup ? O.AT_PICKUP : atDropoff ? O.AT_DROPOFF : O.CARRYING)
  )
    return state;
  if (state.code === I.RAIN_COVER) {
    const { data } = await config.get("weather");
    const weather = resolveWeatherAt(now, data).code;
    if (weather !== WEATHER.RAINY) return state;
  }
  const reroute =
    state.code === I.EXTRA_STOP || state.code === I.CHANGE_DROPOFF;
  const route = reroute
    ? alternateRoute(
        offer,
        level,
        rank,
        vehicle?.speed ?? 0,
        cfg,
        state.code === I.EXTRA_STOP,
      )
    : null;
  const next = {
    ...state,
    phase: reroute && !route ? P.DONE : P.PROMPT,
    route,
    accepted: null,
  };
  await tx.shipperOrder.update({
    where: { id: order.id },
    data: { incident: next },
  });
  return next;
}

export function incidentOrderView(
  state: ShipperIncidentState | null,
  offer: ShipperOffer,
  cfg: Pick<ShipperConfig, "refuseCourtesyLoss">,
) {
  return (
    state &&
    shipperIncidentView(
      state,
      offer,
      state.route ? (findPoi(state.route.poi)?.name ?? null) : null,
      cfg.refuseCourtesyLoss,
    )
  );
}

async function requireRoadStop(
  redis: RedisTokenService,
  order: IncidentOrder,
  now: Date,
  cfg: ShipperConfig,
  seconds: number,
  since: number,
) {
  const visit = await getCityVisit(redis, order.playerId);
  const samples = visit
    ? await readShipperPath(redis, order.id, visit.cityVisit)
    : [];
  const [latest] = samples;
  if (
    !visit?.vehicle ||
    !latest ||
    !shipperStoppedAt(samples, latest, visit.cityVisit, since, +now, {
      ...cfg,
      arrivalHoldSeconds: seconds,
      arrivalRadiusM: cfg.handoffRadiusM,
    })
  )
    throw new BadRequestException(
      "Hãy tấp vào vị trí an toàn và dừng xe đủ lâu.",
    );
}

export async function settleShipperNoShow(
  tx: Tx,
  config: GameConfigService,
  order: IncidentOrder,
  offer: ShipperOffer,
  state: ShipperIncidentState,
  key: string,
  now: Date,
  cfg: ShipperConfig,
  level: number,
) {
  let retainedMeal: string | null = null;
  const parcel = offer.goodsSource === SHIPPER_GOODS_SOURCE.PARCEL;
  if (!parcel && offer.kind === SHIPPER_KIND.FOOD && offer.item) {
    const { code, name, quantity } = offer.item;
    if (offer.goodsSource === SHIPPER_GOODS_SOURCE.MERCHANT) {
      const cargo = await removeShipperCargo(tx, order);
      if (!cargo.count)
        throw new ConflictException("Không tìm thấy suất ăn quán đã giao.");
      const { data: inventory } = await config.get("inventory");
      await addInventoryItem(
        tx,
        order.playerId,
        { code, name, type: "FOOD" },
        quantity,
        inventory,
      );
      retainedMeal = name;
    } else if (
      (await countInventoryItem(tx, order.playerId, code)) >= quantity
    ) {
      retainedMeal = name;
    }
  } else {
    await removeShipperCargo(tx, order);
  }
  const remaining = parcel ? 0 : Math.max(0,
    shipperDailyXuCap(cfg, level) - await earnedShipperXuToday(tx, order.playerId, now));
  const compensationXu = Math.min(remaining, shipperIncidentQuote(state, offer));
  const farePct = !offer.mission && state.bonusXu ? await nextShipperFarePct(tx, order.playerId, now, cfg) : 1;
  const bonusXu = Math.min(remaining - compensationXu, Math.round(state.bonusXu * farePct));
  if (compensationXu)
    await applyLedger(
      tx,
      order.playerId,
      [{ currency: "GOLD", delta: BigInt(compensationXu) }],
      "SHIPPER_COMPENSATION",
      { type: "shipper", id: order.id },
      `shipper:no-show:${order.id}`,
    );
  if (bonusXu)
    await applyLedger(tx, order.playerId, [{ currency: "GOLD", delta: BigInt(bonusXu) }],
      "SHIPPER_BONUS", { type: "shipper", id: order.id }, `shipper:no-show:bonus:${order.id}`);
  if (order.shiftId)
    await addShipperShiftDelivery(tx, order.shiftId, {
      fareXu: 0, tipXu: 0, bonusXu, compensationXu, platformFeeXu: 0,
      ...shipperTripCost(offer.distanceM, order.fuelMetersPerXu),
    }, nextShipperOfferAt(cfg, now));
  const receipt = { orderId: order.id, compensationXu, ...(bonusXu > 0 && { bonusXu }), retainedMeal };
  await tx.shipperOrder.update({
    where: { id: order.id },
    data: {
      status: O.FAILED,
      endReason: E.CUSTOMER_NO_SHOW,
      completedAt: now,
      deliveryKey: key,
      deliveryReceipt: receipt,
      incident: { ...state, phase: P.DONE },
    },
  });
  await tx.shipperProfile.update({
    where: { playerId: order.playerId },
    data: { boardExpiresAt: null },
  });
  await resetShipperMissionStreak(tx, order.playerId, offer);
  return receipt;
}

export async function respondToShipperIncident(
  tx: Tx,
  config: GameConfigService,
  redis: RedisTokenService,
  order: IncidentOrder,
  offer: ShipperOffer,
  state: ShipperIncidentState | null,
  action: ShipperIncidentAction,
  key: string,
  now: Date,
  cfg: ShipperConfig,
  vehicle: string | null,
  level: number,
) {
  if (
    !state ||
    !incidentOrderView(state, offer, cfg)?.actions.some(
      (entry) => entry.action === action,
    )
  )
    throw new ConflictException(
      "Tình huống này đã thay đổi. Hãy tải lại Crab.",
    );
  const save = (
    incident: ShipperIncidentState,
    data: Prisma.ShipperOrderUpdateInput = {},
  ) =>
    tx.shipperOrder.update({
      where: { id: order.id },
      data: { incident, ...data },
    });
  if (action === A.REFUSE) {
    const declined = {
      ...state,
      phase: P.DONE,
      accepted: false,
      tipDelta: -state.refuseTip,
    };
    if (state.code === I.BULKY || state.code === I.SLOW_KITCHEN) {
      await save(declined, {
        status: O.CANCELLED,
        endReason: E.MERCHANT_CANCELLED,
      });
      await tx.shipperProfile.update({
        where: { playerId: order.playerId },
        data: { boardExpiresAt: null },
      });
    } else await save(declined);
    return { orderId: order.id };
  }
  if (state.code === I.LATE_CUSTOMER || state.code === I.NO_SHOW)
    await assertShipperHandoffPosition(
      redis,
      order.playerId,
      order.id,
      offer,
      true,
      now,
      cfg,
      vehicle,
      offer.carOrder && order.handoff && order.pickedUpAt ? {
        handoff: ShipperHandoffStateSchema.parse(order.handoff), since: order.pickedUpAt,
      } : undefined,
    );
  if (action === A.CONTINUE) {
    if (state.readyAt == null || +now < state.readyAt)
      throw new BadRequestException("Hãy chờ đủ thời gian trước khi tiếp tục.");
    if (state.code === I.CARSICK)
      await requireRoadStop(
        redis,
        order,
        now,
        cfg,
        state.waitSeconds,
        state.readyAt - ms(state.waitSeconds),
      );
    if (state.code === I.LATE_CUSTOMER && state.absent) {
      await save({
        ...state,
        code: I.NO_SHOW,
        phase: P.PROMPT,
        calls: 0,
        accepted: null,
        readyAt: null,
      });
      return { orderId: order.id };
    }
    if (state.code === I.NO_SHOW) {
      const calls = state.calls + 1;
      if (calls < SHIPPER_NO_SHOW_CALLS) {
        await save({
          ...state,
          calls,
          readyAt: +now + ms(state.noShowWaitSeconds / SHIPPER_NO_SHOW_CALLS),
        });
      } else if (offer.kind === SHIPPER_KIND.FOOD) {
        return settleShipperNoShow(tx, config, order, offer, state, key, now, cfg, level);
      } else {
        await save(
          { ...state, calls, phase: P.RETURN, readyAt: null },
          {
            status: O.RETURNING,
            endReason: E.CUSTOMER_NO_SHOW,
            deadlineAt: new Date(+now + ms(offer.durationSeconds)),
          },
        );
      }
    } else {
      await save({ ...state, phase: P.DONE, readyAt: null });
    }
    return { orderId: order.id };
  }
  if (state.code === I.RAIN_COVER || state.code === I.CARSICK)
    await requireRoadStop(
      redis,
      order,
      now,
      cfg,
      cfg.arrivalHoldSeconds,
      +(order.pickedUpAt ?? now),
    );
  const accepted: ShipperIncidentState = {
    ...state,
    phase: P.DONE,
    accepted: true,
    bonusXu: state.bonusXu + state.acceptXu,
    starDelta: state.acceptStars,
    tipDelta: state.acceptTip,
  };
  const updates: Prisma.ShipperOrderUpdateInput = {};
  if (state.extraSeconds)
    updates.deadlineAt = new Date(+order.deadlineAt + ms(state.extraSeconds));
  if (state.code === I.EXTRA_STOP && state.route) {
    accepted.phase = P.DETOUR;
    updates.deadlineAt = new Date(
      +order.deadlineAt +
        ms(Math.max(0, state.route.durationSeconds - offer.durationSeconds)),
    );
    updates.offer = { ...offer, distanceM: state.route.distanceM };
  }
  if (state.code === I.CHANGE_DROPOFF && state.route) {
    updates.offer = {
      ...offer,
      dropoffPoi: state.route.poi,
      distanceM: state.route.distanceM,
      rewardXu: state.route.rewardXu,
      durationSeconds: state.route.durationSeconds,
    };
    updates.deadlineAt = new Date(
      Math.max(+order.deadlineAt, +now + ms(state.route.durationSeconds)),
    );
  }
  if (state.code === I.SLOW_KITCHEN && order.handoff != null) {
    const handoff = ShipperHandoffStateSchema.parse(order.handoff);
    const readyAt =
      Math.max(handoff.readyAt ?? 0, +now) + ms(state.waitSeconds);
    updates.handoff = {
      ...handoff,
      readyAt,
      prepSeconds: Math.ceil((readyAt - +now) / 1000),
    };
  }
  if (
    state.code === I.CARSICK ||
    state.code === I.LATE_CUSTOMER ||
    state.code === I.NO_SHOW
  ) {
    accepted.phase = P.WAIT;
    const wait =
      state.code === I.NO_SHOW
        ? state.noShowWaitSeconds / SHIPPER_NO_SHOW_CALLS
        : state.waitSeconds;
    accepted.readyAt = +now + ms(wait);
    if (state.code === I.NO_SHOW)
      updates.deadlineAt = new Date(
        +order.deadlineAt + ms(state.noShowWaitSeconds),
      );
  }
  await save(accepted, updates);
  return { orderId: order.id };
}
