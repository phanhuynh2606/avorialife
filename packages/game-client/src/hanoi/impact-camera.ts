import { MathUtils, Vector3, type PerspectiveCamera } from "three/webgpu";
import { drivingPreferences } from "./drive-controls";

const GLANCE_SPEED = 5;
const ORBIT_SPEED = 9;
const GLANCE_SECONDS = 0.8;
const ORBIT_SECONDS = 1.45;
const ORBIT_ARC = 0.78;
const GLANCE_ARC = 0.32;
const INITIAL_RADIUS = 7.8;
const FRAME_HALF_WIDTH = 6.4;
const SHOT_FOV = 56;
const PULL_BACK = 1.8;
const EYE_HEIGHT = 1.35;
const RISE = 2.1;
const FOCUS_HEIGHT = 0.85;
const RETURN_AT = 0.72;
const MAX_TRAVEL = 3;
const SLOW_SECONDS = 0.7;
const STRONG_RATE = 0.3;
const MEDIUM_RATE = 0.65;
const eye = new Vector3();

export const NO_SHOT = {
  shotStart: -Infinity,
  duration: 0,
  side: 1,
  bearing: 0,
  focusX: 0,
  focusZ: 0,
  startX: 0,
  startZ: 0,
};
type Shot = typeof NO_SHOT;

// Chỉ co thời gian của chuyển động thân xe và khói. Đồng hồ mô phỏng vẫn chạy bình thường.
export function impactTime(age: number, rate: number) {
  const t = Math.min(age, SLOW_SECONDS);
  return age - (1 - rate) * t * (1 - t / (2 * SLOW_SECONDS));
}

export function beginImpactShot(
  shot: Shot,
  player: Vector3,
  npcYaw: number,
  x: number,
  z: number,
  speed: number,
  now: number,
) {
  if (speed < GLANCE_SPEED || drivingPreferences().reduceMotion) return 1;
  const strong = speed >= ORBIT_SPEED;
  const dx = x - player.x,
    dz = z - player.z;
  shot.shotStart = now;
  shot.duration = strong ? ORBIT_SECONDS : GLANCE_SECONDS;
  shot.startX = player.x;
  shot.startZ = player.z;
  shot.focusX = player.x + dx / 2;
  shot.focusZ = player.z + dz / 2;
  shot.bearing = Math.atan2(dx, dz);
  // Quay từ phía tim đường để cột đèn và tường sát vỉa hè ít che điểm va.
  shot.side = dx * Math.sin(npcYaw) + dz * Math.cos(npcYaw) < 0 ? -1 : 1;
  return strong ? STRONG_RATE : MEDIUM_RATE;
}

export function frameImpact(
  shot: Shot,
  camera: PerspectiveCamera,
  target: Vector3,
  player: Vector3,
  ground: number,
  now: number,
  cabin: boolean,
) {
  const age = now - shot.shotStart;
  if (age >= shot.duration) return false;
  if (
    drivingPreferences().reduceMotion ||
    Math.hypot(player.x - shot.startX, player.z - shot.startZ) > MAX_TRAVEL
  ) {
    shot.shotStart = -Infinity;
    return false;
  }
  const phase = age / shot.duration;
  const pull = MathUtils.smoothstep(phase, 0, 1);
  const strong = shot.duration === ORBIT_SECONDS;
  const arc = strong ? ORBIT_ARC : GLANCE_ARC;
  const angle = shot.bearing + shot.side * (Math.PI / 2 + arc * (0.5 - pull));
  if (phase < RETURN_AT && camera.fov < SHOT_FOV) {
    camera.fov = SHOT_FOV;
    camera.updateProjectionMatrix();
  }
  // Chừa chỗ cho cả hai xe khi góc nhìn hẹp hoặc màn hình dựng dọc.
  const halfView = Math.tan(MathUtils.degToRad(camera.getEffectiveFOV() / 2));
  const radius =
    Math.max(INITIAL_RADIUS, FRAME_HALF_WIDTH / (halfView * camera.aspect)) +
    PULL_BACK * pull;
  eye.set(
    shot.focusX + radius * Math.sin(angle),
    ground + EYE_HEIGHT + RISE * pull,
    shot.focusZ + radius * Math.cos(angle),
  );
  // Cắt thẳng về cabin để tránh đi xuyên vỏ xe. Góc bám sau được trả lại dần.
  const back = cabin ? 0 : MathUtils.smoothstep(phase, RETURN_AT, 1);
  camera.position.lerp(eye, 1 - back);
  eye.set(shot.focusX, ground + FOCUS_HEIGHT, shot.focusZ);
  target.lerp(eye, 1 - back);
  camera.lookAt(target);
  return true;
}
