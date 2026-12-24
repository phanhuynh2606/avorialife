// Tiệm sửa xe 3D: chỗ hỏng hiện ngay trên chiếc xe, người chơi nhìn rồi chọn đồ nghề.
import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three/webgpu";
import { WARD_RESIDENTS } from "@avoria/game-config";
import { Customer, ModelPart, Prop, useSpread, WorkStage, type Mood } from "./WorkStage";

type Vec3 = [number, number, number];
export type RepairTool = "pump" | "oil" | "key";
interface BikeStandProps {
  guest: number;
  low: boolean;
  mood?: Mood;
  /** Đồ nghề chữa đúng chỗ hỏng; quyết định bộ phận nào trông hỏng. */
  broken: RepairTool;
  fixed: boolean;
  used?: RepairTool;
  onUse(tool: RepairTool): void;
  onFailed(): void;
}

const VIEW: Parameters<typeof WorkStage>[0]["view"] = { target: [0, 0.69, 0], from: [0, 0.3, 1], width: 1.75, distance: 3.5 };
const GARAGE = "/models/props/sua_xe/bike.glb";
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
  const tyre = useRef<THREE.Group>(null);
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
      <group ref={tyre}><ModelPart src={GARAGE} name="tyre" /></group>
      <group ref={rim}><ModelPart src={GARAGE} name="wheel" /></group>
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
    </group>
  );
}

const TOOLS: readonly { kind: RepairTool; label: string }[] = [
  { kind: "pump", label: "Bơm" },
  { kind: "oil", label: "Dầu xích" },
  { kind: "key", label: "Cờ lê" },
];

export default function BikeStand({ low, guest, mood, broken, fixed, used, onUse, onFailed }: BikeStandProps) {
  const spread = useSpread();
  return (
    <WorkStage view={VIEW} background="#cdd9dc" onFailed={onFailed}>
      <ModelPart src={GARAGE} name="garage" />
      {!low && <ModelPart src={GARAGE} name="extras" />}
      {!low && <ModelPart src={GARAGE} name="shade" />}
      <Customer key={`guest-${guest}`} code={WARD_RESIDENTS[guest % WARD_RESIDENTS.length]!.npc} position={[-0.06, 0, -0.85]} mood={mood} />
      <Bike key={`bike-${guest}`} broken={broken} fixed={fixed} />
      {TOOLS.map(({ kind, label }, i) => (
        <Prop key={kind} position={[(i - 1) * 0.42 * spread, 0.265, 0.93]} labelAt={[0, -0.03, 0.18]} label={label} hotkey={String(i + 1)} active={used === kind} disabled={!!used} onPress={() => onUse(kind)}>
          <ModelPart src={GARAGE} name={kind} />
        </Prop>
      ))}
    </WorkStage>
  );
}
