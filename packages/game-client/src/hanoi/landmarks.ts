// Công trình biểu tượng dựng bằng code theo bộ ảnh 4 góc design/landmarks/*_sheet.png.
// Gốc toạ độ ở tâm hình đáy, mặt đất y = 0, trục +Z = mặt tiền nhìn ra phố, W = bề ngang mặt tiền, D = chiều sâu.
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type Kit = ReturnType<typeof kit>;

function kit() {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, color: string) => {
    const geo = g.index ? g.toNonIndexed() : g;
    const c = new THREE.Color(color);
    const col = new Float32Array(geo.getAttribute("position").count * 3);
    for (let i = 0; i < col.length; i += 3) c.toArray(col, i);
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.deleteAttribute("uv");
    parts.push(geo);
  };
  /** hộp đặt theo đáy (y = mặt dưới) */
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: string) =>
    add(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), color);
  /** mái 4 mặt (hip) phủ khung w×d, cao rise, đáy ở y */
  const hip = (w: number, d: number, rise: number, x: number, y: number, z: number, color: string) =>
    add(
      new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4).scale(w, rise, d).translate(x, y + rise / 2, z),
      color,
    );
  /** mái dốc 2 mặt (lăng trụ tam giác) dọc trục Z */
  const gable = (w: number, len: number, rise: number, x: number, y: number, z: number, color: string) => {
    const s = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, rise)]);
    add(new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false }).translate(x, y, z - len / 2), color);
  };
  const done = () => {
    const merged = mergeGeometries(parts);
    parts.forEach((p) => p.dispose());
    merged.computeVertexNormals();
    return merged;
  };
  return { add, box, hip, gable, done };
}

/** góc đao cong vút ở 4 góc mái (màu vàng như ảnh mẫu) */
function eaveHorns(k: Kit, w: number, d: number, y: number, color: string) {
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      k.add(
        new THREE.TorusGeometry(0.75, 0.2, 5, 8, Math.PI * 0.9)
          .rotateY(Math.atan2(sx, sz) + Math.PI / 2)
          .translate((sx * w) / 2, y + 0.35, (sz * d) / 2),
        color,
      );
}

export function buildMuaRoi(W: number, D: number) {
  const k = kit();
  const C = { stone: "#a8a49a", wall: "#f1dcae", red: "#b8322a", wood: "#6b3a24", tile: "#e8743f", ridge: "#9a8f86", gold: "#e2a52a" };
  const w = W - 1.6,
    d = D - 1.6;
  k.box(W, 0.6, D, 0, 0, 0, C.stone);
  // tầng 1: tường lùi vào tạo hành lang cột phía trước
  k.box(w - 1, 4.2, d - 2.4, 0, 0.6, -1.2, C.wall);
  const cols = Math.max(4, Math.round(w / 3.2));
  for (let i = 0; i <= cols; i++) {
    const x = -w / 2 + (i * w) / cols;
    k.add(new THREE.CylinderGeometry(0.28, 0.32, 4.2, 10).translate(x, 2.7, d / 2 - 0.4), C.red);
    k.add(new THREE.CylinderGeometry(0.42, 0.42, 0.25, 10).translate(x, 0.72, d / 2 - 0.4), C.stone);
    if (i < cols) {
      // cửa bức bàn gỗ chấn song
      const mx = x + w / cols / 2;
      k.box(w / cols - 0.9, 3.0, 0.12, mx, 0.6, d / 2 - 1.45, C.wood);
      for (let s = -2; s <= 2; s++) k.box(0.05, 2.8, 0.14, mx + s * 0.38, 0.7, d / 2 - 1.38, "#8a5232");
    }
  }
  // mái dưới phủ cả hành lang, đao cong vàng
  k.box(W + 1.2, 0.25, D + 1.2, 0, 4.8, 0, C.ridge);
  k.hip(W + 2.4, D + 2.4, 2.4, 0, 5.05, 0, C.tile);
  eaveHorns(k, W + 2.2, D + 2.2, 5.05, C.gold);
  // tầng 2 nhỏ hơn, cửa sổ chấn song
  const uw = w * 0.62,
    ud = d * 0.62;
  k.box(uw, 3.0, ud, 0, 6.6, 0, C.wall);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.4, 3.0, 0.4, (sx * uw) / 2, 6.6, (sz * ud) / 2, C.red);
  for (let i = -1; i <= 1; i++) k.box(uw / 5, 1.3, 0.1, (i * uw) / 3.2, 7.4, ud / 2 + 0.02, C.wood);
  // mái trên + bờ nóc với rồng chầu mặt nguyệt
  k.hip(uw + 3, ud + 3, 3.2, 0, 9.6, 0, C.tile);
  eaveHorns(k, uw + 2.8, ud + 2.8, 9.6, C.gold);
  k.box(uw * 0.55, 0.45, 0.7, 0, 12.4, 0, C.ridge);
  k.add(new THREE.CylinderGeometry(0.55, 0.55, 0.18, 16).rotateX(Math.PI / 2).translate(0, 13.5, 0), C.gold);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    k.add(new THREE.ConeGeometry(0.14, 0.45, 4).rotateZ(-a).translate(Math.sin(a) * 0.75, 13.5 + Math.cos(a) * 0.75, 0), C.gold);
  }
  for (const s of [-1, 1]) {
    // rồng cách điệu: thân uốn (2 vòng xuyến), đầu ngẩng nhìn mặt nguyệt
    k.add(new THREE.TorusGeometry(0.5, 0.2, 6, 10, Math.PI).translate(s * 2.2, 12.85, 0), C.gold);
    k.add(new THREE.SphereGeometry(0.38, 8, 6).scale(1.3, 1, 0.9).translate(s * 1.5, 13.4, 0), C.gold);
    k.add(new THREE.ConeGeometry(0.12, 0.5, 4).rotateZ(s * 0.5).translate(s * 1.55, 13.85, 0), C.gold);
    k.add(new THREE.TorusGeometry(0.35, 0.12, 5, 8).translate(s * (uw * 0.3), 12.95, 0), C.ridge);
  }
  return k.done();
}

export function buildNhaTho(W: number, D: number) {
  const k = kit();
  const C = { stone: "#8f8a82", trim: "#c8bfae", roof: "#5a3f3a", win: "#3a2a25", door: "#6b2e24", cross: "#d9d2c3" };
  const tw = 6.2,
    th = 24,
    tz = D / 2 - tw / 2;
  const arch = (x: number, y: number, z: number, w: number, h: number) => {
    k.box(w, h, 0.25, x, y, z, C.win);
    k.add(new THREE.ConeGeometry(w * 0.72, w * 0.9, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 0.25).translate(x, y + h + w * 0.42, z), C.win);
  };
  for (const s of [-1, 1]) {
    const x = (s * (W - tw)) / 2;
    k.box(tw, th, tw, x, 0, tz, C.stone);
    for (const lv of [0, 1, 2]) {
      k.box(tw + 0.3, 0.35, tw + 0.3, x, 6 + lv * 6.4, tz, C.trim);
      for (const o of [-1.4, 0, 1.4]) arch(x + o, 8 + lv * 6.4, tz + tw / 2 + 0.05, 0.75, 2.6);
    }
    // lan can răng cưa + thánh giá đỉnh tháp
    for (let i = -2; i <= 2; i++) for (const e of [-1, 1]) k.box(0.55, 0.9, 0.55, x + i * 1.3, th, tz + (e * tw) / 2.2, C.trim);
    k.box(0.35, 2.6, 0.35, x, th + 0.9, tz, C.cross);
    k.box(1.6, 0.35, 0.35, x, th + 2.6, tz, C.cross);
  }
  // mặt hồi giữa: cổng vòm nhọn, cửa sổ hoa hồng, đỉnh hồi tam giác có thánh giá
  const cw = W - tw * 2;
  k.box(cw, 15, 3.5, 0, 0, D / 2 - 1.75, C.stone);
  k.gable(cw, 3.5, 5.5, 0, 15, D / 2 - 1.75, C.stone);
  arch(0, 0, D / 2 + 0.05, 3.2, 5.2);
  k.box(2.6, 4.8, 0.3, 0, 0, D / 2 + 0.1, C.door);
  k.add(new THREE.TorusGeometry(1.7, 0.28, 8, 20).translate(0, 11.2, D / 2 + 0.1), C.trim);
  k.add(new THREE.CircleGeometry(1.5, 16).translate(0, 11.2, D / 2 + 0.06), C.win);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI;
    k.add(new THREE.BoxGeometry(3, 0.12, 0.1).rotateZ(a).translate(0, 11.2, D / 2 + 0.14), C.trim);
  }
  k.box(0.3, 2.2, 0.3, 0, 20.5, D / 2 - 1.75, C.cross);
  k.box(1.3, 0.3, 0.3, 0, 21.8, D / 2 - 1.75, C.cross);
  // nhà nguyện dài + mái dốc, cánh gian bên thấp, trụ chống, hậu cung nửa tròn
  const nl = D - tw - 7,
    nz = D / 2 - tw - nl / 2;
  k.box(cw + 2, 13, nl, 0, 0, nz, C.stone);
  k.gable(cw + 3, nl, 5.5, 0, 13, nz, C.roof);
  for (const s of [-1, 1]) {
    k.box(3.2, 7.5, nl, s * (cw / 2 + 2.6), 0, nz, C.stone);
    k.box(3.6, 0.4, nl, s * (cw / 2 + 2.6), 7.5, nz, C.roof);
    for (let z = -nl / 2 + 2; z < nl / 2; z += 4.2) {
      k.box(0.8, 9.5, 1.0, s * (cw / 2 + 4.4), 0, nz + z, C.trim);
      arch(s * (cw / 2 + 4.25), 2.2, nz + z + 2.1, 0.9, 3.4);
    }
  }
  const apseZ = nz - nl / 2;
  k.add(new THREE.CylinderGeometry(cw / 2 + 1, cw / 2 + 1, 12, 12, 1, false, Math.PI / 2, Math.PI).translate(0, 6, apseZ), C.stone);
  k.add(new THREE.ConeGeometry(cw / 2 + 1.4, 4.5, 12, 1, false, Math.PI / 2, Math.PI).translate(0, 14.25, apseZ), C.roof);
  return k.done();
}

export function buildBuuDien(W: number, D: number) {
  const k = kit();
  const C = { wall: "#e3b45a", trim: "#f4ead6", plinth: "#8d8577", win: "#3f4a46", shutter: "#2f5f45", roof: "#9c8f7e", clock: "#fbf7ec" };
  const fd = Math.min(D, 18);
  const fz = D / 2 - fd / 2;
  k.box(W, 1.0, fd, 0, 0, fz, C.plinth);
  k.box(W - 0.4, 10, fd - 0.4, 0, 1, fz, C.wall);
  // phần nhà phía sau thấp, mái bằng
  if (D > fd + 2) k.box(W - 4, 8, D - fd, 0, 0, fz - fd / 2 - (D - fd) / 2 + 0.2, "#d9ab55");
  k.box(W, 0.4, fd, 0, 5.6, fz, C.trim);
  k.box(W + 0.4, 0.5, fd + 0.4, 0, 11, fz, C.trim);
  // lan can trên mái
  for (let x = -W / 2 + 0.6; x < W / 2; x += 0.9) k.box(0.22, 0.8, 0.22, x, 11.5, D / 2 - 0.3, C.trim);
  k.box(W, 0.2, 0.4, 0, 12.3, D / 2 - 0.3, C.trim);
  // cửa sổ vòm có chớp xanh, 2 tầng
  const pav = 18;
  for (let x = -W / 2 + 2.5; x < W / 2 - 1.5; x += 4) {
    if (Math.abs(x) < pav / 2 + 0.5) continue;
    for (const [y, h] of [[1.9, 2.8], [6.6, 2.8]] as const) {
      k.box(1.5, h, 0.2, x, y, D / 2 - 0.1, C.win);
      k.add(new THREE.CylinderGeometry(0.75, 0.75, 0.2, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).translate(x, y + h, D / 2 - 0.1), C.win);
      for (const s of [-1, 1]) k.box(0.7, h, 0.12, x + s * 1.15, y, D / 2 + 0.02, C.shutter);
      k.box(1.9, 0.18, 0.4, x, y - 0.18, D / 2, C.trim);
    }
  }
  // khối giữa cao hơn: cửa vòm lớn, mặt đồng hồ, trán tường tam giác
  k.box(pav, 14, fd + 1, 0, 0, fz + 0.5, C.wall);
  k.box(pav + 0.4, 0.5, fd + 1.4, 0, 14, fz + 0.5, C.trim);
  k.gable(pav + 0.6, 1.2, 3, 0, 14.5, D / 2 + 0.4, C.trim);
  for (const x of [-5, 0, 5]) {
    k.box(3, 4.6, 0.25, x, 1, D / 2 + 1.05, C.win);
    k.add(new THREE.CylinderGeometry(1.5, 1.5, 0.25, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).translate(x, 5.6, D / 2 + 1.05), C.win);
  }
  k.add(new THREE.CylinderGeometry(1.7, 1.7, 0.3, 24).rotateX(Math.PI / 2).translate(0, 10.6, D / 2 + 1.1), C.clock);
  k.add(new THREE.TorusGeometry(1.75, 0.15, 6, 24).translate(0, 10.6, D / 2 + 1.25), C.trim);
  k.box(0.14, 1.1, 0.06, 0, 10.6, D / 2 + 1.3, "#222");
  k.add(new THREE.BoxGeometry(0.8, 0.12, 0.06).translate(0.4, 10.6, D / 2 + 1.3), "#222");
  for (const s of [-1, 1]) k.box(0.9, 13, 0.5, s * (pav / 2 - 0.45), 1, D / 2 + 1.1, C.trim);
  if (D > fd + 2) k.box(W - 3.6, 0.3, D - fd, 0, 8, fz - fd / 2 - (D - fd) / 2 + 0.2, C.roof);
  return k.done();
}

/** Tràng Tiền Plaza (góc Tràng Tiền × Hàng Bài): tân cổ điển Pháp kem ngà, góc vát mái vòm đồng xanh & cửa vòm lớn. */
export function buildTrangTienPlaza(W = 35, D = 76) {
  const k = kit();
  const C = {
    plinth: "#7c776e",
    wall: "#f3ede0",
    trim: "#fbf8f0",
    gold: "#cfa042",
    glass: "#263842",
    lit: "#f5dc9b",
    mansard: "#474d54",
    dome: "#3b6657",
  };
  const H = 16.2;
  // Đế đá + thân 4 tầng + mái mansard
  k.box(W, 1.2, D, 0, 0, 0, C.plinth);
  k.box(W - 0.5, H, D - 0.5, 0, 1.2, 0, C.wall);
  for (const y of [5.4, 9.4, 13.4, 17.4]) k.box(W + 0.35, 0.38, D + 0.35, 0, y, 0, C.trim);
  // Mái mansard giật cấp + lan can con tiện trên mái
  k.box(W - 1.2, 2.2, D - 1.2, 0, 17.75, 0, C.mansard);
  k.box(W + 0.1, 0.25, D + 0.1, 0, 17.75, 0, C.gold);
  // Khối góc vát mặt tiền (+Z hướng ngã tư Tràng Tiền – Hồ Gươm) có vòm đồng xanh cổ + chóp vàng
  const rotZ = D / 2 - 2.2;
  k.add(new THREE.CylinderGeometry(6.8, 7.1, H + 1.2, 16).translate(0, (H + 1.2) / 2, rotZ), C.wall);
  k.add(new THREE.CylinderGeometry(7.3, 7.3, 0.45, 16).translate(0, 17.6, rotZ), C.trim);
  k.add(new THREE.SphereGeometry(6.5, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52).scale(1, 0.92, 1).translate(0, 17.8, rotZ), C.dome);
  k.add(new THREE.CylinderGeometry(1.1, 1.4, 2.1, 12).translate(0, 24.1, rotZ), C.trim);
  k.add(new THREE.ConeGeometry(1.2, 2.6, 12).translate(0, 26.4, rotZ), C.gold);
  // Trụ cột & ô cửa kính trưng bày 2 mặt phố chính (+Z mặt Tràng Tiền, +X/-X mặt Hàng Bài & Ngô Quyền)
  for (let x = -W / 2 + 3.2; x <= W / 2 - 3.2; x += 4.6) {
    if (Math.abs(x) < 7.2) continue;
    k.box(0.65, H, 0.5, x - 2.2, 1.2, D / 2 - 0.1, C.trim);
    k.box(2.8, 3.6, 0.25, x, 1.5, D / 2 - 0.1, C.lit);
    for (const y of [6.1, 10.1, 14.0]) k.box(2.2, 2.5, 0.22, x, y, D / 2 - 0.1, C.glass);
  }
  for (let z = -D / 2 + 5; z <= D / 2 - 9; z += 5.8) {
    for (const sx of [-1, 1]) {
      const fx = sx * (W / 2 - 0.1);
      k.box(0.5, H, 0.7, fx, 1.2, z - 2.8, C.trim);
      k.box(0.25, 3.6, 3.2, fx, 1.5, z, C.lit);
      for (const y of [6.1, 10.1, 14.0]) k.box(0.22, 2.5, 2.5, fx, y, z, C.glass);
    }
  }
  // Cổng chính mặt vòm + bảng hiệu vàng đồng
  k.box(5.2, 4.4, 0.4, 0, 1.2, rotZ + 6.75, C.lit);
  k.box(7.4, 0.9, 0.45, 0, 6.2, rotZ + 6.9, C.gold);
  return k.done();
}

/** Tháp Hòa Phong bờ Đông Hồ Gươm: tháp gạch cổ 3 tầng, 4 cửa vòm thông thoáng, mái ngói rêu. */
export function buildThapHoaPhong() {
  const k = kit();
  const C = { stone: "#8a857b", brick: "#8b5a44", mortar: "#a6957c", roof: "#6e3829", dark: "#2a2420" };
  k.box(5.6, 0.55, 5.6, 0, 0, 0, C.stone);
  // Tầng 1: 4 trụ góc tạo 4 vòm cửa thông thoáng 4 phía
  for (const sx of [-1.7, 1.7]) for (const sz of [-1.7, 1.7]) k.box(1.3, 3.3, 1.3, sx, 0.55, sz, C.brick);
  k.box(4.8, 0.75, 4.8, 0, 3.85, 0, C.brick);
  k.hip(5.8, 5.8, 1.15, 0, 4.6, 0, C.roof);
  // Tầng 2
  k.box(3.3, 2.2, 3.3, 0, 5.4, 0, C.mortar);
  for (const s of [-1, 1]) {
    k.box(0.95, 1.3, 0.12, 0, 5.8, s * 1.66, C.dark);
    k.box(0.12, 1.3, 0.95, s * 1.66, 5.8, 0, C.dark);
  }
  k.hip(4.3, 4.3, 0.95, 0, 7.6, 0, C.roof);
  // Tầng 3 + chóp hồ lô
  k.box(2.0, 1.5, 2.0, 0, 8.2, 0, C.brick);
  k.hip(2.8, 2.8, 1.2, 0, 9.7, 0, C.roof);
  k.add(new THREE.CylinderGeometry(0.14, 0.24, 0.9, 8).translate(0, 11.2, 0), C.mortar);
  return k.done();
}

/** Tượng đài vua Lý Thái Tổ (trung tâm Vườn hoa Lý Thái Tổ, quay mặt hướng -X ra Hồ Gươm). */
export function buildTuongDaiLyThaiTo() {
  const k = kit();
  const C = { granite: "#aba79d", plinth: "#7a756c", bronze: "#45594c", gold: "#c79a44" };
  // Tam cấp đá bát giác
  k.add(new THREE.CylinderGeometry(7.2, 7.6, 0.35, 8).translate(0, 0.175, 0), C.granite);
  k.add(new THREE.CylinderGeometry(5.6, 5.9, 0.35, 8).translate(0, 0.525, 0), C.granite);
  k.add(new THREE.CylinderGeometry(4.0, 4.3, 0.45, 8).translate(0, 0.925, 0), C.plinth);
  // Bệ trụ đứng + mảng phù điêu đồng
  k.box(3.2, 4.2, 3.2, 0, 1.15, 0, C.plinth);
  k.box(3.5, 0.35, 3.5, 0, 5.35, 0, C.granite);
  k.box(2.4, 1.1, 3.3, 0, 2.6, 0, C.gold);
  // Tượng đồng đứng uy nghi (áo bào + đầu đội mũ bình thiên + tay cầm Chiếu dời đô)
  k.add(new THREE.CylinderGeometry(0.72, 1.15, 3.6, 12).translate(0, 7.5, 0), C.bronze);
  k.add(new THREE.SphereGeometry(0.42, 10, 8).translate(0, 9.75, 0), C.bronze);
  k.box(0.95, 0.14, 0.65, 0, 10.12, 0, C.bronze);
  k.box(0.35, 0.25, 1.2, 0.65, 8.35, 0.35, C.bronze);
  return k.done();
}

export const LANDMARK_BUILDERS: Record<string, (w: number, d: number) => THREE.BufferGeometry> = {
  mua_roi: buildMuaRoi,
  nha_tho_lon: buildNhaTho,
  buu_dien: buildBuuDien,
  trang_tien_plaza: buildTrangTienPlaza,
};
