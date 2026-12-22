// Tiệm tóc 3D: kéo lướt qua lại trên lược, bấm đúng lúc kéo vào vùng xanh.
import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three/webgpu";
import { WARD_RESIDENTS } from "@avoria/game-config";
import { Customer, Prop, WorkStage, type Mood } from "./WorkStage";

interface SalonMirrorProps {
  guest: number;
  mood?: Mood;
  /** Vị trí kéo 0–1 trên lược, đọc mỗi khung hình. */
  position(): number;
  target: number;
  margin: number;
  /** Tăng mỗi lần cắt trúng để tóc rơi. */
  snips: number;
  onSnip(): void;
  onFailed(): void;
}

const VIEW: Parameters<typeof WorkStage>[0]["view"] = { target: [0, 1.2, 0], from: [0, 0.36, 1], width: 1.3, distance: 2.8 };
const RAIL = { width: 1.04, y: 1.0, z: 0.45 };
const BITS = Array.from({ length: 14 }, (_, i) => ({ x: ((i * 37) % 20) / 50 - 0.2, r: i * 1.7, d: (i % 5) * 0.05 }));

function Scissors({ position }: { position(): number }) {
  const body = useRef<THREE.Group>(null);
  const blades = useRef<(THREE.Group | null)[]>([]);
  useFrame(({ clock }) => {
    if (body.current) body.current.position.x = (position() - 0.5) * RAIL.width;
    const open = 0.2 + Math.abs(Math.sin(clock.elapsedTime * 9)) * 0.22;
    blades.current.forEach((blade, i) => blade && (blade.rotation.z = i ? -open : open));
  });
  return (
    <group ref={body} position={[0, RAIL.y + 0.045, RAIL.z + 0.03]}>
      {[0, 1].map((i) => (
        <group key={i} ref={(g) => void (blades.current[i] = g)} position-y={0.11}>
          <mesh position-y={-0.055}>
            <boxGeometry args={[0.014, 0.12, 0.008]} />
            <meshStandardMaterial color="#eef3f5" roughness={0.2} />
          </mesh>
          <mesh position-y={0.075}>
            <torusGeometry args={[0.03, 0.009, 8, 22]} />
            <meshStandardMaterial color="#c0392b" roughness={0.4} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function FallingHair({ nonce }: { nonce: number }) {
  const group = useRef<THREE.Group>(null);
  const shown = useRef(nonce);
  const time = useRef(9);
  useFrame((_, dt) => {
    if (shown.current !== nonce) {
      shown.current = nonce;
      time.current = 0;
    }
    time.current += dt;
    if (!group.current) return;
    group.current.visible = time.current < 0.9;
    group.current.children.forEach((bit, i) => {
      const { x, r, d } = BITS[i]!;
      const t = Math.max(0, time.current - d);
      bit.position.set(x * (1 + t), 1.62 - t * t * 1.5, 0.1);
      bit.rotation.z = r + t * 6;
    });
  });
  return (
    <group ref={group} visible={false}>
      {BITS.map((_, i) => (
        <mesh key={i}>
          <boxGeometry args={[0.05, 0.009, 0.009]} />
          <meshStandardMaterial color="#3a2a22" roughness={0.9} />
        </mesh>
      ))}
    </group>
  );
}

function Parlour() {
  return (
    <>
      <mesh position={[0, 1.8, -2]}>
        <planeGeometry args={[10, 4.4]} />
        <meshStandardMaterial color="#f3d3cf" roughness={0.95} />
      </mesh>
      <mesh position={[0, 0.5, -1.98]}>
        <planeGeometry args={[10, 1]} />
        <meshStandardMaterial color="#a9605f" roughness={0.9} />
      </mesh>
      {[-1.25, 1.25].map((x) => (
        <group key={x} position={[x, 1.55, -1.85]}>
          <mesh>
            <circleGeometry args={[0.42, 40]} />
            <meshStandardMaterial color="#cfe6ec" roughness={0.12} />
          </mesh>
          <mesh>
            <torusGeometry args={[0.43, 0.035, 10, 44]} />
            <meshStandardMaterial color="#d8ad5a" roughness={0.4} />
          </mesh>
          <mesh position={[0, -0.62, 0.1]}>
            <boxGeometry args={[0.95, 0.04, 0.24]} />
            <meshStandardMaterial color="#6b4226" roughness={0.7} />
          </mesh>
          {["#6f9184", "#c9ab6d", "#c0574b", "#7f8fa6"].map((color, i) => (
            <mesh key={color} position={[-0.33 + i * 0.22, -0.51, 0.1]}>
              <cylinderGeometry args={[0.045, 0.05, 0.17 + (i % 2) * 0.05, 16]} />
              <meshStandardMaterial color={color} roughness={0.35} />
            </mesh>
          ))}
        </group>
      ))}
      <mesh position={[0, 0.44, 0.42]}>
        <boxGeometry args={[4.6, 0.88, 0.8]} />
        <meshStandardMaterial color="#a9605f" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.9, 0.42]}>
        <boxGeometry args={[4.7, 0.045, 0.88]} />
        <meshStandardMaterial color="#f7ece2" roughness={0.35} />
      </mesh>
    </>
  );
}

export default function SalonMirror({ guest, mood, position, target, margin, snips, onSnip, onFailed }: SalonMirrorProps) {
  return (
    <WorkStage view={VIEW} background="#f3d3cf" onFailed={onFailed}>
      <Parlour />
      <Customer key={`guest-${guest}`} code={WARD_RESIDENTS[guest % WARD_RESIDENTS.length]!.npc} position={[0, 0.1, -0.35]} mood={mood} />
      <FallingHair nonce={snips} />
      {/* Lược làm thước: răng lược trải hết đường kéo chạy. */}
      <mesh position={[0, RAIL.y - 0.005, RAIL.z]}>
        <boxGeometry args={[RAIL.width + 0.06, 0.03, 0.03]} />
        <meshStandardMaterial color="#3a2a1a" roughness={0.5} />
      </mesh>
      {Array.from({ length: 27 }, (_, i) => (
        <mesh key={i} position={[(i / 26 - 0.5) * RAIL.width, RAIL.y - 0.045, RAIL.z]}>
          <boxGeometry args={[0.011, 0.06, 0.012]} />
          <meshStandardMaterial color="#3a2a1a" roughness={0.5} />
        </mesh>
      ))}
      <mesh position={[(target - 0.5) * RAIL.width, RAIL.y + 0.018, RAIL.z + 0.004]}>
        <boxGeometry args={[margin * 2 * RAIL.width, 0.026, 0.04]} />
        <meshBasicMaterial color="#35c46a" toneMapped={false} />
      </mesh>
      <Scissors position={position} />
      <Prop position={[0, 0.925, 0.72]} labelAt={[0, -0.03, 0.12]} label="Cắt!" hotkey=" " tone="go" onPress={onSnip}>
        <mesh position-y={0.02}>
          <cylinderGeometry args={[0.1, 0.11, 0.035, 32]} />
          <meshStandardMaterial color="#2e7d46" roughness={0.4} />
        </mesh>
      </Prop>
    </WorkStage>
  );
}
