import { useCallback, useEffect, useMemo, useRef } from "react";
import type { InteriorSlot } from "@avoria/game-config";

/** VehicleMesh reports only after its visible group has committed. */
export function useShowroomReady(
  slots: readonly InteriorSlot[],
  onReady?: () => void,
) {
  const loaded = useMemo(() => new Set<InteriorSlot>(), [slots]);
  const latest = useRef(onReady);
  latest.current = onReady;
  const complete = useCallback(() => {
    if (loaded.size === slots.length) latest.current?.();
  }, [loaded, slots]);
  useEffect(complete, [complete, onReady]);
  return useCallback(
    (slot: InteriorSlot, ready: boolean) => {
      if (!slots.includes(slot)) return;
      if (ready) loaded.add(slot);
      else loaded.delete(slot);
      if (ready) complete();
    },
    [slots, loaded, complete],
  );
}
