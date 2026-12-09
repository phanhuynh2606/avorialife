"use client";

import {
  ApiRoutes,
  SHIPPER_ACTION,
  SHIPPER_CAR_KIND,
  SHIPPER_HANDOFF,
  SHIPPER_PROFILE_OP,
  SHIPPER_STATUS,
  ShipperBoardSchema,
  ShipperIncidentReceiptSchema,
  ShipperRefusalReceiptSchema,
  SHIPPER_REFUSAL_MESSAGE,
  type ShipperBoard,
  type ShipperOfferEvent,
} from "@avoria/contracts";
import type { GameBridge, GameEvent } from "@avoria/game-client/bridge";
import { playSfx } from "@avoria/game-client/audio";
import { DAY_MS, getGameDayStart, isNearPoi, SHIPPER_GEAR_POI, SHIPPER_KIND, SHIPPER_PRACTICE_PARK, SHIPPER_PRACTICE_STEP } from "@avoria/game-config";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { api, idempotentApi } from "../lib/api";

const INCIDENT_REFRESH_MS = 4_000;
const TIRED_REFRESH_MS = 5_000;
const ARRIVAL_RETRY_MS = 750;

export const shipperClockNow = () => performance.timeOrigin + performance.now();
export const shipperSecondsLeft = (until: string | null | undefined, now: number) =>
  until ? Math.max(0, Math.ceil((Date.parse(until) - now) / 1000)) : 0;
export const formatShipperClock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

export function useShipperOfferBadge(offer: ShipperOfferEvent | null, clockOffset: number) {
  const [expired, setExpired] = useState<ShipperOfferEvent | null>(null);
  const expiresAt = offer ? Date.parse(offer.expiresAt) - clockOffset : 0;
  useEffect(() => {
    if (!offer || expiresAt <= shipperClockNow()) return;
    const timer = setTimeout(() => setExpired(offer), expiresAt - shipperClockNow());
    return () => clearTimeout(timer);
  }, [offer, expiresAt]);
  return !!offer && offer !== expired && expiresAt > shipperClockNow();
}

interface ShipperOptions {
  bridge: GameBridge;
  enabled: boolean;
  open: boolean;
  inCity: boolean;
  shiftVersion: number;
  setNavTarget: Dispatch<SetStateAction<string | null>>;
  onToast: (message: string) => void;
  onChanged: () => Promise<void>;
}

export function useShipper({
  bridge,
  enabled,
  open,
  inCity,
  shiftVersion,
  setNavTarget,
  onToast,
  onChanged,
}: ShipperOptions) {
  const [board, setBoard] = useState<ShipperBoard | null>(null);
  const [clockOffset, setClockOffset] = useState(0);
  const [error, setError] = useState("");
  const request = useRef(0);
  const previousTarget = useRef<string | null>(null);
  const lastCallback = useRef<string | null>(null);
  const pendingArrival = useRef(false);
  const lastArrivalAttempt = useRef(-Infinity);
  const cityPosition = useRef<Extract<GameEvent, { type: "cityMove" }> | null>(null);
  const pendingPractice = useRef(false);

  useEffect(() => {
    cityPosition.current = null;
    return bridge.onEvent((event) => {
      if (event.type === "cityMove") cityPosition.current = event;
    });
  }, [bridge]);

  const refresh = useCallback(async ({ silent = false } = {}) => {
    const version = ++request.current;
    try {
      const next = ShipperBoardSchema.parse(await api(ApiRoutes.SHIPPER.BASE));
      if (version !== request.current) return;
      setClockOffset(Date.parse(next.serverNow) - shipperClockNow());
      setBoard(next);
      setError("");
    } catch (error) {
      if (!silent && version === request.current)
        setError(
          error instanceof Error
            ? error.message
            : "Không tải được bảng đơn Shipper.",
        );
      throw error;
    }
  }, []);

  useEffect(() => {
    if (enabled) void refresh().catch(() => undefined);
    else {
      request.current++;
      setBoard(null);
    }
  }, [enabled, refresh]);

  useEffect(() => {
    if (enabled && (open || inCity || shiftVersion > 0)) void refresh().catch(() => undefined);
  }, [enabled, open, inCity, shiftVersion, refresh]);

  useEffect(() => {
    if (!enabled || !board) return;
    const now = shipperClockNow() + clockOffset;
    const receiving = inCity && board.shift && !board.shift.endedAt;
    const deadline = board.active
      ? (Date.parse(board.active.deadlineAt) > now ? board.active.deadlineAt : board.active.expiresAt)
      : (open || receiving ? board.refreshAt : null);
    const midnight =
      open && board.unlocked
        ? getGameDayStart(new Date(now)).getTime() + DAY_MS
        : Infinity;
    const next = Math.min(deadline ? Date.parse(deadline) : Infinity, midnight,
      (open || receiving) ? board.demand?.nextChangeAt ?? Infinity : Infinity,
      (open || receiving) && board.tired ? now + TIRED_REFRESH_MS : Infinity);
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(
      () => void refresh().catch(() => undefined),
      Math.max(100, next - now + 100),
    );
    return () => clearTimeout(timer);
  }, [board, clockOffset, enabled, open, inCity, refresh]);

  const order = board?.active;
  const activeId = order?.id;
  const status = order?.status;
  const waypoint = order?.incident?.waypoint ?? null;
  const arrival = enabled && inCity ? order?.arrival : undefined;
  const arrivalKey = arrival ? `${activeId}:${status}:${waypoint ?? ""}` : null;
  useEffect(() => {
    if (!arrival || !arrivalKey || !activeId || !status) {
      bridge.send({ type: "shipperArrival", target: null });
      return;
    }
    let confirmed = false;
    bridge.send({ type: "shipperArrival", target: { ...arrival, key: arrivalKey } });
    return bridge.onEvent((event) => {
      if (event.type !== "shipperArrivalProgress" || event.key !== arrivalKey || event.progress < 1 ||
          (arrival.requiresVehicle && !cityPosition.current?.riding) || confirmed || pendingArrival.current ||
          performance.now() - lastArrivalAttempt.current < ARRIVAL_RETRY_MS) return;
      pendingArrival.current = true;
      lastArrivalAttempt.current = performance.now();
      void idempotentApi(`${ApiRoutes.SHIPPER.BASE}/${SHIPPER_ACTION.ARRIVE}`, {
        method: "POST", body: JSON.stringify({ orderId: activeId, arrival: { status, waypoint } }),
      }).then(async (result) => {
        if (ShipperRefusalReceiptSchema.safeParse(result).success) onToast(SHIPPER_REFUSAL_MESSAGE);
        const receipt = ShipperIncidentReceiptSchema.safeParse(result);
        if (receipt.success) {
          const { compensationXu, retainedMeal } = receipt.data;
          onToast(`Khách vắng · +${compensationXu.toLocaleString("vi-VN")} Xu${retainedMeal ? ` · Giữ ${retainedMeal}` : ""}`);
          void onChanged().catch(() => undefined);
        }
        await refresh();
        confirmed = true;
      }).catch(() => {
        // Mẫu realtime có thể chưa đủ ngay khi vòng trên máy người chơi đầy.
      }).finally(() => { pendingArrival.current = false; });
    });
  }, [activeId, arrival, arrivalKey, bridge, onChanged, onToast, refresh, status, waypoint]);
  useEffect(() => {
    if (!enabled || !inCity || !activeId) return;
    const timer = setInterval(() => void refresh().catch(() => undefined), INCIDENT_REFRESH_MS);
    return () => clearInterval(timer);
  }, [activeId, enabled, inCity, refresh]);
  const speedLimit = inCity && order?.pickedUp ? order.incident?.speedMps ?? null : null;
  useEffect(() => {
    bridge.send({ type: "shipperSpeed", limit: speedLimit });
  }, [bridge, speedLimit]);
  const carryingPassenger = enabled && inCity &&
    order?.kind === SHIPPER_KIND.PASSENGER && order.pickedUp &&
    order.status !== SHIPPER_STATUS.RETURNING && !(order.status === SHIPPER_STATUS.AT_DROPOFF && order.handoff);
  const bulky = enabled && inCity && order?.kind === SHIPPER_CAR_KIND.BULKY && order.pickedUp;
  useEffect(() => {
    bridge.send({ type: "shipperPassenger", carrying: carryingPassenger, bulky });
  }, [bridge, carryingPassenger, bulky]);
  useEffect(() => {
    const handoff = inCity && enabled ? order?.handoff : null;
    const passenger = order?.kind === SHIPPER_KIND.PASSENGER && order.status === SHIPPER_STATUS.AT_DROPOFF;
    const host = order && handoff && (handoff.called || passenger) ? {
      orderId: order.id,
      poi: order.dropoffPoi,
      passenger,
      line: handoff.pin
        ? `${handoff.callback ? "Tôi gọi lại nhé. " : ""}Mã nhận hàng là ${handoff.pin}.`
        : order.customer?.greeting ?? (passenger ? "Cảm ơn, tôi tới nơi rồi!" : "Tôi ra nhận hàng đây!"),
    } : undefined;
    const boarding = order?.kind === SHIPPER_CAR_KIND.GROUP && !order.pickedUp &&
      order.carOrder?.passengers && handoff?.readyAt && handoff.carProgress &&
      handoff.actions.includes(SHIPPER_HANDOFF.CAR_READY)
        ? { orderId: order.id, count: order.carOrder.passengers, seconds: handoff.carProgress.seconds,
            localReadyAt: handoff.readyAt - clockOffset }
        : undefined;
    bridge.send({ type: "shipperHandoff", active: !!handoff || !!(inCity && order?.incident?.actions.length), host, boarding });
    if (order && handoff?.callback && lastCallback.current !== order.id) {
      lastCallback.current = order.id;
      playSfx("bell");
    }
  }, [bridge, clockOffset, enabled, inCity, order]);
  const onDuty = enabled && inCity && !!board?.shift && !board.shift.endedAt;
  const cargoBoxSkin = board?.onboarding?.cargoBoxSkin ?? null;
  const careerTier = board?.career?.tier ?? 0;
  useEffect(() => {
    bridge.send({ type: "shipperDuty", active: onDuty, cargoBoxSkin, careerTier });
  }, [bridge, onDuty, cargoBoxSkin, careerTier]);
  const practice = board?.practice;
  const practiceStep = enabled && inCity && !order && board?.gearIssued ? practice?.step : undefined;
  const practiceKey = practiceStep === SHIPPER_PRACTICE_STEP.DRIVE || practiceStep === SHIPPER_PRACTICE_STEP.PARK
    ? `practice:${practiceStep}` : null;
  useEffect(() => {
    bridge.send({ type: "shipperPractice", key: practiceKey, holdSeconds: practice?.holdSeconds ?? 1, maxSpeed: practice?.maxSpeed ?? 0 });
  }, [bridge, practiceKey, practice?.holdSeconds, practice?.maxSpeed]);
  useEffect(() => {
    const mounting = practiceStep === SHIPPER_PRACTICE_STEP.MOUNT;
    if (!mounting && !practiceKey) return;
    let lastAttempt = -Infinity;
    let accepted = false;

    function advance(ready: boolean) {
      const now = performance.now();
      if ((!ready && !accepted) || pendingPractice.current || now - lastAttempt < ARRIVAL_RETRY_MS) return;
      pendingPractice.current = true;
      lastAttempt = now;
      void (async () => {
        if (!accepted) {
          await idempotentApi(`${ApiRoutes.SHIPPER.BASE}/profile/${SHIPPER_PROFILE_OP.PRACTICE}`, { method: "POST", body: "{}" });
          accepted = true;
        }
        await refresh({ silent: true });
      })().catch(() => {
        // Mẫu realtime có thể đến sau tín hiệu đã lên xe hoặc đã dừng trên client.
      }).finally(() => { pendingPractice.current = false; });
    }

    function advanceMount() {
      const position = cityPosition.current;
      advance(!!position?.riding && isNearPoi(position, SHIPPER_GEAR_POI));
    }

    const unsubscribe = bridge.onEvent((event) => {
      if (mounting && event.type === "cityMove") advanceMount();
      if (!mounting && event.type === "shipperArrivalProgress" && event.key === practiceKey) {
        const reached = practiceStep === SHIPPER_PRACTICE_STEP.DRIVE
          ? event.distance <= SHIPPER_PRACTICE_PARK.radius
          : event.progress >= 1;
        advance(!!cityPosition.current?.riding && reached);
      }
    });
    // cityMove không phát liên tục khi xe đứng yên trước tiệm.
    const timer = setInterval(() => mounting ? advanceMount() : advance(false), ARRIVAL_RETRY_MS);
    return () => { unsubscribe(); clearInterval(timer); };
  }, [bridge, practiceKey, practiceStep, refresh]);

  const target = order
    ? order.pickedUp && order.status !== SHIPPER_STATUS.RETURNING
      ? order.incident?.waypoint ?? order.dropoffPoi
      : order.pickupPoi
    : null;
  useEffect(() => {
    const old = previousTarget.current;
    previousTarget.current = inCity ? target : null;
    if (inCity && target) setNavTarget(target);
    else if (old) setNavTarget((current) => (current === old ? null : current));
  }, [inCity, setNavTarget, target]);

  const parcelPoint = waypoint ? null : order?.pickedUp && order.status !== SHIPPER_STATUS.RETURNING
    ? order.parcelStops?.dropoff : order?.parcelStops?.pickup;
  const doorDropoff = !!order?.handoffEnabled && !order.parcelStops && order.pickedUp && !order.incident?.waypoint &&
    order.kind !== SHIPPER_KIND.PASSENGER && !order.carOrder && order.status !== SHIPPER_STATUS.RETURNING;
  return { board, clockOffset, error, refresh, target, doorDropoff, arrival, arrivalKey, parcelPoint };
}
