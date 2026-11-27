// Dựng hình học gộp từ bảng khối xuất bởi img2threejs (export_parts.py): mỗi khối là hình đơn vị + ma trận thế giới + màu.
// Gộp thành 1 lưới tô màu theo đỉnh để vẽ chung vật liệu với đồ vật ngoài phố (1 lệnh vẽ thay vì ~90 lưới riêng).
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export type I2tPart = {
  readonly id: string;
  readonly kind: string;
  readonly m: readonly number[];
  readonly c: string;
  readonly r0?: number;
  readonly r1?: number;
  readonly h?: number;
};

// Hình đơn vị đúng quy ước bộ sinh img2threejs (hộp 1 m, cầu r=0,5, trụ r=0,5 h=1); độ mịn mức "standard" cho game
function unitGeometry(p: I2tPart, overview: boolean) {
  switch (p.kind) {
    case "box":
      return new THREE.BoxGeometry(1, 1, 1);
    case "sphere":
      return new THREE.SphereGeometry(0.5, overview ? 6 : 16, overview ? 5 : 10);
    case "cylinder":
      return p.h !== undefined
        ? new THREE.CylinderGeometry(p.r0 ?? 0.5, p.r1 ?? 0.5, p.h, overview ? 6 : 12)
        : new THREE.CylinderGeometry(0.5, 0.5, 1, overview ? 6 : 12);
    case "torus":
      // bộ sinh: vòng bán kính 0,45, ống 0,08 khi không khai torusTubeRatio
      return new THREE.TorusGeometry(0.45, 0.08, overview ? 4 : 6, overview ? 8 : 16);
    default:
      throw new Error(`i2t-parts: chưa hỗ trợ khối ${p.kind} (${p.id})`);
  }
}

/** Gộp các khối (bỏ qua id khớp `skip`) thành 1 hình học có thuộc tính color. */
export function buildI2tGeometry(parts: readonly I2tPart[], skip?: RegExp, overview = false) {
  const out: THREE.BufferGeometry[] = [];
  const m = new THREE.Matrix4();
  const color = new THREE.Color();
  const size = new THREE.Vector3();
  for (const p of parts) {
    if (skip?.test(p.id)) continue;
    m.fromArray(p.m);
    if (overview) {
      const { x, y, z } = size.setFromMatrixScale(m);
      if (Math.max(x * y, y * z, z * x) < 0.25) continue;
    }
    const unit = unitGeometry(p, overview);
    const g = unit.toNonIndexed();
    unit.dispose();
    g.applyMatrix4(m);
    color.set(p.c);
    const n = g.getAttribute("position").count;
    const cols = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) color.toArray(cols, i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    g.deleteAttribute("uv");
    out.push(g);
  }
  const merged = mergeGeometries(out);
  out.forEach((g) => g.dispose());
  return merged;
}

/** Vị trí (ma trận) của 1 khối theo id, để đặt thêm thẻ lá/đồ phụ đúng chỗ. */
export const partMatrix = (parts: readonly I2tPart[], id: string) => {
  const p = parts.find((x) => x.id === id);
  return p ? new THREE.Matrix4().fromArray(p.m as number[]) : null;
};
