import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import type { GameBridge } from "./bridge";
import { usePlayerPos } from "./hooks/use-player-pos";
import { useFarmHover } from "./farm/FarmLabels";

/** Giếng đá góc sân: bấm vào để tắm (thanh Sạch sẽ, 28.6 mục 9b). Dựng bằng code như chó canh vườn. */
export function Well({ bridge, position }: { bridge: GameBridge; position: [number, number, number] }) {
  const hover = useFarmHover("Giếng nước");
  return (
    <group
      position={position}
      onClick={(e) => {
        e.stopPropagation();
        hover.clear();
        bridge.emit({ type: "openWell" });
      }}
      onPointerMove={hover.show}
      onPointerOut={hover.clear}
    >
      {/* thành giếng đá ong, ống hở để thấy mặt nước bên trong */}
      <mesh position={[0, 0.36, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.62, 0.66, 0.72, 20, 1, true]} />
        <meshStandardMaterial color="#9c8f7c" roughness={0.95} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0.73, 0]} rotation-x={Math.PI / 2} castShadow>
        <torusGeometry args={[0.62, 0.07, 6, 20]} />
        <meshStandardMaterial color="#b3a690" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.5, 0]} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[0.6, 20]} />
        <meshStandardMaterial color="#2f5d66" roughness={0.15} metalness={0.1} />
      </mesh>
      {/* 2 cột gỗ + xà ngang + mái ngói nhỏ */}
      {[-0.68, 0.68].map((x) => (
        <mesh key={x} position={[x, 0.95, 0]} castShadow>
          <boxGeometry args={[0.1, 1.9, 0.1]} />
          <meshStandardMaterial color="#7a4c25" roughness={0.85} />
        </mesh>
      ))}
      <mesh position={[0, 1.62, 0]} rotation-z={Math.PI / 2} castShadow>
        <cylinderGeometry args={[0.05, 0.05, 1.46, 8]} />
        <meshStandardMaterial color="#5e3a1c" roughness={0.85} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[0, 2.02, s * 0.32]} rotation-x={s * 0.62} castShadow>
          <boxGeometry args={[1.7, 0.06, 0.78]} />
          <meshStandardMaterial color="#b0533a" roughness={0.8} />
        </mesh>
      ))}
      {/* gầu múc treo trên xà */}
      <mesh position={[0.18, 1.32, 0]} castShadow>
        <cylinderGeometry args={[0.13, 0.1, 0.2, 10]} />
        <meshStandardMaterial color="#8a6a3e" roughness={0.8} />
      </mesh>
      <mesh position={[0.18, 1.5, 0]}>
        <cylinderGeometry args={[0.006, 0.006, 0.24, 4]} />
        <meshStandardMaterial color="#d8c9a3" />
      </mesh>
    </group>
  );
}

const FLY_N = 4;
/** Ruồi bay quanh đầu khi nhân vật lấm lem: chỉ để vui, không chặn việc gì. */
export function Flies() {
  const playerPos = usePlayerPos();
  const group = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const g = group.current;
    if (!g) return;
    g.position.set(playerPos.x, playerPos.y + 1.75, playerPos.z);
    const t = clock.elapsedTime;
    g.children.forEach((fly, i) => {
      const a = t * (2.2 + i * 0.7) + (i * Math.PI * 2) / FLY_N;
      fly.position.set(Math.cos(a) * 0.38, Math.sin(t * 5 + i * 2) * 0.12, Math.sin(a * 1.3) * 0.38);
    });
  });
  return (
    <group ref={group}>
      {Array.from({ length: FLY_N }, (_, i) => (
        <mesh key={i}>
          <sphereGeometry args={[0.025, 5, 4]} />
          <meshBasicMaterial color="#1a1a1a" />
        </mesh>
      ))}
    </group>
  );
}
