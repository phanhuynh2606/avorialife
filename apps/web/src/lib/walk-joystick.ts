const WALK_RADIUS = 48;
const DEAD_ZONE = 6;
const RUN_THRESHOLD = 0.85;

export function walkJoystick(dx: number, dy: number) {
  const length = Math.hypot(dx, dy);
  const scale = length > WALK_RADIUS ? WALK_RADIUS / length : 1;
  const moving = length > DEAD_ZONE;
  return {
    dx: dx * scale,
    dy: dy * scale,
    x: moving ? dx / length : 0,
    z: moving ? dy / length : 0,
    running: length >= WALK_RADIUS * RUN_THRESHOLD,
  };
}
