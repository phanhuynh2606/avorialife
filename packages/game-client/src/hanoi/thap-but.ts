// Tháp Bút & Đài Nghiên (lối vào Đền Ngọc Sơn), dựng bằng code theo bộ ảnh 4 góc design/landmarks/thap_but_sheet.png.
// Gốc toạ độ: Tháp Bút ở (0,0,0) trên gò đá; Đài Nghiên ở +X cạnh tháp, lối đi xuyên vòm cổng theo trục Z.
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const C = {
  stone: "#c7a77a",
  stoneDark: "#a88a63",
  stoneLight: "#dcc39a",
  panel: "#b49668",
  moss: "#7d9a3e",
  rock: "#b2a690",
  rockDark: "#9a8f7b",
  slab: "#b8ae94",
  well: "#3c3a36",
  toad: "#c2a27a",
  eye: "#3a3026",
} as const;

/** Khoảng từ tâm Tháp Bút tới tâm cổng Đài Nghiên (m) theo +X. */
export const THAP_BUT_GATE_OFFSET = 8.5;
/** Cổng Đài Nghiên dựng ở thước 1 rồi phóng: cao ~6 m (≈ 45% tháp như ảnh mẫu), cửa rộng ~3 m. */
export const GATE_SCALE = 1.4;
/** Cao tổng của tháp (đỉnh ngọn bút) — khoảng 1/2 thật để hợp tỉ lệ nhà phố trong game. */
export const THAP_BUT_HEIGHT = 13.4;

function tinted(g: THREE.BufferGeometry, color: string) {
  const geo = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(color);
  const n = geo.getAttribute("position").count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.deleteAttribute("uv");
  return geo;
}

export function buildThapButGeometry(seed = 7) {
  const parts: THREE.BufferGeometry[] = [];
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const add = (g: THREE.BufferGeometry, color: string, x = 0, y = 0, z = 0, ry = 0) =>
    parts.push(tinted(g.rotateY(ry).translate(x, y, z), color));
  const box = (w: number, h: number, d: number, color: string, x: number, y: number, z: number, ry = 0) =>
    add(new THREE.BoxGeometry(w, h, d), color, x, y + h / 2, z, ry);

  // Gò đá (núi Độc Tôn): cụm đá đa giác thấp, rêu điểm
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + rnd() * 0.4;
    const r = 1.8 + rnd() * 0.9;
    const size = 0.5 + rnd() * 0.4;
    const rock = new THREE.DodecahedronGeometry(size, 0).scale(1.25, 0.7 + rnd() * 0.3, 1.1);
    add(rock, i % 3 ? C.rock : C.rockDark, Math.cos(a) * r, size * 0.35, Math.sin(a) * r, rnd() * 3);
  }
  add(new THREE.CylinderGeometry(2.3, 2.9, 0.9, 9), C.rockDark, 0, 0.45, 0);
  for (let i = 0; i < 9; i++) {
    const a = rnd() * Math.PI * 2;
    add(new THREE.ConeGeometry(0.22, 0.4, 5), C.moss, Math.cos(a) * 2.5, 0.75, Math.sin(a) * 2.5);
    add(new THREE.SphereGeometry(0.35, 6, 4).scale(1.4, 0.35, 1.2), C.moss, Math.cos(a + 1) * 2.1, 0.92, Math.sin(a + 1) * 2.1);
  }

  // Bệ vuông + 5 tầng tháp thuôn dần, mỗi tầng một gờ mái đá và ô chạm nổi 4 mặt
  let y = 0.9;
  box(2.6, 0.35, 2.6, C.stoneDark, 0, y, 0);
  y += 0.35;
  const tiers = [
    { w: 2.15, h: 2.3 },
    { w: 1.85, h: 1.85 },
    { w: 1.6, h: 1.65 },
    { w: 1.38, h: 1.45 },
    { w: 1.18, h: 1.3 },
  ];
  for (const [i, t] of tiers.entries()) {
    // thân tầng hơi thuôn (đáy rộng hơn đỉnh 6%)
    add(new THREE.CylinderGeometry(t.w * 0.66, t.w * 0.71, t.h, 4, 1).rotateY(Math.PI / 4), C.stone, 0, y + t.h / 2, 0);
    for (let f = 0; f < 4; f++) {
      const ry = (f * Math.PI) / 2;
      const ox = Math.sin(ry) * t.w * 0.47,
        oz = Math.cos(ry) * t.w * 0.47;
      box(t.w * 0.5, t.h * 0.5, 0.06, C.panel, ox, y + t.h * 0.25, oz, ry);
      // vân chạm: 2 nét ngang nhỏ trong ô
      box(t.w * 0.3, 0.05, 0.07, C.stoneDark, ox * 1.01, y + t.h * 0.45, oz * 1.01, ry);
      box(t.w * 0.18, 0.05, 0.07, C.stoneDark, ox * 1.01, y + t.h * 0.58, oz * 1.01, ry);
    }
    y += t.h;
    const eave = t.w + 0.42;
    box(eave, 0.2, eave, C.stoneLight, 0, y, 0);
    if (i < 3) box(eave * 0.9, 0.06, eave * 0.9, C.moss, 0, y + 0.2, 0);
    y += 0.2;
  }
  // Cổ ngọn + ngọn bút hình giọt nước (lathe), có rãnh lông bút
  add(new THREE.CylinderGeometry(0.32, 0.4, 0.5, 10), C.stoneDark, 0, y + 0.25, 0);
  y += 0.5;
  add(new THREE.CylinderGeometry(0.42, 0.42, 0.14, 12), C.stoneLight, 0, y + 0.07, 0);
  y += 0.14;
  const tip: THREE.Vector2[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    tip.push(new THREE.Vector2(0.48 * Math.sin(Math.PI * Math.pow(t, 0.75)) * (1 - t * 0.15) + 0.001, t * 1.75));
  }
  add(new THREE.LatheGeometry(tip, 12), C.stoneLight, 0, y, 0);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    add(new THREE.BoxGeometry(0.04, 1.1, 0.04).rotateZ(0.12), C.stoneDark, Math.cos(a) * 0.36, y + 0.75, Math.sin(a) * 0.36, -a);
  }

  // Đài Nghiên: cổng 2 trụ có ô chạm, xà ngang, 3 con cóc đội nghiên đá hình quả đào có lòng mực bầu dục
  const towerParts = parts.length;
  const gx = 0;
  const span = 3.0; // cửa vòm rộng ~2,2 m để người đi qua
  for (const side of [-1, 1]) {
    const pz = (side * span) / 2;
    box(0.78, 0.25, 0.78, C.stoneDark, gx, 0, pz);
    box(0.62, 2.45, 0.62, C.stone, gx, 0.25, pz);
    box(0.06, 1.5, 0.36, C.panel, gx + 0.32, 0.65, pz);
    box(0.06, 1.5, 0.36, C.panel, gx - 0.32, 0.65, pz);
  }
  box(0.95, 0.42, span + 1.0, C.stoneLight, gx, 2.7, 0);
  for (const side of [-1, 1]) box(1.0, 0.22, 0.5, C.stoneDark, gx, 3.12, side * (span / 2 + 0.25));
  for (const k of [-1, 0, 1]) {
    const tz = k * 1.05;
    // cóc ngồi trên xà, lưng đội nghiên: thân dẹt, đầu nhô ra trước, mắt lồi, 2 chân trước
    add(new THREE.SphereGeometry(0.44, 10, 7).scale(1.1, 0.78, 1.0), C.toad, gx, 3.5, tz);
    add(new THREE.SphereGeometry(0.27, 8, 6).scale(1, 0.8, 1.05), C.toad, gx + 0.4, 3.55, tz);
    for (const e of [-1, 1]) add(new THREE.SphereGeometry(0.08, 6, 4), C.eye, gx + 0.58, 3.68, tz + e * 0.14);
    for (const e of [-1, 1]) add(new THREE.SphereGeometry(0.14, 6, 4).scale(1.3, 0.6, 1), C.toad, gx + 0.42, 3.22, tz + e * 0.3);
  }
  // nghiên: khối bo tròn dẹt, 1 đầu phình (hình quả đào), lòng mực bầu dục tối màu
  const ink = new THREE.Shape();
  ink.absellipse(0, 0, 1.75, 0.66, 0, Math.PI * 2, false, 0);
  add(
    new THREE.ExtrudeGeometry(ink, { depth: 0.42, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.1, bevelSegments: 2, curveSegments: 18 })
      .rotateX(-Math.PI / 2)
      .rotateY(Math.PI / 2),
    C.slab,
    gx,
    3.92,
    0,
  );
  add(new THREE.CylinderGeometry(0.5, 0.5, 0.06, 16).scale(1, 1, 0.7), C.well, gx, 4.47, 0.9);
  add(new THREE.CylinderGeometry(0.55, 0.55, 0.04, 16).scale(1, 1, 0.75), C.moss, gx - 0.1, 4.45, -0.8);
  // xoay cổng 90°: 2 trụ dàn theo X (cạnh tháp), lối đi xuyên vòm chạy theo Z
  for (const g of parts.slice(towerParts))
    g.rotateY(Math.PI / 2).scale(GATE_SCALE, GATE_SCALE, GATE_SCALE).translate(THAP_BUT_GATE_OFFSET, 0, 0);

  const merged = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  return merged;
}
