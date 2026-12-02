/** Rank the forward corridor by distance to the predicted camera neighborhood. */
export function landmarkLookaheadScore(dx: number, dz: number, dirX: number, dirZ: number, speed: number, range: number) {
  if (speed <= 5) return Infinity;
  const ahead = dx * dirX + dz * dirZ;
  const sideways = Math.abs(dx * dirZ - dz * dirX);
  const horizon = Math.max(150, Math.min(300, speed * 12));
  if (ahead < 0 || ahead > range + horizon || sideways > 80) return Infinity;
  return (ahead - horizon) ** 2 + sideways ** 2;
}
