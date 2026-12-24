export const LANDMARK_LOOKAHEAD_SPEED = 2.5;
export const LANDMARK_HYSTERESIS = 35;

export function landmarkIsFar(distanceSq: number, detailRange: number, wasNear: boolean) {
  return distanceSq > (detailRange + (wasNear ? LANDMARK_HYSTERESIS : 0)) ** 2;
}

export function preloadLandmarks(
  candidates: { url: string; score: number }[],
  requested: Set<string>,
  preload: (url: string) => void,
) {
  candidates.sort((a, b) => a.score - b.score);
  const upcoming = new Set<string>();
  for (const { url } of candidates) {
    upcoming.add(url);
    if (!requested.has(url)) {
      requested.add(url);
      preload(url);
    }
    if (upcoming.size === 3) break;
  }
}

/** Rank the forward corridor by distance to the predicted camera neighborhood. */
export function landmarkLookaheadScore(dx: number, dz: number, dirX: number, dirZ: number, speed: number, range: number) {
  if (speed <= LANDMARK_LOOKAHEAD_SPEED) return Infinity;
  const ahead = dx * dirX + dz * dirZ;
  const sideways = Math.abs(dx * dirZ - dz * dirX);
  const horizon = Math.max(150, Math.min(300, speed * 12));
  if (ahead < 0 || ahead > range + horizon || sideways > 80) return Infinity;
  return (ahead - horizon) ** 2 + sideways ** 2;
}
