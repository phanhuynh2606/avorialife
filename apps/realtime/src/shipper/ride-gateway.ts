import { randomUUID } from "node:crypto";
import {
  RealtimeEvents,
  RIDE_DESTINATION,
  RIDE_MODE,
  RIDE_PHASE,
  RideBookSchema,
  RideCancelSchema,
  RideDestinationSchema,
  type RideDriver,
  type RidePose,
  type RideQuote,
  type RideReply,
  type RideState,
} from "@avoria/contracts";
import {
  bookNpcRide,
  InsufficientBalanceError,
  NpcRideBlocked,
  npcRideEligibility,
  settleNpcRide,
  type PrismaClient,
} from "@avoria/database";
import {
  npcRideFare,
  npcRidePickup,
  npcRidePose,
  npcRideRoute,
} from "@avoria/domain";
import {
  CITY_MAP_POIS,
  cityCurbStop,
  distance,
  HANOI_PORTALS,
  routeLength,
  zoneAt,
  type Point,
  type ShipperConfig,
} from "@avoria/game-config";
import { checkpointZone } from "../checkpoint-map";
import type { ConfigSource } from "../minigame/config-source";
import type { GameSocket } from "../socket-auth";

const RIDE_TICK_MS = 100;
const QUOTE_MIN_INTERVAL_MS = 400;
const QUOTE_TTL_MS = 30_000;
const RECOVERY_GRACE_MS = 60_000;

export interface RideRuntime {
  db: PrismaClient;
  config: ConfigSource<ShipperConfig>;
}

interface Quote {
  view: RideQuote;
  route: Point[];
  from: Point;
  home: boolean;
  expiresAt: number;
  pickup: ReturnType<typeof npcRidePickup>;
  config: ShipperConfig["npcRide"];
}

interface ActiveRide {
  quote: Quote;
  startedAt: number;
  pickupAt: number;
  // Hết lúc này mới bắt đầu chở; trước đó tài xế đứng chờ người chơi lên xe.
  departAt: number;
  meters: number;
  pose?: RidePose;
}

export function registerRideHandlers(
  socket: GameSocket,
  runtime: RideRuntime,
  deps: {
    travel(pose: RidePose, passenger: boolean): Promise<void>;
    driver(previous: RidePose | undefined, update: RideDriver): void;
  },
) {
  const d = socket.data;
  let quote: Quote | undefined;
  let active: ActiveRide | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let pending = false;
  let updating = false;
  let shuttingDown = false;
  let lastQuoteAt = 0;
  let driverPose: RidePose | undefined;
  let settlement: Promise<void> | undefined;
  const state = (value: RideState) =>
    socket.emit(RealtimeEvents.RIDE_STATE, value);

  function publishDriver(id: string, pose: RidePose | null) {
    deps.driver(driverPose, { id, pose });
    driverPose = pose ?? undefined;
  }

  function checkAvailable() {
    if (!socket.connected || !d.zoneId || !d.pos || d.interior || d.joining)
      throw new NpcRideBlocked("Chỉ gọi xe khi đang ở ngoài phố.");
    if (d.passengerVehicle || d.riding || active || settlement)
      throw new NpcRideBlocked(
        "Hãy xuống xe hoặc kết thúc chuyến Crab hiện tại.",
      );
    return d.pos;
  }

  const answer = async <T>(
    ack: (reply: RideReply<T>) => void,
    request: () => Promise<T>,
  ) => {
    if (typeof ack !== "function") return;
    try {
      ack({ ok: true, value: await request() });
    } catch (error) {
      if (!(
        error instanceof NpcRideBlocked ||
        error instanceof InsufficientBalanceError
      ))
        console.error("[Realtime] Lỗi chuyến Crab:", error);
      ack({
        ok: false,
        error:
          error instanceof NpcRideBlocked ||
          error instanceof InsufficientBalanceError
            ? error.message
            : "Crab đang bận. Hãy thử lại.",
      });
    }
  };

  socket.on(
    RealtimeEvents.RIDE_QUOTE,
    (raw: unknown, ack: (reply: RideReply<RideQuote>) => void) =>
      void answer(ack, async () => {
        const now = Date.now();
        if (pending || now - lastQuoteAt < QUOTE_MIN_INTERVAL_MS)
          throw new NpcRideBlocked("Hãy đợi trước khi xem lại giá.");
        lastQuoteAt = now;
        quote = undefined;
        const destination = RideDestinationSchema.safeParse(raw);
        if (!destination.success)
          throw new NpcRideBlocked("Điểm đến không hợp lệ.");
        const from = checkAvailable();
        const lifecycle = d.lifecycle;
        const { npcRide: config } = await runtime.config.get();
        const freeRemaining = await npcRideEligibility(
          runtime.db,
          d.playerId,
          new Date(),
          config,
        );
        if (
          d.lifecycle !== lifecycle ||
          lastQuoteAt !== now ||
          checkAvailable() !== from
        )
          throw new NpcRideBlocked("Vị trí đã đổi. Hãy xem lại giá.");
        const target = destination.data;
        const home = target.kind === RIDE_DESTINATION.HOME;
        const poi =
          target.kind === RIDE_DESTINATION.POI
            ? CITY_MAP_POIS.find((item) => item.code === target.code)
            : undefined;
        const stop = poi ? cityCurbStop(poi.at, poi.code)
          : target.kind === RIDE_DESTINATION.PIN ? cityCurbStop(target) : undefined;
        const stops = home
          ? HANOI_PORTALS.map(({ at }) => at)
          : stop ? [stop] : [];
        const best = stops
          .map((to) => npcRideRoute(from, to))
          .filter((route) => route.length > 1)
          .map((route) => ({ route, meters: routeLength(route) }))
          .sort((a, b) => a.meters - b.meters)[0];
        if (!best || best.meters < 1)
          throw new NpcRideBlocked("Không có tuyến xe đến điểm này.");
        const fareXu = npcRideFare(best.meters, config);
        const pickup = npcRidePickup(from, config);
        const view = {
          id: randomUUID(),
          meters: best.meters,
          driverXu: freeRemaining > 0 ? 0 : fareXu,
          instantXu: Math.round(fareXu * config.instantMultiplier),
          freeRemaining,
          pickupSeconds: pickup ? Math.ceil(pickup.seconds) : null,
        };
        quote = {
          view,
          route: best.route,
          from,
          home,
          expiresAt: now + QUOTE_TTL_MS,
          pickup,
          config,
        };
        return view;
      }),
  );

  socket.on(
    RealtimeEvents.RIDE_BOOK,
    (raw: unknown, ack: (reply: RideReply<void>) => void) =>
      void answer(ack, async () => {
        const intent = RideBookSchema.safeParse(raw);
        if (!intent.success)
          throw new NpcRideBlocked("Yêu cầu đặt xe không hợp lệ.");
        const chosen = quote;
        const now = Date.now();
        if (
          pending ||
          !chosen ||
          chosen.view.id !== intent.data.quoteId ||
          chosen.expiresAt < now
        )
          throw new NpcRideBlocked("Báo giá đã hết hạn hoặc đang được xử lý.");
        const from = checkAvailable();
        if (distance(from, chosen.from) > 0.01)
          throw new NpcRideBlocked("Vị trí đã đổi. Hãy xem lại giá.");
        const mode = intent.data.mode;
        const instant = mode === RIDE_MODE.INSTANT;
        if (!instant && !chosen.pickup)
          throw new NpcRideBlocked("Chưa có xe tới điểm đón này.");
        const destination = chosen.route.at(-1)!;
        const zone = zoneAt(destination)!;
        const lifecycle = d.lifecycle;
        pending = true;
        quote = undefined;
        try {
          const pickupMs = (chosen.pickup?.seconds ?? 0) * 1000;
          const boardMs = chosen.config.boardSeconds * 1000;
          const totalMs =
            pickupMs +
            boardMs +
            (chosen.view.meters / chosen.config.driverSpeedMps) * 1000;
          const booked = await bookNpcRide(runtime.db, {
            id: chosen.view.id,
            playerId: d.playerId,
            mode,
            now: new Date(now),
            expiresAt: new Date(now + totalMs + RECOVERY_GRACE_MS),
            fareXu: instant ? chosen.view.instantXu : chosen.view.driverXu,
            quotedFree: !instant && chosen.view.freeRemaining > 0,
            config: chosen.config,
            ...(instant && {
              checkpoint: {
                zoneId: checkpointZone(zone),
                x: destination.x,
                y: destination.y,
              },
            }),
          });
          if (!booked) throw new NpcRideBlocked("Chuyến Crab này đã được đặt.");
          const stillHere =
            socket.connected &&
            d.lifecycle === lifecycle &&
            !!d.zoneId &&
            !d.interior;
          if (instant) {
            if (stillHere) {
              const pose = npcRidePose(chosen.route, chosen.view.meters);
              await deps.travel(pose, false);
              state({
                id: chosen.view.id,
                phase: RIDE_PHASE.DONE,
                pose,
                home: chosen.home,
                ...booked,
              });
            }
          } else {
            active = {
              quote: chosen,
              startedAt: Date.now(),
              pickupAt: Date.now() + pickupMs,
              departAt: Date.now() + pickupMs + boardMs,
              meters: 0,
            };
            if (!stillHere || shuttingDown) {
              if (!shuttingDown) await finish(true);
            }
            else {
              state({
                id: chosen.view.id,
                phase: RIDE_PHASE.PICKUP,
                pose: npcRidePose(chosen.route, 0),
                route: chosen.route,
                pickupInMs: pickupMs,
                ...booked,
              });
              timer = setInterval(() => void tick(), RIDE_TICK_MS);
              void tick();
            }
          }
        } finally {
          pending = false;
        }
      }),
  );

  socket.on(
    RealtimeEvents.RIDE_CANCEL,
    (raw: unknown, ack: (reply: RideReply<void>) => void) =>
      void answer(ack, async () => {
        const id = RideCancelSchema.safeParse(raw);
        if (!id.success || active?.quote.view.id !== id.data)
          throw new NpcRideBlocked("Không còn chuyến Crab này.");
        await finish(true);
      }),
  );

  function finish(cancelled: boolean, involuntary = false) {
    if (settlement) return settlement;
    const ride = active;
    if (!ride) return Promise.resolve();
    const { quote: chosen, pose, meters } = ride;
    const id = chosen.view.id;
    const now = new Date();
    const finalXu = involuntary ? 0 : cancelled
      ? pose
        ? npcRideFare(meters, chosen.config)
        : 0
      : chosen.view.driverXu;
    const cooldownAt = cancelled && !involuntary
      ? new Date(+now + chosen.config.rideCancelCooldownSeconds * 1000)
      : null;
    const freeTrip = chosen.view.driverXu === 0 && chosen.view.freeRemaining > 0;
    const refund = involuntary
      ? freeTrip ? { freeTrip: true as const }
        : chosen.view.driverXu > 0 ? { xu: chosen.view.driverXu } : undefined
      : undefined;
    clearInterval(timer);
    publishDriver(id, null);
    active = undefined;
    settlement = (async () => {
      if (pose && socket.connected && d.zoneId)
        await deps
          .travel(pose, false)
          .catch((error) =>
            console.error("[Realtime] Lỗi cập nhật điểm xuống xe Crab:", error),
          );
      let balanceXu: number | undefined;
      for (let retry = 0; retry < 3; retry++) {
        try {
          balanceXu = await settleNpcRide(
            runtime.db,
            d.playerId,
            id,
            now,
            finalXu,
            cooldownAt,
            involuntary,
          );
          break;
        } catch (error) {
          console.error("[Realtime] Lỗi chốt chuyến Crab:", error);
        }
      }
      state({
        id,
        phase: cancelled ? RIDE_PHASE.CANCELLED : RIDE_PHASE.DONE,
        pose,
        home: !cancelled && chosen.home,
        balanceXu,
        refund: balanceXu === undefined ? undefined : refund,
      });
    })().finally(() => {
      settlement = undefined;
    });
    return settlement;
  }

  async function tick() {
    if (!active || updating) return;
    const ride = active;
    const now = Date.now();
    const { quote: chosen } = ride;
    const id = chosen.view.id;
    if (now < ride.departAt) {
      const pickup = chosen.pickup!;
      const t = Math.min(1, (now - ride.startedAt) / Math.max(1, ride.pickupAt - ride.startedAt));
      publishDriver(
        id,
        npcRidePose(pickup.route, routeLength(pickup.route) * t),
      );
      return;
    }
    updating = true;
    try {
      ride.meters = Math.min(
        chosen.view.meters,
        ((now - ride.departAt) / 1000) * chosen.config.driverSpeedMps,
      );
      ride.pose = npcRidePose(chosen.route, ride.meters);
      publishDriver(id, ride.pose);
      await deps.travel(ride.pose, true);
      if (active !== ride) return;
      state({ id, phase: RIDE_PHASE.RIDING, pose: ride.pose });
      if (ride.meters >= chosen.view.meters) await finish(false);
    } catch (error) {
      console.error("[Realtime] Lỗi cập nhật chuyến Crab:", error);
      if (!shuttingDown) await finish(true, true);
    } finally {
      updating = false;
    }
  }

  return {
    busy: () => pending || !!active || !!settlement,
    leave: () => void finish(true),
    shutdown: () => {
      shuttingDown = true;
      clearInterval(timer);
      active = undefined;
    },
  };
}
