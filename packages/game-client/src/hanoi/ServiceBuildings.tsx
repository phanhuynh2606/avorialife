// Công trình dịch vụ ngoài phố dựng bằng img2threejs (.img2threejs/<tên>), đặt theo SERVICE_BUILDINGS của game-config.
// Mỗi công trình gộp 1 lưới tô màu đỉnh; lá cây thay bằng thẻ lá atlas như các cây cảnh khác.
import { useDispose } from "../hooks/use-dispose";
import { memo, useMemo } from "react";
import * as THREE from "three/webgpu";
import { HANOI_SURFACE, SERVICE_BUILDINGS, serviceBuildingFrame } from "@avoria/game-config";
import { buildI2tGeometry, partMatrix, type I2tPart } from "./i2t-parts";
import { createFoliageMaterial, foliageBuilder } from "./nha-ong";
import { THU_Y_PARTS } from "./thu-y.generated";
import { TIEM_XE_DAP_PARTS } from "./tiem-xe-dap.generated";
import { KHU_TRO_CHOI_PARTS } from "./khu-tro-choi.generated";
import { KHU_CAU_CA_PARTS } from "./khu-cau-ca.generated";
import { BEN_TAU_PARTS } from "./ben-tau.generated";
import { SHOWROOM_OTO_PARTS } from "./showroom-oto.generated";

const PARTS: Partial<Record<string, readonly I2tPart[]>> = {
  thu_y: THU_Y_PARTS,
  tiem_xe_dap: TIEM_XE_DAP_PARTS,
  khu_tro_choi: KHU_TRO_CHOI_PARTS,
  khu_cau_ca: KHU_CAU_CA_PARTS,
  ben_tau: BEN_TAU_PARTS,
  showroom_oto: SHOWROOM_OTO_PARTS,
};
// lá/hoa thành thẻ lá; đĩa nước + lá súng chỉ dùng cho ảnh kiểm (trong game đứng trên hồ thật)
// tấm kính mặt tiền showroom ("glass") bỏ đi: lưới gộp không trong suốt, giữ khung nhôm để nhìn thấy xe bên trong
const SKIP = /^(leaf|flower|frond|water|lily)|^glass$/;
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
  const items = useMemo(
    () =>
      SERVICE_BUILDINGS.flatMap((b) => {
        const parts = PARTS[b.code];
        if (!parts) return [];
        const f = serviceBuildingFrame(b);
        return [{ code: b.code, pos: [f.front.x, HANOI_SURFACE[b.base], f.front.y] as const, yaw: f.yaw, solid: buildI2tGeometry(parts, SKIP), foliage: foliage(parts) }];
      }),
    [],
  );
  // createFoliageMaterial có bộ đệm theo URL: gọi trong component (module-level chạy cả lúc SSR/test, không có document)
  const foliageMat = useMemo(() => createFoliageMaterial(), []);
  // vật liệu dùng chung (solidMat, lá) để dispose={null}: R3F không huỷ khi về vườn rồi ra phố lại; hình tự huỷ ở đây
  useDispose(items, (its) => its.forEach((it) => { it.solid.dispose(); it.foliage?.dispose(); }));
  return (
    <>
      {items.map((it) => (
        <group key={it.code} position={it.pos as unknown as [number, number, number]} rotation-y={it.yaw}>
          <mesh geometry={it.solid} material={solidMat} dispose={null} castShadow receiveShadow />
          {it.foliage && <mesh geometry={it.foliage} material={foliageMat} dispose={null} castShadow />}
        </group>
      ))}
    </>
  );
});
