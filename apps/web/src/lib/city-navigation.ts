import { WORLD_CONFIG, distance, type Point } from "@avoria/game-config";

export function formatWalkBikeEta(meters: number, level: number) {
  const walkSec = Math.max(1, Math.round(meters / WORLD_CONFIG.walkSpeed));
  const walkText =
    walkSec < 60
      ? `${walkSec} giây đi bộ`
      : `${Math.floor(walkSec / 60)}p${walkSec % 60 ? ` ${walkSec % 60}s` : ""} đi bộ`;
  if (level < WORLD_CONFIG.bicycleMinLevel) return walkText;
  const bikeSec = Math.max(1, Math.round(meters / WORLD_CONFIG.bicycleSpeed));
  return `${walkText} · ${bikeSec}s xe đạp`;
}

export function upcomingTurn(pos: Point, route: readonly Point[], next: number) {
  const before = route[next - 1];
  const turn = route[next];
  const after = route[next + 1];
  if (!before || !turn || !after || distance(pos, turn) > 18) return;
  const a = Math.atan2(turn.y - before.y, turn.x - before.x);
  const b = Math.atan2(after.y - turn.y, after.x - turn.x);
  if (Math.cos(b - a) >= Math.SQRT1_2) return;
  return Math.sin(b - a) > 0 ? "right" : "left";
}
