import { useRef } from "react";
import * as THREE from "three/webgpu";
import { useDispose } from "./hooks/use-dispose";
import { useDisposeMeshes } from "./hooks/use-dispose-meshes";
import { surfaceTexture, type Surface } from "./surface-textures";

/** Vẽ các hình đã gộp của `makeKit`, mỗi vật liệu một mesh; vật liệu có trong `surfaces` được phủ ảnh vân dùng chung. */
export function KitMeshes<P extends string>({ geos, surfaces, material, noShadow }: {
  geos: ReadonlyArray<readonly [P, THREE.BufferGeometry]>;
  surfaces: Partial<Record<P, Surface>>;
  material: (part: P) => THREE.MeshStandardMaterialParameters;
  noShadow?: readonly P[];
}) {
  useDispose(geos, (parts) => parts.forEach(([, geometry]) => geometry.dispose()));
  const meshRefs = useRef<(THREE.Mesh | null)[]>([]);
  useDisposeMeshes(() => meshRefs.current);
  return geos.map(([p, g], index) => {
    const surface = surfaces[p];
    return (
      <mesh key={p} ref={(mesh) => { meshRefs.current[index] = mesh; }} geometry={g} dispose={null} castShadow={!noShadow?.includes(p)} receiveShadow>
        <meshStandardMaterial vertexColors map={surface ? surfaceTexture(surface) : null} {...material(p)} />
      </mesh>
    );
  });
}
