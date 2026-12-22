// Đèn đêm: 4 cột đèn pha cao kiểu sân bóng ở 4 góc vườn (đèn thật, rọi chéo vào giữa vườn) + cột điện bê tông ngoài ngõ
// (chỉ bóng đèn phát sáng + vầng sáng dưới chân, không tốn đèn thật). Sáng dần theo độ tối của lightAt().
import { useMemo } from "react";
import { useDispose } from "./hooks/use-dispose";
import * as THREE from "three/webgpu";
import { E, makeKit, v } from "./kit";
import { CITY_GATE } from "./surroundings";

const HW = 22,
  HD = 18,
  LANE_EDGE = HD + 6.3 - 0.3; // mép ngõ phía bên kia, đối diện cổng vườn
// Cột pha sát 4 góc trong rào vườn, cao 10 m, đầu đèn nghiêng nhìn về tâm vườn
const MAST_H = 10;
const MASTS: [number, number][] = [
  [-HW + 0.8, -HD + 0.8],
  [HW - 0.8, -HD + 0.8],
  [-HW + 0.8, HD - 1.2],
  [HW - 0.8, HD - 1.2],
];
// Cột điện ngõ cách nhau khoảng 25 m; cột giữa lệch sang bên để không chắn cổng vườn khi kéo xa góc nhìn
const POLES = [-50, -25, -5, 25, 50];
const WARM = "#ffe2b0";
// Đèn bật khi độ tối > 0,15 (chạng vạng) và sáng đủ khi tối hẳn
export const lampLevel = (night: number) =>
  Math.min(1, Math.max(0, (night - 0.15) / 0.5));

const COLORS = {
  steel: "#9aa0a6",
  frame: "#5d6166",
  pole: "#a9a59c",
  arm: "#5d5d58",
  base: "#8a867c",
} as const;

/** Hướng từ cột về tâm vườn (để xoay đầu đèn). */
const aim = (x: number, z: number) => Math.atan2(-x, -z);

function build() {
  const { add, box, rod, finish } = makeKit(COLORS, 61);
  for (const [x, z] of MASTS) {
    add("base", box(0.8, 0.3, 0.8), [x, 0.15, z], E(0, 0, 0), 0.04);
    add(
      "steel",
      new THREE.CylinderGeometry(0.1, 0.18, MAST_H, 8),
      [x, MAST_H / 2, z],
      E(0, 0, 0),
      0.04,
    );
    // khung đầu đèn 1,8 × 1,2 m chúc ~35° về tâm vườn
    add(
      "frame",
      box(1.8, 1.2, 0.12),
      [x, MAST_H + 0.4, z],
      new THREE.Euler(0.6, aim(x, z), 0, "YXZ"),
      0.03,
    );
  }
  for (const x of POLES) {
    rod("pole", v(x, 0, LANE_EDGE), v(x, 6.5, LANE_EDGE), 0.11);
    rod("arm", v(x, 6.1, LANE_EDGE), v(x, 6.4, LANE_EDGE - 1.4), 0.035);
  }
  return finish();
}

/** Vầng sáng tròn mờ vẽ dưới chân cột điện ngõ (cộng màu, không cần đèn thật). */
function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(255,206,140,1)");
  r.addColorStop(1, "rgba(255,206,140,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function Mast({ x, z, k, lit }: { x: number; z: number; k: number; lit: boolean }) {
  // đích chiếu lệch từ chân cột về tâm vườn: mỗi pha phủ chủ yếu góc phần tư của mình
  const target = useMemo(() => {
    const o = new THREE.Object3D();
    o.position.set(x * 0.35, 0, z * 0.35);
    return o;
  }, [x, z]);
  return (
    <group>
      {/* 2 × 2 bóng pha phát sáng trên mặt khung (mặt +z của khung quay về tâm vườn) */}
      <group
        position={[x, MAST_H + 0.4, z]}
        rotation={new THREE.Euler(0.6, aim(x, z), 0, "YXZ")}
      >
        {[-0.45, 0.45].map((dx) =>
          [-0.3, 0.3].map((dy) => (
            <mesh key={`${dx}${dy}`} position={[dx, dy, 0.07]}>
              <boxGeometry args={[0.7, 0.45, 0.04]} />
              <meshStandardMaterial
                color="#e8eef2"
                emissive={WARM}
                emissiveIntensity={k * 12}
                roughness={0.2}
              />
            </mesh>
          )),
        )}
      </group>
      {lit && (
        <>
          <primitive object={target} />
          <spotLight
            position={[x, MAST_H + 0.4, z]}
            target={target}
            color={WARM}
            intensity={k * 1500}
            distance={60}
            angle={0.75}
            penumbra={0.7}
            decay={2}
          />
        </>
      )}
    </group>
  );
}

export function Lamps({
  night,
  spotLights = 4,
  portLights = true,
}: {
  night: number;
  spotLights?: number;
  portLights?: boolean;
}) {
  const geos = useMemo(build, []);
  const glow = useMemo(glowTexture, []);
  useDispose(geos, (parts) => parts.forEach(([, geometry]) => geometry.dispose()));
  useDispose(glow, (texture) => texture.dispose());
  const k = lampLevel(night);
  // 2 đèn: chọn 2 góc chéo (0 và 3) để ánh sáng phủ đều cả vườn
  const isMastLit = (i: number) =>
    spotLights >= 4 || (spotLights >= 2 && (i === 0 || i === 3));
  return (
    <>
      {geos.map(([p, g]) => (
        <mesh key={p} geometry={g} castShadow receiveShadow>
          <meshStandardMaterial
            vertexColors
            roughness={0.6}
            metalness={p === "steel" ? 0.4 : 0}
          />
        </mesh>
      ))}
      {MASTS.map(([x, z], i) => (
        <Mast key={i} x={x} z={z} k={k} lit={isMastLit(i)} />
      ))}
      {/* 2 đèn lồng đỏ treo 2 đầu xà cổng vườn + đèn chiếu ra trước cổng (đèn pha trong vườn chỉ rọi vào trong) */}
      {[-1.85, 1.85].map((x) => (
        <group key={`lantern${x}`} position={[x, 1.72, HD + 0.05]}>
          <mesh>
            <sphereGeometry args={[0.17, 12, 10]} />
            <meshStandardMaterial
              color="#d42a22"
              emissive="#ff5a2a"
              emissiveIntensity={0.15 + k * 3}
              roughness={0.5}
            />
          </mesh>
          {[0.2, -0.2].map((y) => (
            <mesh key={y} position={[0, y, 0]}>
              <cylinderGeometry args={[0.07, 0.07, 0.05, 10]} />
              <meshStandardMaterial color="#d9a441" />
            </mesh>
          ))}
          <mesh position={[0, -0.32, 0]}>
            <cylinderGeometry args={[0.012, 0.03, 0.18, 5]} />
            <meshStandardMaterial color="#d42a22" />
          </mesh>
        </group>
      ))}
      {portLights && (
        <pointLight
          position={[0, 2.2, HD + 1.6]}
          color="#ffb47a"
          intensity={k * 80}
          distance={12}
          decay={2}
        />
      )}
      {/* Hai bóng đèn trụ cổng "Ra Phố" + đèn rọi sáng khoảnh sân trước cổng vào buổi tối */}
      {[-1.55, 1.55].map((dx) => (
        <group
          key={`cityGateLamp${dx}`}
          position={[CITY_GATE.x + dx, 2.02, CITY_GATE.z - 0.34]}
        >
          <mesh position={[0, 0.08, 0.06]}>
            <boxGeometry args={[0.06, 0.06, 0.22]} />
            <meshStandardMaterial color="#3c3a36" roughness={0.6} />
          </mesh>
          <mesh position={[0, 0.02, -0.02]}>
            <coneGeometry args={[0.14, 0.08, 10]} />
            <meshStandardMaterial color="#3c3a36" roughness={0.5} />
          </mesh>
          <mesh position={[0, -0.05, -0.02]}>
            <sphereGeometry args={[0.09, 10, 8]} />
            <meshStandardMaterial
              color="#fff4d6"
              emissive="#ffca72"
              emissiveIntensity={0.18 + k * 4.5}
              roughness={0.25}
            />
          </mesh>
        </group>
      ))}
      {portLights && (
        <pointLight
          position={[CITY_GATE.x, 2.5, CITY_GATE.z - 0.9]}
          color="#ffd28a"
          intensity={k * 75}
          distance={14}
          decay={2}
        />
      )}
      {POLES.map((x) => (
        <group key={x}>
          <mesh position={[x, 6.3, LANE_EDGE - 1.35]}>
            <boxGeometry args={[0.5, 0.12, 0.3]} />
            <meshStandardMaterial
              color="#f3ead8"
              emissive={WARM}
              emissiveIntensity={k * 8}
              roughness={0.3}
            />
          </mesh>
          <mesh
            rotation-x={-Math.PI / 2}
            position={[x, 0.05, LANE_EDGE - 1.6]}
            visible={k > 0}
          >
            <planeGeometry args={[12, 12]} />
            <meshBasicMaterial
              map={glow}
              transparent
              opacity={0.55 * k}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        </group>
      ))}
    </>
  );
}
