import {
  HANOI_MAP,
  hanoiFootHeight,
  hanoiSurfaceAt,
  indexHanoiStreets,
  isHanoiAlley,
  isPedestrianPath,
  roadWidth,
  SIDEWALK_WIDTH,
  type HanoiMap,
  type HanoiPoint,
} from "@avoria/game-config";

export const ALLEY_SIGN_RANGE = 60;

export type AlleySignPositions = Partial<
  Record<number, readonly [HanoiPoint?, HanoiPoint?]>
>;

export function planHanoiAlleySigns(
  roads: HanoiMap["roads"],
  positions?: AlleySignPositions,
) {
  const surfaceAt =
    roads === HANOI_MAP.roads ? hanoiSurfaceAt : indexHanoiStreets(roads);
  const access = roads.flatMap((r) => {
    if (!isHanoiAlley(r.kind) && isPedestrianPath(r.kind)) return [];
    const setback =
      roadWidth(r.kind) / 2 + (isHanoiAlley(r.kind) ? 0 : SIDEWALK_WIDTH);
    return r.line.slice(1).flatMap((b, i) => {
      const a = r.line[i]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lengthSquared = dx * dx + dy * dy;
      return lengthSquared > 0
        ? [{ id: r.id, name: r.name, setback, a, dx, dy, lengthSquared }]
        : [];
    });
  });

  function nearestAccess(p: HanoiPoint, id: number, name: string) {
    let distance = Infinity;
    let setback = 0;
    for (const s of access) {
      if (s.id === id || s.name === name) continue;
      const x = p.x - s.a.x;
      const y = p.y - s.a.y;
      const t = Math.max(
        0,
        Math.min(1, (x * s.dx + y * s.dy) / s.lengthSquared),
      );
      const d = Math.hypot(x - s.dx * t, y - s.dy * t);
      if (d < distance) {
        distance = d;
        setback = s.setback;
      }
    }
    return { distance, setback };
  }

  const signs: {
    text: string;
    x: number;
    z: number;
    y: number;
    yaw: number;
    w: number;
    h: number;
    plaque: false;
    alley: true;
  }[] = [];
  for (const road of roads) {
    const name = road.name?.trim();
    if (!name || !isHanoiAlley(road.kind) || road.line.length < 2) continue;
    const ends = [road.line, [...road.line].reverse()]
      .map((line, endpoint) => ({
        line,
        endpoint,
        ...nearestAccess(line[0]!, road.id, name),
      }))
      .sort((a, b) => a.distance - b.distance);
    for (const [index, end] of ends.entries()) {
      if (index > 0 && end.distance > end.setback + 1) continue;
      const override = positions?.[road.id]?.[end.endpoint];
      let remaining = Math.max(1, end.setback + 0.9 - end.distance);
      const side = roadWidth(road.kind) / 2 + 0.16;
      for (let i = 1; i < end.line.length; i++) {
        const a = end.line[i - 1]!;
        const b = end.line[i]!;
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        if (length === 0) continue;
        if (remaining > length && i < end.line.length - 1) {
          remaining -= length;
          continue;
        }
        const ux = (b.x - a.x) / length;
        const uy = (b.y - a.y) / length;
        const maxAlong = i === end.line.length - 1 ? length * 0.95 : length;
        let p: HanoiPoint | undefined = override;
        if (!p) {
          // Tránh cắm biển ngõ lên lòng đường khi ngõ giao cắt góc nhọn hoặc bị đường ven khu lấn vào.
          for (
            let along = Math.min(remaining, maxAlong);
            ;
            along = Math.min(along + 0.5, maxAlong)
          ) {
            const candidate = {
              x: a.x + ux * along - uy * side,
              y: a.y + uy * along + ux * side,
            };
            if (surfaceAt(candidate) !== "road") {
              p = candidate;
              break;
            }
            if (along >= maxAlong) break;
          }
        }
        if (!p) {
          remaining = 0;
          continue;
        }
        if (
          signs.some(
            (s) => s.text === name && Math.hypot(s.x - p.x, s.z - p.y) < 8,
          )
        )
          break;
        signs.push({
          text: name,
          x: p.x,
          z: p.y,
          y: hanoiFootHeight(p) + 2.15,
          yaw: Math.atan2(-ux, -uy),
          w: 1.65,
          h: 0.4,
          plaque: false,
          alley: true,
        });
        break;
      }
    }
  }
  return signs;
}
