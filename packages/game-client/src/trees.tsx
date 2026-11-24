// Cây dựng bằng code theo bảng thiết kế (.img2threejs/<cây>/reference.png), so ảnh chụp 3 góc ở /lab/asset rồi chỉnh.
// Gốc toạ độ ở chân thân, 1 đơn vị = 1 m. Gộp theo vật liệu qua kit → mỗi cây ~4–6 lần vẽ.
import { useDispose } from "./hooks/use-dispose";
import { Suspense, useMemo, useLayoutEffect, useRef, useCallback } from "react";
import { useTexture } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { E, makeKit, v } from "./kit";

const UP = new THREE.Vector3(0, 1, 0);
const quatFromTo = (dir: THREE.Vector3) => new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize());

/** Ống cong theo đường Bézier bậc 2 (cuống lá, thân chuối cong). */
export const curveTube = (a: THREE.Vector3, c: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, seg = 8, radial = 6) => {
  const curve = new THREE.QuadraticBezierCurve3(a, c, b);
  const geo = new THREE.TubeGeometry(curve, seg, 1, radial, false);
  // Thuôn dần từ r0 ở gốc tới r1 ở ngọn: co từng vòng theo tham số dọc ống
  const pos = geo.getAttribute("position");
  const ring = radial + 1;
  for (let i = 0; i <= seg; i++) {
    const p = curve.getPoint(i / seg);
    const r = r0 + (r1 - r0) * (i / seg);
    for (let k = 0; k < ring; k++) {
      const idx = i * ring + k;
      const x = pos.getX(idx) - p.x,
        y = pos.getY(idx) - p.y,
        z = pos.getZ(idx) - p.z;
      pos.setXYZ(idx, p.x + x * r, p.y + y * r, p.z + z * r);
    }
  }
  geo.computeVertexNormals();
  // UV theo mét cho texture vỏ cây: x quanh ống (số ô nguyên, không lộ đường nối), y dọc ống, 1 ô = 1,2 m
  const len = curve.getLength();
  const around = Math.max(1, Math.round((Math.PI * (r0 + r1)) / 1.2));
  const uv = geo.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * around, (uv.getX(i) * len) / 1.2);
  return geo;
};

/**
 * Cụm tán lá kiểu game stylized: lõi sẫm nhỏ (lộ ra ở khe giữa các chùm như lòng tán tối) + nhiều tấm vuông dán ảnh
 * chùm lá vẽ tay (textures/foliage/leaf_round.png, alpha cắt). Pháp tuyến mỗi đỉnh tấm = hướng từ tâm cụm ra (elipxoit),
 * nên ánh sáng cả cụm chuyển mềm như một khối tròn — đúng cách ảnh mẫu đổ sáng — thay vì lấp lánh từng tấm.
 * `parts.cards` phải là vật liệu tên kết thúc bằng "Cards" để Tree gắn texture lá.
 */
/** Một tấm ảnh vuông cạnh `size` đặt tại gốc, mặt hướng theo `n`, xoay ngẫu nhiên quanh n (hoa cài trên mặt bụi). */
export function card(n: THREE.Vector3, size: number, spin: number) {
  const t0 = Math.abs(n.y) < 0.95 ? v(0, 1, 0).cross(n).normalize() : v(1, 0, 0);
  const b0 = n.clone().cross(t0);
  const t = t0.clone().multiplyScalar(Math.cos(spin)).addScaledVector(b0, Math.sin(spin));
  const b = n.clone().cross(t);
  const h = size / 2;
  const pos: number[] = [],
    nor: number[] = [],
    uvs: number[] = [];
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const) {
    const p = t.clone().multiplyScalar(sx * h).addScaledVector(b, sy * h);
    pos.push(p.x, p.y, p.z);
    nor.push(n.x, n.y, n.z);
    uvs.push((sx + 1) / 2, (sy + 1) / 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  return g;
}

export function foliage<P extends string>(
  add: (part: P, g: THREE.BufferGeometry, pos: THREE.Vector3, rot: THREE.Quaternion, tone?: number) => void,
  rnd: () => number,
  c: THREE.Vector3,
  R: number,
  parts: { core?: P; cards: P },
  flat = 0.65,
  density = 1,
) {
  const id = new THREE.Quaternion();
  // lõi nhỏ (45%) chỉ để lấp khe sâu; to hơn thì lộ thành quả bóng nhẵn giữa các tấm lá
  if (parts.core) add(parts.core, new THREE.IcosahedronGeometry(R * 0.45, 1).scale(1, flat, 1), c, id, 0.06);
  // bụi thấp nhìn gần (chậu, bờ rào) cần dày tấm hơn tán cây cao, không thì lộ lõi
  const n = Math.round((9 + R * R * 5) * density);
  for (let i = 0; i < n; i++) {
    // hướng thiên lên trên: mặt dưới tán thưa tấm hơn, lộ lòng tán tối như ảnh mẫu
    const u = rnd() + 0.5,
      ph = (rnd() + 0.5) * Math.PI * 2;
    const y = 1 - u * 1.85; // phủ cả mặt dưới cụm (thưa hơn mặt trên) để không lộ lõi phẳng
    const rr = Math.sqrt(Math.max(0, 1 - y * y));
    const dir = v(Math.cos(ph) * rr, Math.max(-0.85, y), Math.sin(ph) * rr).normalize();
    const center = c.clone().add(v(dir.x * R * 0.58, dir.y * R * flat * 0.6, dir.z * R * 0.58));
    // khung tấm: pháp tuyến ≈ dir (lệch ngẫu nhiên), xoay quanh pháp tuyến ngẫu nhiên
    const nrm = dir.clone().add(v(rnd() * 0.5, rnd() * 0.5, rnd() * 0.5)).normalize();
    const t0 = Math.abs(nrm.y) < 0.95 ? v(0, 1, 0).cross(nrm).normalize() : v(1, 0, 0);
    const b0 = nrm.clone().cross(t0);
    const ang = (rnd() + 0.5) * Math.PI * 2;
    const t = t0.clone().multiplyScalar(Math.cos(ang)).addScaledVector(b0, Math.sin(ang));
    const b = nrm.clone().cross(t);
    const half = (R * (0.8 + (rnd() + 0.5) * 0.3)) / 2;
    const corners = [
      [-1, -1, 0, 0],
      [1, -1, 1, 0],
      [1, 1, 1, 1],
      [-1, 1, 0, 1],
    ].map(([sx, sy, uu, vv]) => ({ p: center.clone().addScaledVector(t, sx! * half).addScaledVector(b, sy! * half), uv: [uu!, vv!] }));
    const pos: number[] = [],
      nor: number[] = [],
      uvs: number[] = [];
    for (const k of [0, 1, 2, 0, 2, 3]) {
      const q = corners[k]!;
      pos.push(q.p.x - c.x, q.p.y - c.y, q.p.z - c.z);
      // pháp tuyến cầu: từ tâm cụm (đã ép dẹt theo flat) tới đỉnh tấm
      const sn = v((q.p.x - c.x) / R, (q.p.y - c.y) / (R * flat), (q.p.z - c.z) / R).normalize();
      nor.push(sn.x, sn.y, sn.z);
      uvs.push(q.uv[0]!, q.uv[1]!);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    add(parts.cards, g, c, id, 0.14);
  }
}

// ─────────────────────────────── ĐU ĐỦ ───────────────────────────────
// Bảng: cao 4 m, tán 3 m. Thân xám xanh thuôn có sẹo lá hình thoi; 12 cuống tỏa hình ô; phiến lá xẻ 7 thùy răng cưa;
// chùm 9 quả quanh ngọn (2 quả chín cam quay ra mặt trước +z); 2 lá già vàng rủ dưới tán.
const PAPAYA_COLORS = {
  trunk: "#9da36f",
  scar: "#b9b27c",
  petiole: "#93c444",
  leaf: "#7cc23a",
  vein: "#b5df6a",
  oldLeaf: "#e9cf48",
  fruit: "#8cc43c",
  ripe: "#f2a22c",
} as const;

/** Phiến lá đu đủ: 7 thùy xòe ~250°, mỗi thùy có 2 cặp răng; nằm mặt XY, cuống ở gốc toạ độ, thùy giữa hướng +Y. */
function papayaLeafShape(size: number) {
  const s = new THREE.Shape();
  const lobes = 7,
    spread = (250 * Math.PI) / 180;
  const at = (ang: number, r: number) => new THREE.Vector2(Math.sin(ang) * r, Math.cos(ang) * r);
  s.moveTo(0, -0.04 * size);
  for (let i = 0; i < lobes; i++) {
    const c = -spread / 2 + (spread * i) / (lobes - 1);
    const half = spread / (lobes - 1) / 2;
    const len = size * (1 - 0.32 * Math.abs(i - 3) / 3); // thùy giữa dài nhất
    const notch = size * 0.52; // khe giữa 2 thùy: nông để thùy to bản như lá mẫu
    s.lineTo(at(c - half, notch).x, at(c - half, notch).y);
    // mép trái thùy: 2 răng
    for (const [t, w] of [
      [0.68, 0.95],
      [0.86, 0.6],
    ] as const) {
      const p = at(c - half * w, len * t);
      s.lineTo(p.x, p.y);
      const q = at(c - half * (w - 0.2), len * (t + 0.04));
      s.lineTo(q.x, q.y);
    }
    const tip = at(c, len);
    s.lineTo(tip.x, tip.y);
    for (const [t, w] of [
      [0.86, 0.6],
      [0.68, 0.95],
    ] as const) {
      const q = at(c + half * (w - 0.2), len * (t + 0.04));
      s.lineTo(q.x, q.y);
      const p = at(c + half * w, len * t);
      s.lineTo(p.x, p.y);
    }
  }
  s.lineTo(at(spread / 2 + 0.05, size * 0.52).x, at(spread / 2 + 0.05, size * 0.52).y);
  s.lineTo(0, -0.04 * size);
  return s;
}

/**
 * Hướng phiến lá nằm trong mặt XY (thùy chĩa +Y, mặt trước +Z): mặt trước ngửa lên, thùy chĩa ra ngoài theo `yaw`,
 * `tipDown` > 0 rủ đầu lá xuống, < 0 ngửa lên. Mặt trước phải ngửa thì ánh sáng và gân lá mới đúng.
 */
function leafFrame(yaw: number, tipDown: number) {
  return new THREE.Quaternion()
    .setFromAxisAngle(UP, yaw + Math.PI)
    .multiply(new THREE.Quaternion().setFromAxisAngle(v(1, 0, 0), -Math.PI / 2 - tipDown));
}

function buildPapaya() {
  const { add, rnd, finish } = makeKit(PAPAYA_COLORS, 17);
  const TOP = 2.6;

  // Thân: tiện tròn, chân loe nhẹ, thuôn lên ngọn
  const trunk = new THREE.LatheGeometry(
    [
      [0, 0],
      [0.24, 0],
      [0.2, 0.08],
      [0.165, 0.35],
      [0.14, 1.4],
      [0.115, TOP],
      [0, TOP + 0.05],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    12,
  );
  add("trunk", trunk, [0, 0, 0], E(0, 0, 0), 0.03);
  // Sẹo lá hình thoi xếp so le quanh thân, dày dần lên ngọn
  for (let y = 0.25, k = 0; y < TOP - 0.25; y += 0.2, k++) {
    const r = 0.165 - ((0.165 - 0.115) * (y - 0.35)) / (TOP - 0.35);
    for (let j = 0; j < 4; j++) {
      const a = j * (Math.PI / 2) + (k % 2) * (Math.PI / 4);
      add("scar", new THREE.BoxGeometry(0.07, 0.07, 0.01).rotateZ(Math.PI / 4).scale(1, 0.75, 1), [Math.sin(a) * (r + 0.004), y, Math.cos(a) * (r + 0.004)], E(0, a, 0), 0.08);
    }
  }

  // Tán: 12 cuống tỏa ô, tầng trên dốc hơn; cuối cuống là phiến lá ngửa hướng ra ngoài, hơi rủ
  const LEAF = 0.95;
  const leafGeo = new THREE.ShapeGeometry(papayaLeafShape(LEAF), 2);
  const N = 15;
  for (let i = 0; i < N; i++) {
    const yaw = (i / N) * Math.PI * 2 + rnd() * 0.25;
    const tier = i % 3; // 0 trên, 1 giữa, 2 dưới
    const elev = [1.3, 0.85, 0.45][tier]! + rnd() * 0.12;
    const len = [1.05, 1.1, 1.2][tier]!;
    const out = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const a = v(0, TOP - 0.05 - tier * 0.08, 0);
    const b = a.clone().addScaledVector(out, Math.cos(elev) * len).add(v(0, Math.sin(elev) * len, 0));
    const c = a.clone().lerp(b, 0.5).add(v(0, 0.12, 0));
    add("petiole", curveTube(a, c, b, 0.035, 0.018), [0, 0, 0], E(0, 0, 0), 0.06);
    // Phiến: cuống ở b, đầu lá rủ ra ngoài thành vòm như ảnh mẫu (tầng dưới rủ nhiều hơn); ngửa vào trong thì lòng tán tối
    const droop = [-0.15, 0.3, 0.6][tier]! + rnd() * 0.1;
    const q = leafFrame(yaw, droop);
    add("leaf", leafGeo.clone().scale(1 + rnd() * 0.12, 1 + rnd() * 0.12, 1), b, q, 0.1);
    // Gân chính: 7 vệt sáng nằm trên mặt lá, toả từ cuống theo hướng thùy
    for (let k = 0; k < 7; k++) {
      const ang = -((250 * Math.PI) / 180) / 2 + (((250 * Math.PI) / 180) * k) / 6;
      const len2 = LEAF * (1 - (0.32 * Math.abs(k - 3)) / 3) * 0.85;
      const vein = new THREE.PlaneGeometry(0.018, len2).translate(0, len2 / 2, 0.006).rotateZ(-ang);
      add("vein", vein, b, q, 0.05);
    }
  }
  // 2 lá già vàng: cuống gãy rủ xuống, phiến treo gần thẳng đứng dưới chùm quả
  for (const yaw of [1.2, -2.1]) {
    const out = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const a = v(0, TOP - 0.3, 0);
    const b = a.clone().addScaledVector(out, 0.75).add(v(0, -0.15, 0));
    add("petiole", curveTube(a, a.clone().addScaledVector(out, 0.45).add(v(0, 0.1, 0)), b, 0.03, 0.016), [0, 0, 0], E(0, 0, 0), 0.06);
    const q = leafFrame(yaw, 1.05);
    add("oldLeaf", leafGeo.clone().scale(0.75, 0.75, 1), b, q, 0.12);
  }

  // Chùm quả: 9 quả hình lê thuôn, treo đầu chúc xuống quanh ngọn thân, 2 tầng; quả 2 và 6 chín
  const fruit = new THREE.LatheGeometry(
    [
      [0, -0.36],
      [0.05, -0.35],
      [0.105, -0.29],
      [0.12, -0.2],
      [0.11, -0.1],
      [0.085, -0.03],
      [0.04, 0],
      [0, 0.01],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    10,
  );
  for (let i = 0; i < 9; i++) {
    const upper = i < 5;
    const a = (i / (upper ? 5 : 4)) * Math.PI * 2 + (upper ? 0 : 0.6);
    const rad = upper ? 0.25 : 0.2;
    const y = upper ? TOP - 0.15 : TOP - 0.42;
    const tilt = new THREE.Quaternion().setFromAxisAngle(v(Math.cos(a), 0, -Math.sin(a)), 0.22);
    add(i === 0 || i === 5 ? "ripe" : "fruit", fruit.clone().scale(1.35, 1.3 + rnd() * 0.15, 1.35), [Math.sin(a) * rad, y, Math.cos(a) * rad], tilt, 0.07);
  }
  return finish();
}

// ─────────────────────────────── CHUỐI ───────────────────────────────
// Bảng: cao 4 m, rộng 4 m. 3 thân (4 m, 3 m, 1,5 m) chân có bẹ khô nâu; tàu lá dài cong rủ, mép xé; buồng 4 nải + bắp tím;
// 2–3 lá khô treo dọc thân.
const BANANA_COLORS = {
  stem: "#a9c447",
  sheath: "#c99a52",
  leaf: "#8cc63f",
  leafDark: "#5f9a34",
  dryLeaf: "#c08a45",
  fruit: "#b8cf45",
  bud: "#6e2c48",
} as const;

/** Tàu lá chuối: thân lá dài hình mái chèo uốn cong theo chiều dài (rủ), mép có vài khía xé. Cuống ở gốc, chạy theo +Y. */
function bananaLeafGeo(len: number, width: number, droop: number, tears: number, seed: number) {
  const segs = 10;
  const geo = new THREE.PlaneGeometry(width, len, 4, segs).translate(0, len / 2, 0);
  const pos = geo.getAttribute("position");
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const cuts = Array.from({ length: tears }, () => 0.35 + r() * 0.55);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i);
    const t = y / len;
    // bề ngang: thắt ở cuống, rộng đều suốt thân lá, đầu tù bo tròn (lá chuối mẫu), không nhọn như lá ngô
    const tt = Math.max(0, t);
    const ramp = (a: number, b: number, x: number) => Math.min(1, Math.max(0, (x - a) / (b - a)));
    const profile = Math.sqrt(ramp(0, 0.14, tt)) * Math.sqrt(1 - ramp(0.84, 1.001, tt) ** 2);
    let nx = x * profile;
    // khía xé: kéo mép vào trong ở vài vị trí dọc lá (mép ngoài |x| = width/2)
    if (Math.abs(x) > width * 0.3 && cuts.some((c) => Math.abs(t - c) < 0.025)) nx *= 0.35;
    // gấp nhẹ dọc gân giữa (lá khum chữ V) + uốn cong về phía +Z (phía ngoài sau khi nghiêng) để đầu lá rủ xuống
    const fold = Math.abs(nx) * 0.22;
    const bend = droop * t;
    pos.setXYZ(i, nx, (len / Math.max(droop, 1e-3)) * Math.sin(bend) * (droop > 1e-3 ? 1 : 0) + (droop > 1e-3 ? 0 : y), (len / Math.max(droop, 1e-3)) * (1 - Math.cos(bend)) - fold);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildBanana() {
  const { add, rnd, finish } = makeKit(BANANA_COLORS, 29);
  const stems: { base: THREE.Vector3; h: number; lean: THREE.Vector3; leaves: number; scale: number }[] = [
    { base: v(0.15, 0, 0), h: 3.0, lean: v(0.04, 1, 0.02), leaves: 8, scale: 1 },
    { base: v(-0.45, 0, 0.1), h: 2.2, lean: v(-0.12, 1, 0.05), leaves: 7, scale: 0.8 },
    { base: v(-0.2, 0, 0.5), h: 1.0, lean: v(-0.1, 1, 0.25), leaves: 5, scale: 0.45 },
  ];
  stems.forEach((st, si) => {
    const dir = st.lean.clone().normalize();
    const top = st.base.clone().addScaledVector(dir, st.h);
    // Thân giả: hơi thuôn, xanh vàng
    const r0 = 0.16 * st.scale + 0.04,
      r1 = 0.1 * st.scale + 0.03;
    add("stem", new THREE.CylinderGeometry(r1, r0, st.h, 10), st.base.clone().addScaledVector(dir, st.h / 2), quatFromTo(dir), 0.05);
    // Bẹ khô nâu bọc chân thân: vài tấm cong quanh gốc
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + rnd();
      const hh = (0.35 + Math.abs(rnd()) * 0.4) * (0.6 + st.scale * 0.6);
      // Bẹ khô ôm sát thân, miệng trên loe ra như bẹ bong
      const sheath = new THREE.CylinderGeometry(r0 + 0.06, r0 + 0.012, hh, 5, 1, true, 0, 1.4);
      add("sheath", sheath, [st.base.x, hh / 2, st.base.z], E(0, a, 0), 0.12);
    }
    // Tàu lá: mọc vòng xoắn từ ngọn, lá non dựng gần thẳng, lá già ngả rủ
    for (let k = 0; k < st.leaves; k++) {
      const yaw = k * 2.4 + si;
      const age = k / (st.leaves - 1); // 0 non (đứng) → 1 già (rủ)
      const len = (1.5 + 0.6 * (1 - Math.abs(age - 0.5) * 2)) * (0.6 + st.scale * 0.45);
      const width = len * 0.4;
      const geo = bananaLeafGeo(len, width, 0.6 + age * 1.6, 1 + (k % 3), 31 + k * 7 + si * 13);
      const tiltUp = 0.25 + age * 0.9; // góc nghiêng khỏi phương thẳng đứng
      const q = new THREE.Quaternion().setFromAxisAngle(UP, yaw).multiply(new THREE.Quaternion().setFromAxisAngle(v(1, 0, 0), tiltUp));
      // Cuống lá dài: từ ngọn thân ra gốc phiến
      const out = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      const petLen = 0.35 * (0.6 + st.scale * 0.4);
      const start = top.clone().add(v(0, -0.05 * k, 0));
      const end = start.clone().addScaledVector(out, Math.sin(tiltUp) * petLen).add(v(0, Math.cos(tiltUp) * petLen, 0));
      add("stem", curveTube(start, start.clone().lerp(end, 0.5).add(v(0, 0.05, 0)), end, 0.035, 0.025, 4), [0, 0, 0], E(0, 0, 0), 0.05);
      add(k % 2 ? "leaf" : "leafDark", geo, end, q, 0.08);
    }
    // Lá khô treo dọc thân (chỉ 2 thân lớn)
    if (si < 2)
      for (let k = 0; k < 2; k++) {
        const yaw = k * 2.6 + si + 0.8;
        const q = new THREE.Quaternion().setFromAxisAngle(UP, yaw).multiply(new THREE.Quaternion().setFromAxisAngle(v(1, 0, 0), Math.PI - 0.15));
        const at = st.base.clone().addScaledVector(dir, st.h * (0.75 - k * 0.15)).add(new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(r0));
        add("dryLeaf", bananaLeafGeo(0.9, 0.22, 0.4, 2, 77 + k), at, q, 0.15);
      }
  });

  // Buồng chuối trên thân lớn: cuống cong chúc xuống, 4 nải xếp tầng, bắp tím ở đầu
  const big = stems[0]!;
  const top = big.base.clone().addScaledVector(big.lean.clone().normalize(), big.h);
  const stalkEnd = top.clone().add(v(0.42, -0.35, 0.18));
  add("stem", curveTube(top.clone().add(v(0, -0.05, 0)), top.clone().add(v(0.38, 0.12, 0.12)), stalkEnd, 0.045, 0.04), [0, 0, 0], E(0, 0, 0), 0.05);
  const fingerGeo = new THREE.CapsuleGeometry(0.042, 0.2, 3, 6);
  for (let h = 0; h < 5; h++) {
    const c = stalkEnd.clone().add(v(0, -0.1 - h * 0.17, 0));
    const n = 10 - h;
    for (let f = 0; f < n; f++) {
      const a = (f / n) * Math.PI * 1.6 - 0.8 + h * 0.3;
      // Quả chĩa ngược lên (chuối non) và hơi xoè ra ngoài
      const out = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
      const q = quatFromTo(out.clone().multiplyScalar(0.55).add(v(0, 1, 0)));
      add("fruit", fingerGeo.clone(), c.clone().addScaledVector(out, 0.13).add(v(0, 0.07, 0)), q, 0.06);
    }
    add("stem", new THREE.CylinderGeometry(0.035, 0.035, 0.17, 6), c, E(0, 0, 0), 0.04);
  }
  const bud = new THREE.LatheGeometry(
    [
      [0, 0],
      [0.07, -0.05],
      [0.1, -0.15],
      [0.08, -0.27],
      [0.035, -0.35],
      [0, -0.38],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    8,
  );
  add("bud", bud.scale(1.5, 1.5, 1.5), stalkEnd.clone().add(v(0, -0.95, 0)), E(0, 0, 0.1), 0.05);
  return finish();
}

// ─────────────────────────────── ĐA ĐẦU LÀNG ───────────────────────────────
// Bảng: cao 10 m, tán 14 m. Thân là 8 rễ xoắn hợp lại, chân loe bò ra mặt đất; 6 cành lớn vươn ngang;
// ~28 rễ phụ buông thõng; tán là các cụm lá hoa thị 2 sắc có khoảng hở; miếu đá nhỏ ở gốc phía trước (+z).
const BANYAN_COLORS = {
  // màu nhuộm nhân với texture vỏ (cam) → nâu ấm như thân mẫu
  bark: "#f2e6da",
  barkLight: "#fff4e8",
  aerial: "#d8c6b4",
  leafCore: "#3d6e2a",
  leafCards: "#c9e6a6", // nhuộm ảnh lá neon về xanh lá mẫu

  moss: "#6a9a3a",
  stone: "#bdb6a8",
  stoneDark: "#8f887c",
} as const;

function buildBanyan() {
  const { add, box, rnd, finish } = makeKit(BANYAN_COLORS, 61);
  const r01 = () => rnd() + 0.5;
  const tube = (part: "bark" | "barkLight" | "aerial", a: THREE.Vector3, c: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, seg = 8, radial = 9) =>
    add(part, curveTube(a, c, b, r0, r1, seg, radial), [0, 0, 0], E(0, 0, 0), 0.06);

  // Thân: lõi phình to (che khe giữa các rễ) + 10 rễ cột to xoắn mạnh quanh trục, chân toả 1,9 m, hợp lại ở 3,8 m
  const TRUNK_TOP = 3.8;
  const core = new THREE.LatheGeometry(
    [[0, 0], [1.5, 0], [1.15, 0.6], [0.95, 1.8], [0.85, TRUNK_TOP], [0, TRUNK_TOP + 0.3]].map(([r, y]) => new THREE.Vector2(r, y)),
    14,
  );
  const cuv = core.getAttribute("uv");
  for (let i = 0; i < cuv.count; i++) cuv.setXY(i, cuv.getX(i) * 7, cuv.getY(i) * 4);
  add("bark", core, [0, 0, 0], E(0, 0, 0), 0.04);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + rnd() * 0.3;
    const foot = v(Math.sin(a) * 1.9, 0, Math.cos(a) * 1.9);
    const mid = v(Math.sin(a + 1.1) * 1.1, 1.9, Math.cos(a + 1.1) * 1.1); // xoắn mạnh như rễ bện
    const top = v(Math.sin(a + 2.0) * 0.75, TRUNK_TOP + 0.2, Math.cos(a + 2.0) * 0.75);
    tube(i % 3 ? "bark" : "barkLight", foot, mid, top, 0.5 + r01() * 0.2, 0.36, 12, 10);
  }
  // Rễ nổi bò ra mặt đất, thuôn nhỏ dần
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + rnd() * 0.4;
    const len = 1.2 + r01() * 1.4;
    const bendA = a + (rnd() > 0 ? 1 : -1) * (0.35 + r01() * 0.3); // rễ uốn sang ngang, không chĩa thẳng như nan hoa
    const p0 = v(Math.sin(a) * 1.5, 0.25, Math.cos(a) * 1.5);
    const p2 = v(Math.sin(bendA) * (1.5 + len), 0.05, Math.cos(bendA) * (1.5 + len));
    const mid = v(Math.sin(a) * (1.5 + len * 0.6), 0.18, Math.cos(a) * (1.5 + len * 0.6));
    tube("bark", p0, mid, p2, 0.34, 0.13, 8);
  }
  // Cành lớn: 6 cành vươn ngang lên, mỗi cành 2 nhánh con; ghi lại điểm để treo tán và rễ phụ
  const ends: THREE.Vector3[] = [];
  const hangs: THREE.Vector3[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rnd() * 0.4;
    const out = v(Math.sin(a), 0, Math.cos(a));
    const start = v(0, TRUNK_TOP - 0.4 + r01() * 0.8, 0).addScaledVector(out, 0.3);
    const reach = 4.6 + r01() * 2;
    const end = start.clone().addScaledVector(out, reach).add(v(0, 1.2 + r01() * 1.2, 0));
    const ctrl = start.clone().addScaledVector(out, reach * 0.5).add(v(0, 0.2, 0));
    tube("bark", start, ctrl, end, 0.38, 0.14, 10);
    ends.push(end);
    for (let k = 0; k < 4; k++) hangs.push(new THREE.QuadraticBezierCurve3(start, ctrl, end).getPoint(0.35 + k * 0.17));
    for (const side of [-1, 1]) {
      const sideDir = out.clone().applyAxisAngle(UP, side * (0.5 + r01() * 0.3));
      const b0 = start.clone().lerp(end, 0.55);
      const b1 = b0.clone().addScaledVector(sideDir, 2 + r01() * 1.5).add(v(0, 1 + r01() * 1.3, 0));
      tube("bark", b0, b0.clone().lerp(b1, 0.5).add(v(0, 0.3, 0)), b1, 0.16, 0.07, 6);
      ends.push(b1);
      hangs.push(b0.clone().lerp(b1, 0.5));
    }
  }
  // Rễ phụ buông thõng: từ cành xuống, cứ 4 cái có 1 cái chạm đất, còn lại lửng lơ
  hangs.forEach((h, i) => {
    if (r01() < 0.3) return; // bỏ bớt cho thưa, không đều như rèm
    const drop = i % 6 === 0 ? h.y : h.y * (0.25 + r01() * 0.5);
    const bot = h.clone().add(v(rnd() * 0.2, -drop, rnd() * 0.2));
    tube("aerial", h, h.clone().lerp(bot, 0.5).add(v(rnd() * 0.25, 0, rnd() * 0.25)), bot, 0.045 + r01() * 0.03, 0.025, 6, 5);
  });
  // Tán: mỗi cụm = lõi lá sẫm dẹt + 7 lá to xếp hoa thị phía trên (kiểu lá mẫu); thêm cụm phụ lấp khoảng giữa
  const clump = (c: THREE.Vector3, R: number) => foliage(add, rnd, c, R, { core: "leafCore", cards: "leafCards" });
  ends.forEach((e) => clump(e.clone().add(v(0, 0.6, 0)), 1.5 + r01() * 0.5));
  // Cụm phụ lấp kín vòm tán: càng gần tâm càng cao, tạo dáng vòm chung 14 m như ảnh mẫu
  for (let i = 0; i < 14; i++) {
    const a = r01() * Math.PI * 2,
      rad = r01() * 5;
    clump(v(Math.sin(a) * rad, 8.6 - rad * 0.32 + rnd() * 0.6, Math.cos(a) * rad), 1.4 + r01() * 0.5);
  }
  // Miếu đá nhỏ ở gốc, mặt trước (+z): 2 bậc, khám có lòng tối, mái chóp, 2 trụ đá thấp; rêu quanh chân
  const mz = 2.15; // đặt ngoài chân thân loe (bán kính 1,5 m) để miếu không bị rễ đè
  add("stone", box(1.3, 0.25, 0.9), [0, 0.12, mz + 0.25], E(0, 0, 0), 0.05);
  add("stone", box(1.0, 0.25, 0.7), [0, 0.37, mz + 0.15], E(0, 0, 0), 0.05);
  add("stone", box(0.75, 0.7, 0.55), [0, 0.85, mz], E(0, 0, 0), 0.05);
  add("stoneDark", box(0.4, 0.4, 0.06), [0, 0.88, mz + 0.26], E(0, 0, 0), 0.03);
  add("stone", new THREE.ConeGeometry(0.62, 0.4, 4).rotateY(Math.PI / 4), [0, 1.4, mz], E(0, 0, 0), 0.05);
  for (const s of [-1, 1]) {
    add("stone", box(0.3, 0.55, 0.3), [s * 0.85, 0.28, mz + 0.35], E(0, 0, 0), 0.06);
    add("moss", new THREE.IcosahedronGeometry(0.12, 0), [s * 0.85, 0.6, mz + 0.35], E(0, 0, 0), 0.1);
  }
  for (let i = 0; i < 14; i++) {
    const a = r01() * Math.PI * 2,
      rad = 1.3 + r01() * 1.6;
    add("moss", new THREE.IcosahedronGeometry(0.18 + r01() * 0.15, 0).scale(1, 0.5, 1), [Math.sin(a) * rad, 0.06, Math.cos(a) * rad], E(rnd(), rnd(), 0), 0.12);
  }
  return finish();
}

// ─────────────────────────────── CÂY NỀN: XOÀI / NHÃN / SẤU ───────────────────────────────
// Cùng cách dựng (thân + 3–5 cành cong + cụm tán), khác tham số để đọc ra dáng riêng từ xa:
// xoài tán vòm dày xanh sẫm; nhãn thấp, tán xoè rộng dẹt; sấu thân cao thẳng, tán tròn gọn trên cao.
type SpeciesCards = "bangCards" | "hoasuaCards" | "locvungCards";
const LEAFY_COLORS = {
  bark: "#ecdccc",
  core: "#5a8f34", // gần màu lá: khe tán lộ lõi không thành mảng tối
  leafCards: "#c3dfa2",
  pointedCards: "#a9c98e", // xoài, nhãn: chùm lá nhọn, sẫm hơn
} as const;

// cards: tấm lá riêng của loài (ảnh màu sẵn nên nhuộm trắng); bỏ trống = lá tròn/nhọn chung
function buildLeafy(o: { seed: number; trunkH: number; trunkR: number; branches: number; reach: number; crownR: number; flat: number; dark: boolean; cards?: SpeciesCards }) {
  const { add, rnd, finish } = makeKit({ ...LEAFY_COLORS, ...(o.cards ? { [o.cards]: "#ffffff" } : {}) } as Record<string, string>, o.seed);

  const r01 = () => rnd() + 0.5;
  const top = v(rnd() * 0.3, o.trunkH, rnd() * 0.3);
  add("bark", curveTube(v(0, 0, 0), v(rnd() * 0.3, o.trunkH * 0.5, rnd() * 0.3), top, o.trunkR, o.trunkR * 0.7, 6, 8), v(0, 0, 0), new THREE.Quaternion(), 0.06);
  const parts = { core: "core" as const, cards: o.cards ?? (o.dark ? ("pointedCards" as const) : ("leafCards" as const)) };
  for (let i = 0; i < o.branches; i++) {
    const a = (i / o.branches) * Math.PI * 2 + rnd() * 0.5;
    const out = v(Math.sin(a), 0, Math.cos(a));
    const end = top.clone().addScaledVector(out, o.reach * (0.7 + r01() * 0.4)).add(v(0, o.crownR * (0.3 + r01() * 0.5), 0));
    add("bark", curveTube(top.clone().add(v(0, -0.3, 0)), top.clone().addScaledVector(out, o.reach * 0.4).add(v(0, 0.1, 0)), end, o.trunkR * 0.55, o.trunkR * 0.25, 5, 6), v(0, 0, 0), new THREE.Quaternion(), 0.06);
    foliage(add, rnd, end.clone().add(v(0, o.crownR * 0.25, 0)), o.crownR * (0.75 + r01() * 0.3), parts, o.flat);
  }
  foliage(add, rnd, top.clone().add(v(0, o.crownR * 0.75, 0)), o.crownR, parts, o.flat);
  return finish();
}

// ─────────────────────────────── KHẾ ───────────────────────────────
// Bảng .img2threejs/starfruit_reference.png (bảng 2): cao 4,5 m, tán ~5,5 m rộng hơn cao. Thân xoắn nghiêng, tách ở
// ~1,5 m thành 3 cành chính, mỗi cành tách tiếp 2 nhánh; đầu mỗi nhánh là 1 tầng lá kép lông chim dẹt, xoè, mép rủ;
// giữa các tầng có khe hở thấy cành. Quả treo từng quả dưới mép tầng lá (StarfruitFruits, đổi theo tiến độ lứa).
const STARFRUIT_COLORS = {
  bark: "#efe4d8",
  starfruitCards: "#ffffff",
} as const;

/** Chỗ đậu quả (toạ độ cây) — dựng cùng tán để quả luôn treo đúng dưới lá; dùng chung mọi cây khế. */
const STARFRUIT_ANCHORS: THREE.Vector3[] = [];

function buildStarfruit() {
  const { add, rnd, finish } = makeKit(STARFRUIT_COLORS, 47);
  const r01 = () => rnd() + 0.5;
  const id = new THREE.Quaternion();
  const O = v(0, 0, 0);
  // Thân: 2 gốc xoắn quấn nhau, nghiêng nhẹ, tới chạc ở 1,55 m
  const fork = v(0.28, 1.55, 0.08);
  add("bark", curveTube(v(0.18, 0, 0.06), v(-0.22, 0.75, 0.05), fork, 0.27, 0.2, 9, 9), O, id, 0.05);
  add("bark", curveTube(v(-0.16, 0, -0.08), v(0.25, 0.8, -0.12), fork, 0.24, 0.18, 9, 9), O, id, 0.05);
  // Rễ chân loe bám đất
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rnd() * 0.4;
    add("bark", curveTube(v(Math.sin(a) * 0.18, 0.3, Math.cos(a) * 0.18), v(Math.sin(a) * 0.5, 0.1, Math.cos(a) * 0.5), v(Math.sin(a) * 0.85, 0.02, Math.cos(a) * 0.85), 0.14, 0.04, 5, 6), O, id, 0.05);
  }
  // pads: [tâm, bán kính, hướng ra ngoài]
  const pads: [THREE.Vector3, number, THREE.Vector3][] = [];
  const a0 = rnd() * 2;
  for (let k = 0; k < 3; k++) {
    const a = a0 + (k / 3) * Math.PI * 2 + rnd() * 0.3;
    const out = v(Math.sin(a), 0, Math.cos(a));
    const S = fork.clone().addScaledVector(out, 0.75).add(v(0, 0.7 + rnd() * 0.2, 0));
    add("bark", curveTube(fork, fork.clone().addScaledVector(out, 0.35).add(v(0, 0.6, 0)), S, 0.17, 0.11, 7, 7), O, id, 0.05);
    for (const turn of [-0.55, 0.55]) {
      const b = a + turn + rnd() * 0.2;
      const d = v(Math.sin(b), 0, Math.cos(b));
      const tip = S.clone().addScaledVector(d, 0.8 + r01() * 0.25).add(v(0, 0.35 + rnd() * 0.5, 0));
      add("bark", curveTube(S, S.clone().addScaledVector(d, 0.4).add(v(0, 0.35, 0)), tip, 0.1, 0.035, 6, 6), O, id, 0.05);
      pads.push([tip.clone().add(v(0, 0.12, 0)), 0.95 + r01() * 0.2, d]);
    }
    // tầng thấp ở chạc cành, chìa ra ngoài: tán sâu xuống ~2 m như bảng, không chỉ 1 lớp trên đỉnh
    pads.push([S.clone().addScaledVector(out, 0.55).add(v(0, -0.15, 0)), 0.85 + r01() * 0.15, out]);
  }
  // ngọn giữa
  const top = v(0.15, 3.45, 0);
  add("bark", curveTube(fork, v(0.2, 2.7, 0.05), top, 0.13, 0.04, 7, 6), O, id, 0.05);
  pads.push([top.clone().add(v(0, 0.1, 0)), 1.15, v(0, 0, 1)]); // ngọn lún vào tán, không nhô thành mũ
  // Tầng lá: tấm lá kép rải tự do trong cả khối tầng (elipxoit dẹt), đa số nằm ngửa nghiêng ngẫu nhiên như lá thật,
  // mép tầng chúc xuống. Không xếp trên mặt cầu (thành quả bóng lá). Pháp tuyến chiếu sáng lấy theo khối tán chung
  // (tâm C) nên cả tán sáng-tối mềm một khối, không lấm tấm từng tấm (skill procedural-vegetation).
  const C = v(0.1, 2.9, 0),
    CR = v(2.6, 1.5, 2.6);
  for (const [c, R] of pads) {
    const n = Math.round(R * R * 44);
    for (let i = 0; i < n; i++) {
      const u = v(rnd() * 2, rnd() * 2, rnd() * 2);
      if (u.lengthSq() > 1) u.normalize().multiplyScalar(r01() * 0.9);
      const at = c.clone().add(v(u.x * R * 1.1, u.y * R * 0.45, u.z * R * 1.1));
      const edge = Math.hypot(u.x, u.z); // 0 giữa tầng → 1 mép
      const out = v(at.x - c.x, 0, at.z - c.z).normalize();
      const face = v(0, 1, 0).addScaledVector(out, 0.3 + edge * 0.9).add(v(rnd() * 0.7, 0, rnd() * 0.7)).normalize();
      if (edge > 0.7) face.y -= 0.6; // mép chúc xuống
      const g = card(face.normalize(), R * (0.55 + r01() * 0.25), rnd() * 6.3);
      const nv = v((at.x - C.x) / CR.x, (at.y - C.y) / CR.y, (at.z - C.z) / CR.z).normalize().add(v(0, 0.35, 0)).normalize();
      const nor = g.getAttribute("normal");
      for (let k = 0; k < nor.count; k++) nor.setXYZ(k, nv.x, nv.y, nv.z);
      add("starfruitCards", g, at, id, 0.14);
    }
  }
  // Chỗ đậu quả: dưới mép 6 tầng ngoài (3/tầng) + 2 quả treo trên cành chính
  if (!STARFRUIT_ANCHORS.length) {
    // mọi tầng (cao thấp khác nhau) đều đậu quả: quả rải nhiều độ cao như bảng, không xếp 1 hàng ngang
    pads.slice(0, 9).forEach(([c, R, d], pi) => {
      for (let k = 0; k < 2 + (pi % 2); k++) {
        const a = Math.atan2(d.x, d.z) + (k - 1) * 0.9 + rnd() * 0.4;
        STARFRUIT_ANCHORS.push(c.clone().add(v(Math.sin(a) * R * 0.55, -R * 0.32 - r01() * 0.12, Math.cos(a) * R * 0.55)));
      }
    });
  }
  return finish();
}

// ─────────────────────────────── TÁO / CAM ───────────────────────────────
// Cùng cách cây khế: thân ngắn tách cành, đầu mỗi cành 1 tầng lá rải tấm cành-lá (ảnh vẽ tay), pháp tuyến theo khối tán
// chung để sáng tối mềm; không có lõi cầu (lõi cầu lộ ra thành cục xanh khi đứng gần). Quả là khối cầu dưới mép tầng.
function buildOrchard(o: { seed: number; cards: "appleCards" | "orangeCards"; fruit: string; fruitR: number; forkH: number; arms: number; armLen: number; crownH: number; padR: number; fruits: number; trunkR: number; lowPads: boolean; fruitDrop: number }) {
  const { add, rnd, finish } = makeKit({ bark: "#efe4d8", [o.cards]: "#ffffff", fruit: o.fruit, fruitStem: "#6b4a2a" }, o.seed);
  const r01 = () => rnd() + 0.5;
  const id = new THREE.Quaternion();
  const O = v(0, 0, 0);
  const fork = v(0.05, o.forkH, 0.02);
  add("bark", curveTube(v(0, 0, 0), v(-0.08, o.forkH * 0.5, 0.04), fork, o.trunkR, o.trunkR * 0.7, 8, 8), O, id, 0.05);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + rnd() * 0.5;
    add("bark", curveTube(v(Math.sin(a) * 0.1, 0.2, Math.cos(a) * 0.1), v(Math.sin(a) * 0.25, 0.05, Math.cos(a) * 0.25), v(Math.sin(a) * 0.42, 0.01, Math.cos(a) * 0.42), 0.08, 0.025, 4, 5), O, id, 0.05);
  }
  const pads: [THREE.Vector3, number, THREE.Vector3][] = [];
  const a0 = rnd() * 2;
  for (let k = 0; k < o.arms; k++) {
    const a = a0 + (k / o.arms) * Math.PI * 2 + rnd() * 0.3;
    const out = v(Math.sin(a), 0, Math.cos(a));
    const tip = fork.clone().addScaledVector(out, o.armLen * (0.85 + r01() * 0.3)).add(v(0, (o.crownH - o.forkH) * (k % 2 ? 0.25 : 0.6) + rnd() * 0.15, 0));
    add("bark", curveTube(fork, fork.clone().addScaledVector(out, o.armLen * 0.4).add(v(0, 0.35, 0)), tip, o.trunkR * 0.55, o.trunkR * 0.2, 6, 6), O, id, 0.05);
    pads.push([tip.clone().add(v(0, 0.15, 0)), o.padR * (0.9 + r01() * 0.2), out]);
    // tầng thấp chìa ra giữa cành (cam tán liền khối); táo để cụm tách bạch có khe như bảng
    if (o.lowPads) pads.push([fork.clone().addScaledVector(out, o.armLen * 1.25).add(v(0, (o.crownH - o.forkH) * 0.25, 0)), o.padR * 0.75, out]);
  }
  const top = v(0, o.crownH, 0);
  add("bark", curveTube(fork, v(0.04, (o.forkH + o.crownH) / 2, 0), top, 0.08, 0.03, 6, 6), O, id, 0.05);
  pads.push([top.clone().add(v(0, 0.1, 0)), o.padR * 1.05, v(0, 0, 1)]);
  // tâm & bán trục khối tán chung cho pháp tuyến
  const C = v(0, (o.forkH + o.crownH) / 2 + 0.3, 0), CR = v(o.armLen * 2 + o.padR, (o.crownH - o.forkH) / 2 + o.padR, o.armLen * 2 + o.padR);
  for (const [c, R] of pads) {
    const n = Math.round(R * R * 170); // tấm nhỏ nên cần nhiều: cụm dày như bảng
    for (let i = 0; i < n; i++) {
      const u = v(rnd() * 2, rnd() * 2, rnd() * 2);
      if (u.lengthSq() > 1) u.normalize().multiplyScalar(r01() * 0.9);
      const at = c.clone().add(v(u.x * R * 1.05, Math.max(u.y, -0.35) * R * 0.85, u.z * R * 1.05)); // cụm vòm, đáy phẳng
      const edge = Math.hypot(u.x, u.z);
      const out = v(at.x - c.x, 0, at.z - c.z).normalize();
      const face = v(0, 1, 0).addScaledVector(out, 0.3 + edge * 0.9).add(v(rnd() * 0.7, 0, rnd() * 0.7)).normalize();
      if (edge > 0.8) face.y -= 0.2; // chúc nhẹ thôi: chúc nhiều thì tấm dựng đứng thành vệt sọc ở mép
      const g = card(face.normalize(), R * (0.42 + r01() * 0.2), rnd() * 6.3);
      const nv = v((at.x - C.x) / CR.x, (at.y - C.y) / CR.y, (at.z - C.z) / CR.z).normalize().add(at.clone().sub(c).normalize().multiplyScalar(1.2)).add(v(0, 0.4, 0)).normalize();
      const nor = g.getAttribute("normal");
      for (let k = 0; k < nor.count; k++) nor.setXYZ(k, nv.x, nv.y, nv.z);
      add(o.cards, g, at, id, 0.14);
    }
  }
  // quả treo dưới mép các tầng ngoài, nhiều độ cao; cuống ngắn nối lên lá
  const ball = new THREE.SphereGeometry(o.fruitR, 10, 8);
  for (let i = 0; i < o.fruits; i++) {
    const [c, R, d] = pads[i % pads.length]!;
    const a = Math.atan2(d.x, d.z) + rnd() * 5; // quả quanh cả cụm, không dồn 1 phía
    // táo treo dưới cụm (fruitDrop lớn); cam lộ trên mặt tán dày (fruitDrop ~0)
    const at = c.clone().add(v(Math.sin(a) * R * (0.88 + rnd() * 0.1), -R * o.fruitDrop + rnd() * R * 0.5, Math.cos(a) * R * (0.88 + rnd() * 0.1)));
    add("fruit", ball.clone(), at, id, 0.03);
    add("fruitStem", new THREE.CylinderGeometry(0.008, 0.008, 0.08, 4), at.clone().add(v(0, o.fruitR + 0.03, 0)), id, 0.02);
  }
  return finish();
}

// ─────────────────────────────── TRE ───────────────────────────────
// Bụi tre: 9 thân có đốt mọc từ ụ đất, xoè nhẹ, ngọn cong; nửa trên thân mọc cành ngắn mang chùm lá nhọn (ảnh lá nhọn).
const BAMBOO_COLORS = {
  culm: "#9fb53c",
  node: "#7d8a2a",
  sheath: "#c9a55a",
  leaf: "#7fb43c",
  leafDark: "#5f9a30",
} as const;

// Lá tre lưỡi mác: dài 0,5 m, rộng 6 cm, nhọn đầu
const BAMBOO_LEAF = (() => {
  const sh = new THREE.Shape();
  sh.moveTo(0, 0);
  sh.quadraticCurveTo(0.06, 0.18, 0, 0.52);
  sh.quadraticCurveTo(-0.06, 0.18, 0, 0);
  return new THREE.ShapeGeometry(sh, 3);
})();

function buildBamboo() {
  const { add, rnd, finish } = makeKit(BAMBOO_COLORS, 59);
  const r01 = () => rnd() + 0.5;
  // Không đắp ụ (nửa cầu nâu trông như nồi úp); gốc chỉ có vài mầm măng, nền lá khô do mặt đất vườn tô (farm.tsx)
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + rnd();
    add("sheath", new THREE.ConeGeometry(0.06, 0.28 + rnd() * 0.15, 6), v(Math.sin(a) * 0.8, 0.12, Math.cos(a) * 0.8), new THREE.Quaternion(), 0.1);
  }
  for (let i = 0; i < 9; i++) {
    const base = v(rnd() * 1.1, 0, rnd() * 1.1);
    const out = base.clone().setY(0);
    if (out.lengthSq() < 0.01) out.set(rnd(), 0, rnd());
    out.normalize();
    const h = 5.5 + r01() * 2.5;
    const top = base.clone().addScaledVector(out, h * 0.22).setY(h);
    const mid = base.clone().addScaledVector(out, h * 0.05).setY(h * 0.55);
    add("culm", curveTube(base, mid, top, 0.065, 0.035, 10, 6), v(0, 0, 0), new THREE.Quaternion(), 0.06);
    const curve = new THREE.QuadraticBezierCurve3(base, mid, top);
    for (let k = 1; k < 10; k++) add("node", new THREE.TorusGeometry(0.06 - k * 0.002, 0.012, 4, 8).rotateX(Math.PI / 2), curve.getPoint(k / 10), new THREE.Quaternion(), 0.04);
    if (r01() > 0.5) add("sheath", new THREE.CylinderGeometry(0.075, 0.07, 0.5, 6, 1, true, 0, 2.2), base.clone().setY(0.35), new THREE.Quaternion().setFromAxisAngle(UP, rnd() * 6), 0.1);
    // Cành ngắn dọc nửa trên, đầu cành là chùm 6 lá lưỡi mác xoè quạt, rủ dần (đặc trưng lá tre)
    for (let k = 0; k < 8; k++) {
      const p = curve.getPoint(0.4 + k * 0.075);
      const yaw = (rnd() + 0.5) * Math.PI * 2;
      const tip = p.clone().add(v(Math.sin(yaw) * 0.5, 0.15, Math.cos(yaw) * 0.5));
      add("culm", curveTube(p, p.clone().lerp(tip, 0.5).add(v(0, 0.05, 0)), tip, 0.012, 0.008, 2, 4), v(0, 0, 0), new THREE.Quaternion(), 0.04);
      for (let f = 0; f < 6; f++) {
        const fan = (f / 5 - 0.5) * 1.6;
        const q = new THREE.Quaternion()
          .setFromAxisAngle(UP, yaw + fan)
          .multiply(new THREE.Quaternion().setFromAxisAngle(v(1, 0, 0), Math.PI / 2 + 0.35 + Math.abs(fan) * 0.35 + rnd() * 0.25));
        add(f % 3 ? "leaf" : "leafDark", BAMBOO_LEAF.clone().scale(1 + rnd() * 0.3, 1 + rnd() * 0.3, 1), tip, q, 0.12);
      }
    }
  }
  return finish();
}

// ─────────────────────────────── CÂY CẢNH CHẬU TẾT ───────────────────────────────
// Bảng .img2threejs/peach_reference.png (đào thế): cao 1,6 m; chậu men đỏ thấp miệng rộng 0,55 m phủ rêu; thân nâu xoắn
// chữ S có rễ nổi; 7 tầng cành xoè ngang như mây, dưới rộng ~1,1 m thu nhọn lên ngọn, khe giữa tầng lộ thân.
// Theo skill procedural-vegetation: bảng tham số theo tầng, cành mọc theo khe góc hoán vị (không xếp thành xoắn ốc),
// hoa/lá chỉ dựng sau khi khung cành xong; tấm hoa pháp tuyến theo khối tầng nên sáng mềm.
const POTTED_COLORS = {
  pot: "#c3281f",
  potRim: "#cf3a2a",
  moss: "#5f8f2e",
  bark: "#e8d8c8",
  peachCards: "#ffffff",
  core: "#4f7f30",
  leafCards: "#c8e6a0",
  kumquat: "#f39a1c",
  terracotta: "#c46a3c",
  gold: "#e3b23c",
  kumquatGreen: "#a7c03a",
  redPacket: "#d42a22",
  kumquatCards: "#ffffff",
  bloomCards: "#ffffff",
} as const;
type PottedPart = keyof typeof POTTED_COLORS;

/** Chậu men đỏ thấp miệng loe + mặt rêu; trả độ cao mặt đất trong chậu. */
function bowlPot(add: ReturnType<typeof makeKit<PottedPart>>["add"], r: number, h: number) {
  const prof = [[0, 0], [r * 0.7, 0], [r * 0.82, h * 0.15], [r * 0.95, h * 0.7], [r, h]].map(([x, y]) => new THREE.Vector2(x, y));
  add("pot", new THREE.LatheGeometry(prof, 20), v(0, 0, 0), new THREE.Quaternion(), 0.03);
  add("potRim", new THREE.TorusGeometry(r, h * 0.09, 6, 20).rotateX(Math.PI / 2), v(0, h, 0), new THREE.Quaternion(), 0.03);
  add("moss", new THREE.CircleGeometry(r * 0.97, 20).rotateX(-Math.PI / 2), v(0, h - 0.03, 0), new THREE.Quaternion(), 0.1);
  return h - 0.03;
}

/** Tấm hoa/lá đặt tại `at`, mặt hướng `n` (lệch ngẫu nhiên), xoay quanh pháp tuyến ngẫu nhiên. */
function spray(add: ReturnType<typeof makeKit<PottedPart>>["add"], rnd: () => number, part: PottedPart, at: THREE.Vector3, n: THREE.Vector3, size: number) {
  const nn = n.clone().add(v(rnd() * 0.6, rnd() * 0.4, rnd() * 0.6)).normalize();
  add(part, card(nn, size, rnd() * 6.3), at, new THREE.Quaternion(), 0.1);
}

function buildPeach() {
  const { add, rnd, finish } = makeKit(POTTED_COLORS, 131);
  const r01 = () => rnd() + 0.5;
  const soil = bowlPot(add, 0.28, 0.22);
  // Thân chữ S: 2 đoạn cong nối nhau, thuôn từ 0,075 m xuống 0,02 m
  const p0 = v(0, soil, 0),
    p1 = v(0.06, soil + 0.6, 0.02),
    p2 = v(0, 1.58, 0);
  const lower = new THREE.QuadraticBezierCurve3(p0, v(-0.12, soil + 0.3, -0.03), p1);
  const upper = new THREE.QuadraticBezierCurve3(p1, v(0.12, 1.1, 0.04), p2);
  add("bark", curveTube(p0, v(-0.12, soil + 0.3, -0.03), p1, 0.075, 0.05, 8, 8), v(0, 0, 0), new THREE.Quaternion(), 0.05);
  add("bark", curveTube(p1, v(0.12, 1.1, 0.04), p2, 0.05, 0.015, 8, 6), v(0, 0, 0), new THREE.Quaternion(), 0.05);
  const trunkAt = (y: number) => (y < p1.y ? lower.getPoint((y - p0.y) / (p1.y - p0.y)) : upper.getPoint((y - p1.y) / (p2.y - p1.y)));
  // Rễ nổi bò trên rêu
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + rnd() * 0.5;
    const end = v(Math.sin(a) * 0.22, soil + 0.01, Math.cos(a) * 0.22);
    add("bark", curveTube(v(Math.sin(a) * 0.03, soil + 0.1, Math.cos(a) * 0.03), v(Math.sin(a) * 0.12, soil + 0.06, Math.cos(a) * 0.12), end, 0.035, 0.01, 4, 5), v(0, 0, 0), new THREE.Quaternion(), 0.06);
  }
  // Bảng tầng: [độ cao, tầm vươn cành, số cành]; dưới rộng, lên ngọn thu hẹp
  const TIERS: [number, number, number][] = [
    [0.55, 0.52, 5],
    [0.72, 0.48, 5],
    [0.88, 0.42, 4],
    [1.03, 0.36, 4],
    [1.17, 0.3, 4],
    [1.3, 0.22, 3],
    [1.42, 0.15, 3],
  ];
  TIERS.forEach(([y, reach, n], ti) => {
    const base = trunkAt(y);
    // khe góc chia đều + hoán vị theo tầng (lệch nửa khe so với tầng dưới) để cành không xếp thành xoắn ốc
    const off = (ti % 2) * (Math.PI / n) + rnd() * 0.4;
    for (let k = 0; k < n; k++) {
      const a = off + (k / n) * Math.PI * 2 + rnd() * 0.35;
      const out = v(Math.sin(a), 0, Math.cos(a));
      const L = reach * (0.8 + r01() * 0.35);
      const tip = base.clone().addScaledVector(out, L).add(v(0, 0.04 + rnd() * 0.06, 0));
      const mid = base.clone().addScaledVector(out, L * 0.5).add(v(0, -0.02, 0));
      add("bark", curveTube(base, mid, tip, 0.016, 0.006, 3, 4), v(0, 0, 0), new THREE.Quaternion(), 0.06);
      // Chùm hoa dọc nửa ngoài cành, mặt hướng lên-ra ngoài theo khối tầng (đĩa dẹt)
      const curve = new THREE.QuadraticBezierCurve3(base, mid, tip);
      // Mỗi chỗ 1 cặp tấm bắt chéo (1 tấm hướng ra ngoài-lên, 1 tấm xoay ngang 90°): nhìn từ hướng nào cũng thấy mặt hoa,
      // không thành sọc mỏng khi nhìn ngang như tấm nằm phẳng
      const m = Math.round(2 + L * 7);
      const side = v(out.z, 0, -out.x);
      for (let j = 0; j < m; j++) {
        const t = 0.25 + (j / m) * 0.8;
        const at = curve.getPoint(Math.min(1, t)).add(v(rnd() * 0.05, 0.02 + rnd() * 0.04, rnd() * 0.05));
        const sz = 0.16 + r01() * 0.06;
        spray(add, rnd, "peachCards", at, out.clone().add(v(0, 0.7, 0)), sz);
        spray(add, rnd, "peachCards", at, side.clone().multiplyScalar(j % 2 ? 1 : -1).add(v(0, 0.5, 0)), sz * 0.9);
      }
    }
  });
  // Ngọn: chùm hoa dựng + lộc non
  for (let j = 0; j < 6; j++) spray(add, rnd, "peachCards", p2.clone().add(v(rnd() * 0.06, -0.06 * j, rnd() * 0.06)), v(Math.sin(j * 2.1), 0.4, Math.cos(j * 2.1)), 0.18);
  return finish();
}

// Quất cảnh theo bảng .img2threejs/kumquat_reference.png: cao 1,3 m; chum men đỏ bầu viền vàng (miệng 0,5 m, cao 0,35 m) phủ
// rêu; thân xoắn ngắn tách 4 cành; tán tròn gồ ghề ~0,9 m ghép từ nhiều cụm chồng nhau. Tấm tán dán ảnh cành quất có quả
// (textures/foliage/kumquat_twig.png) nên lá + quả đúng nét vẽ; thêm ít quả khối nhô mặt tán cho nổi 3D, treo bao lì xì + thẻ đỏ.
function buildKumquat() {
  const { add, rnd, finish } = makeKit(POTTED_COLORS, 137);
  const r01 = () => rnd() + 0.5;
  // Chum bầu: đáy thắt, bụng phình, miệng hơi khum; 3 viền vàng (đáy, vai, miệng)
  const prof = [[0, 0], [0.2, 0], [0.24, 0.03], [0.29, 0.14], [0.3, 0.22], [0.27, 0.32], [0.25, 0.35]].map(([x, y]) => new THREE.Vector2(x, y));
  add("pot", new THREE.LatheGeometry(prof, 20), v(0, 0, 0), new THREE.Quaternion(), 0.03);
  for (const [y, r] of [[0.025, 0.225], [0.28, 0.285], [0.35, 0.25]] as const)
    add("gold", new THREE.TorusGeometry(r, 0.012, 4, 20).rotateX(Math.PI / 2), v(0, y, 0), new THREE.Quaternion(), 0.03);
  add("moss", new THREE.CircleGeometry(0.245, 16).rotateX(-Math.PI / 2), v(0, 0.33, 0), new THREE.Quaternion(), 0.1);
  // Thân xoắn ngắn rồi tách 4 cành chống tán
  const fork = v(0.02, 0.62, 0);
  add("bark", curveTube(v(0, 0.33, 0), v(-0.06, 0.48, 0.03), fork, 0.055, 0.04, 6, 7), v(0, 0, 0), new THREE.Quaternion(), 0.05);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + rnd() * 0.5;
    const out = v(Math.sin(a), 0, Math.cos(a));
    const tip = fork.clone().addScaledVector(out, 0.25).add(v(0, 0.3, 0));
    add("bark", curveTube(fork, fork.clone().addScaledVector(out, 0.12).add(v(0, 0.08, 0)), tip, 0.03, 0.015, 4, 5), v(0, 0, 0), new THREE.Quaternion(), 0.05);
  }
  // Tán: 1 cụm giữa + 6 cụm vòng quanh lệch cao thấp → bóng tròn nhưng mép gồ ghề như bảng
  // + 4 cụm thấp bọc đáy tán (đáy phẳng lộ lõi tối trông như cái nấm)
  const clumps: [THREE.Vector3, number][] = [[v(0, 1.02, 0), 0.34]];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rnd() * 0.5;
    clumps.push([v(Math.sin(a) * 0.25, 0.95 + rnd() * 0.3, Math.cos(a) * 0.25), 0.25 + r01() * 0.05]);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    clumps.push([v(Math.sin(a) * 0.2, 0.78, Math.cos(a) * 0.2), 0.2]);
  }
  for (const [c, R] of clumps) foliage(add, rnd, c, R, { core: "core", cards: "kumquatCards" }, 0.95, 2.2);
  // Quả khối nhô mặt tán (đa số ở nửa trên, đúng bảng)
  const fruit = new THREE.SphereGeometry(0.03, 8, 6);
  for (let i = 0; i < 26; i++) {
    const [c, R] = clumps[1 + (i % 6)]!;
    const ph = (rnd() + 0.5) * Math.PI * 2,
      y = 0.8 - (rnd() + 0.5) * 1.3;
    const rr = Math.sqrt(Math.max(0, 1 - y * y));
    add(i % 7 ? "kumquat" : "kumquatGreen", fruit.clone(), c.clone().add(v(Math.cos(ph) * rr * R * 0.8, y * R * 0.75, Math.sin(ph) * rr * R * 0.8)), new THREE.Quaternion(), 0.06);
  }
  // Bao lì xì đỏ + thẻ đỏ viền vàng treo dưới mép tán, mặt quay ra ngoài
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.6;
    const at = v(Math.sin(a) * 0.42, 0.85 + (i % 2) * 0.15, Math.cos(a) * 0.42);
    const q = new THREE.Quaternion().setFromAxisAngle(UP, a);
    const tag = i === 1;
    add("redPacket", new THREE.BoxGeometry(tag ? 0.06 : 0.09, tag ? 0.15 : 0.12, 0.008), at, q, 0.04);
    add("gold", new THREE.CircleGeometry(0.022, 8), at.clone().add(v(Math.sin(a) * 0.006, 0, Math.cos(a) * 0.006)), q, 0.02);
    if (tag) add("redPacket", new THREE.CylinderGeometry(0.008, 0.012, 0.06, 5), at.clone().add(v(0, -0.1, 0)), q, 0.02);
  }
  return finish();
}

// Hoa giấy chậu: chậu đất nung cao; gốc gỗ xoắn tách 3 cành vươn lệch, cong rủ ra ngoài. Hoa phủ gần kín (hoa giấy nở
// rộ thì lá chỉ lấp ló), mỗi chùm = cụm lá nhỏ làm nền + nhiều cặp tấm hoa bắt chéo, nên bóng cây lệch tự nhiên, không tròn.
function buildBougainvillea() {
  const { add, rnd, finish } = makeKit(POTTED_COLORS, 149);
  const r01 = () => rnd() + 0.5;
  const prof = [[0, 0], [0.22, 0], [0.3, 0.42]].map(([x, y]) => new THREE.Vector2(x, y));
  add("terracotta", new THREE.LatheGeometry(prof, 14), v(0, 0, 0), new THREE.Quaternion(), 0.04);
  add("terracotta", new THREE.TorusGeometry(0.3, 0.035, 5, 14).rotateX(Math.PI / 2), v(0, 0.42, 0), new THREE.Quaternion(), 0.04);
  add("moss", new THREE.CircleGeometry(0.28, 14).rotateX(-Math.PI / 2), v(0, 0.38, 0), new THREE.Quaternion(), 0.1);
  const fork = v(0.03, 0.75, 0);
  add("bark", curveTube(v(0, 0.38, 0), v(-0.05, 0.55, 0.02), fork, 0.045, 0.035, 5, 6), v(0, 0, 0), new THREE.Quaternion(), 0.05);
  const side = (n: THREE.Vector3) => v(n.z, 0, -n.x);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + rnd() * 0.6;
    const out = v(Math.sin(a), 0, Math.cos(a));
    const L = 0.45 + r01() * 0.25;
    // cành vươn lên rồi cong rủ ra ngoài
    const tip = fork.clone().addScaledVector(out, L).add(v(0, 0.15 + rnd() * 0.25, 0));
    const mid = fork.clone().addScaledVector(out, L * 0.35).add(v(0, 0.45, 0));
    add("bark", curveTube(fork, mid, tip, 0.028, 0.01, 5, 5), v(0, 0, 0), new THREE.Quaternion(), 0.05);
    const curve = new THREE.QuadraticBezierCurve3(fork, mid, tip);
    for (let j = 0; j < 4; j++) {
      const at = curve.getPoint(0.35 + j * 0.2);
      foliage(add, rnd, at, 0.2 + r01() * 0.05, { core: "core", cards: "leafCards" }, 0.9, 1.2);
      for (let k = 0; k < 5; k++) {
        const n = out.clone().multiplyScalar(0.6).add(v(rnd() * 1.4, 0.5 + rnd() * 0.8, rnd() * 1.4)).normalize();
        const p = at.clone().addScaledVector(n, 0.16);
        const sz = 0.2 + r01() * 0.07;
        add("bloomCards", card(n, sz, rnd() * 6.3), p, new THREE.Quaternion(), 0.08);
        add("bloomCards", card(side(n).add(v(0, 0.4, 0)).normalize(), sz * 0.85, rnd() * 6.3), p, new THREE.Quaternion(), 0.08);
      }
    }
  }
  return finish();
}

/** Liễu rủ Hồ Gươm: thân nghiêng nhẹ, cành tỏa vòm và nhiều dải lá xanh mướt rủ mềm xuống gần mặt đất/nước. */
function buildWillow() {
  const { add, rnd, finish } = makeKit(
    {
      bark: "#6e5c4a",
      core: "#4e7c3e",
      pointedCards: "#7cb852",
      drape: "#6ba845",
    },
    131,
  );
  add("bark", curveTube(v(0, 0, 0), v(0.28, 1.5, 0.12), v(0.45, 3.1, 0.18), 0.24, 0.13, 8, 7), v(0, 0, 0));
  const id = new THREE.Quaternion();
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2 + 0.3;
    const tip = v(0.45 + Math.cos(ang) * 2.1, 3.8 + (i % 2) * 0.45, 0.18 + Math.sin(ang) * 2.1);
    const mid = v(0.45 + Math.cos(ang) * 1.1, 3.95, 0.18 + Math.sin(ang) * 1.1);
    add("bark", curveTube(v(0.42, 2.85, 0.16), mid, tip, 0.08, 0.03, 6, 5), v(0, 0, 0));
    foliage(add, rnd, tip, 1.15, { core: "core", cards: "pointedCards" }, 0.72, 0.9);
    // Dải lá liễu rủ xuống từ mép tán
    for (let k = 0; k < 4; k++) {
      const a2 = ang + (k - 1.5) * 0.35;
      const top = v(tip.x + Math.cos(a2) * 0.65, tip.y - 0.1, tip.z + Math.sin(a2) * 0.65);
      const len = 1.65 + (k % 3) * 0.4;
      const bot = v(top.x + Math.cos(a2) * 0.15, Math.max(0.45, top.y - len), top.z + Math.sin(a2) * 0.15);
      const ctrl = v((top.x + bot.x) / 2 + Math.cos(a2) * 0.12, (top.y + bot.y) / 2, (top.z + bot.z) / 2 + Math.sin(a2) * 0.12);
      add("drape", curveTube(top, ctrl, bot, 0.045, 0.015, 5, 4), v(0, 0, 0), id, 0.1);
    }
  }
  foliage(add, rnd, v(0.45, 4.35, 0.18), 1.35, { core: "core", cards: "pointedCards" }, 0.65, 0.9);
  return finish();
}

/** Cây hoa phố Hà Nội (Phượng vĩ đỏ / Bằng lăng tím): tán xòe rộng phủ chùm hoa nổi trên đỉnh tán. */
function buildFloweringStreetTree(opts: {
  seed: number;
  trunkH: number;
  crownR: number;
  flat: number;
  bloomColor: string;
  bloomPart: "hibiscusCards" | "bloomCards";
}) {
  const { add, rnd, finish } = makeKit(
    {
      bark: "#736152",
      core: "#3a612c",
      // tên phải kết thúc "Cards" thì Tree mới gắn ảnh lá cắt alpha (tên "cards" ra tấm vuông đặc)
      leafCards: "#9fc27e",
      [opts.bloomPart]: opts.bloomColor,
    } as Record<string, string>,
    opts.seed,
  );
  const id = new THREE.Quaternion();
  add("bark", curveTube(v(0, 0, 0), v(0.08, opts.trunkH * 0.55, 0), v(0, opts.trunkH, 0), 0.25, 0.16, 7, 7), v(0, 0, 0));
  // Tán xòe kiểu cây đường phố: 5 cành chính chẻ 2–3 nhánh con, mỗi nhánh mang vài cụm lá nhỏ KHÔNG lõi
  // (lõi cầu lộ thành "cục" giữa tán); hoa đậu ở đầu nhánh như chùm thật.
  const clump = (at: THREE.Vector3, R: number) => {
    foliage(add, rnd, at, R, { cards: "leafCards" }, opts.flat, 1.1);
    for (let k = 0; k < 4; k++) {
      const a2 = rnd() * 6.3;
      const n = v(Math.cos(a2) * 0.6, 0.8, Math.sin(a2) * 0.6).normalize();
      const p = at.clone().add(v(Math.cos(a2) * R * 0.55, R * opts.flat * (0.1 + 0.4 * Math.abs(rnd())), Math.sin(a2) * R * 0.55));
      add(opts.bloomPart, card(n, 0.5 + Math.abs(rnd()) * 0.25, rnd() * 6.3), p, id, 0.1);
    }
  };
  const top = v(0, opts.trunkH, 0);
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2 + 0.4 + rnd() * 0.3;
    const reach = opts.crownR * (0.75 + Math.abs(rnd()) * 0.25);
    const mid = v(Math.cos(ang) * reach * 0.55, opts.trunkH + 0.8 + (i % 2) * 0.25, Math.sin(ang) * reach * 0.55);
    add("bark", curveTube(v(0, opts.trunkH - 0.25, 0), top.clone().lerp(mid, 0.5).add(v(0, 0.2, 0)), mid, 0.1, 0.06, 5, 5), v(0, 0, 0));
    const subs = 2 + (i % 2);
    for (let j = 0; j < subs; j++) {
      const a3 = ang + (j - (subs - 1) / 2) * 0.55 + rnd() * 0.2;
      const tip = v(Math.cos(a3) * reach * 1.05, mid.y + 0.35 + Math.abs(rnd()) * 0.45, Math.sin(a3) * reach * 1.05);
      add("bark", curveTube(mid, mid.clone().lerp(tip, 0.5).add(v(0, 0.15, 0)), tip, 0.05, 0.025, 4, 4), v(0, 0, 0));
      clump(tip, opts.crownR * 0.42);
      clump(mid.clone().lerp(tip, 0.55).add(v(0, 0.2, 0)), opts.crownR * 0.3);
    }
  }
  // cụm đỉnh nhỏ che chỗ các cành gặp nhau
  clump(v(0, opts.trunkH + 1.35, 0), opts.crownR * 0.4);
  return finish();
}

const BUILDERS = {
  papaya: buildPapaya,
  banana: buildBanana,
  banyan: buildBanyan,
  starfruit: buildStarfruit,
  bamboo: buildBamboo,
  peach: buildPeach,
  kumquat: buildKumquat,
  bougainvillea: buildBougainvillea,
  mango: () => buildLeafy({ seed: 71, trunkH: 2.2, trunkR: 0.26, branches: 4, reach: 1.6, crownR: 2.0, flat: 0.75, dark: true }),
  longan: () => buildLeafy({ seed: 83, trunkH: 1.4, trunkR: 0.24, branches: 5, reach: 2.4, crownR: 1.7, flat: 0.55, dark: true }),
  sau: () => buildLeafy({ seed: 97, trunkH: 4.2, trunkR: 0.22, branches: 3, reach: 1.2, crownR: 1.8, flat: 0.8, dark: false }),
  willow: buildWillow,
  // cây ăn quả mua trong vườn (bảng .img2threejs/ref_apple.png, ref_orange.png)
  apple: () => buildOrchard({ seed: 307, cards: "appleCards", fruit: "#d42a22", fruitR: 0.09, forkH: 1.1, arms: 5, armLen: 1.25, crownH: 3.0, padR: 0.8, fruits: 34, trunkR: 0.24, lowPads: false, fruitDrop: 0.45 }),
  orange: () => buildOrchard({ seed: 311, cards: "orangeCards", fruit: "#f2911a", fruitR: 0.1, forkH: 1.35, arms: 6, armLen: 0.6, crownH: 3.0, padR: 0.78, fruits: 40, trunkR: 0.15, lowPads: false, fruitDrop: 0.1 }),
  // cây đặc trưng Hà Nội: bàng tán tầng xoè ngang, hoa sữa tán cao tròn, lộc vừng thân thấp toả rộng ven hồ
  bang: () => buildLeafy({ seed: 211, trunkH: 3.0, trunkR: 0.28, branches: 6, reach: 2.6, crownR: 1.6, flat: 0.38, dark: false, cards: "bangCards" }),
  hoasua: () => buildLeafy({ seed: 223, trunkH: 4.6, trunkR: 0.26, branches: 4, reach: 1.4, crownR: 2.2, flat: 0.95, dark: false, cards: "hoasuaCards" }),
  locvung: () => buildLeafy({ seed: 227, trunkH: 1.5, trunkR: 0.34, branches: 5, reach: 2.8, crownR: 1.7, flat: 0.55, dark: false, cards: "locvungCards" }),
  flamboyant: () =>
    buildFloweringStreetTree({
      seed: 149,
      trunkH: 3.4,
      crownR: 2.1,
      flat: 0.52,
      bloomColor: "#e6432e",
      bloomPart: "hibiscusCards",
    }),
  banglang: () =>
    buildFloweringStreetTree({
      seed: 163,
      trunkH: 3.2,
      crownR: 1.75,
      flat: 0.72,
      bloomColor: "#9c6bd6",
      bloomPart: "bloomCards",
    }),
} as const;
export type TreeKind = keyof typeof BUILDERS;

/** Một cây theo loại; lá vẽ 2 mặt, quả hơi bóng. */
// Hình mỗi loại chỉ dựng 1 lần, mọi cây cùng loại dùng chung (đỡ CPU lúc vào cảnh và bộ nhớ GPU)
const cache: Partial<Record<TreeKind, (readonly [string, THREE.BufferGeometry])[]>> = {};

// Ảnh vẽ tay (đã tách nền / làm liền mép bằng scripts/key-leaf.py, scripts/seamless-tile.py)
const TEX = {
  leafRound: "/textures/foliage/leaf_round.webp",
  leafPointed: "/textures/foliage/leaf_pointed.webp",
  bloomCards: "/textures/foliage/flower_bougainvillea.webp",
  hibiscusCards: "/textures/foliage/flower_hibiscus.webp",
  peachCards: "/textures/foliage/flower_peach.webp",
  kumquatCards: "/textures/foliage/kumquat_twig.webp",
  starfruitCards: "/textures/foliage/leaf_starfruit.webp",
  appleCards: "/textures/foliage/leaf_apple.webp",
  orangeCards: "/textures/foliage/leaf_orange.webp",
  bark: "/textures/bark/bark.webp",
  bangCards: "/textures/foliage/leaf_bang.webp",
  hoasuaCards: "/textures/foliage/leaf_hoasua.webp",
  locvungCards: "/textures/foliage/leaf_locvung.webp",
};
const BARK_PARTS = new Set(["bark", "barkLight", "aerial"]);

/** Tấm lá/hoa: ảnh vẽ tay cắt alpha, 2 mặt; nhuộm qua vertex color. Ảnh chọn theo tên vật liệu (`pointedCards`, `bloomCards`…). */
/**
 * Tấm 2 mặt mà mặt sau vẫn đón sáng như mặt trước: nhân đôi tam giác, đảo thứ tự đỉnh, GIỮ pháp tuyến hướng ra ngoài.
 * DoubleSide của three lật pháp tuyến ở mặt sau → tấm quay lưng về máy thành mảng đen kịt giữa tán.
 */
const twoSidedCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
export function twoSided(g: THREE.BufferGeometry) {
  const hit = twoSidedCache.get(g);
  if (hit) return hit;
  const src = g.index ? g.toNonIndexed() : g;
  const out = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(src.attributes) as [string, THREE.BufferAttribute][]) {
    const n = attr.count,
      w = attr.itemSize;
    const arr = new Float32Array(n * w * 2);
    arr.set(attr.array as Float32Array, 0);
    // bản sao: mỗi tam giác (a, b, c) → (a, c, b)
    for (let t = 0; t < n; t += 3)
      for (const [dst, from] of [[0, 0], [1, 2], [2, 1]] as const)
        for (let k = 0; k < w; k++) arr[(n + t + dst) * w + k] = attr.getComponent(t + from, k);
    out.setAttribute(name, new THREE.BufferAttribute(arr, w));
  }
  twoSidedCache.set(g, out);
  return out;
}

export function CardsMesh({ g, part, castShadow = true }: { g: THREE.BufferGeometry; part: string; castShadow?: boolean }) {
  const tex = useTexture(part === "pointedCards" ? TEX.leafPointed : part in TEX && part.endsWith("Cards") ? TEX[part as keyof typeof TEX] : TEX.leafRound);
  tex.colorSpace = THREE.SRGBColorSpace;
  return (
    // tấm lá không nhận bóng: tự đổ bóng lên nhau thành mảng đen kịt trong tán
    <mesh geometry={twoSided(g)} castShadow={castShadow}>
      <meshStandardMaterial map={tex} vertexColors alphaTest={0.5} roughness={0.9} />
    </mesh>
  );
}

/** Thân/cành/rễ: ảnh vỏ cây lặp theo UV mét của ống, nhuộm qua vertex color. */
function BarkMesh({ g, castShadow = true }: { g: THREE.BufferGeometry; castShadow?: boolean }) {
  const tex = useTexture(TEX.bark);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return (
    <mesh geometry={g} castShadow={castShadow} receiveShadow>
      <meshStandardMaterial map={tex} vertexColors roughness={0.95} />
    </mesh>
  );
}

/**
 * `fruit`: tiến độ lứa quả 0–1 (0 = vừa hái, 1 = chín) — chỉ cây khế; bỏ trống = chín. `fruitCount`: số quả hiện
 * (khớp sản lượng thật, bị trộm thì giảm), bỏ trống = đủ chỗ đậu. fruit < 0 = cây không quả.
 */
export function Tree({
  kind,
  position,
  rotationY = 0,
  scale = 1,
  fruit = 1,
  fruitCount,
  castShadow = true,
}: {
  kind: TreeKind;
  position?: [number, number, number];
  rotationY?: number;
  scale?: number;
  fruit?: number;
  fruitCount?: number;
  castShadow?: boolean;
}) {
  const geos = useMemo(() => (cache[kind] ??= BUILDERS[kind]()), [kind]);
  return (
    <group position={position} rotation-y={rotationY} scale={scale}>
      {geos.map(([p, g]) =>
        (p === "fruit" || p === "fruitStem") && (kind === "apple" || kind === "orange") && fruit < 1 ? null
        : p.endsWith("Cards") ? (
          <Suspense key={p} fallback={null}>
            <CardsMesh g={g} part={p} castShadow={castShadow} />
          </Suspense>
        ) : BARK_PARTS.has(p) ? (
          <Suspense key={p} fallback={null}>
            <BarkMesh g={g} castShadow={castShadow} />
          </Suspense>
        ) : (
          <mesh key={p} geometry={g} castShadow={castShadow} receiveShadow>
            <meshStandardMaterial
              vertexColors
              roughness={
                p === "fruit" ||
                p === "ripe" ||
                p === "bud" ||
                p === "kumquat" ||
                p === "kumquatGreen" ||
                p === "pot" ||
                p === "gold"
                  ? 0.45
                  : 0.85
              }
              side={THREE.DoubleSide}
              flatShading={p === "trunk" || p === "sheath"}
            />
          </mesh>
        ),
      )}
      {kind === "starfruit" && fruit >= 0 && (
        <StarfruitFruits
          progress={fruit}
          count={fruitCount ?? STARFRUIT_ANCHORS.length}
        />
      )}
    </group>
  );
}

export interface StreetTreeInstance {
  position: [number, number, number];
  scale: number;
  rotationY: number;
}
interface StreetTreePartProps {
  part: string;
  geometry: THREE.BufferGeometry;
  instances: readonly StreetTreeInstance[];
}
function StreetTreePart({ part, geometry, instances }: StreetTreePartProps) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const cards = part.endsWith("Cards");
  const leafUrl =
    part === "pointedCards"
      ? TEX.leafPointed
      : part === "bloomCards" || part === "hibiscusCards" || part === "peachCards" || part === "kumquatCards" || part === "starfruitCards"
        ? TEX[part]
        : TEX.leafRound;
  const { bark, leaf } = useTexture({ bark: TEX.bark, leaf: leafUrl });
  const source = cards ? twoSided(geometry) : geometry;
  const material = useMemo(() => {
    bark.colorSpace = leaf.colorSpace = THREE.SRGBColorSpace;
    bark.wrapS = bark.wrapT = THREE.RepeatWrapping;
    return new THREE.MeshStandardMaterial({
      map: cards ? leaf : BARK_PARTS.has(part) ? bark : null,
      vertexColors: true,
      alphaTest: cards ? 0.5 : 0,
      roughness: 0.95,
    });
  }, [bark, leaf, cards, part]);
  useDispose(material, (material) => material.dispose());
  const camera = useThree((s) => s.camera);
  const elapsed = useRef(1);
  const shown = useRef(new Set<number>());
  const scratch = useMemo(
    () => ({
      camera: new THREE.Vector3(),
      dummy: new THREE.Object3D(),
      color: new THREE.Color(),
    }),
    [],
  );
  const refresh = useCallback(() => {
    const target = mesh.current;
    if (!target) return;
    target.updateWorldMatrix(true, false);
    target.worldToLocal(scratch.camera.copy(camera.position));
    let count = 0;
    instances.forEach((instance, i) => {
      // Far trees retain the same trunk and crown core; only individual leaf cards drop out.
      const limit = shown.current.has(i) ? 105 : 90;
      const near =
        Math.hypot(
          instance.position[0] - scratch.camera.x,
          instance.position[2] - scratch.camera.z,
        ) < limit;
      if (cards && !near) {
        shown.current.delete(i);
        return;
      }
      if (cards) shown.current.add(i);
      scratch.dummy.position.set(...instance.position);
      scratch.dummy.scale.setScalar(instance.scale);
      scratch.dummy.rotation.set(0, instance.rotationY, 0);
      scratch.dummy.updateMatrix();
      target.setMatrixAt(count, scratch.dummy.matrix);
      const shade = 0.96 + Math.sin(i * 2.4) * 0.04;
      target.setColorAt(count, scratch.color.setRGB(shade, shade, shade));
      count++;
    });
    target.count = count;
    target.instanceMatrix.needsUpdate = true;
    if (target.instanceColor) target.instanceColor.needsUpdate = true;
    target.computeBoundingSphere();
  }, [camera, instances, cards, scratch]);
  useLayoutEffect(refresh, [refresh]);
  useFrame((_, delta) => {
    if (!cards || (elapsed.current += delta) < 0.4) return;
    elapsed.current = 0;
    refresh();
  });
  // Cached tree geometry and leaf/bark maps are also used by farm trees.
  return (
    <instancedMesh
      ref={mesh}
      args={[source, material, instances.length]}
      dispose={null}
      castShadow={!cards}
      receiveShadow={!cards}
    />
  );
}
interface StreetTreesProps {
  instances: readonly StreetTreeInstance[];
  kind?: TreeKind;
}
export function StreetTrees({ instances, kind = "sau" }: StreetTreesProps) {
  const parts = useMemo(() => (cache[kind] ??= BUILDERS[kind]()), [kind]);
  return (
    <group name={`hanoi:street-trees:${kind}`}>
      {parts.map(([part, geometry]) => (
        <StreetTreePart key={part} part={part} geometry={geometry} instances={instances} />
      ))}
    </group>
  );
}

// hoa khế thật nhỏ li ti mọc chùm: hạt tròn nhỏ, nhiều hạt/chùm (khối 20 mặt to cũ trông như cục đá tím)
const FLOWER_GEO = new THREE.SphereGeometry(0.022, 6, 4);
// Quả = ảnh vẽ tay (quả + cuống + 2 lá) dán 2 tấm bắt chéo có chiếu sáng; 2 ảnh riêng quả xanh / quả chín vàng
let fruitTex: THREE.Texture | undefined, greenTex: THREE.Texture | undefined;
const loadTex = (url: string) => new THREE.TextureLoader().load(url, (t) => (t.colorSpace = THREE.SRGBColorSpace));
const FRUIT_CROSS = (() => {
  const a = new THREE.PlaneGeometry(0.45 * (138 / 256), 0.45).translate(0, -0.225, 0);
  return twoSided(mergeGeometries([a, a.clone().rotateY(Math.PI / 2)])!);
})();
const PINK = new THREE.Color("#e6a0c4");
/** Ngưỡng chín riêng từng quả (0,72–0,97): quả trên cây vàng dần từng quả, không đổi màu đồng loạt. */
const ripeAt = (i: number) => 0.72 + 0.25 * ((i * 0.618) % 1);

/**
 * Quả khế theo tiến độ lứa: < 0,3 chỉ có chùm hoa hồng; 0,3–0,9 quả non xanh lớn dần; từ 0,72 từng quả lần lượt chín
 * vàng (ngưỡng riêng mỗi quả). Mỗi chỗ đậu 1 quả; vẽ instancing (1 lần vẽ cho quả xanh + 1 cho quả chín).
 */
function StarfruitFruits({ progress, count }: { progress: number; count: number }) {
  const mesh = useMemo(() => {
    const flowering = progress < 0.3;
    const n = Math.min(count, STARFRUIT_ANCHORS.length);
    const g = new THREE.Group();
    if (flowering) {
      // chùm 4 bông nhỏ quanh mỗi chỗ đậu
      if (!n) return g;
      const m = new THREE.InstancedMesh(FLOWER_GEO, new THREE.MeshStandardMaterial({ roughness: 0.55, color: PINK }), n * 7);
      const mat = new THREE.Matrix4();
      for (let i = 0; i < n; i++)
        for (let k = 0; k < 7; k++)
          m.setMatrixAt(i * 7 + k, mat.makeTranslation(STARFRUIT_ANCHORS[i]!.clone().add(new THREE.Vector3(Math.cos(k * 2.4) * 0.05, -0.025 * (k % 3), Math.sin(k * 2.4) * 0.05))));
      g.add(m);
      return g;
    }
    fruitTex ??= loadTex("/textures/fruit/starfruit.webp");
    greenTex ??= loadTex("/textures/fruit/starfruit_green.webp");
    const grow = 0.45 + 0.55 * Math.min(1, (progress - 0.3) / 0.6);
    const ripe = [...Array(n).keys()].filter((i) => progress >= ripeAt(i));
    const raw = [...Array(n).keys()].filter((i) => progress < ripeAt(i));
    const mat = new THREE.Matrix4(),
      q = new THREE.Quaternion();
    for (const [ids, tex] of [[raw, greenTex], [ripe, fruitTex]] as const) {
      if (!ids.length) continue; // InstancedMesh 0 phần tử → WebGPU báo lỗi buffer kích thước 0
      const m = new THREE.InstancedMesh(FRUIT_CROSS, new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, roughness: 0.6 }), ids.length);
      ids.forEach((i, j) => {
        q.setFromAxisAngle(UP, i * 2.39);
        m.setMatrixAt(j, mat.compose(STARFRUIT_ANCHORS[i]!, q, new THREE.Vector3(grow, grow, grow)));
      });
      m.castShadow = true;
      g.add(m);
    }
    return g;
  }, [progress, count]);
  return <primitive object={mesh} />;
}
