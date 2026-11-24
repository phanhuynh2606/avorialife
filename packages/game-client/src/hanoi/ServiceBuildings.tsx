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
import { VehicleMesh } from "../vehicles";

// Phóng mẫu theo [rộng, cao, sâu]; khớp w/d của SERVICE_BUILDINGS (va chạm)
const SCALE: Partial<Record<string, readonly [number, number, number]>> = { showroom_oto: [3.2, 1.5, 1.5] };

// Hạ mẫu cho mặt sân lát (đỉnh "slab" cao 0,2 m mẫu) ngang vỉa hè: người đi lên sân không lún nửa thân
const SINK: Partial<Record<string, number>> = { showroom_oto: 0.2 };

// Xe mẫu thật sau mặt kính showroom (thay 2 xe hộp của mẫu img2threejs): [mã, x, z, góc] theo toạ độ mẫu chưa phóng
const SHOWROOM_CARS = [
  ["muscle", -3.7, -2.6, 0.6],
  ["sport", -1.85, -2.4, 0.4],
  ["coupe", 0, -2.2, 0],
  ["suv", 1.85, -2.4, -0.4],
  ["jeep", 3.7, -2.6, -0.6],
] as const;

/** Biển LED mặt tiền showroom: nền đen, chữ vàng phát sáng + dải đèn viền, sáng cả ban đêm. */
function makeShowroomSign() {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#111318";
  g.fillRect(0, 0, 1024, 128);
  g.strokeStyle = "#ffcf5a";
  g.lineWidth = 6;
  g.strokeRect(6, 6, 1012, 116);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.shadowColor = "#ffb52e";
  g.shadowBlur = 18;
  g.fillStyle = "#ffe08a";
  g.font = "900 68px 'Be Vietnam Pro', sans-serif";
  g.fillText("SHOWROOM Ô TÔ ANH KHOA", 512, 68);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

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
const SKIP = /^(leaf|flower|frond|water|lily)|^glass$|^car_\d|^sign/;
// showroom ở góc phố: bỏ tường hông đặc (thay vách kính vẽ riêng) để phố bên cũng thấy xe trong sảnh
const SKIP_SHOWROOM = /^(leaf|flower|frond|water|lily)|^glass$|^car_\d|^sign|^wall_side|^side_win|^ac_side|^downpipe/;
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
        const scale = SCALE[b.code] ?? ([1, 1, 1] as const);
        return [{ code: b.code, scale, pos: [f.front.x, HANOI_SURFACE[b.base] - (SINK[b.code] ?? 0) * scale[1], f.front.y] as const, yaw: f.yaw, solid: buildI2tGeometry(parts, b.code === "showroom_oto" ? SKIP_SHOWROOM : SKIP), foliage: foliage(parts) }];
      }),
    [],
  );
  // createFoliageMaterial có bộ đệm theo URL: gọi trong component (module-level chạy cả lúc SSR/test, không có document)
  const foliageMat = useMemo(() => createFoliageMaterial(), []);
  const signTex = useMemo(makeShowroomSign, []);
  useDispose(signTex, (t) => t.dispose());
  // vật liệu dùng chung (solidMat, lá) để dispose={null}: R3F không huỷ khi về vườn rồi ra phố lại; hình tự huỷ ở đây
  useDispose(items, (its) => its.forEach((it) => { it.solid.dispose(); it.foliage?.dispose(); }));
  return (
    <>
      {items.map((it) => (
        <group key={it.code} position={it.pos as unknown as [number, number, number]} rotation-y={it.yaw}>
          <group scale={it.scale as unknown as [number, number, number]}>
            <mesh geometry={it.solid} material={solidMat} dispose={null} castShadow receiveShadow />
            {it.foliage && <mesh geometry={it.foliage} material={foliageMat} dispose={null} castShadow />}
          </group>
          {it.code === "showroom_oto" && (
            <>
              {SHOWROOM_CARS.map(([car, x, z, yaw]) => (
                // sàn mẫu cao 0,45 m
                <group key={car} position={[x * it.scale[0], 0.45 * it.scale[1], z * it.scale[2]]} rotation-y={yaw}>
                  <VehicleMesh kind={car} />
                </group>
              ))}
              {/* biển LED trên mái hiên (chỗ hộp biển cũ cao 4,62 m) */}
              <mesh position={[0, 4.62 * it.scale[1], 0.3 * it.scale[2]]}>
                <planeGeometry args={[9.6 * it.scale[0] * 0.75, 1.3]} />
                <meshBasicMaterial map={signTex} toneMapped={false} />
              </mesh>
              {/* đèn trong sảnh hắt ra kính cho nổi bật giữa phố */}
              {[-0.6, 0, 0.6].map((u) => (
                <pointLight key={u} position={[u * 5 * it.scale[0], 4.2, -3]} intensity={30} distance={14} color="#fff2d8" />
              ))}
              {/* vách kính hai hông (mẫu: x ±5,25, sâu 0…-8, kính từ gờ 1,8 m lên 5,15 m) + khung nhôm đứng mỗi ~2 m */}
              {[-1, 1].map((sgn) => {
                const x = sgn * 5.25 * it.scale[0], y0 = 1.8 * it.scale[1], y1 = 5.15 * it.scale[1], d = 8 * it.scale[2];
                return (
                  <group key={sgn} position={[x, (y0 + y1) / 2, -d / 2]}>
                    <mesh rotation-y={Math.PI / 2}>
                      <planeGeometry args={[d, y1 - y0]} />
                      <meshStandardMaterial color="#a9cde0" transparent opacity={0.25} roughness={0.05} side={THREE.DoubleSide} depthWrite={false} />
                    </mesh>
                    {Array.from({ length: 7 }, (_, i) => (
                      <mesh key={i} position={[0, 0, -d / 2 + (i * d) / 6]}>
                        <boxGeometry args={[0.12, y1 - y0, 0.1]} />
                        <meshStandardMaterial color="#2b2e33" />
                      </mesh>
                    ))}
                  </group>
                );
              })}
              {/* hai cột cờ quảng cáo hai bên sân */}
              {[-1, 1].map((sgn) => (
                <group key={sgn} position={[sgn * (5.4 * it.scale[0] + 0.6), 0, 1.2]}>
                  <mesh position-y={3}>
                    <cylinderGeometry args={[0.06, 0.08, 6, 8]} />
                    <meshStandardMaterial color="#cfcfcf" metalness={0.8} roughness={0.3} />
                  </mesh>
                  <mesh position={[sgn * -0.45, 4.3, 0]}>
                    <planeGeometry args={[0.8, 2.6]} />
                    <meshStandardMaterial color={sgn < 0 ? "#c8342b" : "#d99a1c"} side={THREE.DoubleSide} emissive={sgn < 0 ? "#5a120e" : "#5a3a08"} />
                  </mesh>
                </group>
              ))}
            </>
          )}
        </group>
      ))}
    </>
  );
});
