// Bộ dựng hình dùng chung cho công trình biểu tượng: gom mảnh có màu đỉnh rồi gộp thành 1 BufferGeometry không index.
// Gốc ở tâm đáy, y = 0 mặt đất, +Z mặt tiền. `at()` đặt hệ trục cục bộ để dựng mặt bên bằng cùng một hàm mặt tiền.
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export type Kit = ReturnType<typeof kit>;

export function kit() {
  const parts: THREE.BufferGeometry[] = [];
  let xf: THREE.Matrix4 | null = null;
  const add = (g: THREE.BufferGeometry, color: string) => {
    const geo = g.index ? g.toNonIndexed() : g;
    if (geo !== g) g.dispose();
    if (xf) geo.applyMatrix4(xf);
    const c = new THREE.Color(color);
    const col = new Float32Array(geo.getAttribute("position").count * 3);
    for (let i = 0; i < col.length; i += 3) c.toArray(col, i);
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    if (geo.getAttribute("uv")) geo.deleteAttribute("uv");
    if (geo.getAttribute("normal")) geo.deleteAttribute("normal");
    parts.push(geo);
  };
  /** dựng trong hệ trục xoay rotY quanh trục đứng rồi dời tới (x, z) */
  const at = (rotY: number, x: number, z: number, fn: () => void) => {
    const prev = xf;
    const m = new THREE.Matrix4().makeRotationY(rotY).setPosition(x, 0, z);
    xf = prev ? prev.clone().multiply(m) : m;
    fn();
    xf = prev;
  };
  /** hộp đặt theo đáy (y = mặt dưới) */
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: string) =>
    add(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), color);
  /** trụ/nón cụt đặt theo đáy */
  const cyl = (rt: number, rb: number, h: number, seg: number, x: number, y: number, z: number, color: string) =>
    add(new THREE.CylinderGeometry(rt, rb, h, seg).translate(x, y + h / 2, z), color);
  /** mái 4 mặt (hip) phủ khung w×d, cao rise, đáy ở y */
  const hip = (w: number, d: number, rise: number, x: number, y: number, z: number, color: string) =>
    add(new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4).scale(w, rise, d).translate(x, y + rise / 2, z), color);
  /** mái dốc 2 mặt (lăng trụ tam giác) dọc trục Z, dài len */
  const gable = (w: number, len: number, rise: number, x: number, y: number, z: number, color: string) => {
    const s = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, rise)]);
    add(new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false, curveSegments: 1 }).translate(x, y, z - len / 2), color);
  };
  /** khối mansard: đáy w×d, đỉnh thu vào inset, cao h */
  const mansard = (w: number, d: number, h: number, inset: number, x: number, y: number, z: number, color: string) => {
    const g = new THREE.CylinderGeometry(Math.SQRT1_2, Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4);
    const p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      const top = p.getY(i) > 0;
      const sx = top ? Math.max(0.1, w - 2 * inset) : w;
      const sz = top ? Math.max(0.1, d - 2 * inset) : d;
      p.setXYZ(i, p.getX(i) * sx + x, p.getY(i) * h + y + h / 2, p.getZ(i) * sz + z);
    }
    add(g, color);
  };
  /** ô cửa vòm bán nguyệt mặt +Z (lõm tối + khung + bậu) */
  const archWin = (x: number, y: number, z: number, w: number, h: number, glass: string, frame: string) => {
    box(w, h, 0.12, x, y, z, glass);
    add(new THREE.CircleGeometry(w / 2, 12, 0, Math.PI).translate(x, y + h, z + 0.061), glass);
    add(new THREE.TorusGeometry(w / 2 + 0.08, 0.09, 4, 12, Math.PI).translate(x, y + h, z + 0.1), frame);
    for (const s of [-1, 1]) box(0.14, h, 0.16, x + s * (w / 2 + 0.07), y, z + 0.02, frame);
    box(w + 0.4, 0.14, 0.32, x, y - 0.14, z + 0.08, frame);
  };
  /** cửa sổ nhọn kiểu Gothic mặt +Z */
  const lancet = (x: number, y: number, z: number, w: number, h: number, glass: string, frame: string) => {
    box(w, h, 0.12, x, y, z, glass);
    add(new THREE.ConeGeometry(w / 2, w * 0.9, 3, 1).rotateY(Math.PI / 6).scale(1, 1, 0.12).translate(x, y + h + w * 0.45, z), glass);
    box(w + 0.3, 0.16, 0.3, x, y + h, z + 0.05, frame);
    box(w + 0.3, 0.16, 0.3, x, y - 0.16, z + 0.05, frame);
  };
  /** cửa sổ chữ nhật có khung + bậu + chớp (shutter) tùy chọn */
  const win = (x: number, y: number, z: number, w: number, h: number, glass: string, frame: string, shutter?: string) => {
    box(w, h, 0.12, x, y, z, glass);
    box(w + 0.3, 0.16, 0.3, x, y + h, z + 0.05, frame);
    box(w + 0.4, 0.14, 0.34, x, y - 0.14, z + 0.06, frame);
    if (shutter) for (const s of [-1, 1]) box(w / 2, h, 0.08, x + s * (w * 0.75 + 0.05), y, z + 0.08, shutter);
  };
  /** lan can: tay vịn + song đứng dọc trục X, dài len, ở (x,y,z) */
  const rail = (len: number, h: number, x: number, y: number, z: number, color: string, step = 0.45) => {
    box(len, 0.1, 0.12, x, y + h - 0.1, z, color);
    box(len, 0.08, 0.1, x, y, z, color);
    for (let t = -len / 2; t <= len / 2 + 1e-6; t += step) box(0.06, h, 0.06, x + t, y, z, color);
  };
  /** lan can con tiện đá dọc trục X */
  const balustrade = (len: number, x: number, y: number, z: number, color: string) => {
    box(len, 0.18, 0.4, x, y + 0.82, z, color);
    box(len, 0.14, 0.42, x, y, z, color);
    for (let t = -len / 2 + 0.2; t <= len / 2 - 0.2; t += 0.38) cyl(0.07, 0.11, 0.68, 6, x + t, y + 0.14, z, color);
  };
  /** cột cổ điển: đế + thân + đầu cột */
  const column = (r: number, h: number, x: number, y: number, z: number, shaft: string, cap: string) => {
    box(r * 2.6, 0.3, r * 2.6, x, y, z, cap);
    cyl(r * 0.88, r, h - 0.6, 12, x, y + 0.3, z, shaft);
    box(r * 2.6, 0.3, r * 2.6, x, y + h - 0.3, z, cap);
  };
  /** đầu đao cong vút ở 4 góc mái */
  const eaveHorns = (w: number, d: number, y: number, color: string, r = 0.6) => {
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        add(
          new THREE.TorusGeometry(r, r * 0.26, 4, 6, Math.PI * 0.5)
            .rotateZ(Math.PI)
            .rotateY(Math.atan2(sx, sz) - Math.PI / 2)
            .translate((sx * w) / 2, y + r, (sz * d) / 2),
          color,
        );
  };
  /** mặt đồng hồ quay +Z: vành, mặt, 12 vạch, 2 kim */
  const clock = (r: number, x: number, y: number, z: number, face: string, bezel: string, hand: string) => {
    add(new THREE.CylinderGeometry(r, r, 0.14, 24).rotateX(Math.PI / 2).translate(x, y, z), face);
    add(new THREE.TorusGeometry(r, r * 0.08, 4, 24).translate(x, y, z + 0.08), bezel);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      add(new THREE.BoxGeometry(r * 0.05, r * 0.16, 0.04).rotateZ(-a).translate(x + Math.sin(a) * r * 0.82, y + Math.cos(a) * r * 0.82, z + 0.09), hand);
    }
    add(new THREE.BoxGeometry(r * 0.07, r * 0.55, 0.04).translate(0, r * 0.27, 0).rotateZ(-0.5).translate(x, y, z + 0.11), hand);
    add(new THREE.BoxGeometry(r * 0.06, r * 0.75, 0.04).translate(0, r * 0.37, 0).rotateZ(2.2).translate(x, y, z + 0.12), hand);
  };
  /** tượng người đứng áo bào dài, cao h, mặt +Z; arm = tay phải giơ cầm cuộn chiếu */
  const figure = (h: number, x: number, y: number, z: number, color: string, opts: { crown?: boolean; arm?: boolean; sword?: boolean } = {}) => {
    const u = h / 1.8;
    cyl(0.2 * u, 0.36 * u, 1.0 * u, 12, x, y, z, color);
    cyl(0.17 * u, 0.21 * u, 0.45 * u, 10, x, y + 1.0 * u, z, color);
    box(0.5 * u, 0.12 * u, 0.24 * u, x, y + 1.38 * u, z, color);
    add(new THREE.SphereGeometry(0.12 * u, 10, 8).translate(x, y + 1.6 * u, z), color);
    if (opts.crown) {
      box(0.26 * u, 0.05 * u, 0.32 * u, x, y + 1.74 * u, z, color);
      box(0.18 * u, 0.08 * u, 0.18 * u, x, y + 1.66 * u, z, color);
    }
    add(new THREE.CylinderGeometry(0.06 * u, 0.1 * u, 0.6 * u, 8).rotateZ(0.12).translate(x - 0.26 * u, y + 1.1 * u, z + 0.03 * u), color);
    if (opts.arm) {
      add(new THREE.CylinderGeometry(0.05 * u, 0.08 * u, 0.55 * u, 8).rotateX(-0.9).translate(x + 0.26 * u, y + 1.4 * u, z + 0.18 * u), color);
      add(new THREE.CylinderGeometry(0.04 * u, 0.04 * u, 0.32 * u, 8).rotateZ(Math.PI / 2).translate(x + 0.26 * u, y + 1.6 * u, z + 0.42 * u), color);
    } else add(new THREE.CylinderGeometry(0.06 * u, 0.1 * u, 0.6 * u, 8).rotateZ(-0.12).translate(x + 0.26 * u, y + 1.1 * u, z + 0.03 * u), color);
    if (opts.sword) box(0.04 * u, 0.9 * u, 0.06 * u, x + 0.1 * u, y + 0.5 * u, z + 0.3 * u, color);
  };
  const done = () => {
    const merged = mergeGeometries(parts);
    parts.forEach((p) => p.dispose());
    merged.computeVertexNormals();
    return merged;
  };
  return { add, at, box, cyl, hip, gable, mansard, archWin, lancet, win, rail, balustrade, column, eaveHorns, clock, figure, done };
}

/** n vị trí cách đều trong [-len/2 + margin, len/2 - margin], bước gần step */
export function spread(len: number, step: number, margin = 0): number[] {
  const span = Math.max(0, len - 2 * margin);
  const n = Math.max(1, Math.round(span / step));
  return Array.from({ length: n }, (_, i) => -span / 2 + ((i + 0.5) * span) / n);
}
