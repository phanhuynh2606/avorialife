// Tiệm Gội Đầu tầng trệt (dựng qua img2threejs từ docs/references/landmark-houses/05-tiem-goi-dau-sheet.webp).
// Khối lấy từ bảng xuất của spec; lá cây/dương xỉ thay bằng thẻ lá atlas cho cùng kiểu cây cảnh ngoài phố.
import * as THREE from "three/webgpu";
import { foliageBuilder } from "./nha-ong";
import { buildI2tGeometry, partMatrix } from "./i2t-parts";
import { SALON_KIOSK_PARTS } from "./salon-kiosk.generated";

let cache: { solid: THREE.BufferGeometry; foliage: THREE.BufferGeometry } | null = null;

/** Hình học kiosk (gốc giữa chân mặt tiền, +Z ra phố) + thẻ lá; dựng 1 lần rồi dùng chung. */
export function buildSalonKiosk() {
  if (cache) return cache;
  const solid = buildI2tGeometry(SALON_KIOSK_PARTS, /^(leaf|frond)_/);
  const F = foliageBuilder(57);
  const at = (id: string) => new THREE.Vector3().setFromMatrixPosition(partMatrix(SALON_KIOSK_PARTS, id)!);
  // cây lá to ngoài bậc: lá vươn lên rồi xoè (miệng chậu = tâm chậu + nửa chiều cao 0,38 m)
  const pot = at("pot").add(new THREE.Vector3(0, 0.19, 0));
  const crown = pot.clone().add(new THREE.Vector3(0, 0.45, 0));
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + F.rnd() * 0.4;
    F.card(pot, new THREE.Vector3(Math.sin(a), 0.6 + F.rnd() * 0.9, Math.cos(a)), 0.5 + F.rnd() * 0.25, 0.28, 0, 0.35, crown);
  }
  // dương xỉ treo: lá rủ xuống quanh miệng giỏ
  const fern = at("fern_pot").add(new THREE.Vector3(0, 0.08, 0));
  for (let i = 0; i < 12; i++) F.frond(fern, (i / 12) * Math.PI * 2, 1.3 + (i % 3) * 0.3, 0.55);
  cache = { solid, foliage: F.geometry() };
  return cache;
}
