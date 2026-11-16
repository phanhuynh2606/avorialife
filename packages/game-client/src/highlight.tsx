// Chỉ dẫn tân thủ: vòng sáng dưới chân + mũi tên nhún trên đầu ô đất / NPC mà HUD yêu cầu (lệnh "highlight").
import { useEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { FARM_NPCS } from "@avoria/game-config";
import type { GameBridge } from "./bridge";
import { FARM } from "./farm";

const GOLD = "#ffc23a";

export function Highlight({ bridge }: { bridge: GameBridge }) {
  const [at, setAt] = useState<{ p: [number, number]; h: number } | null>(null);
  useEffect(() => bridge.onCommand((c) => {
    if (c.type !== "highlight") return;
    const plot = c.plotIndex != null ? FARM.plots[c.plotIndex] : undefined;
    const npc = c.npc ? FARM_NPCS[c.npc].position : undefined;
    // mũi tên trên ngọn cây (ô đất) hoặc trên bảng tên (NPC)
    setAt(plot ? { p: [plot[0], plot[1]], h: 1.7 } : npc ? { p: [npc[0], npc[2]], h: 2.6 } : null);
  }), [bridge]);
  const ring = useRef<THREE.Mesh>(null);
  const arrow = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (ring.current) {
      const s = 1 + 0.12 * Math.sin(t * 4);
      ring.current.scale.set(s, s, 1);
      (ring.current.material as THREE.MeshBasicMaterial).opacity = 0.55 + 0.35 * Math.sin(t * 4);
    }
    if (arrow.current && at) {
      arrow.current.position.y = at.h + 0.18 * Math.abs(Math.sin(t * 3));
      arrow.current.rotation.y = t * 1.5;
    }
  });
  if (!at) return null;
  return (
    <group position={[at.p[0], 0, at.p[1]]}>
      <mesh ref={ring} rotation-x={-Math.PI / 2} position-y={0.2} renderOrder={5}>
        <ringGeometry args={[0.52, 0.66, 40]} />
        <meshBasicMaterial color={GOLD} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      <group ref={arrow}>
        {/* mũi nhọn chúc xuống + thân */}
        <mesh rotation-x={Math.PI} position-y={0}>
          <coneGeometry args={[0.2, 0.34, 4]} />
          <meshBasicMaterial color={GOLD} toneMapped={false} />
        </mesh>
        <mesh position-y={0.3}>
          <boxGeometry args={[0.1, 0.32, 0.1]} />
          <meshBasicMaterial color={GOLD} toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}
