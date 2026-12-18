// Cắt 1 geometry gộp toàn bản đồ thành ô vuông `cell` m để GPU tự bỏ ô ngoài khung nhìn,
// ẩn ô chi tiết ở xa (maxDistance) và chỉ đổ bóng các ô gần camera (shadowDistance).
import { setCellVisible } from "../hooks/use-precompiled";
import { useDispose } from "../hooks/use-dispose";
import { useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three/webgpu";

import { CHUNK, chunkCheckCycle, chunkCheckPhase, splitByCell, type Chunk } from "./geometry-cells";

export { CHUNK, splitByCell } from "./geometry-cells";

export function ChunkedMesh({
  name,
  geometry,
  chunks: readyChunks,
  children,
  material,
  castShadow = false,
  receiveShadow = false,
  maxDistance,
  cell = CHUNK.cell,
}: {
  name?: string;
  geometry?: THREE.BufferGeometry | null;
  chunks?: readonly Chunk[];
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
  const localChunks = useMemo(() => (geometry ? splitByCell(geometry, cell) : []), [geometry, cell]);
  const chunks = readyChunks ?? localChunks;
  useDispose(localChunks, (cs) => cs.forEach((c) => c.geometry.dispose()));
  const group = useRef<THREE.Group>(null);
  const webGPU = useThree(({ gl }) =>
    "backend" in gl && (gl.backend as { isWebGPUBackend?: boolean })?.isWebGPUBackend === true,
  );
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const phase = chunkCheckPhase(name);
  const lastCheck = useRef(-1);
  const origin = useMemo(() => new THREE.Vector3(), []);
  useLayoutEffect(() => {
    lastCheck.current = -1;
    // Các ô đã chứa tọa độ phố và cùng gốc cố định, chỉ cần tính ma trận thế giới lúc gắn.
    const layer = group.current;
    if (!webGPU || !layer) return;
    layer.updateWorldMatrix(true, false);
    for (const mesh of layer.children) mesh.matrixWorld.copy(layer.matrixWorld);
  }, [chunks, webGPU, maxDistance, castShadow, cell, phase]);
  useFrame(({ camera, clock }) => {
    if (!group.current) return;
    if (maxDistance === undefined && !castShadow && lastCheck.current >= 0) return;
    const check = chunkCheckCycle(clock.elapsedTime, phase);
    if (lastCheck.current === check) return;
    lastCheck.current = check;
    group.current.worldToLocal(camera.getWorldPosition(origin));
    const { x, z } = origin;
    chunks.forEach((c, i) => {
      const m = refs.current[i];
      if (!m) return;
      // khoảng cách tới mép ô (không phải tâm) để ô vừa chạm tầm đã hiện
      const d = Math.hypot(Math.max(0, Math.abs(c.cx - x) - cell / 2), Math.max(0, Math.abs(c.cz - z) - cell / 2));
      setCellVisible(m, maxDistance === undefined || d < maxDistance);
      m.castShadow = castShadow && d < CHUNK.shadowDistance;
    });
  });
  return (
    <group ref={group} name={name} userData={name ? { hanoiLayer: name, hanoiShadowCaster: castShadow } : { hanoiShadowCaster: castShadow }}>
      {chunks.map((c, i) => (
        <mesh
          key={i}
          matrixAutoUpdate={false}
          matrixWorldAutoUpdate={!webGPU}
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
