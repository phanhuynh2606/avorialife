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

// Hai lớp cửa sổ dùng cùng tên để kính sáng và tối đổi tầm nhìn cùng lúc.
const CHECK_ORDER = ["buildings", "windows", "flags", "contact", "frontages", "signs"];

export function chunkCheckPhase(name = "") {
  return Math.max(0, CHECK_ORDER.indexOf(name)) / CHECK_ORDER.length;
}

// Dùng đồng hồ chung để các lớp không dồn lịch sau một khung chậm.
export function chunkCheckCycle(elapsed: number, phase: number) {
  return Math.floor(elapsed / CHUNK.checkEvery + phase);
}

export interface Chunk {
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

