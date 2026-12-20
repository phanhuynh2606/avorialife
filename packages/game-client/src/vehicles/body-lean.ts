import { Group, Vector3, type Object3D } from "three/webgpu";

const RAD = Math.PI / 180;
const PITCH = 2.5 * RAD;
const ROLL = 3 * RAD;
const OMEGA = 13;

export const LEVEL_BODY = { pitch: 0, roll: 0, pitchRate: 0, rollRate: 0 };

// Exact critically damped response to a constant target over this frame.
function spring(angle: number, rate: number, target: number, limit: number, dt: number, decay: number) {
  const offset = angle - Math.max(-limit, Math.min(limit, target));
  const c = rate + OMEGA * offset;
  const next = angle + (decay - 1) * offset + c * dt * decay;
  if (Math.abs(next) >= limit) return { angle: Math.sign(next) * limit, rate: 0 };
  return { angle: next, rate: (rate - OMEGA * c * dt) * decay };
}

export function bodyLean(accel: number, lateral: number, dt: number, state: typeof LEVEL_BODY, reduceMotion: boolean) {
  if (reduceMotion || !Number.isFinite(dt) || !Number.isFinite(accel) || !Number.isFinite(lateral)) return LEVEL_BODY;
  if (dt <= 0) return state;
  const step = Math.min(dt, 1);
  const decay = Math.exp(-OMEGA * step);
  // Nose is +Z. Positive yaw turns left (+X), so the roof rolls outward (−X).
  const pitch = spring(state.pitch, state.pitchRate, -accel * 0.22 * RAD, PITCH, step, decay);
  const roll = spring(state.roll, state.rollRate, lateral * 0.3 * RAD, ROLL, step, decay);
  return { pitch: pitch.angle, roll: roll.angle, pitchRate: pitch.rate, rollRate: roll.rate };
}

/** Keep the wheel pivots and first-person hood on the fixed frame. */
export function separateCarBody(root: Group, wheels: Object3D[], radius: number, hood?: Object3D) {
  const shell = new Group();
  shell.name = "car-body";
  shell.pivot = new Vector3(0, radius - root.position.y, 0);
  // Some GLBs nest both the body and the wheels under one model node.
  const axles = wheels.map((w) => w.parent?.name.startsWith("steer_f_") ? w.parent : w);
  for (const axle of axles) if (axle.parent !== root) root.attach(axle);
  shell.add(...root.children.filter((child) => child !== hood && !axles.includes(child)));
  return shell;
}
