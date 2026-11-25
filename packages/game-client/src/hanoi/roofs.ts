import * as THREE from "three/webgpu";
import type { HanoiPolygon as Polygon } from "@avoria/game-config";
import { frontFrame, houseHash } from "./hanoi-houses";
import { paintGeometry } from "./geo-utils";
export function buildRoof(house: Polygon, height: number, kind: string, roof: string) {
  if (
    (kind !== "stucco" && kind !== "brick" && kind !== "shophouse") ||
    height > 14 ||
    house.minHeight
  )
    return null;
  const ring = house.outline;
  if (ring.length < 4) return null;
  let bestLen = 0;
  let ux = 1;
  let uz = 0;
  let area = 0;
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1]!;
    const b = ring[i]!;
    area += a.x * b.y - b.x * a.y;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len > bestLen) {
      bestLen = len;
      ux = (b.x - a.x) / len;
      uz = (b.y - a.y) / len;
    }
  }
  area = Math.abs(area) / 2;
  if (area < 9) return null;
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (const p of ring) {
    const u = p.x * ux + p.y * uz;
    const v = -p.x * uz + p.y * ux;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  const spanU = maxU - minU;
  const spanV = maxV - minV;
  if (spanU < 2.6 || spanV < 2.6 || area / (spanU * spanV) < 0.72) return null;
  const cx = ((minU + maxU) / 2) * ux - ((minV + maxV) / 2) * uz;
  const cz = ((minU + maxU) / 2) * uz + ((minV + maxV) / 2) * ux;
  const rise = Math.min(2.1, Math.max(0.85, Math.min(spanU, spanV) * 0.28));
  const geom = new THREE.CylinderGeometry(
    0.12,
    1,
    rise,
    4,
    1,
    false,
    Math.PI / 4,
  )
    .toNonIndexed()
    .scale(spanU / Math.SQRT2 + 0.25, 1, spanV / Math.SQRT2 + 0.25)
    .rotateY(-Math.atan2(uz, ux))
    .translate(cx, height + rise / 2 - 0.02, cz);
  return paintGeometry(geom, roof);
}

export function stripQuad(
  target: number[],
  ax: number,
  az: number,
  bx: number,
  bz: number,
  width: number,
  y: number,
) {
  const length = Math.hypot(bx - ax, bz - az);
  if (!length) return;
  const x = ((bz - az) * width) / (2 * length);
  const z = ((ax - bx) * width) / (2 * length);
  target.push(
    ax + x,
    y,
    az + z,
    bx - x,
    y,
    bz - z,
    ax - x,
    y,
    az - z,
    ax + x,
    y,
    az + z,
    bx + x,
    y,
    bz + z,
    bx - x,
    y,
    bz - z,
  );
}


/** Sân thượng mái bằng: lan can bao, + bồn nước inox / mái tôn che sân phơi / giàn hoa giấy (băm theo căn). */
export function rooftop(house: Polygon, height: number, wall: string) {
  const out: THREE.BufferGeometry[] = [];
  const f = frontFrame(house);
  // đỉnh đối diện mặt tiền theo vòng: nhà lấp cắt theo lô có thể chỉ 3 góc, không phải hình chữ nhật
  const corners = house.outline.length - 1;
  const depthEdge = house.outline[((house.front ?? 0) + 2) % corners]!;
  const depth = Math.hypot(depthEdge.x - f.b.x, depthEdge.y - f.b.y);
  const yaw = Math.atan2(f.nx, f.ny);
  // tâm mái + khung cục bộ: x dọc mặt tiền, z hướng ra phố
  const cx = (f.a.x + f.b.x) / 2 - f.nx * depth * 0.5,
    cz = (f.a.y + f.b.y) / 2 - f.ny * depth * 0.5;
  const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(cx, height, cz);
  const put = (g: THREE.BufferGeometry, color: string) =>
    out.push(paintGeometry((g.index ? g.toNonIndexed() : g).applyMatrix4(m), color));
  const W = f.len,
    D = depth;
  const parapet = new THREE.Color(wall).multiplyScalar(0.92).getStyle();
  for (const [x, z, w, d] of [
    [0, D / 2 - 0.08, W, 0.16],
    [0, -D / 2 + 0.08, W, 0.16],
    [-W / 2 + 0.08, 0, 0.16, D],
    [W / 2 - 0.08, 0, 0.16, D],
  ] as const)
    put(new THREE.BoxGeometry(w, 0.9, d).translate(x, 0.45, z), parapet);
  const r = houseHash(house, 3);
  if (r < 0.45) {
    // bồn nước inox nằm ngang trên chân đế
    put(new THREE.BoxGeometry(1.2, 0.5, 0.9).translate(-W / 4, 0.25, -D / 4), "#8d8a82");
    put(new THREE.CylinderGeometry(0.42, 0.42, 1.5, 14).rotateZ(Math.PI / 2).translate(-W / 4, 0.95, -D / 4), "#d5dadf");
  }
  if (r > 0.35 && r < 0.75) {
    // mái tôn nghiêng che sân phơi trên 4 cột sắt
    for (const [x, z] of [[-W / 2 + 0.4, -D / 2 + 0.4], [W / 2 - 0.4, -D / 2 + 0.4], [-W / 2 + 0.4, -D / 2 + 4], [W / 2 - 0.4, -D / 2 + 4]] as const)
      put(new THREE.BoxGeometry(0.08, 2.4, 0.08).translate(x, 1.2, z), "#555a5e");
    put(new THREE.BoxGeometry(W - 0.4, 0.06, 4.2).rotateX(0.12).translate(0, 2.45, -D / 2 + 2.2), "#8f9aa0");
  }
  if (r > 0.55) {
    // quán cà phê sân thượng: 2 dù đỏ trên cột
    for (const x of [-W / 4, W / 4]) {
      put(new THREE.CylinderGeometry(0.03, 0.03, 2.2, 5).translate(x, 1.1, D / 4), "#d9d6cf");
      put(new THREE.ConeGeometry(1.2, 0.45, 8).translate(x, 2.25, D / 4), "#a3262a");
    }
  }
  if (r > 0.7) {
    // giàn hoa giấy + chậu cây sát lan can mặt tiền
    for (let i = 0; i < 4; i++) {
      const x = -W / 2 + 0.6 + (i * (W - 1.2)) / 3;
      put(new THREE.BoxGeometry(0.4, 0.35, 0.4).translate(x, 0.18, D / 2 - 0.5), "#a86647");
      put(new THREE.IcosahedronGeometry(0.42, 0).scale(1, 0.8, 1).translate(x, 0.75, D / 2 - 0.5), i % 2 ? "#c2327a" : "#4f8a3a");
    }
  }
  return out;
}

/** Sân thượng khối OSM lớn: tum cầu thang, bồn nước inox, giàn tôn — phá mặt mái phẳng nhìn từ trên cao. */
export function roofClutter(house: Polygon, height: number, wall: string) {
  const ring = house.outline.slice(0, -1);
  if (ring.length < 3) return [];
  const xs = ring.map((p) => p.x),
    zs = ring.map((p) => p.y);
  const w = Math.max(...xs) - Math.min(...xs),
    d = Math.max(...zs) - Math.min(...zs);
  if (w * d < 40) return [];
  const out: THREE.BufferGeometry[] = [];
  // khối gộp chung lưới nhà (không chỉ mục) nên đổi sang non-indexed trước khi tô màu
  const put = (g: THREE.BufferGeometry, color: string) => out.push(paintGeometry(g.toNonIndexed(), color));
  const inside = (x: number, z: number) => {
    let hit = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++)
      if (ring[i]!.y > z !== ring[j]!.y > z && x < ((ring[j]!.x - ring[i]!.x) * (z - ring[i]!.y)) / (ring[j]!.y - ring[i]!.y) + ring[i]!.x)
        hit = !hit;
    return hit;
  };
  // rải 1 cụm mỗi ~120 m² ở điểm băm nằm trong đa giác (cách mép ≥1,5 m)
  const n = Math.min(6, Math.max(1, Math.round((w * d) / 120)));
  for (let i = 0, tries = 0; i < n && tries < n * 6; tries++) {
    const x = Math.min(...xs) + 1.5 + houseHash(house, 70 + tries) * Math.max(0.1, w - 3);
    const z = Math.min(...zs) + 1.5 + houseHash(house, 90 + tries) * Math.max(0.1, d - 3);
    if (![[0, 0], [1.5, 1.5], [-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5]].every(([ox, oz]) => inside(x + ox!, z + oz!))) continue;
    i++;
    const r = houseHash(house, 110 + i);
    if (r < 0.4) put(new THREE.BoxGeometry(2.4, 2.3, 2.2).translate(x, height + 1.15, z), wall);
    else if (r < 0.75) {
      put(new THREE.BoxGeometry(1.2, 0.5, 0.9).translate(x, height + 0.25, z), "#8d8a82");
      put(new THREE.CylinderGeometry(0.42, 0.42, 1.5, 10).rotateZ(Math.PI / 2).translate(x, height + 0.95, z), "#d5dadf");
    } else put(new THREE.BoxGeometry(3.2, 0.06, 2.6).rotateX(0.1).translate(x, height + 2.2, z), "#8f9aa0");
  }
  return out;
}

