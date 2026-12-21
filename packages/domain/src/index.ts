export * from "./onboarding";
export * from "./farming";
export * from "./farming/batch";
export { resolveStoredPlotWeather } from "./farming/plot-weather";
export * from "./weather";
export * from "./temple";
export * from "./marriage";
export * from "./chat";
export * from "./pets";
export * from "./minigame";
export * from "./shipper";
export * from "./shipper-handoff";
export * from "./shipper-incident";
export * from "./driving-exam";
export * from "./shipper-rating";
export * from "./npc-ride";
export * from "./shipper-parcel";

import { PLAYER_BASE_SPEED } from "@avoria/game-config";
import { ValidationError } from "@avoria/shared";

export interface Position {
  x: number;
  y: number;
}

// Server-authoritative movement calculation & validation
export function validatePlayerMovement(
  currentPos: Position,
  targetPos: Position,
  elapsedSeconds: number,
  speed = PLAYER_BASE_SPEED,
): { valid: boolean; maxAllowedDistance: number; actualDistance: number } {
  if (elapsedSeconds <= 0) {
    throw new ValidationError("Elapsed time must be greater than zero");
  }

  // Giới hạn trần thời gian trễ 2.0 giây để chống hack gửi thời gian trễ khổng lồ nhằm dịch chuyển tức thời
  const boundedElapsedSeconds = Math.min(elapsedSeconds, 2.0);

  const dx = targetPos.x - currentPos.x;
  const dy = targetPos.y - currentPos.y;
  const actualDistance = Math.hypot(dx, dy);

  // 10% dung sai độ trễ mạng (jitter)
  const maxAllowedDistance = speed * boundedElapsedSeconds * 1.1;
  const valid = actualDistance <= maxAllowedDistance;

  return {
    valid,
    maxAllowedDistance,
    actualDistance,
  };
}
export * from "./guild";
export * from "./kiosk";

export function achievementProgress(count: number, target: number, claimed: boolean) {
  return claimed ? target : Math.min(count, target);
}
