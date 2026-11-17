type LightPosition = [number, number, number];

/** Fixed light slots use only nearby lamps; height must not bias horizontal culling. */
export function nearestCityLights(positions: readonly LightPosition[], x: number, z: number, budget = 6, radius = 36): LightPosition[] {
  return positions
    .map((position) => ({ position, distance: Math.hypot(position[0] - x, position[2] - z) }))
    .filter(({ distance }) => distance < radius)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, budget)
    .map(({ position }) => position);
}
