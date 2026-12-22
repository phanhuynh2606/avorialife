// Túi rác / điểm giao báo của ca làm thêm đang làm (web đẩy vào từ job:state), vẽ ngay trên mặt phố.
import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { useFrame } from "@react-three/fiber";
import { Color, Matrix4, type Group, type InstancedMesh, type MeshBasicMaterial } from "three";
import { citySurfaceHeight } from "./city-surface";
import { usePlayerPos } from "./hooks/use-player-pos";

export interface JobMarkerState {
  job: "cleanup" | "paper";
  points: { x: number; y: number }[];
  done: boolean[];
}

let signs: readonly string[] = [];
export function setShopSigns(next: readonly string[]) {
  signs = next;
  subs.forEach(f => f());
}
export function useShopSigns() {
  return useSyncExternalStore(f => {subs.add(f);return ()=>void subs.delete(f)},()=>signs,()=>signs);
}

let state: JobMarkerState | null = null;
const subs = new Set<() => void>();

export function setJobMarkers(next: JobMarkerState | null) {
  state = next;
  subs.forEach((f) => f());
}

const useJobMarkers = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    () => state,
    () => null,
  );

// Mỗi vật có ba phần, dùng chung một lượt vẽ. Giữ loại theo vị trí gốc trong ca.
function Litter({ session }: { session: JobMarkerState }) {
  const batch = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = batch.current;
    if (!mesh) return;
    const matrix = new Matrix4();
    const color = new Color();
    let count = 0;
    session.points.forEach(({ x, y }, i) => {
      if (session.done[i]) return;
      const ground = citySurfaceHeight(x, y);
      const part = (height: number, width: number, h: number, depth: number, tint: string) => {
        matrix.makeScale(width, h, depth).setPosition(x, ground + height, y);
        mesh.setMatrixAt(count, matrix);
        mesh.setColorAt(count++, color.set(tint));
      };
      if (i % 2) {
        part(0.19, 0.58, 0.38, 0.46, "#bb6939");
        part(0.39, 0.6, 0.06, 0.48, "#edaa65");
        part(0.34, 0.12, 0.17, 0.49, "#ffe1a5");
      } else {
        part(0.26, 0.28, 0.52, 0.28, "#278995");
        part(0.25, 0.29, 0.19, 0.29, "#a6eddf");
        part(0.58, 0.15, 0.12, 0.15, "#ff684c");
      }
    });
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [session]);
  return (
    <instancedMesh ref={batch} args={[undefined, undefined, session.points.length * 3]}>
      <boxGeometry />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
}

function Beacon({ x, z }: { x: number; z: number }) {
  const ref = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (ref.current) ref.current.position.y = 0.3 * Math.sin(clock.elapsedTime * 3);
  });
  return (
    <group position={[x, citySurfaceHeight(x, z), z]}>
      {/* depthTest tắt để cột cao 5 m không bị nhà 10–20 m che mất; kích thước giữ nguyên */}
      <mesh position={[0, 2.5, 0]} renderOrder={2}>
        <cylinderGeometry args={[0.9, 0.9, 5, 20, 1, true]} />
        <meshBasicMaterial color="#ffd34d" transparent opacity={0.28} depthWrite={false} depthTest={false} />
      </mesh>
      <group ref={ref}>
        <mesh position={[0, 5.6, 0]}>
          <boxGeometry args={[0.7, 0.5, 0.08]} />
          <meshStandardMaterial color="#f4ecd8" emissive="#ffd34d" emissiveIntensity={0.4} />
        </mesh>
      </group>
    </group>
  );
}

interface BagLightsProps {
  points: JobMarkerState["points"];
}

function BagLights({ points }: BagLightsProps) {
  const batch = useRef<InstancedMesh>(null);
  const material = useRef<MeshBasicMaterial>(null);
  useLayoutEffect(() => {
    const mesh = batch.current;
    if (!mesh) return;
    const matrix = new Matrix4();
    points.forEach(({ x, y }, i) => {
      mesh.setMatrixAt(i, matrix.makeTranslation(x, citySurfaceHeight(x, y) + 1.5, y));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [points]);
  useFrame(({ clock }) => {
    if (material.current) material.current.opacity = 0.78 + 0.22 * Math.sin(clock.elapsedTime * 3);
  });
  return (
    <instancedMesh ref={batch} args={[undefined, undefined, points.length]} renderOrder={2}>
      <octahedronGeometry args={[0.32]} />
      <meshBasicMaterial ref={material} color="#ffdc68" transparent depthTest={false} depthWrite={false} toneMapped={false} />
    </instancedMesh>
  );
}

// Rác hay nằm sau lưng lúc nhận ca: mũi tên quanh chân người chơi chỉ món gần nhất.
function NearestPointer({ points }: BagLightsProps) {
  const ref = useRef<Group>(null);
  const player = usePlayerPos();
  useFrame(() => {
    const group = ref.current;
    if (!group) return;
    const away = (p: { x: number; y: number }) => Math.hypot(p.x - player.x, p.y - player.z);
    const near = points.reduce((a, b) => (away(b) < away(a) ? b : a));
    group.visible = away(near) > 3;
    group.position.set(player.x, citySurfaceHeight(player.x, player.z) + 0.12, player.z);
    group.rotation.y = Math.atan2(near.x - player.x, near.y - player.z);
  });
  return (
    <group ref={ref}>
      <mesh position={[0, 0, 1.9]} rotation-x={Math.PI / 2} scale={[1, 1, 0.12]} renderOrder={2}>
        <coneGeometry args={[0.42, 0.95, 3]} />
        <meshBasicMaterial color="#ffdc68" transparent opacity={0.92} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}

/** Mount trong cảnh phố: Dọn rác hiện các túi chưa nhặt, Phát báo chỉ hiện điểm cần giao kế tiếp. */
export function JobMarkers() {
  const s = useJobMarkers();
  if (!s) return null;
  if (s.job === "paper") {
    const i = s.done.indexOf(false);
    const p = s.points[i];
    return p ? <Beacon x={p.x} z={p.y} /> : null;
  }
  const remaining = s.points.filter((_, i) => !s.done[i]);
  return (
    <>
      <Litter session={s} />
      {remaining.length > 0 && (
        <>
          <BagLights points={remaining} />
          <NearestPointer points={remaining} />
        </>
      )}
    </>
  );
}
