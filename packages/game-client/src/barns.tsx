// Chuồng bò (mái ngói cũ, khung gỗ, sân rào) + chuồng lợn (mái rơm cũ, tường gạch quét vôi bong) dựng theo bảng 4 góc
// .img2threejs/cow_barn_reference.png, pig_sty_reference.png. Hệ "mặt tiền nhìn +z", gốc ở giữa chân chuồng.
// Bản low-poly cách điệu, cũ: gỗ bạc màu lệch tông, rêu trên mái/chân tường, ngói xô lệch, vôi bong lộ gạch, vũng bùn.
import { useMemo } from "react";
import * as THREE from "three/webgpu";
import { E, makeKit } from "./kit";

const COLORS = {
  wood: "#a8743f",
  woodOld: "#8c6a48",
  woodDark: "#6e4e30",
  tile: "#b8563a",
  tileOld: "#8f4a34",
  tileCap: "#c9a77a",
  moss: "#6f8f3a",
  hay: "#e2b94a",
  dirt: "#b88a5a",
  mud: "#6e4c32",
  puddle: "#7d8a8c",
  stone: "#a7a39a",
  water: "#5fb0c8",
  feed: "#7fae3a",
  grain: "#e0b23a",
  bamboo: "#c9a35a",
  clay: "#8a4a32",
  leaf: "#5f9a34",
  trunk: "#8a9a4a",
  lime: "#e8e2d4",
  limeDirt: "#cfc6b2",
  brick: "#b8604a",
  thatch: "#c9a35a",
  thatchOld: "#a8905a",
  rope: "#c9a060",
  streak: "#4a3a2c",
} as const;
type P = keyof typeof COLORS;
const DOUBLE: P[] = ["leaf", "thatch", "thatchOld"];

/** Chân chuồng trong hệ cục bộ [x0, z0, x1, z1] (gồm sân rào) để chặn người chơi đi xuyên. */
export type BarnKind = "cow" | "pig";
export type BarnTier = 1 | 2 | 3;
// Kích thước theo bậc (sức chứa 4/6/8 con, config livestock): chuồng to dần, chỉ kéo dài khung + thêm cột/máng
const COW_SIZE = { 1: [5.6, 3.2, 3.0], 2: [6.8, 3.4, 3.4], 3: [8.0, 3.6, 3.8] } as const; // rộng lán, sâu lán, sâu sân
/** Chiều sâu sân rào trước lán bò theo bậc (m). */
export const COW_YARD = { 1: COW_SIZE[1][2], 2: COW_SIZE[2][2], 3: COW_SIZE[3][2] } as const;
const PIG_SIZE = { 1: [4.2, 3.6], 2: [5.0, 4.0], 3: [5.8, 4.4] } as const;
/** Chân chuồng trong hệ cục bộ [x0, z0, x1, z1] (gồm sân rào) để chặn người chơi đi xuyên. */
export function barnFoot(kind: BarnKind, tier: BarnTier): [number, number, number, number] {
  if (kind === "cow") {
    const [W, D, Y] = COW_SIZE[tier];
    return [-W / 2 - 0.1, -D / 2 - 0.3, W / 2 + 0.1, D / 2 + Y + 0.1];
  }
  const [W, D] = PIG_SIZE[tier];
  return [-W / 2 - 0.15, -D / 2 - 0.3, W / 2 + 0.15, D / 2 + 0.15];
}

function kit(seed: number) {
  const k = makeKit(COLORS, seed);
  const put = (p: P, g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, tone = 0.1) => k.add(p, g, [x, y, z], E(rx, ry, rz), tone);
  const B = (p: P, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, rz = 0) => put(p, k.box(w, h, d), x, y, z, 0, ry, rz);
  // thanh gỗ cũ: tông lệch mạnh, thỉnh thoảng một thanh thay mới sáng hơn / cũ sẫm hơn
  const plank = (w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, rz = 0) => {
    const r = k.rnd();
    B(r > 0.38 ? "wood" : r < -0.3 ? "woodDark" : "woodOld", w, h, d, x, y, z, ry, rz);
  };
  const post = (x: number, z: number, h: number, r = 0.11) => {
    plank(r * 2, h, r * 2, x, h / 2, z);
    B("stone", r * 2.6, 0.16, r * 2.6, x, 0.08, z); // chân đá kê cột
  };
  // rào gỗ 2 thanh ngang từ a đến b, cột mỗi ~0.8 m; vài cột hơi nghiêng, một thanh võng
  const fence = (ax: number, az: number, bx: number, bz: number, h = 0.9) => {
    const len = Math.hypot(bx - ax, bz - az),
      ry = -Math.atan2(bz - az, bx - ax),
      n = Math.max(1, Math.round(len / 0.8));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      put(k.rnd() > 0.3 ? "woodOld" : "wood", k.box(0.1, h, 0.1), ax + (bx - ax) * t, h / 2, az + (bz - az) * t, k.rnd() * 0.08, 0, k.rnd() * 0.08);
    }
    for (const y of [h * 0.45, h * 0.85]) plank(len, 0.08, 0.05, (ax + bx) / 2, y + k.rnd() * 0.03, (az + bz) / 2, ry, k.rnd() * 0.02);
  };
  const ball = (p: P, r: number, x: number, y: number, z: number, sy = 1) => put(p, new THREE.SphereGeometry(r, 10, 8).scale(1, sy, 1), x, y, z);
  // chum sành: thân phình + miệng
  const jar = (x: number, z: number, s = 1) => {
    put("clay", new THREE.SphereGeometry(0.28 * s, 12, 10).scale(1, 1.15, 1), x, 0.32 * s, z);
    put("clay", new THREE.CylinderGeometry(0.15 * s, 0.17 * s, 0.1 * s, 12), x, 0.66 * s, z);
  };
  // cây chuối: thân + tàu lá dài cong ra ngoài
  const banana = (x: number, z: number, h = 1.6) => {
    put("trunk", new THREE.CylinderGeometry(0.07, 0.11, h, 8), x, h / 2, z);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + k.rnd();
      const leaf = new THREE.SphereGeometry(0.5, 8, 4).scale(0.22, 0.02, 1).translate(0, 0, 0.45);
      put("leaf", leaf, x + Math.sin(a) * 0.05, h - 0.05 + k.rnd() * 0.15, z + Math.cos(a) * 0.05, -0.5 - k.rnd() * 0.4, a, 0, 0.12);
    }
  };
  // mảng rêu bám (bẹt, lốm đốm)
  const moss = (x: number, y: number, z: number, w: number, d: number, rx = 0) => put("moss", new THREE.SphereGeometry(0.5, 8, 4).scale(w, 0.05, d), x, y, z, rx, k.rnd() * 3, 0, 0.15);
  return { ...k, put, B, plank, post, fence, ball, jar, banana, moss };
}

function buildCow(tier: BarnTier) {
  const K = kit(311);
  const { put, B, plank, post, fence, jar, banana, moss } = K;
  const [W, D, YARD] = COW_SIZE[tier],
    H = 2.1; // thân lán
  // ── nền: sân đất trước + nền trong lán
  B("dirt", W + 0.3, 0.04, D + YARD + 0.3, 0, 0.02, YARD / 2);
  for (let i = 0; i < 4 + tier * 2; i++) put("mud", new THREE.CircleGeometry(0.25 + Math.abs(K.rnd()) * 0.25, 10).rotateX(-Math.PI / 2), K.rnd() * (W - 1), 0.045, D / 2 + YARD / 2 + K.rnd() * YARD * 0.8);
  // ── khung: 6 cột + xà đầu cột + chống chéo
  // cột cách nhau ≤ 2,2 m
  const bays = Math.ceil(W / 2.2),
    xs = Array.from({ length: bays + 1 }, (_, i) => -W / 2 + (i * W) / bays);
  for (const x of xs) for (const z of [-D / 2, D / 2]) post(x, z, H);
  for (const z of [-D / 2, D / 2]) plank(W + 0.3, 0.16, 0.16, 0, H, z);
  for (const x of [-W / 2, W / 2]) plank(0.16, 0.164, D + 0.3, x, H, 0);
  for (const x of [-W / 2 + 0.35, W / 2 - 0.35]) plank(0.08, 0.7, 0.08, x, H - 0.3, D / 2, 0, x < 0 ? -0.75 : 0.75);
  // ── vách sau + 2 vách hông: ván ngang thưa, nửa dưới
  for (let y = 0.3; y < 1.5; y += 0.32) {
    plank(W, 0.14, 0.05, 0, y, -D / 2 + 0.06);
    for (const x of [-W / 2 + 0.06, W / 2 - 0.06]) plank(0.05, 0.14, D, x, y, 0);
  }
  // vách ván đứng phía trong vách sau (che kín nửa trên lán)
  for (let x = -W / 2 + 0.2; x < W / 2; x += 0.24) plank(0.22, 1.6, 0.03, x, 1.3, -D / 2 + 0.02);
  // ── mái ngói 2 dốc, nóc dọc trục x
  const over = 0.45, rise = 1.0, run = D / 2 + over, ang = Math.atan2(rise, run), slope = Math.hypot(run, rise);
  for (const s of [-1, 1]) {
    // tấm mái lót + hàng ngói ống chạy xuôi dốc
    const q = E(s * ang, 0, 0);
    const cz = (s * run) / 2, cy = H + rise - rise / 2 + 0.12;
    put("woodDark", K.box(W + 0.9, 0.06, slope), 0, cy - 0.05, cz, q.x);
    let i = 0;
    for (let x = -W / 2 - 0.4; x <= W / 2 + 0.4; x += 0.24, i++) {
      const old = K.rnd() > 0.15;
      const shove = K.rnd() > 0.42 ? K.rnd() * 0.12 : 0; // vài viên xô lệch
      const tile = new THREE.CylinderGeometry(0.12, 0.12, slope + 0.05, 8, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).scale(1, 0.5, 1);
      put(old ? "tileOld" : "tile", tile, x, cy + 0.02, cz + s * shove, q.x, 0, 0, 0.14);
    }
    // hàng ngói chồng nối tiếp xuôi dốc: gờ ngang mỗi ~0,34 m (mép viên trên đè viên dưới)
    for (let u = -slope / 2 + 0.34; u < slope / 2 - 0.1; u += 0.34)
      for (let x = -W / 2 - 0.4; x <= W / 2 + 0.4; x += 0.24)
        put(K.rnd() > 0.2 ? "tileOld" : "tile", new THREE.SphereGeometry(0.12, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.35, 0.45), x, cy + 0.07 - u * Math.sin(ang), cz + s * u * Math.cos(ang), s * ang, 0, 0, 0.14);
    // gờ diềm mép mái + vệt ố dưới mái
    put("tileCap", K.box(W + 1, 0.1, 0.12), 0, H + 0.05, s * (run - 0.02));
    for (let x = -W / 2 + 0.3; x < W / 2; x += 0.9 + K.rnd() * 0.5) B("streak", 0.04, 0.25, 0.02, x, H - 0.12, s * (D / 2 + 0.09));
    // rêu trên mái
    for (let j = 0; j < 9; j++) K.moss(K.rnd() * W, cy + 0.11, cz + K.rnd() * slope * 0.6, 0.12 + Math.abs(K.rnd()) * 0.16, 0.1, q.x);
  }
  // bờ nóc + 2 khối đầu nóc vuông
  put("tileCap", new THREE.CylinderGeometry(0.13, 0.13, W + 0.9, 10).rotateZ(Math.PI / 2), 0, H + rise + 0.15, 0);
  for (const s of [-1, 1]) {
    B("tileCap", 0.32, 0.36, 0.32, s * (W / 2 + 0.42), H + rise + 0.22, 0);
    moss(s * (W / 2 + 0.42), H + rise + 0.41, 0, 0.3, 0.3);
    // ván gió đầu hồi
    for (const t of [-1, 1]) put("woodOld", K.box(0.08, 0.14, slope + 0.1), s * (W / 2 + 0.45), H + rise / 2 + 0.08, (t * run) / 2, t * ang);
  }
  // tam giác đầu hồi (khung chữ A + thanh giữa)
  for (const s of [-1, 1]) {
    put("woodOld", K.box(0.1, rise + 0.1, 0.1), s * (W / 2), H + rise / 2, 0);
    plank(0.08, 0.08, D, s * (W / 2), H + 0.45, 0);
  }
  // ── bên trong: rơm 2 bên, máng ăn gỗ, máng nước đá, mành tre, đèn nón, nón lá treo
  // rơm 2 góc trong, máng ăn gỗ dài theo lán (mỗi 2 con 1 máng), máng nước đá ở đầu trái
  for (const s2 of [-1, 1]) {
    const hx = s2 * (W / 2 - 0.6);
    B("hay", 0.8, 0.45, 0.6, hx, 0.245, -D / 2 + 0.5);
    B("hay", 0.8, 0.45, 0.6, hx + s2 * -0.15, 0.68, -D / 2 + 0.5);
    if (tier > 1) B("hay", 0.8, 0.45, 0.6, hx - s2 * 0.85, 0.245, -D / 2 + 0.45);
  }
  const TL = W - 2.4;
  const tz = D / 2 - 0.65;
  B("woodOld", TL, 0.1, 0.42, 0.3, 0.5, tz);
  for (let x = -TL / 2 + 0.3; x <= TL / 2; x += 1.6) B("woodDark", 0.1, 0.5, 0.36, x, 0.25, tz);
  for (const s2 of [-1, 1]) B("woodOld", TL, 0.18, 0.06, 0.3, 0.64, tz + s2 * 0.2);
  B("stone", 0.8, 0.36, 0.5, -W / 2 + 0.75, 0.18, tz + 0.1);
  B("water", 0.64, 0.02, 0.34, -W / 2 + 0.75, 0.355, tz + 0.1);
  B("bamboo", 1.5, 0.45, 0.03, -0.6, H - 0.3, D / 2 - 0.05);
  put("bamboo", new THREE.ConeGeometry(0.2, 0.18, 12, 1, true), W / 2 - 1.2, H - 0.45, 0.3);
  put("bamboo", new THREE.ConeGeometry(0.22, 0.12, 14), -W / 2 - 0.13, 1.55, D / 2 - 0.2, 0, 0, Math.PI / 2);
  // ── sân: rào 3 phía, cổng 2 cánh giữa mặt trước (cánh phải hé mở)
  const YD = D / 2 + YARD;
  for (const s of [-1, 1]) fence(s * (W / 2 + 0.05), D / 2, s * (W / 2 + 0.05), YD);
  fence(-W / 2 - 0.05, YD, -0.55, YD);
  fence(0.55, YD, W / 2 + 0.05, YD);
  for (const s of [-1, 1]) {
    plank(0.12, 1.0, 0.12, s * 0.55, 0.5, YD);
    B("streak", 0.05, 0.12, 0.05, s * 0.5, 0.75, YD + 0.06); // bản lề sắt
  }
  for (const y of [0.3, 0.75]) plank(0.5, 0.08, 0.05, -0.27, y, YD);
  put("woodOld", K.box(0.08, 0.95, 0.06), -0.06, 0.48, YD, 0, 0, 0.0);
  for (const y of [0.3, 0.75]) plank(0.5, 0.08, 0.05, 0.3, y, YD + 0.12, -0.35);
  // ── đồ quanh chuồng
  jar(W / 2 + 0.45, D / 2 - 0.2);
  banana(-W / 2 - 0.5, -0.2, 1.5);
  // rêu chân cột + bụi cỏ quanh rào
  // bụi cỏ mọc lún phún quanh chân rào sân
  for (let i = 0; i < 14; i++) {
    const side = K.rnd() > 0 ? 1 : -1,
      gx = i < 7 ? side * (W / 2 + 0.1) : K.rnd() * W,
      gz = i < 7 ? D / 2 + Math.abs(K.rnd()) * 3.6 : D / 2 + 2.05;
    for (let j = 0; j < 4; j++) put("leaf", new THREE.ConeGeometry(0.025, 0.2 + Math.abs(K.rnd()) * 0.12, 3).translate(0, 0.1, 0), gx + K.rnd() * 0.12, 0.04, gz + K.rnd() * 0.12, K.rnd() * 0.5, K.rnd() * 3, K.rnd() * 0.5, 0.15);
  }
  return K.finish();
}

function buildPig(tier: BarnTier) {
  const K = kit(733);
  const { put, B, plank, post, jar, banana, moss } = K;
  const [W, D] = PIG_SIZE[tier],
    WH = 0.9,
    T = 0.18;
  // ── nền bùn + vũng nước
  B("mud", W, 0.04, D, 0, 0.02, 0);
  for (let i = 0; i < 4; i++) put("puddle", new THREE.CircleGeometry(0.18 + Math.abs(K.rnd()) * 0.2, 12).rotateX(-Math.PI / 2), K.rnd() * 2, 0.045, 0.3 + K.rnd() * 1.6);
  put("puddle", new THREE.CircleGeometry(0.35, 12).rotateX(-Math.PI / 2).scale(1.4, 1, 1), 0.2, 0.012, D / 2 + 0.35);
  // ── tường gạch quét vôi: 3 mặt + 2 đoạn trước chừa cổng; vôi bong lộ mảng gạch đỏ, chân tường ố + rêu
  const wall = (len: number, x: number, z: number, ry: number) => {
    put("lime", K.box(len, WH, T), x, WH / 2, z, 0, ry, 0, 0.05);
    put("limeDirt", K.box(len + 0.01, 0.22, T + 0.01), x, 0.11, z, 0, ry, 0, 0.05);
    const ax = Math.cos(ry), az = -Math.sin(ry);
    for (let i = 0; i < Math.round(len * 1.6); i++) {
      const t = K.rnd() * (len - 0.4),
        y = 0.25 + Math.abs(K.rnd()) * (WH - 0.4);
      for (const side of [-1, 1]) {
        const nx = -az * side * (T / 2 + 0.006),
          nz = ax * side * (T / 2 + 0.006);
        for (let b = 0; b < 3; b++) put("brick", K.box(0.2, 0.07, 0.012), x + ax * (t + (b % 2) * 0.1) + nx, y + b * 0.09, z + az * (t + (b % 2) * 0.1) + nz, 0, ry, 0, 0.12);
      }
    }
    for (let i = 0; i < len * 3; i++) moss(x + ax * K.rnd() * len, 0.06, z + az * K.rnd() * len, 0.18, 0.12);
    // gạch đá đậy đầu tường
    put("stone", K.box(len + 0.04, 0.06, T + 0.06), x, WH + 0.03, z, 0, ry, 0, 0.08);
  };
  wall(W, 0, -D / 2, 0);
  for (const s of [-1, 1]) wall(D, s * (W / 2), 0, Math.PI / 2);
  const gw = 0.75;
  for (const s of [-1, 1]) wall((W - gw) / 2, s * (gw / 2 + (W - gw) / 4), D / 2, 0);
  for (const [x, z] of [[-W / 2, -D / 2], [W / 2, -D / 2], [-W / 2, D / 2], [W / 2, D / 2], [-gw / 2, D / 2], [gw / 2, D / 2]] as const)
    B("lime", T + 0.08, WH + 0.14, T + 0.08, x, (WH + 0.14) / 2, z);
  // cổng gỗ nan đứng buộc dây
  for (let x = -gw / 2 + 0.08; x < gw / 2 - 0.04; x += 0.12) plank(0.08, 0.8 + (Math.round(x * 10) % 2) * 0.06, 0.05, x, 0.45, D / 2);
  for (const y of [0.25, 0.65]) plank(gw - 0.06, 0.07, 0.05, 0, y, D / 2 + 0.05);
  for (const s of [-1, 1]) for (const y of [0.25, 0.65]) put("rope", new THREE.TorusGeometry(0.06, 0.018, 6, 10), s * (gw / 2 - 0.02), y, D / 2 + 0.03, 0, Math.PI / 2, 0);
  // ── khung cột + song gỗ phía trên tường sau/hông (nửa sau chuồng có mái)
  const ZF = 0.15, H = 1.95;
  const pb = Math.ceil(W / 2.2);
  for (let i = 0; i <= pb; i++) {
    const px = -W / 2 + (i * W) / pb;
    for (const z of [-D / 2, ZF]) {
      // Cột nằm trên tường gạch bắt đầu từ mũ đá (WH + 0.05) để không trùng mặt với lớp vôi và không thò chân đá
      if (z === -D / 2 || i === 0 || i === pb) plank(0.16, H - WH - 0.05, 0.16, px, (H + WH + 0.05) / 2, z);
      else post(px, z, H, 0.09);
    }
  }
  for (const z of [-D / 2, ZF]) plank(W + 0.2, 0.12, 0.12, 0, H, z);
  for (const x of [-W / 2, W / 2]) plank(0.12, 0.124, ZF + D / 2 + 0.2, x, H, (ZF - D / 2) / 2);
  for (const y of [1.2, 1.55]) plank(W, 0.08, 0.06, 0, y, -D / 2);
  for (let x = -W / 2 + 0.55; x < W / 2 - 0.3; x += 0.55) plank(0.07, H - WH, 0.06, x, (H + WH) / 2, -D / 2);
  for (const s of [-1, 1])
    for (const y of [1.2, 1.55]) plank(0.06, 0.08, ZF + D / 2, s * (W / 2), y, (ZF - D / 2) / 2);
  // ── mái rơm 2 dốc: lớp rơm dày + tua rơm lởm chởm ở mép, mảng vá ván, cây nóc buộc dây
  const zc = (ZF - D / 2) / 2, half = (ZF + D / 2) / 2 + 0.45, rise = 0.85, ang = Math.atan2(rise, half), slope = Math.hypot(half, rise);
  for (const s of [-1, 1]) {
    const cy = H + rise / 2 + 0.1,
      cz = zc + (s * half) / 2;
    // 4 lớp rơm chồng bậc thang, mỗi lớp chia đoạn đậm nhạt (rơm cũ thâm mưa) + tua rủ lởm chởm ở mép mỗi lớp
    put("thatchOld", K.box(W + 0.85, 0.12, slope), 0, cy - 0.04, cz, s * ang, 0, 0, 0.06);
    const C = 4;
    for (let c = 0; c < C; c++) {
      const u = -slope / 2 + ((c + 0.5) / C) * slope,
        y = cy + 0.06 - u * Math.sin(ang) + (C - c) * 0.015,
        z = cz + s * u * Math.cos(ang);
      for (let x = -W / 2 - 0.45; x < W / 2 + 0.45; ) {
        const w = Math.min(0.4 + Math.abs(K.rnd()) * 0.7, W / 2 + 0.45 - x);
        put(K.rnd() > -0.3 ? "thatch" : "thatchOld", K.box(w, 0.11, slope / C + 0.14), x + w / 2, y, z, s * ang + K.rnd() * 0.04, 0, K.rnd() * 0.03, 0.14);
        x += w;
      }
      const ue = u + slope / C / 2 + 0.05;
      for (let x = -W / 2 - 0.4; x <= W / 2 + 0.4; x += 0.11) {
        const h = 0.08 + Math.abs(K.rnd()) * (c === C - 1 ? 0.22 : 0.1);
        put(K.rnd() > 0.2 ? "thatch" : "thatchOld", new THREE.ConeGeometry(0.06, h, 3).rotateX(Math.PI), x + K.rnd() * 0.05, cy + 0.04 - ue * Math.sin(ang) - h / 2 + 0.05, cz + s * ue * Math.cos(ang), s * 0.5, K.rnd() * 2, 0, 0.14);
      }
    }
    for (let j = 0; j < 3; j++) moss(K.rnd() * W, cy + 0.14, cz + K.rnd() * 0.4, 0.3, 0.2, s * ang);
  }
  // mảng vá bằng ván trên mái trước
  for (let i = 0; i < 4; i++) put("woodOld", K.box(0.09, 0.03, 0.45), 0.8 + i * 0.11, H + rise / 2 + 0.26, zc + half / 2 - 0.05, ang);
  put("woodOld", new THREE.CylinderGeometry(0.11, 0.11, W + 1, 10).rotateZ(Math.PI / 2), 0, H + rise + 0.22, zc);
  for (let x = -W / 2; x <= W / 2 + 0.01; x += W / 5) put("rope", new THREE.TorusGeometry(0.12, 0.025, 6, 12), x, H + rise + 0.22, zc, 0, Math.PI / 2, 0);
  // đầu hồi: khung chữ A
  for (const s of [-1, 1]) {
    plank(0.08, rise + 0.1, 0.08, s * (W / 2), H + rise / 2, zc);
    for (const t of [-1, 1]) put("woodOld", K.box(0.07, 0.07, slope), s * (W / 2), H + rise / 2 + 0.05, zc + (t * half) / 2, t * ang);
  }
  // ── bên trong: máng đá đựng cám, xô gỗ, chum
  B("stone", 0.85 + tier * 0.3, 0.3, 0.45, -W / 2 + 0.75 + tier * 0.15, 0.15, -D / 2 + 0.55);
  put("woodOld", new THREE.CylinderGeometry(0.15, 0.12, 0.28, 10), 0.4, 0.16, -D / 2 + 0.4);
  put("rope", new THREE.TorusGeometry(0.15, 0.015, 4, 12), 0.4, 0.24, -D / 2 + 0.4, Math.PI / 2, 0, 0);
  jar(W / 2 - 0.55, -D / 2 + 0.6, 1.1);
  banana(W / 2 + 0.45, -0.6, 1.9);
  return K.finish();
}

/** Chuồng bò / chuồng lợn tĩnh theo bậc (mỗi vật liệu 1 lần vẽ); `rotY` xoay cả chuồng quanh gốc. */
export function Barn({ kind, tier = 1, position, rotY = 0, feedRatio = 0 }: { kind: BarnKind; tier?: BarnTier; position: [number, number, number]; rotY?: number; feedRatio?: number }) {
  const geos = useMemo(() => (kind === "cow" ? buildCow(tier) : buildPig(tier)), [kind, tier]);
  const r = Math.min(1, Math.max(0, feedRatio));
  const [cowW, cowD] = COW_SIZE[tier];
  const [pigW, pigD] = PIG_SIZE[tier];
  return (
    <group position={position} rotation-y={rotY}>
      {geos.map(([p, g]) => (
        <mesh key={p} geometry={g} castShadow={p !== "puddle" && p !== "mud" && p !== "dirt"} receiveShadow>
          <meshStandardMaterial vertexColors roughness={p === "puddle" || p === "water" ? 0.2 : 0.9} side={DOUBLE.includes(p) ? THREE.DoubleSide : THREE.FrontSide} />
        </mesh>
      ))}
      {r > 0 && kind === "cow" && (
        <mesh position={[0.3, 0.58 + 0.07 * r, cowD / 2 - 0.65]} castShadow receiveShadow>
          <boxGeometry args={[cowW - 2.5, 0.04 + 0.12 * r, 0.34]} />
          <meshStandardMaterial color={COLORS.feed} roughness={0.9} />
        </mesh>
      )}
      {r > 0 && kind === "pig" && (
        <mesh position={[-pigW / 2 + 0.75 + tier * 0.15, 0.29 + 0.03 * r, -pigD / 2 + 0.55]} castShadow receiveShadow>
          <boxGeometry args={[0.7 + tier * 0.3, 0.03 + 0.06 * r, 0.3]} />
          <meshStandardMaterial color={COLORS.grain} roughness={0.9} />
        </mesh>
      )}
    </group>
  );
}
