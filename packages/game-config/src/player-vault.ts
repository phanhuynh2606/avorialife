import type { Point } from "./hanoi-walk";

export const PLAYER_HEIGHT = 1.6;
export const PLAYER_COLLISION_RADIUS = 0.3;
export const PLOT_FENCE_HEIGHT = 1;
export const PLOT_FENCE_SIGN = { offset: 1.8, width: 2.7, height: 0.7, centerY: 1.4 };

const STEP = 0.1;
const REACH = 0.8;
const MAX_TRAVEL = 2.1;
const LANDING_CLEARANCE = 0.5;
const SUPPORT_HAND_OFFSET = 0.3;
const PALM_INSET = 0.045;

export type VaultObstacle = {
  height: number;
  outline?: readonly Point[];
  supportHeight?: number;
};
export type VaultSupport = Point & { height: number };
export type VaultPlan = { landing: Point; crossing: number; height: number; support?: VaultSupport };

function findSupport(from: Point, forward: Point, distance: number, obstacle: VaultObstacle): VaultSupport | undefined {
  const { outline } = obstacle;
  if (!outline) return;
  // The original vault plants the left hand. Trace that hand's lane through the top.
  const x = from.x + forward.y * SUPPORT_HAND_OFFSET;
  const y = from.y - forward.x * SUPPORT_HAND_OFFSET;
  let near = Infinity;
  let far = -Infinity;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i]!, b = outline[(i + 1) % outline.length]!;
    const dx = b.x - a.x, dy = b.y - a.y;
    const cross = forward.x * dy - forward.y * dx;
    if (Math.abs(cross) < 1e-8) continue;
    const edge = ((a.x - x) * forward.y - (a.y - y) * forward.x) / cross;
    const travel = ((a.x - x) * dy - (a.y - y) * dx) / cross;
    if (edge < 0 || edge > 1 || travel < 0 || travel > distance) continue;
    near = Math.min(near, travel);
    far = Math.max(far, travel);
  }
  if (far <= near) return;
  const plant = near + Math.min(PALM_INSET, (far - near) / 2);
  return { x: x + forward.x * plant, y: y + forward.y * plant, height: obstacle.supportHeight ?? obstacle.height };
}

/** undefined = clear, false = blocked by something that cannot be vaulted. */
export function findVault(
  from: Point,
  forward: Point,
  blockingAt: (point: Point) => VaultObstacle | false | undefined,
): VaultPlan | null {
  const length = Math.hypot(forward.x, forward.y);
  if (!Number.isFinite(length) || length === 0 || blockingAt(from) !== undefined) return null;
  const direction = { x: forward.x / length, y: forward.y / length };
  const at = (distance: number): Point => ({
    x: from.x + direction.x * distance,
    y: from.y + direction.y * distance,
  });
  let obstacle: VaultObstacle | undefined;
  let entry = 0;
  for (let i = 1; i <= Math.round(MAX_TRAVEL / STEP); i++) {
    const distance = i * STEP;
    const hit = blockingAt(at(distance));
    if (hit === false) return null;
    if (hit) {
      if (obstacle && hit !== obstacle) return null;
      if (!obstacle) {
        if (distance > REACH || !(hit.height > 0 && hit.height < PLAYER_HEIGHT)) return null;
        obstacle = hit;
        entry = distance;
      }
    } else if (obstacle) {
      // Leave room for the landing pose's heels, not just the collision capsule.
      for (let step = 1; step <= Math.round(LANDING_CLEARANCE / STEP); step++) {
        if (blockingAt(at(distance + step * STEP)) !== undefined) return null;
      }
      const landingDistance = distance + LANDING_CLEARANCE;
      const support = findSupport(from, direction, landingDistance, obstacle);
      return {
        landing: at(landingDistance),
        crossing: (entry + distance) / (2 * landingDistance),
        height: obstacle.height,
        ...(support ? { support } : {}),
      };
    } else if (distance >= REACH) {
      break;
    }
  }
  return null;
}
