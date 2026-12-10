import { useEffect, useState } from "react";
import {
  HANOI_MAP,
  HANOI_SURFACE,
  HANOI_WALK,
  planHanoiMapStreets,
  planStreetLife,
} from "@avoria/game-config";
import { schedulePreparation } from "../preparation-frame";

/** Build the shared collision caches in separate tasks before prop factories use them. */
export function useCityWalkReady() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const stages = [
      () => planStreetLife(HANOI_SURFACE.sidewalk, HANOI_MAP),
      () => planHanoiMapStreets(HANOI_MAP),
      () => HANOI_WALK.walkable({ x: HANOI_MAP.bounds.west, y: HANOI_MAP.bounds.north }),
    ];
    let index = 0;
    let cancel = schedulePreparation(advance);
    function advance() {
      do { stages[index++]!(); } while (document.hidden && index < stages.length);
      if (index === stages.length) setReady(true);
      else cancel = schedulePreparation(advance);
    }
    return () => cancel();
  }, []);
  return ready;
}
