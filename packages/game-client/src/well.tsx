import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import type { GameBridge } from "./bridge";
import { usePlayerPos } from "./hooks/use-player-pos";
import { useFarmHover } from "./farm/FarmLabels";
import { E, tileSlope, v } from "./kit";
import { YardProp, propKit } from "./yard-prop";

function buildWell() {
  const K = propKit(47);
  const { add, box, rod, finish } = K;
  // Bệ đá bát giác, thành giếng xây đá dày có lòng, gờ miệng tròn
  add("stone", new THREE.CylinderGeometry(0.8, 0.84, 0.1, 8), [0, 0.05, 0], E(0, Math.PI / 8, 0), 0.04);
  add("stone", new THREE.LatheGeometry([[0.67, 0.08], [0.63, 0.68], [0.52, 0.68], [0.52, 0.3]].map(([r, y]) => new THREE.Vector2(r, y)), 28), [0, 0, 0], E(0, 0, 0), 0.02);
  add("stone", new THREE.TorusGeometry(0.585, 0.085, 8, 28).rotateX(Math.PI / 2).scale(1, 0.75, 1), [0, 0.71, 0], E(0, 0, 0), 0.05);
  add("water", new THREE.CircleGeometry(0.53, 24).rotateX(-Math.PI / 2), [0, 0.5, 0], E(0, 0, 0), 0);
  // Hai cột, tay đỡ mái, tay quay cuốn dây
  for (const s of [-1, 1]) {
    add("wood", box(0.11, 2.12, 0.11), [s * 0.74, 1.08, 0]);
    for (const k of [-1, 1]) rod("woodLight", v(s * 0.74, 1.62, 0), v(s * 0.74, 1.95, k * 0.36), 0.03);
    add("wood", box(0.1, 0.09, 0.9), [s * 0.74, 1.93, 0]);
  }
  rod("woodLight", v(-0.9, 1.5, 0), v(0.92, 1.5, 0), 0.05);
  for (let i = 0; i < 9; i++) add("rope", new THREE.TorusGeometry(0.062, 0.014, 5, 12).rotateY(Math.PI / 2), [0.04 + i * 0.03, 1.5, 0], E(0, 0, 0), 0.05);
  rod("iron", v(0.92, 1.5, 0), v(0.92, 1.24, 0.08), 0.018);
  rod("wood", v(0.92, 1.24, 0.08), v(1.06, 1.24, 0.08), 0.026);
  // Mái ngói cùng kiểu nhà chính
  for (const s of [-1, 1]) tileSlope(K, ["tile", "ridge"], v(0, 2.3, 0), v(0, -0.7, s), v(1, 0, 0), 0.82, 1.9, 0.2);
  rod("ridge", v(-0.98, 2.37, 0), v(0.98, 2.37, 0), 0.07);
  // Gầu gỗ đai sắt treo dây
  add("rope", new THREE.CylinderGeometry(0.009, 0.009, 0.36, 5), [0.17, 1.27, 0.06]);
  add("woodLight", new THREE.CylinderGeometry(0.14, 0.11, 0.24, 14), [0.17, 0.96, 0.06]);
  for (const [y, r] of [[0.89, 0.123], [1.02, 0.139]] as const) add("iron", new THREE.CylinderGeometry(r, r - 0.003, 0.022, 14), [0.17, y, 0.06]);
  add("iron", new THREE.TorusGeometry(0.135, 0.008, 5, 14, Math.PI), [0.17, 1.06, 0.06]);
  return finish();
}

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
      <YardProp build={buildWell} />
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
