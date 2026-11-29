// Cắt 1 geometry gộp toàn bản đồ thành ô vuông `cell` m để GPU tự bỏ ô ngoài khung nhìn,
// ẩn ô chi tiết ở xa (maxDistance) và chỉ đổ bóng các ô gần camera (shadowDistance).
import { useDispose } from "../hooks/use-dispose";
import { useMemo, useRef, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";

export const CHUNK = {
  cell: 80,
  // chi tiết mặt tiền/kính/biển: quá tầm này đã chìm trong sương (fog far 380 m) nên ẩn hẳn
  detailDistance: 200,
  alleyDetailDistance: 120,
  streetDetailDistance: 95,
  // bóng đổ đắt nhất: chỉ ô trong tầm này mới vẽ vào shadow map
  shadowDistance: 120,
  // kiểm tra lại mỗi 0,4 giây, không cần mỗi frame
  checkEvery: 0.4,
} as const;

interface Chunk {
  geometry: THREE.BufferGeometry;
  cx: number;
  cz: number;
}

export function splitByCell(source: THREE.BufferGeometry, cell: number = CHUNK.cell): Chunk[] {
  const g = source.index ? source.toNonIndexed() : source;
  const pos = g.getAttribute("position");
  const names = Object.keys(g.attributes);
  const buckets = new Map<string, number[]>();
  for (let t = 0; t < pos.count; t += 3) {
    const cx = (pos.getX(t) + pos.getX(t + 1) + pos.getX(t + 2)) / 3;
    const cz = (pos.getZ(t) + pos.getZ(t + 1) + pos.getZ(t + 2)) / 3;
    const key = `${Math.floor(cx / cell)}:${Math.floor(cz / cell)}`;
    (buckets.get(key) ?? buckets.set(key, []).get(key)!).push(t);
  }
  const out: Chunk[] = [];
  for (const [key, tris] of buckets) {
    const [ix, iz] = key.split(":").map(Number) as [number, number];
    const geo = new THREE.BufferGeometry();
    for (const name of names) {
      const src = g.getAttribute(name) as THREE.BufferAttribute;
      const size = src.itemSize;
      const arr = new (src.array.constructor as Float32ArrayConstructor)(tris.length * 3 * size);
      let o = 0;
      for (const t of tris)
        for (let v = 0; v < 3; v++)
          for (let c = 0; c < size; c++) arr[o++] = src.array[(t + v) * size + c]!;
      geo.setAttribute(name, new THREE.BufferAttribute(arr, size, src.normalized));
    }
    geo.computeBoundingSphere();
    out.push({ geometry: geo, cx: (ix + 0.5) * cell, cz: (iz + 0.5) * cell });
  }
  if (g !== source) g.dispose();
  return out;
}

export function ChunkedMesh({
  name,
  geometry,
  children,
  material,
  castShadow = false,
  receiveShadow = false,
  maxDistance,
  cell = CHUNK.cell,
}: {
  name?: string;
  geometry: THREE.BufferGeometry | null | undefined;
  /** vật liệu (JSX) dùng chung cho mọi ô */
  children?: ReactNode;
  /** vật liệu dùng chung một bản (thay cho children) */
  material?: THREE.Material;
  castShadow?: boolean;
  receiveShadow?: boolean;
  /** bỏ trống = luôn hiện (vẫn được cắt theo khung nhìn) */
  maxDistance?: number;
  cell?: number;
}) {
  const chunks = useMemo(() => (geometry ? splitByCell(geometry, cell) : []), [geometry, cell]);
  useDispose(chunks, (cs) => cs.forEach((c) => c.geometry.dispose()));
  const group = useRef<THREE.Group>(null);
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const since = useRef<number>(CHUNK.checkEvery);
  const origin = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }, dt) => {
    if ((since.current += dt) < CHUNK.checkEvery || !group.current) return;
    since.current = 0;
    group.current.worldToLocal(camera.getWorldPosition(origin));
    const { x, z } = origin;
    chunks.forEach((c, i) => {
      const m = refs.current[i];
      if (!m) return;
      // khoảng cách tới mép ô (không phải tâm) để ô vừa chạm tầm đã hiện
      const d = Math.hypot(Math.max(0, Math.abs(c.cx - x) - cell / 2), Math.max(0, Math.abs(c.cz - z) - cell / 2));
      m.visible = maxDistance === undefined || d < maxDistance;
      m.castShadow = castShadow && d < CHUNK.shadowDistance;
    });
  });
  return (
    <group ref={group} name={name} userData={name ? { hanoiLayer: name } : undefined}>
      {chunks.map((c, i) => (
        <mesh
          key={i}
          matrixAutoUpdate={false}
          ref={(m) => {
            refs.current[i] = m;
          }}
          geometry={c.geometry}
          material={material}
          castShadow={castShadow}
          receiveShadow={receiveShadow}
        >
          {children}
        </mesh>
      ))}
    </group>
  );
}
