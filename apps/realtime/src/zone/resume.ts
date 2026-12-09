import { INTERIORS } from "@avoria/game-config";
import type { SocketData } from "../socket-auth";

const RESUME_WINDOW_MS = 6 * 60_000;

type ResumeState = Pick<
  SocketData,
  | "sid"
  | "resumeKey"
  | "interior"
  | "vehicle"
  | "riding"
  | "vehicleYaw"
  | "cityVisit"
  | "shipperMeters"
> &
  Required<Pick<SocketData, "pos" | "zoneId">> & { expiresAt: number };

// shortcut: chỉ giữ trên tiến trình realtime, dùng kho chung nếu chạy nhiều tiến trình.
export function createZoneResume() {
  const states = new Map<string, ResumeState>();
  return {
    save(data: SocketData) {
      if (!data.resumeKey || !data.zoneId || !data.pos) return;
      const {
        playerId,
        sid,
        resumeKey,
        zoneId,
        pos,
        interior,
        vehicle,
        riding,
        vehicleYaw,
        cityVisit,
        shipperMeters,
      } = data;
      states.set(playerId, {
        sid,
        resumeKey,
        zoneId,
        pos,
        interior,
        vehicle,
        riding,
        vehicleYaw,
        cityVisit: !interior || interior.exam ? cityVisit : undefined,
        shipperMeters,
        expiresAt: Date.now() + RESUME_WINDOW_MS,
      });
    },
    load(data: SocketData, resumeKey: string | undefined) {
      const state = states.get(data.playerId);
      if (
        resumeKey &&
        state?.resumeKey === resumeKey &&
        state.sid === data.sid &&
        state.expiresAt > Date.now()
      )
        return state;
      return undefined;
    },
    hasCityVisit(playerId: string, cityVisit: string) {
      const state = states.get(playerId);
      return !!state && !state.interior && state.cityVisit === cityVisit &&
        state.expiresAt > Date.now();
    },
    clear(playerId: string) {
      states.delete(playerId);
    },
    prune(now: number) {
      for (const [playerId, state] of states) {
        if (state.expiresAt <= now) states.delete(playerId);
      }
    },
  };
}

export function canResumeZone(
  state: ResumeState,
  data: SocketData,
  roomSize: (zoneId: string) => number,
) {
  if (!state.interior) return true;
  if (state.interior.exam)
    return (
      data.vehicle === state.interior.exam.vehicle &&
      Date.now() >= data.chargeUntil
    );
  const interior = INTERIORS[state.interior.code];
  return (
    !!interior &&
    (interior.kind !== "game_hall" ||
      (state.interior.room <= interior.floors &&
        roomSize(state.zoneId) < interior.roomCapacity))
  );
}
