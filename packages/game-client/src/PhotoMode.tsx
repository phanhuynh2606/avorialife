import { useFrame } from "@react-three/fiber";
import { createContext, useEffect, useState, type ReactNode } from "react";
import type { GameBridge } from "./bridge";

export const TakingPhoto = createContext(false);

interface PhotoModeProps {
  bridge: GameBridge;
  canRender: () => boolean;
  children: ReactNode;
}

export function PhotoMode({ bridge, canRender, children }: PhotoModeProps) {
  const [active, setActive] = useState(!!bridge.photo);
  useEffect(
    () =>
      bridge.onCommand((command) => {
        if (command.type === "setPhoto") setActive(!!command.session);
      }),
    [bridge],
  );
  // Sau cả hai đường render, trước khi trình duyệt xóa drawing buffer.
  useFrame(({ gl }) => {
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
  return <TakingPhoto.Provider value={active}>{children}</TakingPhoto.Provider>;
}
