// Luồng sáng chuyển cảnh: cột sáng mờ + vòng nhún dưới đất + bảng "Ra Phố"/"Về Vườn". Bước vào vòng thì phát sự kiện 1 lần;
// phải bước ra xa hẳn (ARM_R) mới kích hoạt lại, nên xuất hiện ngay trong vòng (checkpoint cũ ở cổng) không bị đẩy đi.
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import type { GameBridge } from "./bridge";
import { namePlate } from "./npcs";
import { usePlayerPos } from "./player";

const R = 1.3, // bán kính vòng kích hoạt (m)
  ARM_R = 3.5, // ra ngoài bán kính này mới bật lại
  H = 3.2; // cao cột sáng
const GLOW = "#9fe8ff";

export function GatePortal({ bridge, at, to }: { bridge: GameBridge; at: [number, number]; to: "city" | "farm" }) {
  const playerPos = usePlayerPos();
  const plate = useMemo(() => namePlate(to === "city" ? "Ra Phố" : "Về Vườn", "", undefined), [to]);
  useEffect(() => () => {
    plate.material.map?.dispose();
    plate.material.dispose();
  }, [plate]);
  // chưa kích hoạt được tới khi người chơi đứng ngoài ARM_R ít nhất 1 lần
  const armed = useRef(false);
  const beam = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (beam.current) (beam.current.material as THREE.MeshBasicMaterial).opacity = 0.22 + 0.08 * Math.sin(t * 2.4);
    if (ring.current) {
      const s = 1 + 0.08 * Math.sin(t * 3);
      ring.current.scale.set(s, s, 1);
    }
    const d = Math.hypot(playerPos.x - at[0], playerPos.z - at[1]);
    if (d > ARM_R) armed.current = true;
    else if (armed.current && d < R) {
      armed.current = false;
      bridge.emit({ type: to === "city" ? "enterCity" : "returnFarm" });
    }
  });
  return (
    <group position={[at[0], 0, at[1]]}>
      <mesh ref={beam} position-y={H / 2} renderOrder={6}>
        <cylinderGeometry args={[R, R, H, 32, 1, true]} />
        <meshBasicMaterial color={GLOW} transparent depthWrite={false} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      <mesh ref={ring} rotation-x={-Math.PI / 2} position-y={0.04} renderOrder={6}>
        <ringGeometry args={[R - 0.18, R, 48]} />
        <meshBasicMaterial color={GLOW} transparent opacity={0.9} depthWrite={false} toneMapped={false} />
      </mesh>
      <primitive object={plate} position={[0, H + 0.4, 0]} />
    </group>
  );
}
