// Túi rác / điểm giao báo của ca làm thêm đang làm (web đẩy vào từ job:state), vẽ ngay trên mặt phố.
import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { useFrame } from "@react-three/fiber";
import { Matrix4, type Group, type InstancedMesh, type MeshBasicMaterial } from "three";
import { citySurfaceHeight } from "./city-surface";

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

// túi rác đen buộc miệng; điểm giao báo là cột sáng nhấp nháy để thấy từ xa
function Bag({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, citySurfaceHeight(x, z), z]}>
      <mesh position={[0, 0.22, 0]} castShadow>
        <sphereGeometry args={[0.26, 10, 8]} />
        <meshStandardMaterial color="#1d1f22" roughness={0.45} />
      </mesh>
      <mesh position={[0, 0.5, 0]}>
        <coneGeometry args={[0.09, 0.16, 6]} />
        <meshStandardMaterial color="#1d1f22" roughness={0.45} />
      </mesh>
    </group>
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
      {remaining.map((p) => <Bag key={`${p.x}:${p.y}`} x={p.x} z={p.y} />)}
      {remaining.length > 0 && <BagLights points={remaining} />}
    </>
  );
}
