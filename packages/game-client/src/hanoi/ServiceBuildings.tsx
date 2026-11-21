// Công trình dịch vụ ngoài phố dựng bằng img2threejs (.img2threejs/<tên>), đặt theo SERVICE_BUILDINGS của game-config.
// Mỗi công trình gộp 1 lưới tô màu đỉnh; lá cây thay bằng thẻ lá atlas như các cây cảnh khác.
import { memo, useMemo } from "react";
import * as THREE from "three/webgpu";
import { HANOI_SURFACE, SERVICE_BUILDINGS, serviceBuildingFrame } from "@avoria/game-config";
import { buildI2tGeometry, partMatrix, type I2tPart } from "./i2t-parts";
import { createFoliageMaterial, foliageBuilder } from "./nha-ong";
import { THU_Y_PARTS } from "./thu-y.generated";

const PARTS: Partial<Record<string, readonly I2tPart[]>> = { thu_y: THU_Y_PARTS };
const solidMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });

/** Thẻ lá mọc từ miệng chậu (khối "pot") nếu công trình có chậu cây. */
function potFoliage(parts: readonly I2tPart[]) {
  const m = partMatrix(parts, "pot");
  if (!m) return null;
  const F = foliageBuilder(71);
  const root = new THREE.Vector3().setFromMatrixPosition(m).add(new THREE.Vector3(0, 0.22, 0));
  const crown = root.clone().add(new THREE.Vector3(0, 0.45, 0));
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + F.rnd() * 0.4;
    F.card(root, new THREE.Vector3(Math.sin(a), 0.6 + F.rnd() * 0.9, Math.cos(a)), 0.45 + F.rnd() * 0.25, 0.26, i % 4 === 0 ? 1 : 0, 0.35, crown);
  }
  return F.geometry();
}

export const ServiceBuildings = memo(function ServiceBuildings() {
  const items = useMemo(
    () =>
      SERVICE_BUILDINGS.flatMap((b) => {
        const parts = PARTS[b.code];
        if (!parts) return [];
        const f = serviceBuildingFrame(b);
        return [{ code: b.code, pos: [f.front.x, HANOI_SURFACE.sidewalk, f.front.y] as const, yaw: f.yaw, solid: buildI2tGeometry(parts, /^(leaf|flower|frond)_/), foliage: potFoliage(parts) }];
      }),
    [],
  );
  return (
    <>
      {items.map((it) => (
        <group key={it.code} position={it.pos as unknown as [number, number, number]} rotation-y={it.yaw}>
          <mesh geometry={it.solid} material={solidMat} castShadow receiveShadow />
          {it.foliage && <mesh geometry={it.foliage} material={createFoliageMaterial()} castShadow />}
        </group>
      ))}
    </>
  );
});
