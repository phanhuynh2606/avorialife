"use client";

import {
  ApiRoutes,
  SHIPPER_STATUS,
  ShipperBoardSchema,
  type ShipperBoard,
  type ShipperOfferEvent,
} from "@avoria/contracts";
import type { GameBridge } from "@avoria/game-client/bridge";
import { playSfx } from "@avoria/game-client/audio";
import { DAY_MS, getGameDayStart, SHIPPER_KIND, SHIPPER_PRACTICE_STEP } from "@avoria/game-config";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { api } from "../lib/api";

const INCIDENT_REFRESH_MS = 4_000;
const TIRED_REFRESH_MS = 5_000;

export function useShipperOfferBadge(offer: ShipperOfferEvent | null, clockOffset: number) {
  const [expired, setExpired] = useState<ShipperOfferEvent | null>(null);
  const expiresAt = offer ? Date.parse(offer.expiresAt) - clockOffset : 0;
  useEffect(() => {
    if (!offer || expiresAt <= Date.now()) return;
    const timer = setTimeout(() => setExpired(offer), expiresAt - Date.now());
    return () => clearTimeout(timer);
  }, [offer, expiresAt]);
  return !!offer && offer !== expired && expiresAt > Date.now();
}

interface ShipperOptions {
  bridge: GameBridge;
  enabled: boolean;
  open: boolean;
  inCity: boolean;
  shiftVersion: number;
  setNavTarget: Dispatch<SetStateAction<string | null>>;
}

export function useShipper({
  bridge,
  enabled,
  open,
  inCity,
  shiftVersion,
  setNavTarget,
}: ShipperOptions) {
  const [board, setBoard] = useState<ShipperBoard | null>(null);
  const [clockOffset, setClockOffset] = useState(0);
  const [error, setError] = useState("");
  const request = useRef(0);
  const previousTarget = useRef<string | null>(null);
  const lastCallback = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    const version = ++request.current;
    try {
      const next = ShipperBoardSchema.parse(await api(ApiRoutes.SHIPPER.BASE));
      if (version !== request.current) return;
      setClockOffset(Date.parse(next.serverNow) - Date.now());
      setBoard(next);
      setError("");
    } catch (error) {
      if (version === request.current)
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
    const now = Date.now() + clockOffset;
    const receiving = inCity && board.shift && !board.shift.endedAt;
    const deadline =
      board.active?.deadlineAt ?? (open || receiving ? board.refreshAt : null);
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
  useEffect(() => {
    bridge.send({ type: "shipperPassenger", carrying: carryingPassenger });
  }, [bridge, carryingPassenger]);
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
    bridge.send({ type: "shipperHandoff", active: !!handoff || !!(inCity && order?.incident?.actions.length), host });
    if (order && handoff?.callback && lastCallback.current !== order.id) {
      lastCallback.current = order.id;
      playSfx("bell");
    }
  }, [bridge, enabled, inCity, order]);
  const onDuty = enabled && inCity && !!board?.shift && !board.shift.endedAt;
  const cargoBoxSkin = board?.onboarding?.cargoBoxSkin ?? null;
  const careerTier = board?.career?.tier ?? 0;
  useEffect(() => {
    bridge.send({ type: "shipperDuty", active: onDuty, cargoBoxSkin, careerTier });
  }, [bridge, onDuty, cargoBoxSkin, careerTier]);
  const practice = board?.practice;
  const practiceActive = enabled && inCity && !order && !!practice &&
    (practice.step === SHIPPER_PRACTICE_STEP.DRIVE || practice.step === SHIPPER_PRACTICE_STEP.PARK);
  useEffect(() => {
    bridge.send({ type: "shipperPractice", active: practiceActive, holdSeconds: practice?.holdSeconds ?? 1, maxSpeed: practice?.maxSpeed ?? 0 });
  }, [bridge, practiceActive, practice?.holdSeconds, practice?.maxSpeed]);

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

  const doorDropoff = !!order?.handoffEnabled && order.pickedUp && !order.incident?.waypoint &&
    order.kind !== SHIPPER_KIND.PASSENGER && order.status !== SHIPPER_STATUS.RETURNING;
  return { board, clockOffset, error, refresh, target, doorDropoff };
}
