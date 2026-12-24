// Quầy thu ngân 3D: quét món, bỏ túi, bổ sung kệ, trả tiền thừa bằng tờ tiền.
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import * as THREE from "three/webgpu";
import type { Register } from "@avoria/contracts";
import { WARD_RESIDENTS } from "@avoria/game-config";
import { npcModelPath } from "@avoria/assets-manifest";
import { Customer, ModelPart, Prop, useSpread, WorkStage, type Mood } from "./WorkStage";

type Vec3 = [number, number, number];
const GUESTS = WARD_RESIDENTS.map((r) => r.npc);
const TOP = 0.945;
const VIEW: Parameters<typeof WorkStage>[0]["view"] = { target: [0, 1.17, 0], from: [0, 0.55, 1], width: 1.36, distance: 3 };
const BAG: Vec3 = [0.45, TOP, 0.12];

export interface ShopItem {
  /** Mặt hàng: 0 sữa, 1 bánh, 2 nước ép. */
  good: number;
  state: "waiting" | "scanned" | "bagged" | "returned";
  label: string;
  tone?: "go" | "bad";
  onPress(): void;
}
export interface ShopButton {
  label: string;
  tone?: "go" | "bad";
  active?: boolean;
  disabled?: boolean;
  onPress(): void;
}
interface ShopCounterProps extends Pick<Register, "goods" | "shelf"> {
  low: boolean;
  guest: number;
  mood?: Mood;
  items: readonly ShopItem[];
  /** Thùng hàng để bổ sung kệ; ẩn khi đang trả tiền. */
  crates?: readonly (ShopButton & { good: number; count: number })[];
  notes?: readonly (ShopButton & { value: number })[];
  /** Các tờ đã đặt lên khay trả khách. */
  change: readonly number[];
  phone?: ShopButton;
  bag: ShopButton;
  onFailed(): void;
}

const SHOP = "/models/props/ban_hang/shop.glb";

function Products({ icon, row, count }: { icon: string; row?: number; count: number }) {
  const { geometry, material } = useGLTF(SHOP).nodes[icon] as THREE.Mesh;
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current!;
    const m = new THREE.Matrix4();
    for (let i = 0; i < count; i++) {
      if (row === undefined) {
        m.makeScale(0.46, 0.68, 0.72).setPosition((i - 1) * 0.085, 0.029, 0);
      } else {
        m.makeRotationY(Math.sin(i + row) * 0.23);
        m.scale(new THREE.Vector3(1.22, 1.22, 1.22));
        m.setPosition((i % 2 ? -1 : 1) * (1.044 + Math.floor(i / 2) * 0.343), 0.709 + row * 0.418, -1.57);
      }
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [row, count]);
  return <instancedMesh ref={ref} args={[geometry, material, count]} dispose={null} />;
}

/** Trượt mượt tới chỗ mới; món vào túi thì thu nhỏ rồi biến mất. */
function Glide({ to, gone, children }: { to: Vec3; gone: boolean; children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const [start] = useState(to);
  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    g.position.x = THREE.MathUtils.damp(g.position.x, to[0], 9, dt);
    g.position.y = THREE.MathUtils.damp(g.position.y, to[1], 9, dt);
    g.position.z = THREE.MathUtils.damp(g.position.z, to[2], 9, dt);
    g.scale.setScalar(THREE.MathUtils.damp(g.scale.x, gone ? 0.001 : 1, 6, dt));
    g.visible = g.scale.x > 0.03;
  });
  return <group ref={group} position={start}>{children}</group>;
}

const NOTE_COLOR = ["#c0574b", "#4f8a6b", "#4d79a8", "#a8783d", "#7d6799"];
function Note({ value, index }: { value: number; index: number }) {
  return (
    <group>
      <mesh position-y={0.012}>
        <boxGeometry args={[0.15, 0.02, 0.085]} />
        <meshStandardMaterial color={NOTE_COLOR[index % NOTE_COLOR.length]} roughness={0.85} />
      </mesh>
      <mesh position-y={0.0235} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[0.026, 20]} />
        <meshStandardMaterial color="#fff3d6" roughness={0.9} />
      </mesh>
      <mesh position={[0.055, 0.0235, 0]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[0.012 + Math.min(value, 20) * 0.0006, 0.06]} />
        <meshStandardMaterial color="#fff3d6" roughness={0.9} />
      </mesh>
    </group>
  );
}

function Shop({ spread }: { spread: number }) {
  return (
    <>
      <ModelPart src={SHOP} name="shop" />
      <ModelPart src={SHOP} name="shade" />
      <mesh position={[-0.14 * spread, TOP, 0.3]} scale-x={spread}>
        <boxGeometry args={[0.92, 0.012, 0.05]} />
        <meshStandardMaterial color="#2f3a40" roughness={0.3} />
      </mesh>
      <mesh position={[-0.14 * spread, TOP + 0.008, 0.3]} scale-x={spread}>
        <boxGeometry args={[0.86, 0.004, 0.01]} />
        <meshBasicMaterial color="#ff5a4a" toneMapped={false} />
      </mesh>
    </>
  );
}

export default function ShopCounter({ low, goods, shelf, guest, mood, items, crates, notes, change, phone, bag, onFailed }: ShopCounterProps) {
  const spread = useSpread();
  const bagAt: Vec3 = [BAG[0] * spread, BAG[1], BAG[2]];
  const [next, setNext] = useState<string>();
  useEffect(() => setNext(GUESTS[(guest + 1) % GUESTS.length]), [guest]);
  if (next) useGLTF.preload(npcModelPath(next));
  return (
    <WorkStage view={VIEW} background="#dcead9" onFailed={onFailed}>
      <Shop spread={spread} />
      {!low && <ModelPart src={SHOP} name="extras" />}
      {goods.map(({ icon }, i) => shelf[i] ? (
        <Products key={icon} icon={icon} row={i} count={low ? 2 : 8} />
      ) : null)}
      <Customer key={`guest-${guest}`} code={GUESTS[guest % GUESTS.length]!} position={[0, 0.12, -0.75]} mood={mood} />
      {items.map(({ good, state, ...item }, i) => {
        const x = (-0.43 + i * 0.29) * spread;
        const gone = state === "bagged" || state === "returned";
        const to: Vec3 = state === "bagged" ? [bagAt[0], TOP + 0.2, bagAt[2]] : state === "returned" ? [x, TOP, -0.5] : [x, TOP, state === "scanned" ? 0.42 : 0.12];
        return (
          <Glide key={`${guest}-${i}`} to={to} gone={gone}>
            {gone ? (
              <ModelPart src={SHOP} name={goods[good]!.icon} />
            ) : (
              <Prop position={[0, 0, 0]} labelAt={[0, -0.02, 0.1]} hotkey={String(i + 1)} {...item}><ModelPart src={SHOP} name={goods[good]!.icon} /></Prop>
            )}
          </Glide>
        );
      })}
      <Prop position={bagAt} labelAt={[0, 0, 0.13]} hotkey="9" {...bag}>
        <ModelPart src={SHOP} name="bag" />
      </Prop>
      {crates?.map(({ good, count, ...crate }, i) => (
        <Prop key={`crate-${good}`} position={[(-0.38 + i * 0.38) * spread, TOP, 0.82]} labelAt={[0, -0.03, 0.13]} hotkey={String(i + 4)} {...crate}>
          <ModelPart src={SHOP} name="crate" />
          {count > 0 && <Products icon={goods[good]!.icon} count={count} />}
        </Prop>
      ))}
      {notes?.map(({ value, ...note }, i) => (
        <Prop key={`note-${value}`} position={[(i - (notes.length - 1) / 2) * 0.2 * spread, TOP, 0.84]} labelAt={[0, -0.03, 0.11]} hotkey={String(i + 4)} {...note}>
          <Note value={value} index={i} />
        </Prop>
      ))}
      {change.map((value, i) => (
        <group key={`change-${i}`} position={[-0.3 + (i % 6) * 0.07, TOP + 0.004 + i * 0.006, 0.52]} rotation-y={0.2 - (i % 3) * 0.2}>
          <Note value={value} index={notes?.findIndex((n) => n.value === value) ?? 0} />
        </group>
      ))}
      {phone && (
        <Prop position={[-0.14, TOP, 0.52]} labelAt={[0, -0.02, 0.17]} hotkey="8" {...phone}>
          <mesh position-y={0.09} rotation-x={-0.5}>
            <boxGeometry args={[0.13, 0.22, 0.014]} />
            <meshStandardMaterial color="#20262b" roughness={0.3} />
          </mesh>
          <mesh position={[0, 0.095, 0.009]} rotation-x={-0.5}>
            <planeGeometry args={[0.112, 0.19]} />
            <meshBasicMaterial color={phone.active ? "#43b872" : phone.tone === "go" ? "#ffd45a" : "#7f9bb0"} toneMapped={false} />
          </mesh>
        </Prop>
      )}
    </WorkStage>
  );
}
