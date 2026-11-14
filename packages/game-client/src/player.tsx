// Người chơi điều khiển được trong vườn: WASD/mũi tên (theo hướng camera) hoặc bấm xuống đất để tự đi tới; camera
// CameraControls bám theo (vẫn xoay/zoom được). Va chạm: rào vườn (chỉ ra ngõ qua cổng), nhà, ao, chuồng gà, gốc khế.
// shortcut: chưa chặn rào trong/luống ruộng; vị trí chưa gửi realtime (làm khi nối zone Z1).
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import type CameraControlsImpl from "camera-controls";
import * as THREE from "three/webgpu";
import { WORLD_CONFIG } from "@avoria/game-config";
import { Character, SAMPLE_LOOKS, type Appearance, type Outfit } from "./character";
import { FARM } from "./farm";

const HW = 22,
  HD = 18,
  GATE = 1.3, // nửa bề rộng lòng cổng
  LANE = { z0: HD + 0.8, z1: HD + 6.3, x: 60 },
  BODY_R = 0.3; // bán kính thân khi va chạm
// Vật cản: hình chữ nhật [x0, z0, x1, z1] và hình tròn [x, z, r] theo bố cục FARM (farm.tsx)
const RECTS: [number, number, number, number][] = [
  [FARM.house[0] - 3.8, FARM.house[2] - 2.4, FARM.house[0] + 3.8, FARM.house[2] + 3.9], // nhà cấp 3 + hiên (cấp lớn nhất)
  [FARM.coop[0] - 2.6, FARM.coop[2] - 2.1, FARM.coop[0] + 2.6, FARM.coop[2] + 2.1],
];
const CIRCLES: [number, number, number][] = [
  [FARM.pond[0], FARM.pond[2], 4.9],
  [FARM.tree[0], FARM.tree[2], 0.6],
];

function walkable(x: number, z: number) {
  const r = BODY_R;
  const inFarm = Math.abs(x) < HW - 0.4 - r && z > -HD + 0.4 + r && z < HD - 0.2;
  const inGate = Math.abs(x) < GATE - r && z >= HD - 0.4 && z <= LANE.z0 + 0.5;
  const inLane = Math.abs(x) < LANE.x && z > LANE.z0 + r && z < LANE.z1 - r;
  if (!inFarm && !inGate && !inLane) return false;
  for (const [x0, z0, x1, z1] of RECTS) if (x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r) return false;
  for (const [cx, cz, cr] of CIRCLES) if (Math.hypot(x - cx, z - cz) < cr + r) return false;
  return true;
}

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

export function PlayerController({ appearance, outfit }: { appearance?: Appearance; outfit?: Outfit }) {
  const look = SAMPLE_LOOKS[0]!;
  const controls = useThree((s) => s.controls) as unknown as CameraControlsImpl | null;
  const body = useRef<THREE.Group>(null);
  const pos = useMemo(() => new THREE.Vector3(...FARM.spawn), []);
  const target = useRef<THREE.Vector3 | null>(null);
  const held = useRef(new Set<string>());
  const [moving, setMoving] = useState(false);
  const yaw = useRef(Math.PI); // quay mặt về phía nhà (-z) lúc vào

  useEffect(() => {
    const typing = () => /INPUT|TEXTAREA/.test(document.activeElement?.tagName ?? "");
    const down = (e: KeyboardEvent) => {
      if (!KEYS[e.code] || typing()) return;
      held.current.add(e.code);
      target.current = null; // phím thắng lệnh bấm-để-đi
    };
    const up = (e: KeyboardEvent) => held.current.delete(e.code);
    const blur = () => held.current.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);

  useFrame((_, dt) => {
    const step = Math.min(dt, 0.05) * WORLD_CONFIG.walkSpeed;
    const dir = new THREE.Vector3();
    for (const k of held.current) {
      const [x, z] = KEYS[k]!;
      dir.x += x;
      dir.z += z;
    }
    if (dir.lengthSq() > 0) {
      // phím theo hướng camera: W = đi xa khỏi camera
      dir.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), controls?.azimuthAngle ?? 0);
    } else if (target.current) {
      dir.subVectors(target.current, pos).setY(0);
      if (dir.length() < 0.1) target.current = null;
      dir.normalize();
    }
    const go = dir.lengthSq() > 0;
    if (go) {
      const nx = pos.x + dir.x * step,
        nz = pos.z + dir.z * step;
      // trượt dọc vật cản: thử cả 2 trục, rồi từng trục
      if (walkable(nx, nz)) pos.set(nx, 0, nz);
      else if (walkable(nx, pos.z)) pos.x = nx;
      else if (walkable(pos.x, nz)) pos.z = nz;
      else target.current = null;
      const want = Math.atan2(dir.x, dir.z);
      yaw.current += Math.atan2(Math.sin(want - yaw.current), Math.cos(want - yaw.current)) * Math.min(1, dt * 12);
    }
    if (go !== moving) setMoving(go);
    body.current?.position.copy(pos);
    if (body.current) body.current.rotation.y = yaw.current;
    // camera giữ góc/khoảng cách người chơi đang chọn, chỉ dời tâm theo nhân vật
    controls?.moveTo(pos.x, 1.1, pos.z, true);
  });

  // Bấm xuống đất (không kéo xoay camera) thì đi tới chỗ bấm
  const onGround = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return;
    if (walkable(e.point.x, e.point.z)) target.current = e.point.clone().setY(0);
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
