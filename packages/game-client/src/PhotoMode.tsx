import { useFrame } from "@react-three/fiber";
import { createContext, useEffect, useRef, useState, type ReactNode } from "react";
import { CITY_MAP_POIS, distance } from "@avoria/game-config";
import { usePlayerPos, usePlayerVehicle } from "./hooks/use-player-pos";
import type { GameBridge, GameCommand } from "./bridge";

export const TakingPhoto = createContext(false);

interface PhotoModeProps {
  bridge: GameBridge;
  zone: string;
  canRender: () => boolean;
  children: ReactNode;
}

export function PhotoMode({
  bridge,
  zone,
  canRender,
  children,
}: PhotoModeProps) {
  const position = usePlayerPos();
  const vehicle = usePlayerVehicle();
  const pending = useRef<Extract<GameCommand, { type: "captureFrame" }> | null>(null);
  const [takingFrame, setTakingFrame] = useState(false);
  const [active, setActive] = useState(!!bridge.photo);
  useEffect(() => {
    const off = bridge.onCommand((command) => {
      if (command.type === "captureFrame") {
        const previous = pending.current;
        pending.current = command;
        setTakingFrame(true);
        previous?.done(null);
      }
      if (command.type === "setPhoto") setActive(!!command.session);
    });
    return () => {
      off();
      const request = pending.current;
      pending.current = null;
      setTakingFrame(false);
      request?.done(null);
    };
  }, [bridge]);
  // Sau cả hai đường render, trước khi trình duyệt xóa drawing buffer.
  useFrame(({ gl }) => {
    const request = pending.current;
    if (takingFrame && request && canRender()) {
      pending.current = null;
      setTakingFrame(false);
      const stats = bridge.frameStats;
      if (!stats) return request.done(null);
      const at = { x: position.x, y: position.z };
      const poi =
        zone === "city"
          ? CITY_MAP_POIS.reduce((a, b) =>
              distance(at, a.at) <= distance(at, b.at) ? a : b,
            ).code
          : undefined;
      const diagnostics = {
        ...stats,
        frameP95Ms: Math.round(stats.frameP95Ms * 10) / 10,
        ...at,
        zone,
        poi,
        vehicle: vehicle.code ?? undefined,
        width: window.innerWidth,
        height: window.innerHeight,
        dpr: window.devicePixelRatio,
      };
      try {
        gl.domElement.toBlob(
          (blob) => request.done(blob ? { blob, diagnostics } : null),
          "image/webp",
          0.85,
        );
      } catch {
        request.done(null);
      }
      return;
    }
    const photo = bridge.photo;
    if (!active || !photo?.capture || !canRender()) return;
    const capture = photo.capture;
    delete photo.capture;
    try {
      gl.domElement.toBlob(capture, "image/png");
    } catch {
      capture(null);
    }
  }, 2);
  return (
    <TakingPhoto.Provider value={active || takingFrame}>
      {children}
    </TakingPhoto.Provider>
  );
}
