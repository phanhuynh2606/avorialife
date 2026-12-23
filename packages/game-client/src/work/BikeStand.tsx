// Tiệm sửa xe 3D: chỗ hỏng hiện ngay trên chiếc xe, người chơi nhìn rồi chọn đồ nghề.
import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three/webgpu";
import { WARD_RESIDENTS } from "@avoria/game-config";
import { Customer, Prop, useSpread, WorkStage, type Mood } from "./WorkStage";

type Vec3 = [number, number, number];
export type RepairTool = "pump" | "oil" | "key";
interface BikeStandProps {
  guest: number;
  mood?: Mood;
  /** Đồ nghề chữa đúng chỗ hỏng; quyết định bộ phận nào trông hỏng. */
  broken: RepairTool;
  fixed: boolean;
  used?: RepairTool;
  onUse(tool: RepairTool): void;
  onFailed(): void;
}

const VIEW: Parameters<typeof WorkStage>[0]["view"] = { target: [0, 0.69, 0], from: [0, 0.3, 1], width: 1.75, distance: 3.5 };
const WHEEL = 0.31;
const REAR: Vec3 = [-0.48, WHEEL + 0.24, 0];
const FRONT: Vec3 = [0.5, WHEEL + 0.24, 0];
const CRANK: Vec3 = [-0.04, 0.52, 0];
const SEAT: Vec3 = [-0.17, 1, 0];
const HEAD: Vec3 = [0.34, 1.04, 0];
const PAINT = "#2f8f83";

function Tube({ from, to, r = 0.016, color = PAINT }: { from: Vec3; to: Vec3; r?: number; color?: string }) {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return (
    <mesh position={a.clone().add(b).multiplyScalar(0.5)} quaternion={turn}>
      <cylinderGeometry args={[r, r, a.distanceTo(b), 10]} />
      <meshStandardMaterial color={color} roughness={0.35} />
    </mesh>
  );
}

function Wheel({ at, flat, spin }: { at: Vec3; flat?: boolean; spin: boolean }) {
  const rim = useRef<THREE.Group>(null);
  const tyre = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    if (rim.current && spin) rim.current.rotation.z -= dt * 7;
    // Lốp non bẹp phía dưới: co chiều cao và phình ngang.
    if (tyre.current) {
      tyre.current.scale.y = THREE.MathUtils.damp(tyre.current.scale.y, flat ? 0.86 : 1, 7, dt);
      tyre.current.scale.z = THREE.MathUtils.damp(tyre.current.scale.z, flat ? 2.1 : 1, 7, dt);
      tyre.current.position.y = (tyre.current.scale.y - 1) * -WHEEL * 0.55;
    }
  });
  return (
    <group position={at}>
      <mesh ref={tyre}>
        <torusGeometry args={[WHEEL, 0.03, 10, 48]} />
        <meshStandardMaterial color="#26282b" roughness={0.9} />
      </mesh>
      <group ref={rim}>
        <mesh>
          <torusGeometry args={[WHEEL - 0.045, 0.01, 8, 40]} />
          <meshStandardMaterial color="#cfd6da" roughness={0.25} />
        </mesh>
        {[0, 1, 2, 3].map((i) => (
          <mesh key={i} rotation-z={(i * Math.PI) / 4}>
            <boxGeometry args={[WHEEL * 1.72, 0.005, 0.005]} />
            <meshStandardMaterial color="#cfd6da" roughness={0.3} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/** Vòng vàng nhấp nháy quanh chỗ hỏng để mắt tìm được trên màn hình nhỏ. */
function Trouble({ at }: { at: Vec3 }) {
  const ring = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => ring.current?.scale.setScalar(1 + Math.sin(clock.elapsedTime * 5) * 0.12));
  return (
    <mesh ref={ring} position={at} renderOrder={5}>
      <torusGeometry args={[0.13, 0.01, 8, 36]} />
      <meshBasicMaterial color="#ffce4a" depthTest={false} transparent toneMapped={false} />
    </mesh>
  );
}

const TROUBLE_AT: Record<RepairTool, Vec3> = {
  pump: [REAR[0], 0.3, 0.06],
  oil: [(REAR[0] + CRANK[0]) / 2, 0.54, 0.06],
  key: [HEAD[0] + 0.05, HEAD[1] + 0.08, 0.06],
};

function Bike({ broken, fixed }: Pick<BikeStandProps, "broken" | "fixed">) {
  const lever = useRef<THREE.Group>(null);
  const bad = (tool: RepairTool) => !fixed && broken === tool;
  const loose = bad("key");
  useFrame(({ clock }) => {
    if (lever.current) lever.current.rotation.z = loose ? 0.5 + Math.sin(clock.elapsedTime * 9) * 0.35 : 0;
  });
  const chain = bad("oil") ? "#a4532a" : "#59636a";
  return (
    <group>
      <Wheel at={REAR} flat={bad("pump")} spin={fixed} />
      <Wheel at={FRONT} spin={fixed} />
      <Tube from={CRANK} to={SEAT} />
      <Tube from={CRANK} to={HEAD} />
      <Tube from={[SEAT[0] + 0.03, SEAT[1] - 0.09, 0]} to={HEAD} />
      <Tube from={REAR} to={CRANK} r={0.011} />
      <Tube from={REAR} to={[SEAT[0], SEAT[1] - 0.08, 0]} r={0.011} />
      <Tube from={HEAD} to={FRONT} r={0.013} />
      <Tube from={HEAD} to={[HEAD[0] - 0.03, HEAD[1] + 0.1, 0]} color="#59636a" />
      <Tube from={[HEAD[0] - 0.03, HEAD[1] + 0.1, -0.2]} to={[HEAD[0] - 0.03, HEAD[1] + 0.1, 0.2]} r={0.012} color="#59636a" />
      <group ref={lever} position={[HEAD[0] - 0.03, HEAD[1] + 0.1, 0.17]}>
        <Tube from={[0, 0, 0]} to={[0.13, -0.03, 0]} r={0.009} color={loose ? "#e2574c" : "#cfd6da"} />
      </group>
      <mesh position={[SEAT[0] - 0.02, SEAT[1] + 0.02, 0]} scale={[1.5, 0.45, 0.8]}>
        <sphereGeometry args={[0.075, 18, 12]} />
        <meshStandardMaterial color="#5f3b22" roughness={0.7} />
      </mesh>
      {/* Xích: hai nhánh và hai đĩa, gỉ nâu khi khô dầu. */}
      <Tube from={[REAR[0], REAR[1] + 0.035, 0.035]} to={[CRANK[0], CRANK[1] + 0.07, 0.035]} r={bad("oil") ? 0.014 : 0.008} color={chain} />
      <Tube from={[REAR[0], REAR[1] - 0.035, 0.035]} to={[CRANK[0], CRANK[1] - 0.07, 0.035]} r={bad("oil") ? 0.014 : 0.008} color={chain} />
      <mesh position={[CRANK[0], CRANK[1], 0.035]}>
        <torusGeometry args={[0.07, 0.012, 8, 24]} />
        <meshStandardMaterial color={chain} roughness={0.5} />
      </mesh>
      <Tube from={[CRANK[0], CRANK[1], 0.05]} to={[CRANK[0] + 0.1, CRANK[1] - 0.12, 0.05]} r={0.01} color="#cfd6da" />
      {!fixed && <Trouble at={TROUBLE_AT[broken]} />}
      <Tube from={[-0.04, 0.02, -0.12]} to={[-0.04, 0.62, -0.05]} r={0.024} color="#b5533c" />
      <mesh position={[-0.04, 0.015, -0.1]}>
        <cylinderGeometry args={[0.24, 0.26, 0.03, 28]} />
        <meshStandardMaterial color="#b5533c" roughness={0.6} />
      </mesh>
    </group>
  );
}

function ToolShape({ kind }: { kind: RepairTool }) {
  if (kind === "pump")
    return (
      <group>
        <mesh position-y={0.14}>
          <cylinderGeometry args={[0.032, 0.032, 0.24, 18]} />
          <meshStandardMaterial color="#d1a13f" roughness={0.35} />
        </mesh>
        <Tube from={[0, 0.26, 0]} to={[0, 0.34, 0]} r={0.009} color="#cfd6da" />
        <Tube from={[-0.07, 0.34, 0]} to={[0.07, 0.34, 0]} r={0.016} color="#5f3b22" />
        <mesh position-y={0.015}>
          <boxGeometry args={[0.16, 0.025, 0.07]} />
          <meshStandardMaterial color="#59636a" roughness={0.5} />
        </mesh>
      </group>
    );
  if (kind === "oil")
    return (
      <group>
        <mesh position-y={0.075}>
          <cylinderGeometry args={[0.055, 0.06, 0.15, 22]} />
          <meshStandardMaterial color="#c0574b" roughness={0.4} />
        </mesh>
        <mesh position-y={0.17}>
          <cylinderGeometry args={[0.012, 0.045, 0.05, 18]} />
          <meshStandardMaterial color="#cfd6da" roughness={0.3} />
        </mesh>
        <Tube from={[0, 0.19, 0]} to={[0.06, 0.28, 0]} r={0.007} color="#cfd6da" />
      </group>
    );
  return (
    <group position-y={0.03} rotation-z={0.35}>
      <Tube from={[-0.1, 0, 0]} to={[0.08, 0, 0]} r={0.017} color="#aeb9bf" />
      <mesh position-x={0.105}>
        <torusGeometry args={[0.032, 0.013, 8, 20, Math.PI * 1.5]} />
        <meshStandardMaterial color="#aeb9bf" roughness={0.3} />
      </mesh>
      <mesh position-x={-0.115}>
        <torusGeometry args={[0.024, 0.011, 8, 20]} />
        <meshStandardMaterial color="#aeb9bf" roughness={0.3} />
      </mesh>
    </group>
  );
}

const TOOLS: readonly { kind: RepairTool; label: string }[] = [
  { kind: "pump", label: "Bơm" },
  { kind: "oil", label: "Dầu xích" },
  { kind: "key", label: "Cờ lê" },
];

function Garage() {
  return (
    <>
      <mesh position={[0, 1.8, -2]}>
        <planeGeometry args={[10, 4.4]} />
        <meshStandardMaterial color="#cdd9dc" roughness={0.95} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, 0]}>
        <planeGeometry args={[10, 6]} />
        <meshStandardMaterial color="#a89a88" roughness={0.95} />
      </mesh>
      <mesh position={[0, 1.75, -1.95]}>
        <boxGeometry args={[4.4, 1.1, 0.04]} />
        <meshStandardMaterial color="#8a5d3b" roughness={0.8} />
      </mesh>
      {[-1.6, -1.05, 1.05, 1.6].map((x, i) => (
        <mesh key={x} position={[x, 1.75, -1.88]}>
          <torusGeometry args={[0.2 + (i % 2) * 0.05, 0.028, 8, 32]} />
          <meshStandardMaterial color="#26282b" roughness={0.9} />
        </mesh>
      ))}
      <mesh position={[0, 0.24, 0.95]}>
        <boxGeometry args={[1.72, 0.05, 0.34]} />
        <meshStandardMaterial color="#c48c5c" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.11, 0.95]}>
        <boxGeometry args={[1.64, 0.22, 0.28]} />
        <meshStandardMaterial color="#8a5a3a" roughness={0.7} />
      </mesh>
    </>
  );
}

export default function BikeStand({ guest, mood, broken, fixed, used, onUse, onFailed }: BikeStandProps) {
  const spread = useSpread();
  return (
    <WorkStage view={VIEW} background="#cdd9dc" onFailed={onFailed}>
      <Garage />
      <Customer key={`guest-${guest}`} code={WARD_RESIDENTS[guest % WARD_RESIDENTS.length]!.npc} position={[-0.06, 0, -0.85]} mood={mood} />
      <Bike key={`bike-${guest}`} broken={broken} fixed={fixed} />
      {TOOLS.map(({ kind, label }, i) => (
        <Prop key={kind} position={[(i - 1) * 0.42 * spread, 0.265, 0.93]} labelAt={[0, -0.03, 0.18]} label={label} hotkey={String(i + 1)} active={used === kind} disabled={!!used} onPress={() => onUse(kind)}>
          <ToolShape kind={kind} />
        </Prop>
      ))}
    </WorkStage>
  );
}
