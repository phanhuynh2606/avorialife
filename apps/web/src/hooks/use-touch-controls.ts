import { useEffect, useState } from "react";
import type { TouchControlMode } from "../lib/settings";

export function useTouchControls(mode: TouchControlMode) {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const coarse = window.matchMedia("(pointer: coarse)");
    const update = () =>
      setEnabled(
        mode === "on"
          ? coarse.matches || navigator.maxTouchPoints > 0
          : mode === "auto" && coarse.matches,
      );
    update();
    coarse.addEventListener("change", update);
    return () => coarse.removeEventListener("change", update);
  }, [mode]);
  return enabled && mode !== "off";
}
