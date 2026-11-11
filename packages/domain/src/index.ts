export * from "./onboarding";

import { DEFAULT_GAME_CONFIG } from "@avoria/game-config";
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
  speed = DEFAULT_GAME_CONFIG.playerBaseSpeed,
): { valid: boolean; maxAllowedDistance: number; actualDistance: number } {
  if (elapsedSeconds <= 0) {
    throw new ValidationError("Elapsed time must be greater than zero");
  }

  const dx = targetPos.x - currentPos.x;
  const dy = targetPos.y - currentPos.y;
  const actualDistance = Math.hypot(dx, dy);

  // 10% tolerance for network jitter
  const maxAllowedDistance = speed * elapsedSeconds * 1.1;
  const valid = actualDistance <= maxAllowedDistance;

  return {
    valid,
    maxAllowedDistance,
    actualDistance,
  };
}
