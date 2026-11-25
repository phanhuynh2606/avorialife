// Công trình biểu tượng dựng bằng code theo bộ ảnh 4 góc design/landmarks/*_sheet.png.
// Gốc toạ độ ở tâm hình đáy, mặt đất y = 0, trục +Z = mặt tiền nhìn ra phố, W = bề ngang mặt tiền, D = chiều sâu.
import * as THREE from "three/webgpu";
import { kit, spread, type Kit } from "./landmark-kit";

/** Bưu điện Hà Nội (75 Đinh Tiên Hoàng): khối hiện đại 4 tầng vàng kem, lam chắn nắng đứng, tháp đồng hồ vuông trên mái. */
export function buildBuuDien(W = 62, D = 20) {
  const k = kit();
  const C = { wall: "#e2c483", fin: "#efdcae", plinth: "#7f786c", glass: "#2c3a3c", band: "#d7b46e", roof: "#8f877a", red: "#9e2420", gold: "#d4a640", face: "#f6f1e2", dark: "#1d1d1d" };
  const H = 16.2,
    fd = Math.min(D, 20),
    fz = D / 2 - fd / 2,
    ent = Math.min(13, W * 0.22);
  k.box(W, 1.2, fd, 0, 0, fz, C.plinth);
  k.box(W - 0.6, H - 1.2, fd - 0.6, 0, 1.2, fz, C.wall);
  if (D > fd + 2) k.box(W - 4, 10, D - fd, 0, 0, fz - D / 2, C.band);
  // mặt tiền + 2 hồi: dải kính tối lùi sâu sau hàng lam bê tông đứng, gờ sàn mỗi tầng
  const face = (len: number, skip: (x: number) => boolean) => {
    for (const y of [1.6, 5.3, 9.0, 12.7]) k.box(len - 0.8, 2.4, 0.1, 0, y, 0.0, C.glass);
    for (const y of [4.7, 8.4, 12.1, 15.6]) k.box(len, 0.35, 0.5, 0, y, 0.2, C.band);
    for (const x of spread(len, 1.55, 0.4)) if (!skip(x)) k.box(0.22, H - 1.6, 0.95, x, 1.2, 0.45, C.fin);
  };
  k.at(0, 0, D / 2 - 0.3, () => face(W, (x) => Math.abs(x) < ent / 2 + 0.4));
  for (const s of [-1, 1]) k.at((s * Math.PI) / 2, (s * (W - 0.6)) / 2, fz, () => face(fd - 0.6, () => false));
  k.box(W + 0.4, 0.6, fd + 0.4, 0, H, fz, C.band);
  k.box(W, 1.0, 0.3, 0, H + 0.6, D / 2 - 0.1, C.wall);
  // sảnh chính: bậc thềm, sảnh kính, mái đua bê tông trên 4 cột
  const fr = D / 2;
  for (let i = 0; i < 3; i++) k.box(ent + 2 - i * 0.6, 0.4, 3.6 - i * 0.9, 0, i * 0.4, fr + 1.8 - i * 0.45, C.plinth);
  k.box(ent - 1, 4.2, 0.2, 0, 1.2, fr - 0.1, C.glass);
  for (const x of spread(ent - 1, 2.2)) k.box(0.12, 4.2, 0.26, x, 1.2, fr, C.gold);
  k.box(ent + 1.6, 0.45, 4.2, 0, 5.4, fr + 1.8, C.fin);
  for (const x of [-ent / 2, -ent / 6, ent / 6, ent / 2]) k.cyl(0.32, 0.32, 4.2, 10, x, 1.2, fr + 3.4, C.fin);
  // lam đứng lớn khung sảnh tầng trên
  for (const x of spread(ent, 1.3)) k.box(0.3, H - 6.4, 1.2, x, 6.0, fr + 0.4, C.fin);
  // tháp đồng hồ vuông 4 mặt trên mái
  const tz = fz + 1,
    ty = H + 0.6;
  k.box(8, 2.2, 8, 0, ty, tz, C.wall);
  k.box(16, 1.5, 0.4, 0, ty + 0.2, D / 2 - 0.4, C.red);
  k.box(16.4, 0.15, 0.45, 0, ty + 1.7, D / 2 - 0.4, C.gold);
  k.box(16.4, 0.15, 0.45, 0, ty + 0.05, D / 2 - 0.4, C.gold);
  k.box(5.4, 6.4, 5.4, 0, ty + 2.2, tz, C.fin);
  for (const s of [-1, 1]) for (const e of [-1, 1]) k.box(0.5, 6.4, 0.5, s * 2.7, ty + 2.2, tz + e * 2.7, C.band);
  for (let i = 0; i < 4; i++) k.at((i * Math.PI) / 2, 0, tz, () => k.clock(1.9, 0, ty + 5.6, 2.72, C.face, C.dark, C.dark));
  k.box(6.2, 0.5, 6.2, 0, ty + 8.6, tz, C.band);
  k.hip(5.6, 5.6, 1.6, 0, ty + 9.1, tz, C.roof);
  k.cyl(0.06, 0.06, 4, 6, 0, ty + 10.7, tz, C.dark);
  return k.done();
}

/** Nhà hát Múa rối nước Thăng Long (57B Đinh Tiên Hoàng): mặt phố 4 tầng kem–nâu đất, sảnh kính đỏ vàng, mái hắt. */
export function buildMuaRoi(W = 19, D = 30) {
  const k = kit();
  const C = { stone: "#8c867b", wall: "#ecdcb6", brown: "#8a4a2c", red: "#a8241e", gold: "#d9a43a", glass: "#3a2d26", lit: "#f2c97a", wood: "#5e3220", poster: "#c9683a" };
  const H = 16,
    f = D / 2;
  k.box(W, 0.5, D, 0, 0, 0, C.stone);
  k.box(W - 0.4, H, D - 0.4, 0, 0.5, 0, C.wall);
  // tầng trệt: sảnh kính khung đỏ son, 2 ô vòm trưng bày áp phích
  k.box(W * 0.5, 3.8, 0.15, 0, 0.5, f, C.lit);
  for (const x of spread(W * 0.5, 1.6)) k.box(0.14, 3.8, 0.24, x, 0.5, f + 0.02, C.red);
  k.box(W * 0.5 + 0.4, 0.3, 0.3, 0, 4.3, f + 0.05, C.gold);
  for (const s of [-1, 1]) k.archWin(s * (W * 0.37), 1.0, f + 0.02, 2.4, 2.4, C.poster, C.brown);
  // mái hắt đua ra phố, viền vàng
  k.box(W - 1.4, 0.35, 2.8, 0, 4.7, f + 1.4, C.brown);
  k.box(W - 1.2, 0.2, 0.12, 0, 4.55, f + 2.8, C.gold);
  for (let i = 0; i < 3; i++) k.box(W * 0.55 - i * 0.8, 0.5 - i * 0.16, 2.4 - i * 0.6, 0, 0, f + 1.2 - i * 0.3, C.stone);
  // 3 tầng trên: trụ nâu đất, ô cửa song gỗ, lan can ban công
  const pil = spread(W, 3.2);
  for (const x of [-W / 2 + 0.3, ...pil.slice(1).map((p, i) => (p + pil[i]!) / 2), W / 2 - 0.3]) k.box(0.55, H - 5.4, 0.4, x, 5.2, f + 0.1, C.brown);
  for (let lv = 0; lv < 3; lv++) {
    const y = 5.6 + lv * 3.4;
    k.box(W, 0.3, 0.5, 0, y - 0.4, f + 0.15, C.brown);
    for (const x of pil) {
      k.win(x, y + 0.4, f, 1.9, 2.2, C.glass, C.wall);
      for (const t of [-0.6, -0.2, 0.2, 0.6]) k.box(0.06, 2.2, 0.08, x + t, y + 0.4, f + 0.09, C.wood);
      for (const t of [0.9, 1.8]) k.box(1.9, 0.06, 0.08, x, y + 0.4 + t, f + 0.09, C.wood);
      k.box(2.4, 0.15, 0.7, x, y + 0.2, f + 0.4, C.brown);
      k.rail(2.4, 0.9, x, y + 0.35, f + 0.72, C.wood, 0.3);
    }
  }
  // mái tường giật cấp + khung bảng tên đỏ viền vàng
  k.box(W + 0.4, 0.5, D + 0.4, 0, H + 0.5, 0, C.brown);
  k.box(W * 0.62, 1.4, 0.6, 0, H + 1.0, f - 0.3, C.wall);
  k.box(W * 0.3, 0.9, 0.6, 0, H + 2.4, f - 0.3, C.wall);
  k.box(W * 0.56, 1.0, 0.18, 0, H + 1.2, f + 0.05, C.red);
  k.box(W * 0.58, 0.1, 0.22, 0, H + 2.2, f + 0.05, C.gold);
  k.box(W * 0.58, 0.1, 0.22, 0, H + 1.1, f + 0.05, C.gold);
  // hồi bên: dãy cửa sổ đơn giản
  for (const s of [-1, 1])
    k.at((s * Math.PI) / 2, (s * (W - 0.4)) / 2, 0, () => {
      for (let lv = 0; lv < 4; lv++) for (const x of spread(D - 2, 4)) k.win(x, 1.4 + lv * 3.6, 0, 1.4, 1.8, C.glass, C.brown);
    });
  return k.done();
}

/** Nhà Thờ Lớn Hà Nội: Neo-Gothic đá xám rêu, 2 tháp chuông vuông, cửa hoa hồng, đồng hồ, trụ bay, hậu cung bán nguyệt. */
export function buildNhaTho(W = 22, D = 38) {
  const k = kit();
  const C = { stone: "#6f6c64", moss: "#5b5e4e", trim: "#a39b8a", roof: "#3f3532", win: "#1f1d1c", door: "#4a2a1c", cross: "#cfc8b8", face: "#e9e3d3" };
  const tw = Math.min(6.4, W * 0.29),
    th = 26,
    tz = D / 2 - tw / 2,
    f = D / 2;
  for (const s of [-1, 1]) {
    const x = (s * (W - tw)) / 2;
    k.box(tw, th, tw, x, 0, tz, C.stone);
    // vệt rêu ẩm dọc chân và góc tháp
    k.box(tw + 0.04, 2.2, tw + 0.04, x, 0, tz, C.moss);
    for (const e of [-1, 1]) k.box(0.4, th - 2, 0.4, x + (e * tw) / 2, 0, f + 0.1, C.trim);
    for (const lv of [0, 1, 2, 3]) {
      const y = 5.5 + lv * 5.2;
      k.box(tw + 0.4, 0.4, tw + 0.4, x, y, tz, C.trim);
      if (lv === 0) continue;
      for (let side = 0; side < 4; side++)
        k.at((side * Math.PI) / 2, x, tz, () => {
          for (const o of lv === 3 ? [-1.2, 1.2] : [-1.5, 0, 1.5]) {
            k.lancet(o, y + 1.0, tw / 2 + 0.02, 0.8, 2.6, C.win, C.trim);
            if (lv === 3) for (let t = 0; t < 5; t++) k.box(0.8, 0.07, 0.12, o, y + 1.3 + t * 0.48, tw / 2 + 0.1, C.trim);
          }
        });
    }
    // lan can răng cưa, chóp góc, thánh giá
    k.box(tw + 0.6, 0.5, tw + 0.6, x, th, tz, C.trim);
    for (let i = -2; i <= 2; i++) for (const e of [-1, 1]) {
      k.box(0.6, 0.9, 0.5, x + i * 1.35, th + 0.5, tz + (e * tw) / 2.1, C.trim);
      k.box(0.5, 0.9, 0.6, x + (e * tw) / 2.1, th + 0.5, tz + i * 1.35, C.trim);
    }
    k.box(0.35, 3, 0.35, x, th + 0.5, tz, C.cross);
    k.box(1.6, 0.35, 0.35, x, th + 2.5, tz, C.cross);
  }
  // mặt hồi giữa: cổng vòm nhọn lùi nhiều lớp, cửa gỗ, đồng hồ, cửa hoa hồng, hồi tam giác
  const cw = W - tw * 2;
  k.box(cw, 16, 3.5, 0, 0, f - 1.75, C.stone);
  k.gable(cw, 3.5, 5.5, 0, 16, f - 1.75, C.stone);
  k.gable(cw + 0.5, 0.4, 5.8, 0, 16, f + 0.1, C.trim);
  for (let i = 0; i < 3; i++) k.lancet(0, 0.16, f + 0.05 + i * 0.12, 3.6 - i * 0.5, 5.4 - i * 0.2, i === 2 ? C.door : C.trim, C.trim);
  k.box(2.4, 4.6, 0.12, 0, 0, f + 0.45, C.door);
  k.box(0.08, 4.6, 0.14, 0, 0, f + 0.5, C.win);
  k.box(cw + 0.3, 0.4, 0.5, 0, 7.6, f + 0.1, C.trim);
  k.clock(0.9, 0, 9.0, f + 0.1, C.face, C.trim, C.win);
  k.add(new THREE.TorusGeometry(1.75, 0.26, 6, 24).translate(0, 12.6, f + 0.15), C.trim);
  k.add(new THREE.CircleGeometry(1.55, 20).translate(0, 12.6, f + 0.05), C.win);
  for (let i = 0; i < 6; i++) k.add(new THREE.BoxGeometry(3.1, 0.12, 0.1).rotateZ((i / 6) * Math.PI).translate(0, 12.6, f + 0.15), C.trim);
  k.add(new THREE.TorusGeometry(0.5, 0.08, 4, 12).translate(0, 12.6, f + 0.18), C.trim);
  k.box(0.3, 2.2, 0.3, 0, 21.4, f - 1.75, C.cross);
  k.box(1.3, 0.3, 0.3, 0, 22.7, f - 1.75, C.cross);
  // gian giữa + gian bên + trụ bay
  const nl = Math.max(6, D - tw - 7),
    nz = f - tw - nl / 2;
  k.box(cw + 2, 14, nl, 0, 0, nz, C.stone);
  k.gable(cw + 3, nl, 5.5, 0, 14, nz, C.roof);
  for (const s of [-1, 1]) {
    const ax = s * (cw / 2 + 2.6);
    k.box(3.2, 7.5, nl, ax, 0, nz, C.stone);
    k.box(3.2, 1.2, nl, ax, 0, nz, C.moss);
    k.add(new THREE.BoxGeometry(3.8, 0.3, nl).rotateZ(-s * 0.35).translate(ax, 8.1, nz), C.roof);
    for (const z of spread(nl, 4.2, 0.6)) {
      k.box(0.8, 9.0, 1.0, s * (cw / 2 + 4.5), 0, nz + z, C.trim);
      k.add(new THREE.BoxGeometry(3.4, 0.45, 0.6).rotateZ(-s * 0.55).translate(s * (cw / 2 + 2.9), 10.2, nz + z), C.trim);
      k.at((s * Math.PI) / 2, s * (cw / 2 + 4.2), nz + z + 2.1, () => k.lancet(0, 2.0, 0, 0.9, 3.2, C.win, C.trim));
      k.at((s * Math.PI) / 2, s * (cw / 2 + 1.02), nz + z + 2.1, () => k.lancet(0, 8.6, 0, 0.8, 2.8, C.win, C.trim));
    }
  }
  const apseZ = nz - nl / 2;
  k.add(new THREE.CylinderGeometry(cw / 2 + 1, cw / 2 + 1, 13, 12, 1, false, Math.PI / 2, Math.PI).translate(0, 6.5, apseZ), C.stone);
  k.add(new THREE.ConeGeometry(cw / 2 + 1.4, 4.5, 12, 1, false, Math.PI / 2, Math.PI).translate(0, 15.25, apseZ), C.roof);
  return k.done();
}

/** Chỗ đặt Tràng Tiền Plaza khớp dấu chân OSM id=535 + bảng tên vàng đồng trên cổng góc (toạ độ cục bộ khối dựng). */
export const TRANG_TIEN_PLAZA = {
  x: 244.5,
  y: 373.5,
  rotY: Math.atan2(11.1, -49.6),
  w: 35,
  d: 76,
  // bảng vàng: đáy 6,2 m cao 0,9 m, mặt trước nền đồng tại z = D/2 - 2,2 + 6,9 + 0,225; chữ đặt nhích ra 2,5 cm
  board: { y: 6.65, z: 76 / 2 - 2.2 + 6.9 + 0.25, w: 7.2, h: 0.8 },
} as const;

/** Tràng Tiền Plaza: tân cổ điển Pháp 6 tầng kem ngà, đế đá granite, mái mansard đá đen, góc tròn vòm đồng xanh. */
export function buildTrangTienPlaza(W = 35, D = 76) {
  const k = kit();
  const C = { plinth: "#4f4c48", wall: "#efe5cf", trim: "#f8f2e3", gold: "#cfa042", glass: "#26343b", lit: "#f5d58a", mansard: "#383c42", dome: "#4f8a76", iron: "#1f2326" };
  const H = 19,
    top = 1.2 + H,
    rotZ = D / 2 - 2.2;
  k.box(W, 1.2, D, 0, 0, 0, C.plinth);
  k.box(W - 0.5, H, D - 0.5, 0, 1.2, 0, C.wall);
  for (const y of [5.6, 8.8, 12.0, 15.2, 18.4]) k.box(W + 0.3, 0.3, D + 0.3, 0, y, 0, C.trim);
  k.box(W + 0.7, 0.55, D + 0.7, 0, top - 0.3, 0, C.trim);
  // mặt phố dùng chung cho 3 mặt: cửa vòm kính trưng bày, cặp trụ áp tường, cửa sổ kiểu Pháp + ban công sắt
  const face = (len: number, skip: (x: number) => boolean) => {
    for (const x of spread(len, 4.8, 0.6)) {
      if (skip(x)) continue;
      k.archWin(x, 1.5, 0.02, 3.0, 2.9, C.lit, C.trim);
      for (const s of [-1, 1]) for (const o of [0, 0.45]) k.box(0.32, H - 4.4, 0.32, x + s * (2.0 + o), 5.6, 0.12, C.trim);
      for (const y of [6.2, 9.4, 12.6, 15.8]) {
        k.win(x, y, 0.02, 1.5, 2.2, C.glass, C.trim);
        if (y < 10) k.rail(1.9, 0.8, x, y, 0.35, C.iron, 0.2);
      }
      k.balustrade(4.4, x, top + 0.25, 0.1, C.trim);
    }
  };
  k.at(0, 0, D / 2 - 0.25, () => face(W, (x) => Math.abs(x) < 7.6));
  k.at(Math.PI / 2, W / 2 - 0.25, 0, () => face(D, (x) => -x > D / 2 - 10));
  k.at(-Math.PI / 2, -W / 2 + 0.25, 0, () => face(D, (x) => x > D / 2 - 10));
  // mái mansard đá đen + cửa sổ mái
  k.mansard(W - 0.8, D - 0.8, 3.2, 1.4, 0, top + 0.25, 0, C.mansard);
  for (const x of spread(W - 4, 4.8)) if (Math.abs(x) > 7.6) k.at(0, x, D / 2 - 1.6, () => dormer(k, top + 0.8, C.trim, C.glass, C.mansard));
  for (const s of [-1, 1]) for (const z of spread(D - 14, 4.8)) k.at((s * Math.PI) / 2, s * (W / 2 - 1.6), z - 5, () => dormer(k, top + 0.8, C.trim, C.glass, C.mansard));
  // khối góc tròn: thân trụ, cửa vòm lớn, vòm đồng xanh, chóp vàng
  k.add(new THREE.CylinderGeometry(6.8, 7.1, top, 16).translate(0, top / 2, rotZ), C.wall);
  for (const y of [5.6, 12.0, 18.4]) k.add(new THREE.CylinderGeometry(7.25, 7.25, 0.35, 16).translate(0, y, rotZ), C.trim);
  k.add(new THREE.CylinderGeometry(7.4, 7.4, 0.5, 16).translate(0, top, rotZ), C.trim);
  k.add(new THREE.CylinderGeometry(6.2, 6.4, 1.6, 16).translate(0, top + 1.3, rotZ), C.wall);
  k.add(new THREE.SphereGeometry(6.2, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 0.95, 1).translate(0, top + 2.1, rotZ), C.dome);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    k.add(new THREE.BoxGeometry(0.25, 4.6, 0.25).rotateX(-0.75).rotateY(a).translate(Math.sin(a) * 4.3, top + 4.2, rotZ + Math.cos(a) * 4.3), C.trim);
  }
  k.cyl(1.0, 1.3, 2.0, 12, 0, top + 7.8, rotZ, C.trim);
  k.add(new THREE.SphereGeometry(0.7, 10, 8).translate(0, top + 10.2, rotZ), C.gold);
  k.add(new THREE.ConeGeometry(0.35, 2.0, 8).translate(0, top + 11.8, rotZ), C.gold);
  k.archWin(0, 1.2, rotZ + 7.0, 4.6, 3.4, C.lit, C.trim);
  for (const y of [6.4, 12.8]) k.archWin(0, y, rotZ + 6.95, 2.2, 3.2, C.glass, C.trim);
  // nền đồng bảng tên: mặt trước z = rotZ + 6,9 + 0,225 (chữ HanoiSigns ở TRANG_TIEN_PLAZA.board.z, không chạm mặt)
  k.box(7.4, 0.9, 0.45, 0, 6.2, rotZ + 6.9, C.gold);
  return k.done();
}

/** cửa sổ mái nhô (dormer) quay +Z ở gốc cục bộ */
function dormer(k: Kit, y: number, frame: string, glass: string, roof: string) {
  k.box(1.6, 1.8, 1.2, 0, y, 0, frame);
  k.win(0, y + 0.25, 0.62, 0.9, 1.2, glass, frame);
  k.add(new THREE.ConeGeometry(1.2, 0.9, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 0.75).translate(0, y + 2.25, 0), roof);
}

/** Tháp Hòa Phong bờ Đông Hồ Gươm: tháp gạch cổ 3 tầng đỏ son, 4 cửa vòm thông, mái ngói rêu đầu đao cong, chóp hồ lô. */
export function buildThapHoaPhong() {
  const k = kit();
  const C = { stone: "#7f7a70", brick: "#93533a", mortar: "#a87657", roof: "#5e4a35", moss: "#5d6247", dark: "#231c18", plaster: "#c49a72" };
  k.box(6.6, 0.3, 6.6, 0, 0, 0, C.stone);
  k.box(5.8, 0.35, 5.8, 0, 0.3, 0, C.stone);
  // tầng 1: 4 trụ góc + 4 vòm cuốn gạch thông 4 phía
  const b = 0.65;
  for (const sx of [-1.7, 1.7]) for (const sz of [-1.7, 1.7]) {
    k.box(1.3, 3.2, 1.3, sx, b, sz, C.brick);
    k.box(1.4, 0.2, 1.4, sx, b, sz, C.mortar);
  }
  for (let i = 0; i < 4; i++)
    k.at((i * Math.PI) / 2, 0, 0, () => {
      k.add(new THREE.TorusGeometry(1.05, 0.28, 5, 12, Math.PI).translate(0, b + 2.4, 2.1), C.brick);
      k.box(2.4, 0.9, 0.9, 0, b + 3.0, 2.0, C.brick);
      k.box(4.6, 0.12, 0.2, 0, b + 3.4, 2.38, C.plaster);
    });
  k.box(4.6, 0.6, 4.6, 0, b + 3.2, 0, C.brick);
  const roof = (w: number, y: number, rise: number) => {
    k.box(w * 0.86, 0.22, w * 0.86, 0, y - 0.22, 0, C.mortar);
    k.hip(w, w, rise, 0, y, 0, C.roof);
    k.hip(w * 0.6, w * 0.6, rise * 0.45, 0, y + rise * 0.52, 0, C.moss);
    k.eaveHorns(w * 0.92, w * 0.92, y - 0.05, C.roof, 0.45);
  };
  roof(6.2, b + 3.8, 1.0);
  // tầng 2–3: thân gạch, ô vòm khám 4 mặt
  const tier = (w: number, h: number, y: number, nw: number) => {
    k.box(w, h, w, 0, y, 0, C.brick);
    k.box(w + 0.15, 0.15, w + 0.15, 0, y, 0, C.mortar);
    for (let i = 0; i < 4; i++) k.at((i * Math.PI) / 2, 0, 0, () => k.archWin(0, y + 0.35, w / 2 + 0.01, nw, h * 0.45, C.dark, C.plaster));
  };
  tier(3.4, 2.2, b + 4.8, 1.0);
  roof(4.6, b + 7.0, 0.85);
  tier(2.2, 1.6, b + 7.85, 0.7);
  roof(3.2, b + 9.45, 0.9);
  // chóp hồ lô trên đài sen
  k.cyl(0.4, 0.5, 0.25, 8, 0, b + 10.3, 0, C.plaster);
  k.add(new THREE.SphereGeometry(0.38, 10, 8).translate(0, b + 10.85, 0), C.mortar);
  k.add(new THREE.SphereGeometry(0.24, 10, 8).translate(0, b + 11.4, 0), C.mortar);
  k.cyl(0.03, 0.1, 0.5, 6, 0, b + 11.6, 0, C.plaster);
  return k.done();
}

/** Tượng đài vua Lý Thái Tổ: sân đá bát giác 3 cấp, bệ đá phù điêu đồng, tượng đồng tay cầm Chiếu dời đô, 2 đỉnh đồng. */
export function buildTuongDaiLyThaiTo() {
  const k = kit();
  const C = { granite: "#a7a398", plinth: "#6f6b63", bronze: "#4a5a4c", relief: "#5c6a52", gold: "#b68c3e", dark: "#3d3a35" };
  const tiers = [[7.6, 0.35], [6.0, 0.35], [4.4, 0.45]] as const;
  let y = 0;
  for (const [r, h] of tiers) {
    k.add(new THREE.CylinderGeometry(r - 0.2, r, h, 8).rotateY(Math.PI / 8).translate(0, y + h / 2, 0), C.granite);
    y += h;
  }
  // bậc lên 4 phía + cọc đá 8 góc
  for (let i = 0; i < 4; i++)
    k.at((i * Math.PI) / 2, 0, 0, () => {
      for (let s = 0; s < 3; s++) k.box(2.6, 0.35 * (s + 1), 0.6, 0, 0, 7.4 - s * 0.6 - 0.3, C.granite);
    });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    k.cyl(0.22, 0.28, 0.9, 8, Math.sin(a) * 7.1, 0.35, Math.cos(a) * 7.1, C.plinth);
    k.add(new THREE.SphereGeometry(0.22, 8, 6).translate(Math.sin(a) * 7.1, 1.3, Math.cos(a) * 7.1), C.plinth);
  }
  // bệ đá: chân, thân, phù điêu đồng 4 mặt, gờ mũ
  k.box(3.8, 0.5, 3.8, 0, y, 0, C.plinth);
  k.box(3.2, 4.0, 3.2, 0, y + 0.5, 0, C.dark);
  for (let i = 0; i < 4; i++) k.at((i * Math.PI) / 2, 0, 0, () => {
    k.box(2.4, 2.4, 0.12, 0, y + 1.3, 1.62, C.relief);
    k.box(2.6, 0.12, 0.2, 0, y + 3.7, 1.62, C.gold);
  });
  k.box(3.7, 0.4, 3.7, 0, y + 4.5, 0, C.granite);
  k.box(3.1, 0.3, 3.1, 0, y + 4.9, 0, C.plinth);
  // tượng đồng ~4,4 m: áo bào, mũ bình thiên, tay phải giơ Chiếu dời đô
  k.figure(4.4, 0, y + 5.2, 0, C.bronze, { crown: true, arm: true });
  // đỉnh đồng 2 bên
  for (const s of [-1, 1]) {
    const x = s * 5.2;
    for (const t of [0, 2.1, 4.2]) k.cyl(0.06, 0.08, 0.6, 6, x + Math.sin(t) * 0.45, y, Math.cos(t) * 0.45, C.bronze);
    k.add(new THREE.SphereGeometry(0.65, 12, 8).scale(1, 0.8, 1).translate(x, y + 1.05, 0), C.bronze);
    k.cyl(0.55, 0.45, 0.3, 12, x, y + 1.5, 0, C.bronze);
    for (const e of [-1, 1]) k.add(new THREE.TorusGeometry(0.18, 0.05, 4, 8, Math.PI).translate(x + e * 0.55, y + 1.8, 0), C.bronze);
  }
  return k.done();
}

export const LANDMARK_BUILDERS: Record<string, (w: number, d: number) => THREE.BufferGeometry> = {
  mua_roi: buildMuaRoi,
  nha_tho_lon: buildNhaTho,
  buu_dien: buildBuuDien,
  trang_tien_plaza: buildTrangTienPlaza,
};
