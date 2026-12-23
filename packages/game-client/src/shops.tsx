// Tiệm vật tư Chú Sáu + lán thu mua Anh Tín (dựng theo bảng mẫu .img2threejs/shop_sau, stall_tin), bên kia ngõ sau lưng NPC.
// Dựng trong hệ "mặt tiền nhìn +z" như bảng mẫu; ngoài thế giới xoay π để mặt tiền quay ra ngõ. Có bóng điện sáng theo đêm.
import { useDispose } from "./hooks/use-dispose";
import { useDisposeMeshes } from "./hooks/use-dispose-meshes";
import { useMemo, useRef } from "react";
import { FARM_NPCS } from "@avoria/game-config";
import * as THREE from "three/webgpu";
import { E, makeKit, tileSlope, v } from "./kit";
import { surfaceTexture, type Surface } from "./surface-textures";
import { lampLevel } from "./lamps";

export const TIN_SHOP_STOOL = [0.55, -0.1] as const;

const COLORS = {
  wall: "#efd9a0",
  wallDirt: "#d9bf86",
  tile: "#c0573a",
  tileRib: "#a5452c",
  wood: "#a8703f",
  woodDark: "#7a5230",
  floor: "#b5ada0",
  burlap: "#d9bc7c",
  grainBlack: "#3a3330",
  grainYellow: "#e3b737",
  grainRed: "#a83a2a",
  sackWhite: "#eeeae0",
  sackGreen: "#4f8f4a",
  red: "#c8352a",
  white: "#f4f1ea",
  steel: "#a6aaae",
  clay: "#b8653a",
  leaf: "#5c9a3a",
  purple: "#8a86d8",
  hose: "#2f7a4f",
  card: "#cfae7a",
  bamboo: "#c9a24f",
  bambooNode: "#a07e36",
  roofBlue: "#4f7bb5",
  sheet: "#9aa3a8",
  board: "#2f3b34",
  crate: "#3f63a8",
  tomato: "#d8352a",
  cabbage: "#9cc95a",
  carrot: "#e8762a",
  corn: "#e9c53a",
  starfruit: "#d6d24a",
  stool: "#e04a3e",
  tyre: "#2a2826",
  trikeBlue: "#35588a",
} as const;
type P = keyof typeof COLORS;
// Tôn lượn sóng và gân ngói là mặt đơn, vẽ cả 2 mặt
const DOUBLE: P[] = ["roofBlue", "sheet", "tile"];
const SURFACES: Partial<Record<P, Surface>> = {
  wall: "plaster", wallDirt: "stone", tile: "plaster", tileRib: "plaster", floor: "stone", wood: "wood", woodDark: "wood", bamboo: "wood", roofBlue: "plaster", sheet: "plaster",
};

/** Tấm tôn lượn sóng w×l nằm ngang (sóng chạy dọc l). */
function corrugated(w: number, l: number) {
  const g = new THREE.PlaneGeometry(w, l, Math.round(w / 0.04), 1).rotateX(-Math.PI / 2);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) p.setY(i, Math.sin((p.getX(i) / 0.2) * Math.PI * 2) * 0.025);
  g.computeVertexNormals();
  return g;
}

function kit(seed: number) {
  const k = makeKit(COLORS, seed, SURFACES);
  const put = (p: P, g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => k.add(p, g, [x, y, z], E(rx, ry, rz), 0.06);
  const B = (p: P, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0) => put(p, k.box(w, h, d), x, y, z, 0, ry);
  const ball = (p: P, r: number, x: number, y: number, z: number, sy = 1) => put(p, new THREE.SphereGeometry(r, 9, 7).scale(1, sy, 1), x, y, z);
  const cyl = (p: P, r0: number, r1: number, h: number, x: number, y: number, z: number) => put(p, new THREE.CylinderGeometry(r0, r1, h, 12), x, y, z);
  // ghế nhựa đẩu: mặt + 4 chân loe
  const stool = (p: P, x: number, z: number) => {
    B(p, 0.32, 0.04, 0.32, x, 0.42, z);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) put(p, k.box(0.05, 0.42, 0.05), x + sx * 0.13, 0.21, z + sz * 0.13, sz * 0.12, 0, -sx * 0.12);
  };
  // giỏ/sọt tre đầy nông sản
  const produce = (p: P, x: number, y: number, z: number, r: number) => {
    // Vòng ngoài sát mép, vòng trong chất cao hơn thành ngọn
    for (let i = 0; i < 11; i++) {
      const inner = i > 6;
      const a = (i / (inner ? 4 : 7)) * Math.PI * 2 + (inner ? 0.4 : 0),
        d = r * (inner ? 0.24 : 0.58),
        px = x + Math.cos(a) * d,
        pz = z + Math.sin(a) * d,
        py = y + (inner ? 0.11 : 0.03);
      if (p === "carrot") {
        put("carrot", new THREE.ConeGeometry(0.035, 0.22, 7), px, py + 0.03, pz, 0.4, a, 0);
        put("leaf", new THREE.ConeGeometry(0.03, 0.12, 4), px, py - 0.06, pz, Math.PI + 0.4, a, 0);
      } else if (p === "corn") put("corn", new THREE.CapsuleGeometry(0.04, 0.16, 3, 8), px, py + 0.02, pz, Math.PI / 2, a, 0);
      else if (p === "cabbage") {
        if (i % 2) continue;
        ball(p, r * 0.42, px, py + 0.02, pz, 0.85);
        put("leaf", new THREE.SphereGeometry(r * 0.44, 9, 5, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), px, py + 0.02, pz);
      } else {
        ball(p, r * 0.27, px, py + 0.02, pz, 0.92);
        if (p === "tomato") put("leaf", new THREE.ConeGeometry(0.03, 0.012, 5), px, py + 0.02 + r * 0.25, pz);
      }
    }
  };
  const basket = (x: number, y: number, z: number, r: number, fill?: P) => {
    cyl("burlap", r, r * 0.8, 0.24, x, y + 0.12, z);
    for (const [h, k] of [[0.05, 0.85], [0.14, 0.93], [0.24, 1.01]] as const) put("bambooNode", new THREE.TorusGeometry(r * k, 0.013, 5, 18).rotateX(Math.PI / 2), x, y + h, z);
    if (fill) produce(fill, x, y + 0.24, z, r * 1.2);
  };
  const crate = (x: number, y: number, z: number, fill?: P) => {
    B("crate", 0.46, 0.24, 0.32, x, y + 0.13, z);
    // Nẹp ngang và góc nổi như két nhựa thật
    for (const h of [0.03, 0.13, 0.24]) B("crate", 0.5, 0.045, 0.36, x, y + h, z);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) B("crate", 0.05, 0.26, 0.05, x + sx * 0.225, y + 0.13, z + sz * 0.155);
    if (fill) produce(fill, x, y + 0.26, z, 0.26);
  };
  return { ...k, put, B, ball, cyl, stool, basket, crate };
}

function buildSau() {
  const K = kit(71);
  const { put, B, ball, cyl, stool, rod, finish, box } = K;
  const W = 4,
    D = 3.5,
    H = 2.8,
    RH = 1.1;
  B("floor", W + 0.2, 0.08, D + 1.7, 0, 0.04, -D / 2 + 0.85);
  // thân: lưng + 2 hông vôi vàng, chân tường ố
  B("wall", W, H, 0.15, 0, H / 2, -D + 0.075);
  for (const s of [-1, 1]) {
    B("wall", 0.15, H, D - 0.15, s * (W / 2 - 0.075), H / 2, -(D - 0.15) / 2);
    B("wallDirt", 0.17, 0.55, D, s * (W / 2 - 0.075), 0.32, -D / 2);
    B("woodDark", 0.18, H, 0.18, s * (W / 2 - 0.1), H / 2, -0.05); // cột góc mặt tiền
  }
  B("wall", W, 0.4, 0.15, 0, H - 0.2, -0.075); // lanh tô trên khoảng mở
  // lỗ thoáng gạch hoa trên hông phải
  B("wallDirt", 0.03, 0.4, 0.6, W / 2 + 0.01, 2.1, -D / 2);
  for (const d of [-0.15, 0.15]) B("white", 0.04, 0.42, 0.04, W / 2 + 0.02, 2.1, -D / 2 + d);
  B("white", 0.04, 0.04, 0.62, W / 2 + 0.02, 2.1, -D / 2);
  // đầu hồi tam giác 2 hông
  const gable = new THREE.Shape([new THREE.Vector2(-D / 2, 0), new THREE.Vector2(D / 2, 0), new THREE.Vector2(0, RH)]);
  for (const s of [-1, 1]) put("wall", new THREE.ExtrudeGeometry(gable, { depth: 0.15, bevelEnabled: false }).rotateY(Math.PI / 2), s * (W / 2) - (s > 0 ? 0.15 : 0), H, -D / 2);
  // mái ngói 2 mái + sóng ngói ống chạy xuôi dốc
  const a = Math.atan2(RH, D / 2),
    L = Math.hypot(D / 2, RH) + 0.5;
  for (const s of [-1, 1]) tileSlope(K, ["tile", "tileRib"], v(0, H + RH, -D / 2), v(0, -Math.sin(a), s * Math.cos(a)), v(1, 0, 0), L, W + 0.5);
  put("tileRib", new THREE.CylinderGeometry(0.11, 0.11, W + 0.6, 8).rotateZ(Math.PI / 2), 0, H + RH + 0.06, -D / 2);
  for (const s of [-1, 1]) ball("tile", 0.15, s * (W / 2 + 0.3), H + RH + 0.12, -D / 2);
  // mái hiên trước 1,6 m trên 2 cột gỗ
  const ah = 2.6,
    al = 2.15,
    AL = 1.75,
    aa = Math.atan2(ah - al, AL);
  const porchL = AL + 0.25;
  tileSlope(K, ["tile", "tileRib"], v(0, (ah + al) / 2 + 0.05 + (porchL / 2) * Math.sin(aa), AL / 2 - (porchL / 2) * Math.cos(aa)), v(0, -Math.sin(aa), Math.cos(aa)), v(1, 0, 0), porchL, W + 0.5);
  for (const s of [-1, 1]) B("wood", 0.12, al, 0.12, s * (W / 2 - 0.15), al / 2, AL - 0.15);
  B("wood", W, 0.12, 0.12, 0, al, AL - 0.15);
  // cánh cửa gỗ xếp mở sát 2 bên
  for (const s of [-1, 1])
    for (const i of [0, 1]) {
      const g = box(0.5, 2.3, 0.05);
      put("wood", g, s * (W / 2 - 0.1 + 0.05 + i * 0.12), 1.2, 0.2 + i * 0.42, 0, s * (i ? -1.3 : -1.0));
    }
  // kệ sau: 3 tầng, bao trắng, hũ, rổ
  for (const y of [0.9, 1.5, 2.1]) B("wood", W - 0.6, 0.05, 0.42, 0, y, -D + 0.38);
  for (const s of [-1, 0, 1]) B("woodDark", 0.06, 2.2, 0.42, s * (W / 2 - 0.35), 1.1, -D + 0.38);
  for (let i = 0; i < 4; i++) B("sackWhite", 0.4, 0.18, 0.3, -1.2 + (i % 2) * 0.42, 1.02 + Math.floor(i / 2) * 0.6, -D + 0.38);
  for (let i = 0; i < 3; i++) cyl(i ? "red" : "woodDark", 0.08, 0.08, 0.22, 0.3 + i * 0.25, 1.64, -D + 0.38);
  B("sackGreen", 0.45, 0.3, 0.32, 0.9, 1.08, -D + 0.38);
  cyl("burlap", 0.2, 0.16, 0.2, 1.2, 2.22, -D + 0.38);
  // quầy gỗ + kệ dưới
  B("wood", 3.3, 0.07, 0.75, 0, 0.86, 0.55);
  B("woodDark", 3.3, 0.05, 0.6, 0, 0.3, 0.55);
  for (const sx of [-1.55, 1.55]) for (const sz of [0.25, 0.85]) B("woodDark", 0.07, 0.86, 0.07, sx, 0.43, sz);
  // 3 bao hạt mở miệng: đen / vàng / đỏ
  (["grainBlack", "grainYellow", "grainRed"] as const).forEach((g, i) => {
    const x = -1.25 + i * 0.45;
    cyl("burlap", 0.2, 0.22, 0.3, x, 1.05, 0.62);
    ball(g, 0.18, x, 1.2, 0.62, 0.45);
  });
  // khay gói hạt giống, bảng bìa, cân đĩa, phích + chén trà
  B("wood", 0.6, 0.1, 0.36, 0.3, 0.95, 0.6);
  for (let i = 0; i < 3; i++) B(i === 1 ? "red" : "white", 0.15, 0.2, 0.02, 0.12 + i * 0.18, 1.05, 0.6, 0);
  put("card", box(0.5, 0.35, 0.03), 1.15, 1.06, 0.75, -0.25);
  B("woodDark", 0.04, 0.55, 0.04, -0.05, 1.17, 0.32);
  B("woodDark", 0.7, 0.04, 0.04, -0.05, 1.42, 0.32);
  for (const s of [-1, 1]) {
    rod("steel", v(-0.05 + s * 0.33, 1.42, 0.32), v(-0.05 + s * 0.33, 1.2, 0.32), 0.006);
    cyl("steel", 0.13, 0.08, 0.04, -0.05 + s * 0.33, 1.19, 0.32);
  }
  cyl("red", 0.07, 0.07, 0.3, -1.6, 1.05, 0.45);
  cyl("white", 0.04, 0.03, 0.06, -1.42, 0.93, 0.6);
  // bao phân xanh trắng chồng cạnh quầy
  for (let i = 0; i < 3; i++) B(i % 2 ? "sackGreen" : "sackWhite", 0.5, 0.22, 0.36, 1.45, 1.0 + i * 0.23, 0.05);
  // ngoài hiên: bao tải chồng, 3 chậu cây con, ghế nhựa tím, cuộn vòi, bình tưới, cuốc dựa tường
  for (let i = 0; i < 3; i++) put("burlap", new THREE.SphereGeometry(0.3, 10, 7).scale(1.3, 0.45, 0.85), -1.9 + (i === 2 ? 0.1 : 0), 0.14 + i * 0.25, 1.15);
  for (let i = 0; i < 3; i++) {
    const x = -1.0 + i * 0.36;
    cyl("clay", 0.13, 0.1, 0.22, x, 0.11, 1.35);
    for (let j = 0; j < 3; j++) put("leaf", new THREE.SphereGeometry(0.08, 6, 4).scale(1, 0.35, 1.8), x, 0.32, 1.35, 0.5, (j / 3) * Math.PI * 2, 0);
  }
  stool("purple", 0.35, 1.3);
  for (let i = 0; i < 3; i++) put("hose", new THREE.TorusGeometry(0.28 - i * 0.02, 0.035, 6, 18).rotateX(Math.PI / 2), 1.15, 0.04 + i * 0.07, 1.35);
  cyl("steel", 0.15, 0.17, 0.3, 1.8, 0.15, 1.25);
  rod("steel", v(1.9, 0.18, 1.3), v(2.15, 0.42, 1.45), 0.02);
  rod("wood", v(2.15, 0.05, 0.75), v(2.08, 1.55, 0.4), 0.025);
  B("steel", 0.18, 0.22, 0.02, 2.15, 0.12, 0.78);
  return finish();
}

function buildTin() {
  const { put, B, cyl, stool, rod, basket, crate, finish, box } = kit(83);
  const W = 3.5,
    D = 2.5,
    HF = 2.6,
    HB = 2.15;
  B("floor", W + 0.3, 0.06, D + 0.4, 0, 0.03, -D / 2);
  // cột tre 4 góc + xà trước/sau + giằng chéo
  for (const s of [-1, 1]) {
    rod("bamboo", v(s * W / 2, 0, 0), v(s * W / 2, HF, 0), 0.06, { nodePart: "bambooNode" });
    rod("bamboo", v(s * W / 2, 0, -D), v(s * W / 2, HB, -D), 0.06, { nodePart: "bambooNode" });
    rod("bamboo", v(s * W / 2, HF - 0.05, 0), v(s * W / 2, HB - 0.05, -D), 0.045);
    rod("bamboo", v(s * W / 2, HF - 0.5, 0), v(s * (W / 2 - 0.45), HF - 0.05, 0), 0.03);
  }
  rod("bamboo", v(-W / 2 - 0.15, HF - 0.05, 0), v(W / 2 + 0.15, HF - 0.05, 0), 0.05, { nodePart: "bambooNode" });
  rod("bamboo", v(-W / 2 - 0.15, HB - 0.05, -D), v(W / 2 + 0.15, HB - 0.05, -D), 0.05);
  // mái tôn xanh dốc ra sau, chìa 0,35 m mỗi phía
  const ra = Math.atan2(HF - HB, D),
    RL = Math.hypot(D, HF - HB) + 0.7;
  put("roofBlue", corrugated(W + 0.5, RL), 0, (HF + HB) / 2 + 0.05, -D / 2, ra);
  // vách tôn xám sau + hông phải; hông trái để trống cho thấy sọt rau từ ngõ
  put("sheet", corrugated(W, HB).rotateX(Math.PI / 2), 0, HB / 2, -D + 0.04);
  for (const s of [1]) put("sheet", corrugated(D, HB).rotateX(Math.PI / 2).rotateY(Math.PI / 2), s * (W / 2 - 0.04), HB / 2, -D / 2);
  // bảng đen giá + dây túi ni lông đỏ
  B("woodDark", 1.15, 0.65, 0.04, -0.4, 1.75, -D + 0.1);
  B("board", 1.05, 0.55, 0.05, -0.4, 1.75, -D + 0.1);
  rod("woodDark", v(0.35, 1.95, -D + 0.12), v(1.15, 1.95, -D + 0.12), 0.006);
  for (let i = 0; i < 3; i++) put("red", new THREE.SphereGeometry(0.09, 7, 5).scale(1, 1.6, 0.6), 0.5 + i * 0.25, 1.78, -D + 0.14);
  // trái: sọt chồng, rổ + két rau củ 2 tầng
  for (let i = 0; i < 4; i++) basket(-1.4, i * 0.24, -D + 0.4, 0.27);
  crate(-1.35, 0, -0.5, "corn");
  basket(-0.85, 0, -0.35, 0.26, "starfruit");
  crate(-1.35, 0, -1.1, "tomato");
  crate(-0.8, 0, -1.4, "cabbage");
  basket(-1.3, 0.26, -1.1, 0.24, "tomato");
  crate(-0.8, 0.26, -1.4, "cabbage");
  basket(-0.25, 0, -1.6, 0.24, "carrot");
  // cân bàn giữa lán
  B("steel", 0.6, 0.1, 0.5, 0.05, 0.05, -0.7);
  rod("steel", v(0.05, 0.1, -0.9), v(0.05, 1.0, -0.9), 0.025);
  B("white", 0.3, 0.22, 0.08, 0.05, 1.1, -0.9);
  // bàn gỗ + sổ + máy tính, ghế tựa; ghế đẩu đỏ phía trước
  B("wood", 0.9, 0.05, 0.55, 0.95, 0.75, -1.1);
  for (const sx of [-0.4, 0.4]) for (const sz of [-0.22, 0.22]) B("woodDark", 0.05, 0.75, 0.05, 0.95 + sx, 0.37, -1.1 + sz);
  B("white", 0.32, 0.02, 0.24, 0.85, 0.79, -1.05);
  B("board", 0.12, 0.03, 0.17, 1.2, 0.79, -1.05);
  B("woodDark", 0.4, 0.04, 0.4, 0.95, 0.45, -1.65);
  B("woodDark", 0.4, 0.5, 0.04, 0.95, 0.7, -1.85);
  stool("stool", ...TIN_SHOP_STOOL);
  // xe ba gác cạnh lán: thùng gỗ khung xanh trên 2 bánh sau, đầu xe máy phía trước
  const tx = W / 2 + 0.65;
  B("trikeBlue", 0.95, 0.06, 1.3, tx, 0.5, -1.0);
  for (const s of [-1, 1]) B("wood", 0.04, 0.3, 1.3, tx + s * 0.46, 0.68, -1.0);
  B("wood", 0.95, 0.3, 0.04, tx, 0.68, -1.63);
  B("wood", 0.95, 0.3, 0.04, tx, 0.68, -0.37);
  const wheel = (x: number, z: number, r: number) => {
    put("tyre", new THREE.TorusGeometry(r, 0.06, 6, 16).rotateY(Math.PI / 2), x, r + 0.04, z);
    put("steel", new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.05, 10).rotateZ(Math.PI / 2), x, r + 0.04, z);
  };
  for (const s of [-1, 1]) wheel(tx + s * 0.55, -1.2, 0.26);
  wheel(tx, 0.55, 0.26);
  rod("trikeBlue", v(tx, 0.45, -0.4), v(tx, 0.55, 0.1), 0.05);
  rod("steel", v(tx, 0.3, 0.55), v(tx, 1.0, 0.4), 0.025);
  rod("tyre", v(tx - 0.33, 1.02, 0.38), v(tx + 0.33, 1.02, 0.38), 0.018);
  put("trikeBlue", new THREE.SphereGeometry(0.15, 9, 7).scale(0.9, 0.7, 1.4), tx, 0.72, 0.05);
  put("tyre", box(0.24, 0.08, 0.4), tx, 0.72, -0.22);
  cyl("white", 0.07, 0.07, 0.05, tx, 0.95, 0.47);
  basket(tx - 0.2, 0.53, -1.25, 0.24, "tomato");
  basket(tx + 0.2, 0.53, -0.75, 0.24, "cabbage");
  return finish();
}

/** Biển hiệu gỗ vẽ tay: tên tiệm + hình trang trí (đồi lúa cho tiệm vật tư, rổ rau cho lán thu mua). */
function signTexture(title: string, sub: string, art: "rice" | "veg") {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = art === "rice" ? "#c79a5e" : "#2f5a7a";
  g.fillRect(0, 0, 512, 128);
  g.strokeStyle = art === "rice" ? "#6b4a2c" : "#e9e2d2";
  g.lineWidth = 10;
  g.strokeRect(5, 5, 502, 118);
  if (art === "rice") {
    for (const [y, col] of [[96, "#7fb24a"], [108, "#4f8f3a"]] as const) {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(14, 118);
      g.quadraticCurveTo(200, y - 30, 420, y);
      g.lineTo(420, 118);
      g.fill();
    }
    g.strokeStyle = g.fillStyle = "#e3b737";
    g.lineWidth = 4;
    for (let i = 0; i < 3; i++) {
      g.beginPath();
      g.moveTo(430 + i * 20, 112);
      g.quadraticCurveTo(440 + i * 20, 40, 465 + i * 20, 26);
      g.stroke();
      for (let j = 0; j < 6; j++) g.fillRect(444 + i * 20 + j * 3, 40 + j * 9, 8, 4);
    }
  } else
    for (const [x, col] of [[440, "#d8352a"], [470, "#9cc95a"], [455, "#e8762a"]] as const) {
      g.fillStyle = col;
      g.beginPath();
      g.arc(x, 62, 16, 0, Math.PI * 2);
      g.fill();
    }
  g.textAlign = "center";
  g.fillStyle = art === "rice" ? "#3a2412" : "#fff4d8";
  g.font = "800 42px 'Be Vietnam Pro', sans-serif";
  g.fillText(title, 220, 56, 400);
  g.font = "600 27px 'Be Vietnam Pro', sans-serif";
  g.fillText(sub, 220, 94, 400);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Bảng hiệu: Chú Sáu dựng trên mái trước nhô quá nóc; Anh Tín đặt trên xà trước, nhô trên mép mái tôn
const SIGN = {
  sau: { title: "VẬT TƯ NÔNG NGHIỆP", sub: "Chú Sáu · giống · phân · thức ăn", art: "rice", pos: [0, 3.8, -0.6], w: 2.6, leg: 0.6 },
  tin: { title: "THU MUA NÔNG SẢN", sub: "Anh Tín · rau củ · trái cây", art: "veg", pos: [0, 3.1, 0.12], w: 2.4, leg: 0.6 },
} as const;

const BUILD = { sau: buildSau, tin: buildTin };
// bóng điện: vị trí trong hệ mặt tiền +z
// cột đèn cạnh mặt tiền (mép ngõ, phía không có xe ba gác), cần đèn vươn về phía quầy
const POLE: Record<keyof typeof BUILD, [number, number]> = { sau: [-2.5, 1.6], tin: [-2.1, 0.6] };
const POLE_H = 3.6;
// Mặt tiền tiệm/lán cách NPC bao xa về phía nhà (+z): quầy ngay sau lưng, mép hiên chạm mép ngõ
export const SHOP_BACK: Record<keyof typeof BUILD, number> = { sau: 2.2, tin: 1.4 };
/** Chân cột đèn trong toạ độ thế giới (tiệm xoay π quanh điểm neo): cột đứng sát mép ngõ nên cần chặn va chạm. */
export const SHOP_POLES = (Object.keys(BUILD) as (keyof typeof BUILD)[]).map((id) => {
  const [nx, , nz] = FARM_NPCS[id].position;
  return [nx - POLE[id][0], nz + SHOP_BACK[id] - POLE[id][1]] as const;
});
const BULB: Record<keyof typeof BUILD, [number, number, number]> = { sau: [0, 2.1, 0.9], tin: [0.1, 2.25, -0.4] };

export function Shop({ id, night = 0 }: { id: keyof typeof BUILD; night?: number }) {
  const geos = useMemo(BUILD[id], [id]);
  useDispose(geos, (parts) => parts.forEach(([, geometry]) => geometry.dispose()));
  const meshRefs = useRef<(THREE.Mesh | null)[]>([]);
  useDisposeMeshes(() => meshRefs.current);
  const sg = SIGN[id];
  const sign = useMemo(() => signTexture(sg.title, sg.sub, sg.art), [sg]);
  useDispose(sign, (sign) => sign.dispose());
  const k = lampLevel(night);
  const [bx, by, bz] = BULB[id];
  const [px, pz] = POLE[id];
  const target = useMemo(() => {
    const o = new THREE.Object3D();
    o.position.set(0, 0, pz + 1.2); // rọi xuống trước quầy (chỗ NPC + người chơi đứng), mái hiên không chắn
    return o;
  }, [pz]);
  return (
    <group>
      {geos.map(([p, g], index) => (
        <mesh key={p} ref={(mesh) => { meshRefs.current[index] = mesh; }} geometry={g} dispose={null} castShadow receiveShadow>
          <meshStandardMaterial vertexColors map={SURFACES[p] ? surfaceTexture(SURFACES[p]) : null} flatShading={p === "tile"} roughness={p === "steel" ? 0.45 : 0.85} metalness={p === "steel" ? 0.5 : 0} side={DOUBLE.includes(p) ? THREE.DoubleSide : THREE.FrontSide} />
        </mesh>
      ))}
      {(
        // nhô cao để từ ngõ nhìn lên vẫn thấy; mặt biển quay lưng về nắng nên ban ngày cũng tự sáng nhẹ
        <group position={sg.pos as unknown as [number, number, number]}>
          <mesh>
            <boxGeometry args={[sg.w, sg.w / 4, 0.06]} />
            <meshStandardMaterial map={sign} roughness={0.8} emissive="#ffffff" emissiveMap={sign} emissiveIntensity={Math.max(0.35, k * 0.6)} />
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * (sg.w / 2 - 0.2), -sg.leg / 2 - 0.15, -0.05]}>
              <boxGeometry args={[0.07, sg.leg, 0.07]} />
              <meshStandardMaterial color="#6b4a2c" />
            </mesh>
          ))}
        </group>
      )}
      <mesh position={[bx, by + 0.2, bz]}>
        <cylinderGeometry args={[0.005, 0.005, 0.4, 4]} />
        <meshStandardMaterial color="#222" />
      </mesh>
      <mesh position={[bx, by, bz]}>
        <sphereGeometry args={[0.07, 10, 8]} />
        <meshStandardMaterial color="#fff6dc" emissive="#ffd890" emissiveIntensity={0.1 + k * 10} />
      </mesh>
      {k > 0 && <pointLight position={[bx, by - 0.1, bz]} color="#ffd29a" intensity={k * 60} distance={9} decay={2} />}
      <mesh position={[px, POLE_H / 2, pz]} castShadow>
        <cylinderGeometry args={[0.06, 0.09, POLE_H, 8]} />
        <meshStandardMaterial color="#5d5d58" roughness={0.6} />
      </mesh>
      <mesh position={[px + 0.45, POLE_H - 0.05, pz]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.025, 0.025, 0.9, 6]} />
        <meshStandardMaterial color="#5d5d58" />
      </mesh>
      <mesh position={[px + 0.9, POLE_H - 0.15, pz]}>
        <coneGeometry args={[0.22, 0.18, 12, 1, true]} />
        <meshStandardMaterial color="#3f4a3c" side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[px + 0.9, POLE_H - 0.25, pz]}>
        <sphereGeometry args={[0.09, 10, 8]} />
        <meshStandardMaterial color="#fff6dc" emissive="#ffd890" emissiveIntensity={0.1 + k * 12} />
      </mesh>
      {k > 0 && (
        <>
          <primitive object={target} />
          <spotLight position={[px + 0.9, POLE_H - 0.3, pz]} target={target} color="#ffdcaa" intensity={k * 250} distance={14} angle={0.95} penumbra={0.6} decay={2} />
        </>
      )}
    </group>
  );
}
