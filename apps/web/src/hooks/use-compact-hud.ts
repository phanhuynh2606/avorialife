import { useSyncExternalStore } from "react";

// Giữ cùng media query với hud-responsive.css để chat và minimap đổi cùng bố cục.
const COMPACT_HUD_QUERY = "(width <= 700px), (pointer: coarse)";

function subscribe(onChange: () => void) {
  const media = window.matchMedia(COMPACT_HUD_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

export function useCompactHud() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(COMPACT_HUD_QUERY).matches,
    () => false,
  );
}
