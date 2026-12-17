import { RIDE_HANDLING } from "@avoria/game-config";

export * from "./drive-controls";

const clampUnit = (v: number) => Math.max(-1, Math.min(1, v));

export function driveInput(
  held: ReadonlySet<string>,
  speed: number,
  steer: number,
  yaw: number,
  max: number,
  car: boolean,
  dt: number,
  /** Cảm ứng hoặc tay cầm (−1…1, ga tiến +, rẽ trái +); có phím bấm thì phím thắng. */
  pad?: { throttle: number; turn: number; brake?: number },
  /** Hệ số từ nâng cấp xe (upgradedVehicle); thiếu = xe gốc. */
  tune: { accelMul?: number; brakeDistanceMul?: number; slipMul?: number } = {},
) {
  const keyThrottle =
    Number(held.has("KeyW") || held.has("ArrowUp")) -
    Number(held.has("KeyS") || held.has("ArrowDown"));
  const keyTurn =
    Number(held.has("KeyA") || held.has("ArrowLeft")) -
    Number(held.has("KeyD") || held.has("ArrowRight"));
  const throttle = keyThrottle || clampUnit(pad?.throttle ?? 0);
  const turn = keyTurn || clampUnit(pad?.turn ?? 0);
  const accel = (max / (car ? 2.4 : 1.6)) * (tune.accelMul ?? 1);
  // Quãng phanh tỉ lệ nghịch với lực hãm: ngắn đi 12% nghĩa là hãm mạnh gấp 1/0,88.
  const brake = accel * 2.5 / (tune.brakeDistanceMul ?? 1);
  const brakingToStop = throttle < 0 && speed > 0.05;
  const want = brakingToStop
    ? 0
    : throttle > 0
      ? max * throttle
      : throttle < 0
        ? 0.45 * max * throttle
        : 0;
  const coast = accel * 0.7;
  const pressure = keyThrottle ? 1 : clampUnit(pad?.brake ?? 1);
  const rate = brakingToStop
    ? coast + (brake - coast) * pressure
    : want === 0
      ? coast
      : Math.sign(want) !== Math.sign(speed) && Math.abs(speed) > 0.05
        ? brake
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
      // Lốp bám tốt thì tốc độ cao ít "trượt" khỏi cua: giảm phần hụt lái.
      (1 + (tune.slipMul ?? 1) * (magnitude / RIDE_HANDLING.steerFalloffSpeed) ** 2);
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
