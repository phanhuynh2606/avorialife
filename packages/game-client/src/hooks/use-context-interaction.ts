import { useEffect, useRef } from "react";
import type { GameBridge, NearbyInteraction } from "../bridge";

export function useContextInteraction(
  bridge: GameBridge | undefined,
  read: () => NearbyInteraction | null,
) {
  const current = useRef(read);
  current.current = read;
  useEffect(
    () => bridge?.registerInteraction(() => current.current()),
    [bridge],
  );
}
