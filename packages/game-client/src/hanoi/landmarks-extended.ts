// Công trình biểu tượng khu Hoàn Kiếm bổ sung (đợt 1–3) + bảng EXTRA_LANDMARKS để HanoiDetails/HanoiSigns nối vào.
// Quy ước như landmarks.ts: gốc tâm đáy, y = 0 mặt đất, +Z mặt tiền; toạ độ x,y là toạ độ game lấy từ OSM.
import * as THREE from "three/webgpu";
import { HANOI_LANDMARK_POSE, HANOI_PARK_LANDMARKS } from "@avoria/game-config";
import { kit, spread, type Kit } from "./landmark-kit";

const STONE = "#9c978c",
  GRANITE = "#77736b",
  BRONZE = "#4b5b4d",
  GLASS = "#273238",
  DARK = "#1e1c1a",
  TILE = "#8c4a30",
  LACQUER = "#9b2a1f",
  CREAM = "#efe3c6";

/** mái ngói cong kiểu đình: mái 4 mặt + bờ nóc + đầu đao */
function templeRoof(k: Kit, w: number, d: number, y: number, rise: number) {
  k.box(w * 0.92, 0.2, d * 0.92, 0, y - 0.2, 0, "#5e3a26");
  k.hip(w, d, rise, 0, y, 0, TILE);
  k.box(w * 0.5, 0.3, 0.35, 0, y + rise - 0.15, 0, "#7a6a5c");
  k.eaveHorns(w * 0.94, d * 0.94, y - 0.05, TILE, 0.5);
}

/** cổng tam quan: 4 trụ gạch, 3 lối, mái ngói nhỏ trên lối giữa; mặt +Z */
function tamQuan(k: Kit, w: number, z: number) {
  for (const x of [-w / 2, -w / 6, w / 6, w / 2]) {
    k.box(0.7, 3.6, 0.7, x, 0, z, "#b9ac94");
    k.box(0.9, 0.3, 0.9, x, 3.6, z, "#8f8371");
    k.add(new THREE.SphereGeometry(0.28, 8, 6).translate(x, 4.15, z), "#8f8371");
  }
  k.box(w / 3, 0.6, 0.6, 0, 3.0, z, "#b9ac94");
  k.at(0, 0, z, () => templeRoof(k, w / 3 + 1.2, 1.6, 3.6, 0.8));
  for (const s of [-1, 1]) k.box(w / 3 - 0.7, 0.4, 0.4, (s * w) / 3, 2.4, z, "#b9ac94");
}

/** khung nhà nhiều tầng: thân, gờ tầng, cửa sổ lưới trên mặt +Z (bỏ tầng trệt) */
function blockFacade(k: Kit, w: number, d: number, floors: number, fh: number, wall: string, trim: string, opts: { shutter?: string; iron?: string; arched?: boolean; bay?: number } = {}) {
  const h = floors * fh;
  k.box(w, 0.6, d, 0, 0, 0, GRANITE);
  k.box(w - 0.3, h, d - 0.3, 0, 0.6, 0, wall);
  for (let f = 1; f <= floors; f++) k.box(w + 0.2, 0.25, d + 0.2, 0, 0.6 + f * fh - 0.25, 0, trim);
  for (let f = 1; f < floors; f++)
    for (const x of spread(w, opts.bay ?? 3, 0.4)) {
      const y = 0.6 + f * fh + 0.4;
      if (opts.arched) k.archWin(x, y, d / 2, 1.2, fh - 1.6, GLASS, trim);
      else k.win(x, y, d / 2, 1.2, fh - 1.2, GLASS, trim, opts.shutter);
      if (opts.iron) {
        k.box(1.8, 0.12, 0.6, x, y - 0.05, d / 2 + 0.3, trim);
        k.rail(1.8, 0.8, x, y, d / 2 + 0.55, opts.iron, 0.18);
      }
    }
  return 0.6 + h;
}

/** Quảng trường Đông Kinh Nghĩa Thục: đĩa đá hoa văn, đài phun nước 3 tầng, ghế đá vòng cung. */
export function buildDongKinhNghiaThuc() {
  const k = kit();
  k.add(new THREE.CylinderGeometry(13, 13, 0.04, 40).translate(0, 0.02, 0), "#b3aca0");
  for (const r of [12.2, 9, 6.2]) k.add(new THREE.RingGeometry(r - 0.35, r, 40).rotateX(-Math.PI / 2).translate(0, 0.045, 0), "#7d776d");
  for (let i = 0; i < 16; i++) k.add(new THREE.BoxGeometry(0.25, 0.01, 2.8).translate(0, 0.045, 7.6).rotateY((i / 16) * Math.PI * 2), "#8b8478");
  // đài phun: bể ngoài r 5,2, 2 tầng chén, vòi giữa
  k.cyl(5.2, 5.3, 0.6, 32, 0, 0.04, 0, STONE);
  k.cyl(4.85, 4.85, 0.05, 32, 0, 0.55, 0, "#3ea7a4");
  k.cyl(0.6, 0.8, 1.6, 12, 0, 0.6, 0, STONE);
  k.cyl(2.6, 1.6, 0.4, 24, 0, 2.2, 0, STONE);
  k.cyl(2.4, 2.4, 0.05, 24, 0, 2.55, 0, "#4fc0bb");
  k.cyl(0.35, 0.45, 1.2, 10, 0, 2.6, 0, STONE);
  k.cyl(1.2, 0.8, 0.3, 16, 0, 3.8, 0, STONE);
  k.cyl(1.1, 1.1, 0.04, 16, 0, 4.08, 0, "#5fd0c8");
  k.cyl(0.04, 0.14, 1.6, 8, 0, 4.1, 0, "#bfe9ea");
  // ghế đá vòng cung quanh viền
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    k.add(new THREE.CylinderGeometry(10.6, 10.6, 0.45, 12, 1, true, a - 0.35, 0.7).translate(0, 0.27, 0), STONE);
    k.add(new THREE.RingGeometry(10.2, 11, 12, 1, a - 0.35, 0.7).rotateX(-Math.PI / 2).rotateY(Math.PI / 2).translate(0, 0.5, 0), "#a39d91");
  }
  return k.done();
}

/** Tượng đài Cảm Tử Quân: bệ đá giật cấp, tường phù điêu, nhóm tượng đồng 3 người. */
export function buildCamTuQuan() {
  const k = kit();
  for (let i = 0; i < 3; i++) k.box(12 - i * 1.6, 0.35, 7 - i * 1.2, 0, i * 0.35, 0, i === 2 ? GRANITE : STONE);
  k.box(5.6, 2.6, 2.6, 0, 1.05, 0, "#5d5a53");
  k.box(5.8, 0.3, 2.8, 0, 3.65, 0, STONE);
  // tường phù điêu phía sau
  k.box(11, 5.2, 0.8, 0, 1.05, -2.6, GRANITE);
  for (const x of spread(10, 1.6)) k.box(1.2, 3.2, 0.15, x, 1.9, -2.15, "#59664f");
  k.box(11.4, 0.4, 1.0, 0, 6.25, -2.6, STONE);
  // 3 chiến sĩ: giữa giơ tay cầm cờ, 2 bên tiến lên
  const y = 3.95;
  k.figure(3.4, 0, y, 0.2, BRONZE, { arm: true });
  k.cyl(0.05, 0.05, 2.6, 6, 0.45, y + 2.8, 0.8, BRONZE);
  k.box(1.4, 0.8, 0.05, 1.15, y + 4.6, 0.8, "#7a2a20");
  for (const s of [-1, 1]) k.at(-s * 0.25, s * 1.6, -0.2, () => k.figure(3.0, 0, y, 0, BRONZE, { sword: true }));
  return k.done();
}

/** Đền Bà Kiệu: tam quan gạch 3 lối + nhà đền mái ngói cong cột sơn son. */
export function buildDenBaKieu() {
  const k = kit();
  k.box(12, 0.3, 14, 0, 0, 0, "#a49c8e");
  tamQuan(k, 9, 6);
  // nhà đền 3 gian: nền, cột son, cửa bức bàn, mái ngói đao cong
  k.box(9, 0.6, 6, 0, 0.3, -2.5, STONE);
  for (const x of spread(9, 2.25)) for (const z of [-5.2, 0.2]) k.cyl(0.18, 0.2, 3.2, 8, x * 1.08, 0.9, z, LACQUER);
  k.box(8.2, 2.9, 4.6, 0, 0.9, -2.5, "#c9a77a");
  for (const x of spread(8, 2)) k.box(1.6, 2.4, 0.08, x, 0.95, -0.18, "#5a2c1b");
  k.box(9.4, 0.4, 6.2, 0, 4.1, -2.5, "#6b3a24");
  k.at(0, 0, -2.5, () => templeRoof(k, 11, 7.8, 4.5, 2.0));
  k.box(1.6, 0.6, 0.3, 0, 6.3, -2.5, "#c79a44");
  return k.done();
}

/** Đài tưởng niệm Vua Lê Thái Tổ: nền bát giác lan can đá, cột đá khía ~9 m, tượng vua cầm kiếm. */
export function buildDaiVuaLe() {
  const k = kit();
  for (const [r, y] of [[6, 0], [4.8, 0.4], [3.6, 0.8]] as const) k.add(new THREE.CylinderGeometry(r - 0.15, r, 0.4, 8).rotateY(Math.PI / 8).translate(0, y + 0.2, 0), STONE);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    k.at(a, 0, 0, () => k.balustrade(3.4, 0, 0.4, 5.4, "#b5afa3"));
  }
  k.box(2.6, 1.2, 2.6, 0, 1.2, 0, GRANITE);
  k.cyl(0.95, 1.05, 8.0, 16, 0, 2.4, 0, "#c2bcae");
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    k.box(0.12, 7.6, 0.12, Math.sin(a) * 1.0, 2.6, Math.cos(a) * 1.0, "#9e988b");
  }
  k.box(2.4, 0.5, 2.4, 0, 10.4, 0, "#c2bcae");
  k.box(1.8, 0.6, 1.8, 0, 10.9, 0, GRANITE);
  k.figure(2.8, 0, 11.5, 0, BRONZE, { crown: true, sword: true });
  return k.done().scale(1.2, 1.2, 1.2);
}

export const DINH_NAM_HUONG_POSE = { x: -15.1, y: -84.7, rotY: 1.45 } as const;

/** Đình Nam Hương: cổng tam quan + nhà đình 5 gian mái ngói cong. */
export function buildDinhNamHuong() {
  const k = kit();
  k.box(14, 0.25, 12, 0, 0, 0, "#a49c8e");
  tamQuan(k, 8, 5);
  k.box(12, 0.7, 6, 0, 0.25, -2.5, STONE);
  for (const x of spread(12, 2.4)) for (const z of [-5.2, 0.2]) k.cyl(0.2, 0.22, 3, 8, x * 1.05, 0.95, z, LACQUER);
  k.box(11, 2.6, 4.4, 0, 0.95, -2.5, "#d1b384");
  for (const x of spread(11, 2.2)) k.box(1.8, 2.2, 0.08, x, 1.0, -0.26, "#5a2c1b");
  k.at(0, 0, -2.5, () => templeRoof(k, 14, 8, 4.0, 2.2));
  return k.done();
}

/** Tòa soạn Báo Hà Nội Mới (44 Lê Thái Tổ): 3 tầng vàng thuộc địa, chớp xanh, ban công sắt, mái ngói, tủ báo kính khung xanh. */
export function buildBaoHaNoiMoi() {
  const k = kit();
  const W = 14,
    D = 10,
    shutter = "#2f5a3e";
  const top = blockFacade(k, W, D, 3, 3.6, "#e2b85e", CREAM, { shutter, iron: DARK, bay: 3.4 });
  for (const x of spread(W, 3.4, 0.4)) k.archWin(x, 1.0, D / 2, 1.6, 2.2, GLASS, CREAM);
  k.box(W + 0.6, 0.4, D + 0.6, 0, top, 0, CREAM);
  k.hip(W + 1.2, D + 1.2, 2.6, 0, top + 0.4, 0, "#a5462d");
  // tủ kính dán báo khung xanh trên vỉa hè
  k.box(4.2, 1.7, 0.35, -3.5, 0.9, D / 2 + 0.25, "#2e6b45");
  k.box(3.9, 1.4, 0.05, -3.5, 1.05, D / 2 + 0.44, "#e6e8de");
  k.box(4.4, 0.18, 0.5, -3.5, 2.6, D / 2 + 0.3, "#2e6b45");
  k.box(W * 0.6, 0.8, 0.15, 2, top - 1.0, D / 2 + 0.1, "#b2292a");
  return k.done();
}

/** Tượng Đức Mẹ sân Nhà Thờ Lớn: bệ đá trắng giật cấp có khám, tượng, hàng rào sắt quanh bồn hoa. */
export function buildTuongDucMe() {
  const k = kit();
  k.cyl(2.6, 2.6, 0.3, 16, 0, 0, 0, "#8d8878");
  k.cyl(2.4, 2.4, 0.06, 16, 0, 0.3, 0, "#4f7a3a");
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    k.add(new THREE.SphereGeometry(0.28, 6, 4).translate(Math.sin(a) * 1.9, 0.45, Math.cos(a) * 1.9), i % 2 ? "#d94b5c" : "#f0d34a");
  }
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    k.box(0.04, 0.8, 0.04, Math.sin(a) * 2.55, 0.3, Math.cos(a) * 2.55, DARK);
  }
  k.add(new THREE.TorusGeometry(2.55, 0.03, 4, 32).rotateX(Math.PI / 2).translate(0, 1.08, 0), DARK);
  for (let i = 0; i < 3; i++) k.box(1.6 - i * 0.3, 0.4, 1.6 - i * 0.3, 0, 0.3 + i * 0.4, 0, "#e9e5dc");
  k.box(1.1, 1.6, 1.0, 0, 1.5, 0, "#f3f0e8");
  k.archWin(0, 1.8, 0.51, 0.6, 0.6, "#bfb8a8", "#f3f0e8");
  k.figure(1.9, 0, 3.1, 0, "#f6f3ec");
  k.add(new THREE.TorusGeometry(0.22, 0.03, 4, 16).translate(0, 5.15, -0.05), "#d6b24a");
  return k.done();
}

/** Cột mốc Km0 Hà Nội: khối đá granite 1,6 × 1,6 × 2,4 m, mặt đồng chữ số 0, đế bậc. */
export function buildCotMocKm0() {
  const k = kit();
  k.box(2.4, 0.15, 2.4, 0, 0, 0, STONE);
  k.box(1.8, 0.2, 1.8, 0, 0.15, 0, GRANITE);
  k.box(1.6, 1.85, 1.6, 0, 0.35, 0, "#5f5b55");
  k.box(1.7, 0.2, 1.7, 0, 2.2, 0, GRANITE);
  k.box(1.1, 1.2, 0.06, 0, 0.75, 0.81, "#8b6a3a");
  k.add(new THREE.TorusGeometry(0.28, 0.07, 6, 16).scale(0.7, 1, 1).translate(0, 1.35, 0.86), "#d1a24e");
  k.box(0.9, 0.06, 0.04, 0, 1.0, 0.86, "#d1a24e");
  return k.done();
}

/** Nhà Bát Giác (Nhà Kèn, Vườn hoa Lý Thái Tổ): chòi bát giác Pháp r 6,5 m, 8 cột xanh nhạt, lan can sắt, mái đá đen 2 tầng. */
export function buildNhaBatGiac() {
  const k = kit();
  const R = 6.5,
    pl = 1.2,
    oct = (r: number, h: number, y: number, c: string) => k.add(new THREE.CylinderGeometry(r, r, h, 8).rotateY(Math.PI / 8).translate(0, y + h / 2, 0), c);
  oct(R, pl, 0, "#a39d90");
  oct(R + 0.2, 0.15, pl, "#c9c3b5");
  for (let s = 0; s < 4; s++) k.box(2.4, (s + 1) * 0.3, 0.5, 0, 0, R + 1.9 - s * 0.5, "#a39d90");
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const [x, z] = [Math.sin(a) * (R - 0.4), Math.cos(a) * (R - 0.4)];
    k.column(0.18, 4.2, x, pl, z, "#9fb7a0", "#f1efe6");
    if (i !== 0) k.at(a + Math.PI / 8, 0, 0, () => k.rail(4.6, 0.9, 0, pl + 0.15, (R - 0.4) * Math.cos(Math.PI / 8), DARK, 0.2));
  }
  oct(R + 0.1, 0.45, pl + 4.2, "#f1efe6");
  k.add(new THREE.ConeGeometry(R + 1.0, 2.4, 8).rotateY(Math.PI / 8).translate(0, pl + 4.65 + 1.2, 0), "#3e4449");
  oct(1.6, 0.9, pl + 6.3, "#f1efe6");
  k.add(new THREE.ConeGeometry(2.2, 1.6, 8).rotateY(Math.PI / 8).translate(0, pl + 7.2 + 0.8, 0), "#3e4449");
  k.cyl(0.03, 0.12, 1.2, 6, 0, pl + 8.0, 0, "#c9a447");
  return k.done();
}

/** Bắc Bộ Phủ: dinh thự vàng 2 tầng, đế giả đá, tiền sảnh cột đôi + trán tam giác, cầu thang đôi cong, mái mansard, hàng rào sắt. */
export function buildBacBoPhu() {
  const k = kit();
  const W = 42,
    D = 20,
    wall = "#ecc24f",
    white = "#f5efdf",
    f = D / 2;
  k.box(W, 1.6, D, 0, 0, 0, "#9b9384");
  for (const y of [0.4, 0.8, 1.2]) k.box(W + 0.1, 0.05, D + 0.1, 0, y, 0, "#7c7568");
  k.box(W - 0.4, 8.4, D - 0.4, 0, 1.6, 0, wall);
  k.box(W + 0.3, 0.3, D + 0.3, 0, 5.4, 0, white);
  k.box(W + 0.5, 0.6, D + 0.5, 0, 10.0, 0, white);
  for (const x of spread(W, 3.4, 0.6)) {
    if (Math.abs(x) < 5) continue;
    k.archWin(x, 2.2, f - 0.2, 1.3, 2.0, GLASS, white);
    k.win(x, 6.2, f - 0.2, 1.3, 2.6, GLASS, white, "#4c6b47");
    k.box(0.4, 8.4, 0.25, x + 1.7, 1.6, f - 0.1, white);
  }
  // tiền sảnh: 4 cặp cột, trán tam giác
  k.box(11, 0.4, 4, 0, 1.6, f + 2, white);
  for (const x of [-4.5, -1.5, 1.5, 4.5]) for (const o of [-0.35, 0.35]) k.column(0.28, 7.6, x + o, 2.0, f + 3.4, white, white);
  k.box(11.2, 0.8, 4.2, 0, 9.6, f + 2, white);
  k.at(Math.PI / 2, 0, f + 2, () => k.gable(4.2, 11.4, 2.6, 0, 10.4, 0, white));
  k.box(10, 0.15, 0.2, 0, 10.5, f + 4.1, "#c9a447");
  // cầu thang đôi cong 2 bên
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) {
    const a = (i / 6) * (Math.PI / 2);
    k.box(1.8, 1.6 - i * 0.26, 1.0, s * (6.5 + Math.cos(a) * 2.5), 0, f + 4 + Math.sin(a) * 2.5, "#a59d8e");
  }
  // mái mansard + cửa sổ mái
  k.mansard(W, D, 3.4, 1.8, 0, 10.6, 0, "#3a3f45");
  for (const x of spread(W - 6, 4.2)) {
    k.box(1.4, 1.6, 1, x, 11.0, f - 1.2, white);
    k.box(0.8, 1.0, 0.05, x, 11.3, f - 0.68, GLASS);
  }
  // hàng rào sắt trụ đá + cổng giữa
  const fz = f + 9;
  for (const x of spread(W + 4, 4)) {
    k.box(0.6, 2.0, 0.6, x - 2, 0, fz, "#a59d8e");
    if (Math.abs(x) > 2.5) k.rail(3.4, 1.7, x, 0.3, fz, DARK, 0.18);
  }
  k.box(0.6, 2.0, 0.6, (W + 4) / 2 - 0.3, 0, fz, "#a59d8e");
  return k.done();
}

/** Trung tâm Triển lãm 45 Tràng Tiền: 3 tầng kem trắng, hàng cột trệt cao, tường kính lùi, diềm ngang cổ điển. */
export function buildTrienLamTrangTien() {
  const k = kit();
  const W = 52,
    D = 46,
    wall = "#f1ead9",
    f = D / 2;
  k.box(W, 0.8, D, 0, 0, 0, GRANITE);
  k.box(W - 0.4, 15.2, D - 2.4, 0, 0.8, -1, wall);
  k.box(W - 3, 5.4, 0.15, 0, 0.8, f - 2.3, GLASS);
  for (const x of spread(W - 3, 3)) k.box(0.1, 5.4, 0.2, x, 0.8, f - 2.2, "#c6b98f");
  for (const x of spread(W, 3, 0.3)) k.column(0.36, 6.2, x, 0.8, f - 0.6, wall, "#ddd3bc");
  k.box(W + 0.2, 1.1, 1.8, 0, 7.0, f - 1, wall);
  k.box(W + 0.3, 0.6, 0.15, 0, 7.25, f - 0.05, "#c9bc9c");
  for (const x of spread(W, 2, 0.6)) k.box(0.5, 0.4, 0.06, x, 7.35, f + 0.04, "#b1a585");
  for (const y of [8.6, 12.2]) for (const x of spread(W, 3.2, 0.8)) k.win(x, y, f - 1.98, 1.6, 2.6, GLASS, "#ddd3bc");
  k.box(W + 0.6, 0.6, D + 0.6, 0, 15.4, -0.6, "#ddd3bc");
  k.box(W, 0.6, 0.5, 0, 16.0, f - 2.5, wall);
  return k.done();
}

/** Khách sạn Apricot (136 Hàng Trống): 7 tầng tân cổ điển trắng, trệt vòm, cửa Pháp ban công sắt, mansard đá đen. */
export function buildApricotHotel() {
  const k = kit();
  const W = 28.4,
    D = 32,
    white = "#f4f1ea";
  const top = blockFacade(k, W, D, 6, 3.2, white, "#ddd7ca", { iron: DARK, bay: 3.2 });
  for (const x of spread(W, 3.2, 0.5)) k.archWin(x, 0.8, D / 2 + 0.6, 2.2, 1.8, "#e8c98c", white);
  for (const x of spread(W, 3.2, 0.5)) k.box(0.5, 3.0, 0.5, x + 1.6, 0.6, D / 2 + 0.5, white);
  k.box(W + 0.8, 0.5, D + 0.8, 0, top, 0, "#ddd7ca");
  k.mansard(W, D, 3, 1.4, 0, top + 0.5, 0, "#3b3f44");
  for (const x of spread(W - 4, 3.2)) k.at(0, x, D / 2 - 1.1, () => k.win(0, top + 1.1, 0, 0.9, 1.3, GLASS, white));
  return k.done();
}

/** Kem Tràng Tiền (35 Tràng Tiền): nhà phố 2 tầng kem vàng cổ, cửa vòm rộng, mái hiên sọc xanh kem, diềm biển hiệu. */
export function buildKemTrangTien() {
  const k = kit();
  const W = 12,
    D = 10,
    f = D / 2;
  const top = blockFacade(k, W, D, 2, 3.8, "#e9cf8e", CREAM, { shutter: "#3a6a4a", bay: 3.6 });
  k.archWin(0, 0.6, f, 5.4, 2.4, "#3d2f24", CREAM);
  for (const s of [-1, 1]) k.win(s * 4.4, 1.2, f, 1.4, 1.8, GLASS, CREAM);
  for (let i = 0; i < 8; i++) k.add(new THREE.BoxGeometry(W / 8, 0.08, 1.8).rotateX(0.35).translate(-W / 2 + (i + 0.5) * (W / 8), 3.9, f + 0.85), i % 2 ? "#2f7a55" : CREAM);
  k.box(W - 1, 0.9, 0.2, 0, top, f, "#2f7a55");
  k.box(W - 0.6, 0.12, 0.24, 0, top + 0.9, f, CREAM);
  k.box(W, 0.6, D, 0, top + 0.9, 0, "#d8b878");
  return k.done();
}

/** Rạp Công Nhân (42 Tràng Tiền): 5 tầng Art Deco kem–nâu đất, trụ khía đứng, mái hắt marquee, vòm sảnh cao. */
export function buildRapCongNhan() {
  const k = kit();
  const W = 32,
    D = 44,
    f = D / 2,
    terra = "#a65a3a";
  k.box(W, 0.6, D, 0, 0, 0, GRANITE);
  k.box(W - 0.4, 16.4, D - 0.4, 0, 0.6, 0, "#eadcbc");
  for (const x of spread(W, 4.4, 0.4)) k.archWin(x, 0.8, f, 2.6, 3.6, "#e6c27e", terra);
  k.box(W - 2, 0.5, 3, 0, 5.6, f + 1.5, terra);
  k.box(W - 1.8, 0.7, 0.12, 0, 5.4, f + 3, "#d5a84a");
  for (const x of spread(W - 4, 4.5)) {
    k.box(1.4, 10.8, 0.5, x, 6.2, f + 0.2, "#eadcbc");
    for (const o of [-0.45, 0, 0.45]) k.box(0.14, 10.8, 0.1, x + o, 6.2, f + 0.5, terra);
  }
  for (const x of spread(W - 2, 4.5)) for (const y of [7, 10.2, 13.4]) k.win(x, y, f, 1.6, 2.2, GLASS, "#eadcbc");
  k.box(W + 0.3, 0.5, D + 0.3, 0, 17.0, 0, terra);
  k.box(10, 1.6, 0.5, 0, 17.5, f - 0.25, "#eadcbc");
  k.box(5, 0.8, 0.5, 0, 19.1, f - 0.25, "#eadcbc");
  k.box(8.8, 0.9, 0.12, 0, 17.8, f + 0.05, "#b02a24");
  return k.done();
}

export type ExtraLandmark = {
  id: string;
  name: string;
  x: number;
  y: number;
  rotY: number;
  surface: "ground" | "greenery" | "sidewalk";
  build: () => THREE.BufferGeometry;
  sign?: { dx: number; dz: number; yaw: number };
};

export const EXTRA_LANDMARKS: readonly ExtraLandmark[] = [
  { id: "dong_kinh_nghia_thuc", name: "Quảng trường Đông Kinh Nghĩa Thục", x: 61.5, y: -426.1, rotY: 0, surface: "ground", build: buildDongKinhNghiaThuc },
  { id: "cam_tu_quan", name: "Tượng đài Cảm Tử Quân", ...HANOI_PARK_LANDMARKS.cam_tu_quan, surface: "greenery", build: buildCamTuQuan, sign: { dx: 0, dz: 4.2, yaw: 0 } },
  { id: "den_ba_kieu", name: "Đền Bà Kiệu", ...HANOI_LANDMARK_POSE.denBaKieu, surface: "ground", build: buildDenBaKieu, sign: { dx: 0, dz: 7.4, yaw: 0 } },
  { id: "dai_vua_le", name: "Đài tưởng niệm Vua Lê Thái Tổ", ...HANOI_PARK_LANDMARKS.dai_vua_le, surface: "greenery", build: buildDaiVuaLe, sign: { dx: 0, dz: 7.7, yaw: 0 } },
  { id: "dinh_nam_huong", name: "Đình Nam Hương", ...DINH_NAM_HUONG_POSE, surface: "ground", build: buildDinhNamHuong, sign: { dx: 0, dz: 6.4, yaw: 0 } },
  { id: "bao_ha_noi_moi", name: "Báo Hà Nội Mới", x: 33.5, y: 175.7, rotY: 1.8, surface: "sidewalk", build: buildBaoHaNoiMoi, sign: { dx: 2, dz: 6.0, yaw: 0 } },
  { id: "tuong_duc_me", name: "Tượng Đức Mẹ", ...HANOI_PARK_LANDMARKS.tuong_duc_me, surface: "greenery", build: buildTuongDucMe },
  { id: "cot_moc_km0", name: "Cột mốc Km0 Hà Nội", x: 265.5, y: 176.0, rotY: -1.69, surface: "sidewalk", build: buildCotMocKm0 },
  { id: "nha_bat_giac", name: "Nhà Bát Giác", ...HANOI_PARK_LANDMARKS.nha_bat_giac, surface: "greenery", build: buildNhaBatGiac },
  { id: "bac_bo_phu", name: "Bắc Bộ Phủ", x: 444.4, y: 180.9, rotY: -1.7, surface: "ground", build: buildBacBoPhu, sign: { dx: 0, dz: 14.2, yaw: 0 } },
  { id: "trien_lam_trang_tien", name: "Triển lãm 45 Tràng Tiền", x: 275.0, y: 288.5, rotY: -1.86, surface: "ground", build: buildTrienLamTrangTien, sign: { dx: 0, dz: 24.6, yaw: 0 } },
  { id: "apricot_hotel", name: "Khách sạn Apricot", x: -19.8, y: 14.1, rotY: 1.92, surface: "ground", build: buildApricotHotel, sign: { dx: 0, dz: 17.2, yaw: 0 } },
  { id: "kem_trang_tien", name: "Kem Tràng Tiền", ...HANOI_LANDMARK_POSE.kemTrangTien, surface: "sidewalk", build: buildKemTrangTien, sign: { dx: 0, dz: 7.4, yaw: 0 } },
  { id: "rap_cong_nhan", name: "Rạp Công Nhân", x: 392.5, y: 327.5, rotY: -0.31, surface: "ground", build: buildRapCongNhan, sign: { dx: 0, dz: 24.3, yaw: 0 } },
];
