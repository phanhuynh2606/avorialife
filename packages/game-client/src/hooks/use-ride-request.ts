import { useCallback, useEffect, useRef, useState } from "react";
import type { VehicleCode } from "@avoria/game-config";
import type { GameBridge } from "../bridge";
import { driveKey } from "../hanoi/drive-controls";

const RIDE_LOAD_TIMEOUT_MS = 15_000;

interface RideRequest {
  vehicle: VehicleCode;
  instant: boolean;
}

export function useRideRequest(
  bridge: GameBridge | undefined,
  city: boolean,
  vehicle: VehicleCode | null | undefined,
  autoRide: boolean,
) {
  const [ridingVehicle, setRidingVehicle] = useState<VehicleCode | null>(null);
  const [request, setRequest] = useState<RideRequest | null>(null);
  const pending = city && request?.vehicle === vehicle ? request : null;
  const riding = city && !!vehicle && ridingVehicle === vehicle;
  const ridingRef = useRef(riding);
  ridingRef.current = riding;
  const queued = useRef(false);
  const ready = useRef(false);
  const dismount = useRef(() => {});
  const requestRide = useRef<(on?: boolean) => void>(() => {});

  const setRiding = useCallback((on: boolean) => {
    // Clip có thể đổi vị trí trước khi React render lại. Gửi đúng trạng thái ngay trong frame đó.
    const next = on && city ? vehicle ?? null : null;
    ridingRef.current = !!next;
    setRidingVehicle(next);
  }, [city, vehicle]);
  const onReadyChange = useCallback((value: boolean) => {
    ready.current = value;
  }, []);
  const onLoadError = useCallback(() => {
    setRequest(null);
    setRiding(false);
    bridge?.emit({ type: "notice", message: "Không tải được xe. Bạn có thể thử lại." });
  }, [bridge, setRiding]);

  requestRide.current = (on) => {
    if (!city) return;
    if (!vehicle) {
      queued.current = on === true;
      return;
    }
    if (pending) {
      if (on !== true) setRequest(null);
    } else if (riding) {
      if (on !== true) dismount.current();
    } else if (on !== false) {
      setRequest({ vehicle, instant: false });
    }
  };

  useEffect(() => {
    setRidingVehicle((previous) => city && previous === vehicle ? previous : null);
    if (city && vehicle && (autoRide || queued.current)) {
      setRequest({ vehicle, instant: autoRide });
      queued.current = false;
    } else {
      setRequest(null);
    }
  }, [autoRide, city, vehicle]);

  useEffect(() => bridge?.onCommand((command) => {
    if (command.type === "toggleRide") requestRide.current(command.on);
  }), [bridge]);

  useEffect(() => {
    if (!city || !vehicle) return;
    const onKey = (event: KeyboardEvent) => {
      const focused = document.activeElement;
      if ((ridingRef.current ? driveKey(event.code) : event.code) !== "KeyB" || event.repeat ||
        (focused instanceof HTMLElement &&
          (/INPUT|TEXTAREA|SELECT/.test(focused.tagName) || focused.isContentEditable))) return;
      requestRide.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [city, vehicle]);

  useEffect(() => {
    if (!pending) return;
    const timeout = setTimeout(() => {
      if (!ready.current) onLoadError();
    }, RIDE_LOAD_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [pending, onLoadError]);

  function takeReadyRequest() {
    if (!pending || !ready.current) return null;
    setRequest(null);
    return pending;
  }

  return { requestRide, riding, ridingRef, setRiding, pending, dismount, onReadyChange, onLoadError, takeReadyRequest };
}
