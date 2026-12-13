import type { LandmarkDiscovered } from "@avoria/contracts";
import { HANOI_DISCOVERIES, POIS, isNearPoi } from "@avoria/game-config";
import type { SocketData } from "../socket-auth";

export interface VisitStore {
  recordEventVisit?(
    playerId: string,
    poiCode: string,
    now: Date,
  ): Promise<void>;
  recordDiscovery?(
    playerId: string,
    code: string,
  ): Promise<LandmarkDiscovered | null>;
}

export function createVisitChecks(
  opts: VisitStore,
  refreshMs: number,
  notify: (playerId: string, event: LandmarkDiscovered) => void,
) {
  const checkDiscovery = (d: SocketData) => {
    if (!opts.recordDiscovery || !d.zoneId || !d.pos || d.interior) return;
    const seen = (d.discoveries ??= new Set());
    for (const { code, at, radius } of HANOI_DISCOVERIES) {
      if (
        seen.has(code) ||
        !(Math.hypot(d.pos.x - at.x, d.pos.y - at.y) <= radius)
      )
        continue;
      seen.add(code);
      void opts
        .recordDiscovery(d.playerId, code)
        .then((event) => {
          if (event) notify(d.playerId, event);
        })
        .catch((error) => {
          seen.delete(code);
          console.error("[Realtime] Không lưu được dấu khám phá:", error);
        });
    }
  };

  const checkEventVisit = (d: SocketData, now: number) => {
    checkDiscovery(d);
    if (!opts.recordEventVisit || !d.zoneId || !d.pos || d.interior) return;
    const position = d.pos;
    for (const poi of POIS) {
      if (
        Math.abs(position.x - poi.at.x) > poi.radius ||
        Math.abs(position.y - poi.at.y) > poi.radius
      )
        continue;
      const checks = (d.eventVisitChecks ??= new Map());
      if ((checks.get(poi.code) ?? 0) > now || !isNearPoi(position, poi.code))
        continue;
      checks.set(poi.code, now + refreshMs);
      void opts
        .recordEventVisit(d.playerId, poi.code, new Date(now))
        .catch((error) =>
          console.error("[Realtime] Không ghi được lượt ghé sự kiện:", error),
        );
    }
  };

  return { checkEventVisit, checkDiscovery };
}
