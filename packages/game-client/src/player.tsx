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
import { SHOP_POLES } from "./shops";

const { HW, HD } = FARM_BOUNDS,
  GATE = FARM_BOUNDS.gateW / 2 - 0.4, // nửa lòng cổng trừ bề dày cột
  LANE_X = 60, // ngõ dài 140 m (surroundings), cho đi trong đoạn giữa
  BODY_R = 0.3; // bán kính thân khi va chạm
// Vật cản tròn [x, z, r]: gốc khế + NPC đứng yên (ao dùng đúng đường viền lượn insidePond)
const CIRCLES: [number, number, number][] = [
  [FARM.tree[0], FARM.tree[2], 0.6],
  // NPC đứng yên (tiệm/lán sau lưng nằm ngoài mép ngõ nên vốn không đi tới được)
  ...Object.values(FARM_NPCS).map((n) => [n.position[0], n.position[2], 0.35] as [number, number, number]),
  // cột đèn trước tiệm/lán đứng sát mép ngõ
  ...SHOP_POLES.map(([x, z]) => [x, z, 0.12] as [number, number, number]),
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

// Camera sau lưng: tâm ngang vai, cách 5,5 m, nhìn chếch xuống ~13° (gần ngang tầm mắt, thấy đường phía trước);
// mái nhà/cổng (userData.camBlock) chắn giữa thì camera tự kéo lại gần thay vì chui vào trong mái.
// recenter: tốc độ tự xoay về sau lưng (1/giây, chậm cho êm); idle: chờ bao lâu sau khi người chơi kéo xoay (giây)
const CAM = { height: 1.6, distance: 5.5, polar: 1.35, recenter: 1.2, idle: 1.5 };

// WASD theo hướng camera (kiểu góc nhìn thứ ba phổ biến): W = đi về phía trước màn hình, A/D = đi ngang; nhân vật
// tự quay mặt theo hướng đi. Camera KHÔNG xoay theo nhân vật quay (đó là thứ gây chóng mặt), chỉ tự về sau lưng
// từ từ khi đi thẳng bằng W một lúc.
const KEYS: Record<string, [number, number]> = {
  KeyW: [0, -1],
  ArrowUp: [0, -1],
  KeyS: [0, 1],
  ArrowDown: [0, 1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0],
};
const UP_AXIS = new THREE.Vector3(0, 1, 0);
const FORWARD_KEYS = new Set(["KeyW", "ArrowUp"]);

export function PlayerController({ appearance, outfit, houseLevel = 1 }: { appearance?: Appearance; outfit?: Outfit; houseLevel?: number }) {
  const look = SAMPLE_LOOKS[0]!;
  const controls = useThree((s) => s.controls) as unknown as CameraControlsImpl | null;
  const body = useRef<THREE.Group>(null);
  const playerPos = usePlayerPos();
  const pos = useMemo(() => new THREE.Vector3(...FARM.spawn), []);
  const target = useRef<THREE.Vector3 | null>(null);
  const held = useRef(new Set<string>());
  const [moving, setMoving] = useState(false);
  const run = useRef(false); // đang giữ Shift
  const [running, setRunning] = useState(false);
  const yaw = useRef(Math.PI); // quay mặt về phía nhà (-z) lúc vào
  const sinceDrag = useRef(Infinity); // giây kể từ lần người chơi kéo xoay camera
  const forwardFor = useRef(0); // giây đã giữ riêng W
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
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    if (!controls) return;
    // gom sau 1 nhịp để nhà/cổng (dựng trong Suspense) đã gắn vào cảnh; nâng cấp nhà thì gom lại
    const id = setTimeout(() => {
      const list: THREE.Mesh[] = [];
      scene.traverse((o) => o.userData.camBlock && (o as THREE.Mesh).isMesh && list.push(o as THREE.Mesh));
      controls.colliderMeshes = list;
    }, 500);
    return () => clearTimeout(id);
  }, [controls, scene, houseLevel]);

  useEffect(() => {
    const typing = () => {
      const el = document.activeElement as HTMLElement | null;
      return !!el && (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable);
    };
    const down = (e: KeyboardEvent) => {
      run.current = e.shiftKey;
      if (!KEYS[e.code] || typing()) return;
      held.current.add(e.code);
      target.current = null; // phím thắng lệnh bấm-để-đi
    };
    const up = (e: KeyboardEvent) => {
      run.current = e.shiftKey;
      held.current.delete(e.code);
    };
    const blur = () => {
      run.current = false;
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
    const step = Math.min(dt, 0.05) * (run.current ? WORLD_CONFIG.runSpeed : WORLD_CONFIG.walkSpeed);
    const dir = new THREE.Vector3();
    for (const k of held.current) {
      const [x, z] = KEYS[k]!;
      dir.x += x;
      dir.z += z;
    }
    if (dir.lengthSq() > 0) dir.normalize().applyAxisAngle(UP_AXIS, controls?.azimuthAngle ?? 0);
    else if (target.current) {
      dir.subVectors(target.current, pos).setY(0);
      // tới nơi thì dừng luôn, không bước thêm 1 bước lố
      if (dir.length() < 0.1) {
        target.current = null;
        dir.set(0, 0, 0);
      } else dir.normalize();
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
      // quay mặt mượt theo hướng đi (~0,15 giây)
      const want = Math.atan2(dir.x, dir.z);
      yaw.current += Math.atan2(Math.sin(want - yaw.current), Math.cos(want - yaw.current)) * Math.min(1, dt * 10);
    }
    if (go !== moving) setMoving(go);
    if (go && run.current !== running) setRunning(run.current);
    body.current?.position.copy(pos);
    playerPos.copy(pos);
    if (body.current) body.current.rotation.y = yaw.current;
    if (!controls) return;
    // tâm camera bám nhân vật (không xoay); dời đúng theo nhân vật, không transition mỗi frame
    if (pos.x !== px || pos.z !== pz) controls.moveTo(pos.x, CAM.height, pos.z, false);
    // người chơi kéo xoay: tính thời gian rảnh tay để chưa tự xoay về
    if (controls.currentAction !== CameraControlsImpl.ACTION.NONE) sinceDrag.current = 0;
    else sinceDrag.current += dt;
    // chỉ tự về sau lưng khi đang đi thẳng bằng W (không khi đi ngang/lùi — tránh vòng xoay) và đã rảnh tay một lúc
    const onlyForward = held.current.size > 0 && [...held.current].every((k) => FORWARD_KEYS.has(k));
    // phải giữ riêng W đủ lâu (nhân vật đã quay mặt xong theo hướng camera) mới tự xoay: đổi từ đi ngang sang W
    // không làm camera xoay theo yaw còn đang quay dở (rẽ lệch ngoài ý muốn)
    forwardFor.current = onlyForward ? forwardFor.current + dt : 0;
    if (forwardFor.current > CAM.idle && (pos.x !== px || pos.z !== pz) && sinceDrag.current > CAM.idle) {
      const behind = yaw.current + Math.PI;
      const az = controls.azimuthAngle;
      const diff = Math.atan2(Math.sin(behind - az), Math.cos(behind - az));
      controls.rotateTo(az + diff * Math.min(1, dt * CAM.recenter), controls.polarAngle, false);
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
        <Character appearance={appearance ?? look.appearance} outfit={outfit ?? look.outfit} action={moving ? (running ? "run" : "walk") : "idle"} speed={running ? WORLD_CONFIG.runSpeed : WORLD_CONFIG.walkSpeed} />
      </group>
    </>
  );
}
