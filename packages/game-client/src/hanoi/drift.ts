import { RIDE_HANDLING } from "@avoria/game-config";
import { MathUtils } from "three";
import type { driveInput } from "./drive-input";

const fx = RIDE_HANDLING.drift;

export function leavesDriftMarks(slip: number, speed: number) {
  return Math.abs(slip) > fx.markSlip && speed > fx.markSpeed;
}

/** Change body yaw and braking in place. Travel lags behind the body until grip returns. */
export function applyDrift(
  state: { handbrake: number; slip: number },
  step: ReturnType<typeof driveInput>,
  speed: number,
  brake: boolean,
  dt: number,
) {
  if (!brake && !state.handbrake && !state.slip) return step.yaw;
  const t = Math.min(dt, 0.05);
  const { damp, lerp, smoothstep } = MathUtils;
  state.handbrake = damp(
    state.handbrake,
    Number(brake),
    brake ? fx.engage : fx.release,
    t,
  );
  const slide =
    state.handbrake *
    smoothstep(speed, fx.startSpeed, fx.fullSpeed) *
    step.steering;
  const drag = lerp(
    fx.straightDrag,
    fx.turnDrag,
    Math.min(1, Math.abs(step.steering) * fx.turnScale),
  );
  step.velocity = lerp(step.velocity, damp(speed, 0, drag, t), state.handbrake);
  step.distance =
    Math.abs(step.velocity) > 0.05 ? Math.abs(step.velocity) * t : 0;
  state.slip = damp(
    state.slip,
    fx.maxSlip * slide,
    brake ? fx.slide : fx.recover,
    t,
  );
  if (!brake && state.handbrake < 0.0001 && Math.abs(state.slip) < 0.0001) {
    state.handbrake = state.slip = 0;
  }
  step.yaw += slide * fx.yawRate * t;
  return step.yaw - state.slip;
}
