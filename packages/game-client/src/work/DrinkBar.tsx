// Quầy nước 3D cho Rót trà đá và Pha chế: giữ ấm để rót tới vạch, thêm đồ, lắc rồi đưa ly.
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { useEffect, useRef, useState, type ReactNode } from "react";
import * as THREE from "three/webgpu";
import { WARD_RESIDENTS } from "@avoria/game-config";
import { npcModelPath } from "@avoria/assets-manifest";
import { Customer, Prop, useSpread, WorkStage, type Mood } from "./WorkStage";

const GUESTS = WARD_RESIDENTS.map((r) => r.npc);
const COUNTER_Y = 0.92;
const GLASS = { height: 0.44, radius: 0.125 };
const VIEW: Parameters<typeof WorkStage>[0]["view"] = { target: [0, 1.17, 0], from: [0, 0.5, 1], width: 1.36, distance: 3 };
const MILK = "#fff1d2";

export type DrinkTool = "base" | "milk" | "sugar" | "ice" | "pearls" | "pudding";
export interface DrinkToolProps {
  kind: DrinkTool;
  label: string;
  hotkey?: string;
  active?: boolean;
  disabled?: boolean;
  onPress(): void;
  onRelease?(): void;
}

interface DrinkBarProps {
  /** Số thứ tự khách; đổi số thì khách mới bước tới. */
  guest: number;
  mood?: Mood;
  color: string;
  /** Mực nước cốt và sữa hiện tại (0–1), đọc mỗi khung hình. */
  levels(): readonly [number, number];
  /** Vạch cần rót tới: tâm và nửa bề dày (0–1). */
  marks: readonly { at: number; margin: number }[];
  pouring?: "base" | "milk" | null;
  ice?: boolean;
  topping?: "pearls" | "pudding" | null;
  mixed?: boolean;
  tools: readonly DrinkToolProps[];
  glass?: { label: string; onPress(): void };
  onFailed(): void;
}

const SPOT: Record<DrinkTool, [number, number, number]> = {
  base: [-0.42, COUNTER_Y + 0.02, 0.2],
  milk: [0.42, COUNTER_Y + 0.02, 0.2],
  sugar: [-0.405, COUNTER_Y + 0.02, 0.8],
  ice: [-0.135, COUNTER_Y + 0.02, 0.8],
  pearls: [0.135, COUNTER_Y + 0.02, 0.8],
  pudding: [0.405, COUNTER_Y + 0.02, 0.8],
};

function Jar({ color, children }: { color: string; children?: ReactNode }) {
  return (
    <group>
      <mesh position-y={0.06}>
        <cylinderGeometry args={[0.085, 0.07, 0.12, 20]} />
        <meshStandardMaterial color={color} roughness={0.45} />
      </mesh>
      {children}
    </group>
  );
}

function Balls({ color, size, y }: { color: string; size: number; y: number }) {
  return [0, 1, 2, 3, 4, 5].map((i) => (
    <mesh key={i} position={[Math.cos(i * 1.05) * 0.045 * (i ? 1 : 0), y + (i % 2) * 0.012, Math.sin(i * 1.05) * 0.045 * (i ? 1 : 0)]}>
      <sphereGeometry args={[size, 12, 8]} />
      <meshStandardMaterial color={color} roughness={0.25} />
    </mesh>
  ));
}

const TOPS: Record<Exclude<DrinkTool, "base" | "milk">, ReactNode> = {
  sugar: (
    <Jar color="#d9b98a">
      <mesh position-y={0.125}>
        <sphereGeometry args={[0.07, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#ffffff" roughness={0.9} />
      </mesh>
    </Jar>
  ),
  ice: (
    <Jar color="#6f8fa6">
      {[-0.03, 0.03, 0].map((x, i) => (
        <mesh key={x} position={[x, 0.135, i * 0.03 - 0.02]} rotation={[0.4 * i, 0.5 * i, 0.3]}>
          <boxGeometry args={[0.05, 0.05, 0.05]} />
          <meshStandardMaterial color="#e6f8ff" roughness={0.1} />
        </mesh>
      ))}
    </Jar>
  ),
  pearls: <Jar color="#c9ab6d"><Balls color="#2a1710" size={0.027} y={0.12} /></Jar>,
  pudding: (
    <Jar color="#a9705f">
      <mesh position-y={0.135}>
        <cylinderGeometry args={[0.045, 0.06, 0.05, 18]} />
        <meshStandardMaterial color="#ffcf57" roughness={0.3} />
      </mesh>
    </Jar>
  ),
};

/** Ấm trà hoặc bình sữa; khi rót thì nhấc lên, nghiêng về phía ly. */
function Pitcher({ kind, pouring, color }: { kind: "base" | "milk"; pouring: boolean; color: string }) {
  const body = useRef<THREE.Group>(null);
  const side = kind === "base" ? 1 : -1;
  useFrame((_, dt) => {
    const g = body.current;
    if (!g) return;
    g.position.x = THREE.MathUtils.damp(g.position.x, pouring ? 0.21 * side : 0, 12, dt);
    g.position.y = THREE.MathUtils.damp(g.position.y, pouring ? 0.5 : 0, 12, dt);
    g.rotation.z = THREE.MathUtils.damp(g.rotation.z, pouring ? -0.85 * side : 0, 12, dt);
  });
  return (
    <group ref={body}>
      <mesh position-y={0.11}>
        {kind === "base" ? <sphereGeometry args={[0.125, 24, 16]} /> : <cylinderGeometry args={[0.075, 0.1, 0.24, 24]} />}
        <meshStandardMaterial color={color} roughness={0.3} />
      </mesh>
      <mesh position={[0.13 * side, kind === "base" ? 0.14 : 0.2, 0]} rotation-z={-0.9 * side}>
        <cylinderGeometry args={[0.014, 0.03, 0.12, 12]} />
        <meshStandardMaterial color={color} roughness={0.3} />
      </mesh>
      <mesh position={[-0.13 * side, 0.12, 0]}>
        <torusGeometry args={[0.055, 0.013, 8, 20]} />
        <meshStandardMaterial color="#5f3b22" roughness={0.5} />
      </mesh>
      {kind === "base" && (
        <mesh position-y={0.235}>
          <sphereGeometry args={[0.028, 14, 10]} />
          <meshStandardMaterial color="#5f3b22" roughness={0.5} />
        </mesh>
      )}
    </group>
  );
}

function Glass({ color, levels, marks, pouring, ice, topping, mixed }: Pick<DrinkBarProps, "color" | "levels" | "marks" | "pouring" | "ice" | "topping" | "mixed">) {
  const base = useRef<THREE.Group>(null);
  const milk = useRef<THREE.Group>(null);
  const stream = useRef<THREE.Group>(null);
  const cubes = useRef<THREE.Group>(null);
  const shake = useRef<THREE.Group>(null);
  const shaken = useRef(1);
  const blend = `#${new THREE.Color(color).lerp(new THREE.Color(MILK), 0.4).getHexString()}`;
  useEffect(() => {
    if (mixed) shaken.current = 0;
  }, [mixed]);
  useFrame((_, dt) => {
    const [a, b] = levels();
    const { height } = GLASS;
    const top = Math.min(1, a + b) * height;
    if (base.current && milk.current) {
      base.current.scale.y = Math.max(0.001, a * height);
      base.current.visible = a > 0.004;
      milk.current.scale.y = Math.max(0.001, top - a * height);
      milk.current.position.y = a * height;
      milk.current.visible = b > 0.004;
    }
    if (cubes.current) cubes.current.position.y = Math.max(0.05, top - 0.03);
    if (stream.current) {
      stream.current.visible = !!pouring;
      stream.current.scale.y = height + 0.16 - top;
      stream.current.position.y = top;
    }
    shaken.current = Math.min(1, shaken.current + dt / 0.6);
    if (shake.current) {
      const wave = shaken.current < 1 ? Math.sin(shaken.current * Math.PI * 7) : 0;
      shake.current.rotation.z = wave * 0.24;
      shake.current.position.y = Math.abs(wave) * 0.06;
    }
  });
  // Nhóm co giãn từ đáy; mesh bên trong lệch nửa chiều cao.
  const liquid = (tint: THREE.ColorRepresentation) => (
    <mesh position-y={0.5}>
      <cylinderGeometry args={[GLASS.radius * 0.93, GLASS.radius * 0.88, 1, 32]} />
      <meshStandardMaterial color={mixed ? blend : tint} roughness={0.3} />
    </mesh>
  );
  return (
    <>
      <group ref={shake}>
        <group ref={base}>{liquid(color)}</group>
        <group ref={milk}>{liquid(MILK)}</group>
        {topping && (
          <group position={[0, 0.03, GLASS.radius * 0.62]}>
            {topping === "pearls" ? (
              <Balls color="#2a1710" size={0.026} y={0} />
            ) : (
              <mesh position-y={0.02}>
                <boxGeometry args={[0.12, 0.06, 0.06]} />
                <meshStandardMaterial color="#ffcf57" roughness={0.3} />
              </mesh>
            )}
          </group>
        )}
        {ice && (
          <group ref={cubes}>
            {[-0.05, 0.045, 0].map((x, i) => (
              <mesh key={x} position={[x, i * 0.012, 0.05 - i * 0.03]} rotation={[0.3 + i, 0.5 * i, 0.2]}>
                <boxGeometry args={[0.062, 0.062, 0.062]} />
                <meshStandardMaterial color="#e6f8ff" roughness={0.1} />
              </mesh>
            ))}
          </group>
        )}
        <mesh position-y={GLASS.height / 2 + 0.01} renderOrder={2}>
          <cylinderGeometry args={[GLASS.radius, GLASS.radius * 0.92, GLASS.height + 0.03, 32, 1, true]} />
          <meshStandardMaterial color="#dff3ff" transparent opacity={0.13} roughness={0.08} depthWrite={false} />
        </mesh>
        <mesh position-y={GLASS.height + 0.024} rotation-x={Math.PI / 2}>
          <torusGeometry args={[GLASS.radius, 0.005, 8, 40]} />
          <meshStandardMaterial color="#f4fbff" roughness={0.15} />
        </mesh>
        {marks.map(({ at, margin }, i) => (
          <mesh key={i} position-y={at * GLASS.height} renderOrder={3}>
            <cylinderGeometry args={[GLASS.radius * 1.02, GLASS.radius * 1.02, Math.max(0.014, margin * 2 * GLASS.height), 32, 1, true]} />
            <meshBasicMaterial color={i ? "#ff8a3d" : "#35c46a"} transparent opacity={0.62} depthWrite={false} toneMapped={false} />
          </mesh>
        ))}
      </group>
      <group ref={stream} visible={false}>
        <mesh position-y={0.5}>
          <cylinderGeometry args={[0.011, 0.014, 1, 10]} />
          <meshStandardMaterial color={pouring === "milk" ? MILK : color} roughness={0.2} />
        </mesh>
      </group>
    </>
  );
}

function Stall() {
  return (
    <>
      <mesh position={[0, 1.8, -2]}>
        <planeGeometry args={[10, 4]} />
        <meshStandardMaterial color="#e9c98f" roughness={0.95} />
      </mesh>
      <mesh position={[0, 0.55, -1.98]}>
        <planeGeometry args={[10, 1.1]} />
        <meshStandardMaterial color="#8a5a3a" roughness={0.9} />
      </mesh>
      {Array.from({ length: 12 }, (_, i) => (
        <mesh key={i} position={[-2.2 + i * 0.4, 2.38, -1.2]} rotation-x={0.5}>
          <boxGeometry args={[0.4, 0.03, 0.9]} />
          <meshStandardMaterial color={i % 2 ? "#fff3dc" : "#b8452f"} roughness={0.85} />
        </mesh>
      ))}
      {[-1.35, 1.35].map((x) => (
        <group key={x} position={[x, 0, -1.7]}>
          {[1.05, 1.6].map((y) => (
            <group key={y} position-y={y}>
              <mesh>
                <boxGeometry args={[1.1, 0.045, 0.26]} />
                <meshStandardMaterial color="#6b4226" roughness={0.7} />
              </mesh>
              {["#6f9184", "#c9ab6d", "#a9705f", "#7f8fa6"].map((color, i) => (
                <mesh key={color} position={[-0.38 + i * 0.25, 0.13, 0]}>
                  <cylinderGeometry args={[0.075, 0.075, 0.2, 16]} />
                  <meshStandardMaterial color={color} roughness={0.5} />
                </mesh>
              ))}
            </group>
          ))}
        </group>
      ))}
      <mesh position={[0, COUNTER_Y / 2, 0.42]}>
        <boxGeometry args={[4.6, COUNTER_Y, 1.36]} />
        <meshStandardMaterial color="#8a5a3a" roughness={0.6} />
      </mesh>
      <mesh position={[0, COUNTER_Y, 0.42]}>
        <boxGeometry args={[4.7, 0.045, 1.44]} />
        <meshStandardMaterial color="#c48c5c" roughness={0.45} />
      </mesh>
      <mesh position={[0, COUNTER_Y + 0.028, 0.3]}>
        <cylinderGeometry args={[0.2, 0.2, 0.014, 32]} />
        <meshStandardMaterial color="#6b4226" roughness={0.8} />
      </mesh>
    </>
  );
}

export default function DrinkBar({ guest, mood, color, levels, marks, pouring, ice, topping, mixed, tools, glass, onFailed }: DrinkBarProps) {
  const cup = <Glass color={color} levels={levels} marks={marks} pouring={pouring} ice={ice} topping={topping} mixed={mixed} />;
  const spread = useSpread();
  const [next, setNext] = useState<string>();
  useEffect(() => setNext(GUESTS[(guest + 1) % GUESTS.length]), [guest]);
  // Tải sẵn khách kế tiếp để lúc đổi khách không bị trống quầy.
  if (next) useGLTF.preload(npcModelPath(next));
  return (
    <WorkStage view={VIEW} background="#e9c98f" onFailed={onFailed}>
      <Stall />
      <Customer key={`guest-${guest}`} code={GUESTS[guest % GUESTS.length]!} position={[0, 0.12, -0.75]} mood={mood} />
      {glass ? (
        <Prop position={[0, COUNTER_Y + 0.035, 0.3]} labelAt={[0, 0.06, 0.2]} label={glass.label} hotkey="7" tone="go" onPress={glass.onPress}>{cup}</Prop>
      ) : (
        <group position={[0, COUNTER_Y + 0.035, 0.3]}>{cup}</group>
      )}
      {tools.map(({ kind, ...tool }, i) => (
        // Ấm và bình sữa đứng yên: chúng nghiêng rót đúng tầm với của ly.
        <Prop key={kind} position={kind === "base" || kind === "milk" ? SPOT[kind] : [SPOT[kind][0] * spread, SPOT[kind][1], SPOT[kind][2]]} labelAt={kind === "base" || kind === "milk" ? [0, -0.02, 0.2] : [0, -0.03, 0.13]} hotkey={String(i + 1)} {...tool}>
          {kind === "base" || kind === "milk" ? <Pitcher kind={kind} pouring={pouring === kind} color={kind === "base" ? "#8c4a2f" : "#dfe9ee"} /> : TOPS[kind]}
        </Prop>
      ))}
    </WorkStage>
  );
}
