// Tiệm tóc 3D: kéo lướt qua lại trên lược, bấm đúng lúc kéo vào vùng xanh.
import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three/webgpu";
import { WARD_RESIDENTS } from "@avoria/game-config";
import { Customer, ModelPart, Prop, WorkStage, type Mood } from "./WorkStage";

interface SalonMirrorProps {
  guest: number;
  low: boolean;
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
          <ModelPart src={SALON} name={i ? "left" : "right"} />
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

const SALON = "/models/props/cat_toc/salon.glb";

export default function SalonMirror({ low, guest, mood, position, target, margin, snips, onSnip, onFailed }: SalonMirrorProps) {
  return (
    <WorkStage view={VIEW} background="#f3d3cf" onFailed={onFailed}>
      <ModelPart src={SALON} name="salon" />
      <ModelPart src={SALON} name="tools" />
      <ModelPart src={SALON} name="shade" />
      {!low && <ModelPart src={SALON} name="detail" />}
      <Customer key={`guest-${guest}`} code={WARD_RESIDENTS[guest % WARD_RESIDENTS.length]!.npc} position={[0, 0.1, -0.35]} mood={mood} />
      <FallingHair nonce={snips} />
      {/* Lược làm thước: răng lược trải hết đường kéo chạy. */}
      <group position={[0, RAIL.y, RAIL.z]}>
        <ModelPart src={SALON} name="comb" />
      </group>
      <mesh position={[(target - 0.5) * RAIL.width, RAIL.y + 0.018, RAIL.z + 0.004]}>
        <boxGeometry args={[margin * 2 * RAIL.width, 0.026, 0.04]} />
        <meshBasicMaterial color="#35c46a" toneMapped={false} />
      </mesh>
      <Scissors position={position} />
      <Prop position={[0, 0.925, 0.72]} labelAt={[0, -0.03, 0.12]} label="Cắt!" hotkey=" " tone="go" onPress={onSnip}>
        <ModelPart src={SALON} name="button" />
      </Prop>
    </WorkStage>
  );
}
