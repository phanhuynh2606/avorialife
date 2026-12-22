import * as THREE from "three/webgpu";
import type { HanoiPolygon as Polygon } from "@avoria/game-config";
import { frontFrame, houseHash } from "./hanoi-houses";
import { paintGeometry } from "./geo-utils";
export function buildRoof(house: Polygon, height: number, kind: string, roof: string, covered?: (edge: number, top: number) => boolean) {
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
  const signedArea = area;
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
  const base = new THREE.CylinderGeometry(
    0.12,
    1,
    rise,
    4,
    1,
    false,
    Math.PI / 4,
  )
    .scale(spanU / Math.SQRT2 + 0.25, 1, spanV / Math.SQRT2 + 0.25)
    .rotateY(-Math.atan2(uz, ux))
    .translate(cx, height + rise / 2 - 0.02, cz);
  const normals = base.getAttribute("normal"), positions = base.getAttribute("position");
  const indices = base.index!;
  const kept: number[] = [];
  const normal = new THREE.Vector3(), triangle = new THREE.Triangle();
  const sideIndexCount = base.groups[0]!.count;
  for (let i = 0; i < indices.count; i += 3) {
    const verts = [indices.getX(i), indices.getX(i + 1), indices.getX(i + 2)] as const;
    const [a, b, c] = verts;
    if (i >= sideIndexCount && normals.getY(a) < 0) continue;
    // Chỉ bỏ dốc mái áp lưng khi hàng xóm che tới đỉnh mái. Sân mái và đỉnh mái vẫn kín.
    if (i < sideIndexCount && covered && ring.length === 5) {
      triangle.a.fromBufferAttribute(positions, a);
      triangle.b.fromBufferAttribute(positions, b);
      triangle.c.fromBufferAttribute(positions, c);
      triangle.getNormal(normal);
      normal.y = 0;
      const { x: nx, z: nz } = normal.normalize();
      const edge = ring.findIndex((p, e) => {
        const q = ring[e + 1];
        if (!q) return false;
        const dx = q.x - p.x, dz = q.y - p.y;
        const len = Math.hypot(dx, dz);
        return len > 0 && (nx * dz - nz * dx) * Math.sign(signedArea) > len * 0.95 &&
          Math.min(...verts.map((v) => Math.abs((positions.getX(v) - p.x) * dz - (positions.getZ(v) - p.y) * dx) / len)) < 0.25;
      });
      if (edge >= 0 && covered(edge, height + rise)) continue;
    }
    kept.push(...verts);
  }
  base.setIndex(kept);
  const geom = base.toNonIndexed();
  base.dispose();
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


/** Viền mái bám từng cạnh thật, kể cả lô vát trong ngõ. */
export function alleyParapet(house: Polygon, height: number, trim: string) {
  const ring = house.outline;
  const winding = Math.sign(ring.slice(1).reduce((sum, p, i) =>
    sum + ring[i]!.x * p.y - p.x * ring[i]!.y, 0));
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1]!, b = ring[i]!;
    const dx = b.x - a.x, dz = b.y - a.y, length = Math.hypot(dx, dz);
    if (length < 0.16) continue;
    const inset = winding * 0.08 / length;
    const box = new THREE.BoxGeometry(length, 0.45, 0.16);
    box.rotateY(-Math.atan2(dz, dx)).translate(
      (a.x + b.x) / 2 - dz * inset, height + 0.225, (a.y + b.y) / 2 + dx * inset,
    );
    parts.push(paintGeometry(box.toNonIndexed(), trim));
    box.dispose();
  }
  return parts;
}

// Mái phụ theo khung chữ nhật nên chỉ lắp khi đủ chỗ trên lô ngõ bị cắt góc.
export function fitsRoofTerrace({ outline, front }: Polygon) {
  if (outline.length !== 5 || front === undefined) return false;
  return outline.slice(1).every((b, i) => {
    const a = outline[i]!, c = outline[(i + 2) % 4]!;
    return Math.hypot(a.x - b.x, a.y - b.y) >= 4 &&
      Math.abs((a.x - b.x) * (c.x - b.x) + (a.y - b.y) * (c.y - b.y)) < 0.1;
  });
}

/** Sân thượng mặt phố có lan can, bồn nước và mái tôn che sân phơi. */
export function rooftop(house: Polygon, height: number, wall: string, covered?: (edge: number, top: number) => boolean) {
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
  for (const [edgeOffset, x, z, w, d] of [
    [0, 0, D / 2 - 0.08, W, 0.16],
    [2, 0, -D / 2 + 0.08, W, 0.16],
    [3, -W / 2 + 0.08, 0, 0.16, D],
    [1, W / 2 - 0.08, 0, 0.16, D],
  ] as const)
    if (corners !== 4 || !covered?.(((house.front ?? 0) + edgeOffset) % corners, height + 0.9))
      put(new THREE.BoxGeometry(w, 0.9, d).translate(x, 0.45, z), parapet);
  const r = houseHash(house, 3);
  if (r < 0.45) {
    // bồn nước inox nằm ngang trên chân đế
    put(new THREE.BoxGeometry(1.2, 0.5, 0.9).translate(-W / 4, 0.25, -D / 4), "#8d8a82");
    put(new THREE.CylinderGeometry(0.42, 0.42, 1.5, 14).rotateZ(Math.PI / 2).translate(-W / 4, 0.95, -D / 4), "#d5dadf");
  }
  if (r > 0.35 && r < 0.75 && D >= 4.4) {
    // mái tôn nghiêng che sân phơi trên 4 cột sắt
    const pitch = 0.12, center = -D / 2 + 2.2;
    for (const dz of [-1.8, 1.8]) {
      const h = 2.45 - dz * Math.tan(pitch);
      for (const x of [-W / 2 + 0.4, W / 2 - 0.4])
        put(new THREE.BoxGeometry(0.1, h, 0.1).translate(x, h / 2, center + dz), "#555a5e");
    }
    put(new THREE.BoxGeometry(W - 0.4, 0.08, 4.2).rotateX(pitch).translate(0, 2.45, center), "#8f9aa0");
  }
  if (r >= 0.75 && D >= 5 && W >= 5) {
    // quán cà phê sân thượng: 2 dù đỏ trên cột
    for (const x of [-W / 4, W / 4]) {
      put(new THREE.CylinderGeometry(0.03, 0.03, 2.2, 5).translate(x, 1.1, D / 4), "#d9d6cf");
      put(new THREE.ConeGeometry(1.2, 0.45, 8).translate(x, 2.25, D / 4), "#a3262a");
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

