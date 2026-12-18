import { MathUtils, Vector3, type Euler } from "three/webgpu";
import { TIRE_EFFECTS as FX } from "@avoria/game-config";
import { citySurfaceHeight } from "../city-surface";
import type { createPool } from "../vehicles/TireTrails";
import type { RoadUser } from "./ambient-traffic";
import { drivingPreferences } from "./drive-controls";
import { impactTime } from "./impact-camera";

const SKID_SPEED = 3;
const REAR_AXLE = 0.65;
const HALF_TRACK = 0.75;
const BRAKE_DIP = 0.035;
const DIP_DAMPING = 14;
const MAX_ROCK = 0.055;
const ROCK_SECONDS = 0.5;
const ROCK_FREQUENCY = 28;
const ROCK_DECAY = 9;
const FLASH_HZ = 2;
const FLASH_DUTY = 0.5;
const PUFF_RADIUS = 0.65;
const BUMPER_HEIGHT = 0.62;
const MAX_PUFFS = 6;
const SPEED_PER_PUFF = 3;
const FULL_IMPACT_SPEED = 12;
const SHAKE_SECONDS = 0.25;
const SHAKE_FREQUENCY = 95;
const MAX_SHAKE_METRES = 0.085;
const rumble = {
  duration: SHAKE_SECONDS * 1000,
  strongMagnitude: 0,
  weakMagnitude: 0,
};
export const QUIET = { shakeStart: -Infinity, strength: 0 };

function ignoreRumbleError() {
  // Tay cầm có thể ngắt kết nối trong lúc rung.
}

export function signalImpact(state: typeof QUIET, speed: number, now: number) {
  if (drivingPreferences().reduceMotion) return;
  const strength = Math.min(speed / FULL_IMPACT_SPEED, 1);
  // Cùng một cú va có thể được cả người lái và NPC phát hiện.
  const active = now - state.shakeStart < SHAKE_SECONDS;
  if (active && strength <= state.strength) return;
  state.shakeStart = now;
  state.strength = strength;
  try {
    const pads = navigator.getGamepads?.();
    if (!pads || !document.hasFocus()) return;
    for (let i = 0; i < pads.length; i++) {
      const pad = pads[i];
      if (!pad?.connected || pad.mapping !== "standard") continue;
      rumble.strongMagnitude = rumble.weakMagnitude = strength;
      void pad.vibrationActuator
        ?.playEffect("dual-rumble", rumble)
        .catch(ignoreRumbleError);
      break;
    }
  } catch {
    // Trình duyệt có thể chặn Gamepad API.
  }
}

export function cameraShake(state: typeof QUIET, now: number) {
  const age = now - state.shakeStart;
  if (age >= SHAKE_SECONDS) return 0;
  return (
    MAX_SHAKE_METRES *
    state.strength *
    (1 - age / SHAKE_SECONDS) *
    Math.cos(age * SHAKE_FREQUENCY)
  );
}

// Pool sao chép tọa độ ngay khi phát nên các xe dùng chung hai điểm tạm.
const point = new Vector3();
const from = new Vector3();
type Pool = ReturnType<typeof createPool>;
type Pose = { x: number; z: number; yaw: number };
export const REST = { rockStart: -Infinity, pitch: 0, roll: 0, rate: 1 };
export const INITIAL_VISUALS = {
  ...REST,
  dip: 0,
  skidX: NaN,
  skidZ: 0,
  skidYaw: 0,
  puff: 0,
};
type VisualActor = RoadUser & typeof INITIAL_VISUALS;

export function impactRock(
  state: typeof REST,
  body: Pose,
  other: Pose,
  speed: number,
  now: number,
) {
  const angle = Math.atan2(other.x - body.x, other.z - body.z) - body.yaw;
  const amplitude = Math.min(speed / FULL_IMPACT_SPEED, 1) * MAX_ROCK;
  state.rockStart = now;
  state.pitch = amplitude * Math.cos(angle);
  state.roll = -amplitude * Math.sin(angle);
}

export function applyRock(
  rotation: Euler,
  yaw: number,
  dip: number,
  state: typeof REST,
  now: number,
) {
  const age = impactTime(now - state.rockStart, state.rate);
  const wave =
    age < ROCK_SECONDS
      ? Math.cos(age * ROCK_FREQUENCY) * Math.exp(-ROCK_DECAY * age)
      : 0;
  rotation.set(dip + wave * state.pitch, yaw, wave * state.roll, "YXZ");
}

export function brakeLight(actor: VisualActor, braking: boolean, now: number) {
  // Người đi bộ cũng có thể làm xe dừng nhưng không gây va chạm xe.
  if (actor.hold > 0 && Number.isFinite(actor.rockStart))
    return ((now - actor.rockStart) * FLASH_HZ) % 1 < FLASH_DUTY;
  return braking;
}

export function impactSmoke(
  pool: Pool,
  actor: RoadUser & { rate?: number },
  player: Pose,
  origin: Vector3,
) {
  const x = origin.x + (actor.x + player.x) / 2;
  const z = origin.z + (actor.z + player.z) / 2;
  // Khói sát mặt đường bị hai cản xe che khuất.
  point.y = citySurfaceHeight(x, z) + BUMPER_HEIGHT;
  const count = Math.min(
    MAX_PUFFS,
    1 + Math.ceil(actor.impact / SPEED_PER_PUFF),
  );
  for (let i = 0; i < count; i++) {
    const angle = (i * Math.PI * 2) / count;
    point.x = x + PUFF_RADIUS * Math.cos(angle);
    point.z = z + PUFF_RADIUS * Math.sin(angle);
    pool.emit(point, false).rate = actor.rate ?? 1;
  }
}

export function brakeEffects(
  actor: VisualActor,
  pool: Pool | null,
  origin: Vector3,
  dt: number,
) {
  actor.dip = MathUtils.damp(
    actor.dip,
    actor.skidding ? BRAKE_DIP : 0,
    DIP_DAMPING,
    dt,
  );
  if (!pool || !actor.skidding || actor.speed <= SKID_SPEED) {
    actor.skidX = NaN;
    actor.puff = 0;
    return;
  }
  actor.puff -= dt;
  const sin = Math.sin(actor.yaw),
    cos = Math.cos(actor.yaw);
  const rear = actor.halfLength * REAR_AXLE;
  const x = origin.x + actor.x - sin * rear;
  const z = origin.z + actor.z - cos * rear;
  // Một lần phanh có thể chỉ kéo dài một bước.
  const first = Number.isNaN(actor.skidX);
  if (first) {
    actor.skidX = x - sin * actor.speed * dt;
    actor.skidZ = z - cos * actor.speed * dt;
    actor.skidYaw = actor.yaw;
  }
  const gap = Math.hypot(x - actor.skidX, z - actor.skidZ);
  const sample = first || gap >= FX.sampleDistance;
  if (!sample && actor.puff > 0) return;
  for (let sign = -1; sign <= 1; sign += 2) {
    const side = sign * actor.halfWidth * HALF_TRACK;
    point.x = x + cos * side;
    point.z = z - sin * side;
    point.y = citySurfaceHeight(point.x, point.z);
    if (actor.puff <= 0) pool.emit(point, false);
    if (!sample || gap > FX.maxGap) continue;
    from.x = actor.skidX + Math.cos(actor.skidYaw) * side;
    from.z = actor.skidZ - Math.sin(actor.skidYaw) * side;
    from.y = citySurfaceHeight(from.x, from.z);
    if (from.y === point.y && !point.equals(from))
      pool.emit(point, false, from);
  }
  if (sample) {
    actor.skidX = x;
    actor.skidZ = z;
    actor.skidYaw = actor.yaw;
  }
  if (actor.puff <= 0) actor.puff = FX.puffInterval;
}
