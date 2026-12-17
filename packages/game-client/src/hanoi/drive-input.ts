import { RIDE_HANDLING } from "@avoria/game-config";

const clampUnit = (v: number) => Math.max(-1, Math.min(1, v));

export function driveInput(
  held: ReadonlySet<string>,
  speed: number,
  steer: number,
  yaw: number,
  max: number,
  car: boolean,
  dt: number,
  /** Cần lái cảm ứng (−1…1, ga tiến +, rẽ trái +); có phím bấm thì phím thắng. */
  pad?: { throttle: number; turn: number },
) {
  const keyThrottle =
    Number(held.has("KeyW") || held.has("ArrowUp")) -
    Number(held.has("KeyS") || held.has("ArrowDown"));
  const keyTurn =
    Number(held.has("KeyA") || held.has("ArrowLeft")) -
    Number(held.has("KeyD") || held.has("ArrowRight"));
  const throttle = keyThrottle || clampUnit(pad?.throttle ?? 0);
  const turn = keyTurn || clampUnit(pad?.turn ?? 0);
  const accel = max / (car ? 2.4 : 1.6);
  const brakingToStop = throttle < 0 && speed > 0.05;
  const want = brakingToStop
    ? 0
    : throttle > 0
      ? max * throttle
      : throttle < 0
        ? 0.45 * max * throttle
        : 0;
  const rate = brakingToStop
    ? accel * 2.5
    : want === 0
      ? accel * 0.7
      : Math.sign(want) !== Math.sign(speed) && Math.abs(speed) > 0.05
        ? accel * 2.5
        : accel;
  const t = Math.min(dt, 0.05);
  const velocity =
    speed + Math.max(-rate * t, Math.min(rate * t, want - speed));
  const magnitude = Math.abs(velocity);
  const steering =
    steer + (turn - steer) * Math.min(1, t * (turn === 0 ? 6 : 3.5));
  if (Math.abs(steering) > 0.01 && magnitude > 0.2)
    yaw +=
      (steering *
        Math.sign(velocity) *
        RIDE_HANDLING.turnRate[car ? "car" : "twoWheels"] *
        Math.min(1, magnitude / 3) *
        t) /
      (1 + (magnitude / RIDE_HANDLING.steerFalloffSpeed) ** 2);
  const lean = car
    ? steering * 0.03 * (magnitude / max)
    : -steering * 0.35 * Math.min(1, magnitude / max);
  return {
    velocity,
    throttle,
    brakeDeceleration:
      t > 0 && throttle * speed < 0 ? (Math.abs(speed) - magnitude) / t : 0,
    yaw,
    steering,
    lean,
    distance: magnitude > 0.05 ? magnitude * t : 0,
  };
}
