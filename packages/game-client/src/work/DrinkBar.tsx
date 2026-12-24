// Quầy nước 3D cho Rót trà đá và Pha chế: giữ ấm để rót tới vạch, thêm đồ, lắc rồi đưa ly.
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three/webgpu";
import { WARD_RESIDENTS } from "@avoria/game-config";
import { npcModelPath } from "@avoria/assets-manifest";
import { Customer, Prop, useSpread, WorkStage, type Mood } from "./WorkStage";

const GUESTS = WARD_RESIDENTS.map((r) => r.npc);
const COUNTER_Y = 0.92;
const GLASS = { height: 0.44, radius: 0.125 };
const VIEW: Parameters<typeof WorkStage>[0]["view"] = {
  target: [0, 1.17, 0],
  from: [0, 0.5, 1],
  width: 1.36,
  distance: 3,
};
const MILK = "#fff1d2";

export type DrinkTool =
  "base" | "milk" | "sugar" | "ice" | "pearls" | "pudding";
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
  low: boolean;
  drink?: string;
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

function useTeaMesh(name: string) {
  return useGLTF("/models/props/pha_che/tea.glb").nodes[name] as THREE.Mesh;
}

function TeaMesh({ name }: { name: string }) {
  const { geometry, material } = useTeaMesh(name);
  return <mesh geometry={geometry} material={material} dispose={null} />;
}

/** Ấm trà hoặc bình sữa; khi rót thì nhấc lên, nghiêng về phía ly. */
function Pitcher({
  kind,
  pouring,
}: {
  kind: "base" | "milk";
  pouring: boolean;
}) {
  const body = useRef<THREE.Group>(null);
  const side = kind === "base" ? 1 : -1;
  useFrame((_, dt) => {
    const g = body.current;
    if (!g) return;
    g.position.x = THREE.MathUtils.damp(
      g.position.x,
      pouring ? (kind === "base" ? 0.1 : 0.075) * side : 0,
      12,
      dt,
    );
    g.position.y = THREE.MathUtils.damp(
      g.position.y,
      pouring ? 0.61 : 0,
      12,
      dt,
    );
    g.rotation.z = THREE.MathUtils.damp(
      g.rotation.z,
      pouring ? -0.85 * side : 0,
      12,
      dt,
    );
  });
  return (
    <group ref={body}>
      <TeaMesh name={kind} />
    </group>
  );
}

function Glass({
  color,
  levels,
  marks,
  pouring,
  ice,
  topping,
  mixed,
}: Pick<
  DrinkBarProps,
  "color" | "levels" | "marks" | "pouring" | "ice" | "topping" | "mixed"
>) {
  const base = useRef<THREE.Group>(null);
  const milk = useRef<THREE.Group>(null);
  const stream = useRef<THREE.Group>(null);
  const drink = useTeaMesh("drink");
  const surface = useRef<THREE.Group>(null);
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
    if (surface.current) {
      surface.current.visible = top > 0.005;
      surface.current.position.y = top;
    }
    if (cubes.current) cubes.current.position.y = Math.max(0.05, top - 0.03);
    if (stream.current) {
      stream.current.visible = !!pouring;
      stream.current.scale.y = height + 0.16 - top;
      stream.current.position.y = top;
    }
    shaken.current = Math.min(1, shaken.current + dt / 0.6);
    if (shake.current) {
      const wave =
        shaken.current < 1 ? Math.sin(shaken.current * Math.PI * 7) : 0;
      shake.current.rotation.z = wave * 0.24;
      shake.current.position.y = Math.abs(wave) * 0.06;
    }
  });
  const liquid = (tint: THREE.ColorRepresentation) => (
    <mesh geometry={drink.geometry}>
      <meshStandardMaterial
        color={mixed ? blend : tint}
        vertexColors
        roughness={0.22}
      />
    </mesh>
  );
  return (
    <>
      <group ref={shake}>
        <group ref={base}>{liquid(color)}</group>
        <group ref={milk}>{liquid(MILK)}</group>
        {topping && (
          <TeaMesh name={topping === "pearls" ? "boba" : "custard"} />
        )}
        {ice && (
          <group ref={cubes}>
            <TeaMesh name="floating" />
          </group>
        )}
        <group ref={surface}>
          <TeaMesh name="foam" />
        </group>
        <TeaMesh name="glass" />
        <TeaMesh name="shine" />
        {marks.map(({ at, margin }, i) => (
          <mesh key={i} position-y={at * GLASS.height} renderOrder={3}>
            <cylinderGeometry
              args={[
                GLASS.radius * 1.02,
                GLASS.radius * 1.02,
                Math.max(0.014, margin * 2 * GLASS.height),
                32,
                1,
                true,
              ]}
            />
            <meshBasicMaterial
              color={i ? "#ff8a3d" : "#35c46a"}
              transparent
              opacity={0.62}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>
      <group ref={stream} visible={false}>
        <mesh position-y={0.5}>
          <cylinderGeometry args={[0.011, 0.014, 1, 10]} />
          <meshStandardMaterial
            color={pouring === "milk" ? MILK : color}
            roughness={0.2}
          />
        </mesh>
      </group>
    </>
  );
}

function Menu({ title }: { title: string }) {
  const map = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 384;
    const ctx = canvas.getContext("2d")!;
    ctx.textAlign = "center";
    ctx.fillStyle = "#fff4cf";
    ctx.font = "italic bold 72px Georgia";
    const words = title.split(" ");
    const lines = words.length > 3 ? [words.slice(0, 2).join(" "), words.slice(2).join(" ")] : [title];
    lines.forEach((line, i) => ctx.fillText(line, 256, 218 + (i - (lines.length - 1) / 2) * 80, 472));
    ctx.fillStyle = "#efc478";
    for (const y of [68, 316]) ctx.fillRect(92, y, 328, 5);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }, [title]);
  useEffect(() => () => map.dispose(), [map]);
  return (
    <mesh position={[1.38, 1.49, -1.253]}>
      <planeGeometry args={[0.94, 0.72]} />
      <meshBasicMaterial map={map} transparent />
    </mesh>
  );
}

function Stall({ low }: { low: boolean }) {
  const mug = useTeaMesh("mug");
  const cups = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = cups.current!;
    const matrix = new THREE.Matrix4();
    let count = 0;
    for (const side of [-1, 1]) {
      for (let i = 0; i < (low ? 4 : 7); i++) {
        for (let j = 0; j < (low ? 1 : 1 + (i % 3)); j++) {
          matrix.makeRotationY(i * 1.7 + j);
          matrix.setPosition(
            side * (0.83 + i * 0.212),
            1.875 + j * 0.084,
            -1.62 + Math.sin(i) * 0.045,
          );
          mesh.setMatrixAt(count++, matrix);
        }
      }
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [low]);
  return (
    <>
      <TeaMesh name="room" />
      {!low && <TeaMesh name="extras" />}
      <instancedMesh ref={cups} args={[mug.geometry, mug.material, 26]} />
    </>
  );
}

export default function DrinkBar({
  low,
  drink,
  guest,
  mood,
  color,
  levels,
  marks,
  pouring,
  ice,
  topping,
  mixed,
  tools,
  glass,
  onFailed,
}: DrinkBarProps) {
  const cup = (
    <Glass
      color={color}
      levels={levels}
      marks={marks}
      pouring={pouring}
      ice={ice}
      topping={topping}
      mixed={mixed}
    />
  );
  const spread = useSpread();
  const [next, setNext] = useState<string>();
  useEffect(() => setNext(GUESTS[(guest + 1) % GUESTS.length]), [guest]);
  // Tải sẵn khách kế tiếp để lúc đổi khách không bị trống quầy.
  if (next) useGLTF.preload(npcModelPath(next));
  return (
    <WorkStage view={VIEW} background="#e9c98f" onFailed={onFailed}>
      <Stall low={low} />
      <TeaMesh name="contact" />
      <Menu title={drink ?? "Trà đá"} />
      <TeaMesh name={drink ? "barGear" : "teaTray"} />
      {!low && <TeaMesh name="sideShade" />}
      <Customer
        key={`guest-${guest}`}
        code={GUESTS[guest % GUESTS.length]!}
        position={[0, 0.12, -0.75]}
        mood={mood}
      />
      {glass ? (
        <Prop
          position={[0, COUNTER_Y + 0.035, 0.3]}
          labelAt={[0, 0.06, 0.2]}
          label={glass.label}
          hotkey="7"
          tone="go"
          onPress={glass.onPress}
        >
          {cup}
        </Prop>
      ) : (
        <group position={[0, COUNTER_Y + 0.035, 0.3]}>{cup}</group>
      )}
      {tools.map(({ kind, ...tool }, i) => (
        // Ấm và bình sữa đứng yên: chúng nghiêng rót đúng tầm với của ly.
        <Prop
          key={kind}
          position={
            kind === "base" || kind === "milk"
              ? SPOT[kind]
              : [SPOT[kind][0] * spread, SPOT[kind][1], SPOT[kind][2]]
          }
          labelAt={
            kind === "base" || kind === "milk"
              ? [0, 0.043, 0.112]
              : [0, -0.03, 0.13]
          }
          hotkey={String(i + 1)}
          {...tool}
        >
          {kind === "base" || kind === "milk" ? (
            <Pitcher kind={kind} pouring={pouring === kind} />
          ) : (
            <TeaMesh name={kind} />
          )}
          {kind !== "base" && kind !== "milk" && <TeaMesh name="jarShadow" />}
          {kind === "ice" && (
            <group position-y={0.151}>
              <TeaMesh name="bucketIce" />
            </group>
          )}
        </Prop>
      ))}
    </WorkStage>
  );
}
