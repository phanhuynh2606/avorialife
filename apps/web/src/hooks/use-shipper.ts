"use client";

import {
  ApiRoutes,
  SHIPPER_STATUS,
  ShipperBoardSchema,
  type ShipperBoard,
  type ShipperOfferEvent,
} from "@avoria/contracts";
import { DAY_MS, getGameDayStart } from "@avoria/game-config";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { api } from "../lib/api";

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
  enabled: boolean;
  open: boolean;
  inCity: boolean;
  shiftVersion: number;
  setNavTarget: Dispatch<SetStateAction<string | null>>;
}

export function useShipper({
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
    const next = Math.min(deadline ? Date.parse(deadline) : Infinity, midnight);
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(
      () => void refresh().catch(() => undefined),
      Math.max(100, next - now + 100),
    );
    return () => clearTimeout(timer);
  }, [board, clockOffset, enabled, open, inCity, refresh]);

  const order = board?.active;
  const target = order
    ? order.pickedUp && order.status !== SHIPPER_STATUS.RETURNING
      ? order.dropoffPoi
      : order.pickupPoi
    : null;
  useEffect(() => {
    const old = previousTarget.current;
    previousTarget.current = inCity ? target : null;
    if (inCity && target) setNavTarget(target);
    else if (old) setNavTarget((current) => (current === old ? null : current));
  }, [inCity, setNavTarget, target]);

  return { board, clockOffset, error, refresh, target };
}
