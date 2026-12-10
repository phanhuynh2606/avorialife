// Công trình dịch vụ ngoài phố dựng bằng img2threejs (.img2threejs/<tên>), đặt theo SERVICE_BUILDINGS của game-config.
// Mỗi công trình gộp 1 lưới tô màu đỉnh; lá cây thay bằng thẻ lá atlas như các cây cảnh khác.
import { useDispose } from "../hooks/use-dispose";
import { useDisposeMeshes } from "../hooks/use-dispose-meshes";
import { memo, useMemo, useRef } from "react";
import * as THREE from "three/webgpu";
import { HANOI_SURFACE, SERVICE_BUILDINGS, serviceBuildingFrame } from "@avoria/game-config";
import { buildI2tGeometry, partMatrix, type I2tPart } from "./i2t-parts";
import { createFoliageMaterial, foliageBuilder } from "./nha-ong";
import { SHOWROOM_OTO_PARTS } from "./showroom-oto.generated";
import { ShowroomFacade } from "./ShowroomFacade";

// Phóng mẫu theo [rộng, cao, sâu]; khớp w/d của SERVICE_BUILDINGS (va chạm)
const SCALE: Partial<Record<string, readonly [number, number, number]>> = { showroom_oto: [2.2, 1.3, 1.3] };

// Hạ mẫu cho mặt sân lát (đỉnh "slab" cao 0,2 m mẫu) ngang vỉa hè: người đi lên sân không lún nửa thân
const SINK: Partial<Record<string, number>> = { showroom_oto: 0.2 };

const PARTS: Partial<Record<string, readonly I2tPart[]>> = {
  showroom_oto: SHOWROOM_OTO_PARTS,
};
// lá/hoa thành thẻ lá; đĩa nước + lá súng chỉ dùng cho ảnh kiểm (trong game đứng trên hồ thật)
// tấm kính mặt tiền showroom ("glass") bỏ đi: lưới gộp không trong suốt, giữ khung nhôm để nhìn thấy xe bên trong
const SKIP = /^(leaf|flower|frond|water|lily)|^glass$|^car_\d|^sign/;
// Giữ sàn, mái và tường sau. Mặt tiền và hai hông do ShowroomFacade dựng.
const SKIP_SHOWROOM = /^(leaf|glass|car_|sign|wall_side|band_side|side_win|ac_side|downpipe|pier|fascia|stripe|mullion|rail|handle|step|downlight|bollard)/;
const solidMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });

/** Thẻ lá: mọc từ miệng chậu ("pot") và phủ quanh các khối tán cây ("leaf_crown*", "leaf_bush"). */
function foliage(parts: readonly I2tPart[]) {
  const F = foliageBuilder(71);
  let any = false;
  const pot = partMatrix(parts, "pot");
  if (pot) {
    any = true;
    const root = new THREE.Vector3().setFromMatrixPosition(pot).add(new THREE.Vector3(0, 0.22, 0));
    const crown = root.clone().add(new THREE.Vector3(0, 0.45, 0));
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + F.rnd() * 0.4;
      F.card(root, new THREE.Vector3(Math.sin(a), 0.6 + F.rnd() * 0.9, Math.cos(a)), 0.45 + F.rnd() * 0.25, 0.26, i % 4 === 0 ? 1 : 0, 0.35, crown);
    }
  }
  const pos = new THREE.Vector3(), q = new THREE.Quaternion(), size = new THREE.Vector3();
  for (const p of parts) {
    if (!/^leaf_(crown|bush)/.test(p.id)) continue;
    any = true;
    new THREE.Matrix4().fromArray(p.m as number[]).decompose(pos, q, size);
    // khối tán (cầu đơn vị r=0,5) → rải thẻ từ tâm ra mặt khối, số thẻ theo cỡ tán
    const r = size.x / 2;
    const n = Math.round(10 + r * 26);
    for (let i = 0; i < n; i++) {
      const dir = new THREE.Vector3(F.rnd() - 0.5, (F.rnd() - 0.3) * (size.y / size.x), F.rnd() - 0.5).normalize();
      const from = pos.clone().addScaledVector(dir, r * 0.35);
      F.card(from, dir, r * (0.55 + F.rnd() * 0.3), r * 0.4, i % 5 === 0 ? 1 : 0, 0.3, pos);
    }
  }
  return any ? F.geometry() : null;
}

export const ServiceBuildings = memo(function ServiceBuildings() {
  const meshRefs = useRef<(THREE.Mesh | null)[]>([]);
  useDisposeMeshes(() => meshRefs.current);
  const items = useMemo(
    () =>
      SERVICE_BUILDINGS.flatMap((b) => {
        const parts = PARTS[b.code];
        if (!parts) return [];
        const f = serviceBuildingFrame(b);
        const scale = SCALE[b.code] ?? ([1, 1, 1] as const);
        return [{ code: b.code, scale, pos: [f.front.x, HANOI_SURFACE[b.base] - (SINK[b.code] ?? 0) * scale[1], f.front.y] as const, yaw: f.yaw, solid: buildI2tGeometry(parts, b.code === "showroom_oto" ? SKIP_SHOWROOM : SKIP), foliage: foliage(parts) }];
      }),
    [],
  );
  // createFoliageMaterial có bộ đệm theo URL: gọi trong component (module-level chạy cả lúc SSR/test, không có document)
  const foliageMat = useMemo(() => createFoliageMaterial(), []);
  // vật liệu dùng chung (solidMat, lá) để dispose={null}: R3F không huỷ khi về vườn rồi ra phố lại; hình tự huỷ ở đây
  useDispose(items, (its) => its.forEach((it) => { it.solid.dispose(); it.foliage?.dispose(); }));
  return (
    <>
      {items.map((it, index) => (
        <group key={it.code} position={it.pos as unknown as [number, number, number]} rotation-y={it.yaw}>
          <group scale={it.scale as unknown as [number, number, number]}>
            <mesh ref={(mesh) => { meshRefs.current[index * 2] = mesh; }} geometry={it.solid} material={solidMat} dispose={null} castShadow receiveShadow userData={{ camBlock: true }} />
            {it.foliage && <mesh ref={(mesh) => { meshRefs.current[index * 2 + 1] = mesh; }} geometry={it.foliage} material={foliageMat} dispose={null} castShadow />}
          </group>
          {it.code === "showroom_oto" && <ShowroomFacade />}
        </group>
      ))}
    </>
  );
});
