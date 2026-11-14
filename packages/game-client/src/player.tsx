// Người chơi điều khiển được trong vườn: WASD/mũi tên (theo hướng camera) hoặc bấm xuống đất để tự đi tới; camera
// CameraControls bám theo (vẫn xoay/zoom được). Va chạm: rào vườn (chỉ ra ngõ qua cổng), nhà, ao, chuồng gà, gốc khế.
// shortcut: chưa chặn luống ruộng; vị trí chưa gửi realtime (làm khi nối zone Z1).
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import CameraControlsImpl from "camera-controls";
import * as THREE from "three/webgpu";
import { FARM_NPCS, WORLD_CONFIG } from "@avoria/game-config";
import { Character, SAMPLE_LOOKS, type Appearance, type Outfit } from "./character";
import { FARM, FARM_BOUNDS, houseFootprint, innerFences, insidePond } from "./farm";
import { coopHalfSize } from "./coop";
import { LANE } from "./surroundings";

const { HW, HD } = FARM_BOUNDS,
  GATE = FARM_BOUNDS.gateW / 2 - 0.4, // nửa lòng cổng trừ bề dày cột
  LANE_X = 60, // ngõ dài 140 m (surroundings), cho đi trong đoạn giữa
  BODY_R = 0.3; // bán kính thân khi va chạm
// Vật cản tròn [x, z, r]: gốc khế + NPC đứng yên (ao dùng đúng đường viền lượn insidePond)
const CIRCLES: [number, number, number][] = [
  [FARM.tree[0], FARM.tree[2], 0.6],
  // NPC vườn đứng yên: không đi xuyên người
  ...Object.values(FARM_NPCS).map((n) => [n.position[0], n.position[2], 0.35] as [number, number, number]),
];

/**
 * Vị trí người chơi của cảnh đang chạy (gắn vào scene.userData, mỗi Canvas 1 bản riêng) để NPC quay mặt nhìn theo
 * và tính khoảng cách nói chuyện.
 */
export function usePlayerPos() {
  const scene = useThree((s) => s.scene);
  return (scene.userData.playerPos ??= new THREE.Vector3(...FARM.spawn)) as THREE.Vector3;
}
// Chuồng gà bậc 1 (cảnh hiện dựng bậc mặc định); rào sân gà cộng 0,2 m bề dày
const [CW, CD] = coopHalfSize(1);
const COOP: [number, number, number, number] = [FARM.coop[0] - CW - 0.2, FARM.coop[2] - CD - 0.2, FARM.coop[0] + CW + 0.2, FARM.coop[2] + CD + 0.2];

/** Đoạn rào đặc (bỏ khe) dạng [ax, az, bx, bz] để thử khoảng cách điểm–đoạn. */
function solidFences(houseLevel: number) {
  const out: [number, number, number, number][] = [];
  for (const [a, b, gaps] of innerFences(houseLevel)) {
    const cuts = [0, ...gaps.flat(), 1];
    for (let k = 0; k < cuts.length; k += 2) {
      const lerp = (t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] as const;
      const [x0, z0] = lerp(cuts[k]!),
        [x1, z1] = lerp(cuts[k + 1]!);
      out.push([x0, z0, x1, z1]);
    }
  }
  return out;
}
const segDist = (x: number, z: number, [ax, az, bx, bz]: [number, number, number, number]) => {
  const dx = bx - ax,
    dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
};

function walkable(x: number, z: number, rects: [number, number, number, number][], fences: [number, number, number, number][]) {
  const r = BODY_R;
  const inFarm = Math.abs(x) < HW - 0.4 - r && z > -HD + 0.4 + r && z < HD - 0.2;
  const inGate = Math.abs(x) < GATE - r && z >= HD - 0.4 && z <= LANE.z0 + 0.5;
  const inLane = Math.abs(x) < LANE_X && z > LANE.z0 + r && z < LANE.z1 - r;
  if (!inFarm && !inGate && !inLane) return false;
  for (const f of fences) if (segDist(x, z, f) < r) return false;
  for (const [x0, z0, x1, z1] of rects) if (x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r) return false;
  if (insidePond(x, z, r)) return false;
  for (const [cx, cz, cr] of CIRCLES) if (Math.hypot(x - cx, z - cz) < cr + r) return false;
  return true;
}

// Camera sau lưng: tâm ngang vai, cách 5,5 m, nhìn chếch xuống ~25°; tốc độ bám về sau lưng (1/giây)
const CAM = { height: 1.3, distance: 5.5, polar: 1.12, follow: 6 };
// Xoay người bằng A/D (rad/giây): ~2,6 giây quay đủ 1 vòng
const TURN_SPEED = 2.4;

// Điều khiển kiểu nhìn sau lưng: [đi tới (+1) / lùi (-1), xoay trái (+1) / phải (-1)] — theo hướng mặt nhân vật,
// không theo camera (camera tự bám sau lưng, tính theo camera sẽ tạo vòng phản hồi quay tròn mãi)
const KEYS: Record<string, [number, number]> = {
  KeyW: [1, 0],
  ArrowUp: [1, 0],
  KeyS: [-1, 0],
  ArrowDown: [-1, 0],
  KeyA: [0, 1],
  ArrowLeft: [0, 1],
  KeyD: [0, -1],
  ArrowRight: [0, -1],
};

export function PlayerController({ appearance, outfit, houseLevel = 1 }: { appearance?: Appearance; outfit?: Outfit; houseLevel?: number }) {
  const look = SAMPLE_LOOKS[0]!;
  const controls = useThree((s) => s.controls) as unknown as CameraControlsImpl | null;
  const body = useRef<THREE.Group>(null);
  const playerPos = usePlayerPos();
  const pos = useMemo(() => new THREE.Vector3(...FARM.spawn), []);
  const target = useRef<THREE.Vector3 | null>(null);
  const held = useRef(new Set<string>());
  const [moving, setMoving] = useState(false);
  const yaw = useRef(Math.PI); // quay mặt về phía nhà (-z) lúc vào
  const catchUp = useRef(false); // camera đang bám về sau lưng
  // vật cản theo cấp nhà hiện tại (nhà to thêm khi nâng cấp)
  const rects = useMemo(() => [...houseFootprint(houseLevel), COOP], [houseLevel]);
  const fences = useMemo(() => solidFences(houseLevel), [houseLevel]);
  const ok = (x: number, z: number) => walkable(x, z, rects, fences);
  // Camera góc nhìn thứ ba (chế độ mặc định): đứng sau lưng, cao hơn đầu, nhìn chếch xuống. Tắt kéo dời (pan) để
  // camera luôn lấy nhân vật làm tâm; kéo chuột trái vẫn xoay quanh, lăn chuột vẫn zoom.
  useEffect(() => {
    if (!controls) return;
    controls.mouseButtons.right = CameraControlsImpl.ACTION.NONE;
    controls.touches.two = CameraControlsImpl.ACTION.TOUCH_DOLLY;
    controls.touches.three = CameraControlsImpl.ACTION.NONE;
    controls.moveTo(pos.x, CAM.height, pos.z, false);
    controls.rotateTo(yaw.current + Math.PI, CAM.polar, false);
    controls.dollyTo(CAM.distance, false);
  }, [controls, pos]);

  useEffect(() => {
    const typing = () => {
      const el = document.activeElement as HTMLElement | null;
      return !!el && (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable);
    };
    const down = (e: KeyboardEvent) => {
      if (!KEYS[e.code] || typing()) return;
      held.current.add(e.code);
      target.current = null; // phím thắng lệnh bấm-để-đi
    };
    const up = (e: KeyboardEvent) => held.current.delete(e.code);
    const blur = () => {
      held.current.clear();
      target.current = null; // quay lại tab không tự đi tiếp tới chỗ bấm cũ
    };
    // bấm vào ô chat lúc đang giữ phím: dừng hẳn, không đi tiếp
    const focus = () => {
      if (!typing()) return;
      held.current.clear();
      target.current = null;
    };
    window.addEventListener("focusin", focus);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      window.removeEventListener("focusin", focus);
    };
  }, []);

  useFrame((_, dt) => {
    const step = Math.min(dt, 0.05) * WORLD_CONFIG.walkSpeed;
    const dir = new THREE.Vector3();
    let fwd = 0,
      turn = 0;
    for (const k of held.current) {
      fwd += KEYS[k]![0];
      turn += KEYS[k]![1];
    }
    fwd = Math.sign(fwd);
    yaw.current += Math.sign(turn) * TURN_SPEED * Math.min(dt, 0.05);
    let face = true; // quay mặt theo hướng đi (đi lùi thì giữ nguyên hướng mặt)
    if (fwd) {
      dir.set(Math.sin(yaw.current) * fwd, 0, Math.cos(yaw.current) * fwd);
      face = false;
    } else if (target.current) {
      dir.subVectors(target.current, pos).setY(0);
      if (dir.length() < 0.1) target.current = null;
      dir.normalize();
    }
    const go = dir.lengthSq() > 0;
    const px = pos.x,
      pz = pos.z;
    if (go) {
      const nx = pos.x + dir.x * step,
        nz = pos.z + dir.z * step;
      // đang kẹt trong vật cản (vd. nhà vừa nâng cấp nở ra trùm chỗ đứng): cho đi tự do để thoát ra
      if (!ok(pos.x, pos.z)) pos.set(nx, 0, nz);
      // trượt dọc vật cản: thử cả 2 trục, rồi từng trục
      else if (ok(nx, nz)) pos.set(nx, 0, nz);
      else if (ok(nx, pos.z)) pos.x = nx;
      else if (ok(pos.x, nz)) pos.z = nz;
      else target.current = null;
      if (face) {
        const want = Math.atan2(dir.x, dir.z);
        yaw.current += Math.atan2(Math.sin(want - yaw.current), Math.cos(want - yaw.current)) * Math.min(1, dt * 12);
      }
    }
    if (go !== moving) setMoving(go);
    const turning = turn !== 0;
    body.current?.position.copy(pos);
    playerPos.copy(pos);
    if (body.current) body.current.rotation.y = yaw.current;
    // Camera bám tâm vào nhân vật; khi đi thì xoay dần về sau lưng (người chơi kéo xoay thì tạm nhường, buông ra
    // đi tiếp lại tự về sau lưng). Không transition của camera-controls mỗi frame: tự nội suy theo dt.
    if (pos.x !== px || pos.z !== pz || turning) catchUp.current = true;
    // người chơi tự kéo xoay: thôi bám, để tự do nhìn quanh tới lần đi tiếp theo
    if (controls && controls.currentAction !== CameraControlsImpl.ACTION.NONE) catchUp.current = false;
    if (controls && catchUp.current) {
      controls.moveTo(pos.x, CAM.height, pos.z, false);
      {
        const behind = yaw.current + Math.PI;
        const az = controls.azimuthAngle;
        const diff = Math.atan2(Math.sin(behind - az), Math.cos(behind - az));
        controls.rotateTo(az + diff * Math.min(1, dt * CAM.follow), controls.polarAngle, false);
        // nhả phím vẫn bám tiếp tới khi về đúng sau lưng (không dừng lệch giữa chừng)
        if (Math.abs(diff) < 0.003 && pos.x === px && pos.z === pz && !turning) catchUp.current = false;
      }
    }
  });

  // Bấm xuống đất (không kéo xoay camera) thì đi tới chỗ bấm
  const onGround = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return;
    if (ok(e.point.x, e.point.z)) target.current = e.point.clone().setY(0);
  };

  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.001, 0]} onClick={onGround} visible={false}>
        <planeGeometry args={[160, 160]} />
      </mesh>
      <group ref={body}>
        <Character appearance={appearance ?? look.appearance} outfit={outfit ?? look.outfit} action={moving ? "walk" : "idle"} speed={WORLD_CONFIG.walkSpeed} />
      </group>
    </>
  );
}
