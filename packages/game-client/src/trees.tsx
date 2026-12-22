// Cây dựng bằng code theo bảng thiết kế (.img2threejs/<cây>/reference.png), so ảnh chụp 3 góc ở /lab/asset rồi chỉnh.
// Gốc toạ độ ở chân thân, 1 đơn vị = 1 m. Gộp theo vật liệu qua kit → mỗi cây ~4–6 lần vẽ.
import { useDispose } from "./hooks/use-dispose";
import { useDisposeMeshes } from "./hooks/use-dispose-meshes";
import { disposeModelObjects } from "./dispose-model-objects";
import { Suspense, useMemo } from "react";
import { useTexture } from "@react-three/drei";
import { useStreetTreeInstances } from "./hooks/use-street-tree-instances";
import { cameraPosition, dot, fract, positionWorld, screenCoordinate, smoothstep, varying, vec2 } from "three/tsl";
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { makeKit, v } from "./kit";

import {
  buildBanana, buildBanyan, buildHedge, buildLeafy, buildOrchard, buildPapaya, buildStarfruit,
  card, curveTube, foliage, STARFRUIT_ANCHORS, UP,
} from "./tree-geometry";

export { card, curveTube, foliage } from "./tree-geometry";

// ─────────────────────────────── TRE ───────────────────────────────
// Bụi tre: 15 thân có đốt mọc từ ụ đất, xoè nhẹ, ngọn cong; nửa trên thân mọc cành ngắn mang chùm lá nhọn (ảnh lá nhọn).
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
  for (let i = 0; i < 15; i++) {
    const base = v(rnd() * 1.1, 0, rnd() * 1.1);
    const out = base.clone().setY(0);
    if (out.lengthSq() < 0.01) out.set(rnd(), 0, rnd());
    out.normalize();
    const h = 5.5 + r01() * 2.5;
    const top = base.clone().addScaledVector(out, h * 0.22).setY(h);
    const mid = base.clone().addScaledVector(out, h * 0.05).setY(h * 0.55);
    add("culm", curveTube(base, mid, top, 0.065, 0.035, 10, 6), v(0, 0, 0), new THREE.Quaternion(), 0.06);
    const curve = new THREE.QuadraticBezierCurve3(base, mid, top);
    for (let k = 1; k < 10; k++) add("node", new THREE.TorusGeometry(0.06 - k * 0.002, 0.012, 3, 6).rotateX(Math.PI / 2), curve.getPoint(k / 10), new THREE.Quaternion(), 0.04);
    if (r01() > 0.5) add("sheath", new THREE.CylinderGeometry(0.075, 0.07, 0.5, 6, 1, true, 0, 2.2), base.clone().setY(0.35), new THREE.Quaternion().setFromAxisAngle(UP, rnd() * 6), 0.1);
    // Cành ngắn dọc nửa trên, đầu cành là chùm 6 lá lưỡi mác xoè quạt, rủ dần (đặc trưng lá tre)
    for (let k = 0; k < 10; k++) {
      const p = curve.getPoint(0.34 + k * 0.07);
      const yaw = (rnd() + 0.5) * Math.PI * 2;
      const tip = p.clone().add(v(Math.sin(yaw) * 0.5, 0.15, Math.cos(yaw) * 0.5));
      add("culm", curveTube(p, p.clone().lerp(tip, 0.5).add(v(0, 0.05, 0)), tip, 0.012, 0.008, 2, 4), v(0, 0, 0), new THREE.Quaternion(), 0.04);
      for (let f = 0; f < 6; f++) {
        const fan = (f / 5 - 0.5) * 1.6;
        const q = new THREE.Quaternion()
          .setFromAxisAngle(UP, yaw + fan)
          .multiply(new THREE.Quaternion().setFromAxisAngle(v(1, 0, 0), Math.PI / 2 + 0.35 + Math.abs(fan) * 0.35 + rnd() * 0.25));
        add(f % 3 ? "leaf" : "leafDark", BAMBOO_LEAF.clone().scale(1.5 + rnd() * 0.4, 1.3 + rnd() * 0.4, 1), tip, q, 0.12);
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

/** Liễu rủ Hồ Gươm: thân nghiêng nhẹ về +Z, tán vòm thoáng và các dải thẻ lá nhọn rủ mềm (không dùng ống đặc). */
function buildWillow() {
  const { add, rnd, finish } = makeKit(
    {
      bark: "#665545",
      core: "#466e38",
      pointedCards: "#689448",
    },
    131,
  );
  const id = new THREE.Quaternion();
  // Thân hơi nghiêng về +Z để khi đặt ven hồ cành vươn ra mặt nước
  add("bark", curveTube(v(0, 0, 0), v(0.08, 1.7, 0.35), v(0.14, 3.4, 0.65), 0.24, 0.13, 8, 7), v(0, 0, 0));
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2 + 0.3;
    const reach = 2.0 + (i % 2) * 0.4;
    const tip = v(0.14 + Math.cos(ang) * reach, 4.1 + (i % 2) * 0.4, 0.65 + Math.sin(ang) * reach);
    const mid = v(0.14 + Math.cos(ang) * reach * 0.52, 4.35, 0.65 + Math.sin(ang) * reach * 0.52);
    add("bark", curveTube(v(0.13, 3.1, 0.58), mid, tip, 0.08, 0.028, 6, 5), v(0, 0, 0));
    foliage(add, rnd, tip, 1.05, { core: "core", cards: "pointedCards" }, 0.68, 0.9);
    // Dải cành lá liễu rủ bằng chuỗi thẻ lá alpha đan chéo (nhẹ, mềm, không lộ ống nhựa)
    for (let k = 0; k < 5; k++) {
      const a2 = ang + (k - 2) * 0.32;
      const r2 = 0.55 + (k % 2) * 0.35;
      const sx = tip.x + Math.cos(a2) * r2;
      const sz = tip.z + Math.sin(a2) * r2;
      const drops = 4 + (k % 3);
      for (let d = 0; d < drops; d++) {
        const py = Math.max(0.85, tip.y - 0.35 - d * 0.46);
        const sway = d * 0.06;
        const p = v(sx + Math.cos(a2) * sway, py, sz + Math.sin(a2) * sway);
        const szCard = 0.62 - d * 0.05;
        add("pointedCards", card(v(Math.cos(a2), 0.15, Math.sin(a2)).normalize(), szCard, Math.PI), p, id, 0.1);
        add("pointedCards", card(v(-Math.sin(a2), 0.15, Math.cos(a2)).normalize(), szCard * 0.9, Math.PI), p, id, 0.1);
      }
    }
  }
  foliage(add, rnd, v(0.14, 4.7, 0.65), 1.35, { core: "core", cards: "pointedCards" }, 0.62, 0.95);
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
  hedge: buildHedge,
  // cây ăn quả mua trong vườn (bảng .img2threejs/ref_apple.png, ref_orange.png)
  apple: () => buildOrchard({ seed: 307, cards: "appleCards", fruit: "#d42a22", fruitR: 0.09, forkH: 1.1, arms: 5, armLen: 1.25, crownH: 3.0, padR: 0.8, fruits: 34, trunkR: 0.24, lowPads: false, fruitDrop: 0.45 }),
  orange: () => buildOrchard({ seed: 311, cards: "orangeCards", fruit: "#f2911a", fruitR: 0.1, forkH: 1.35, arms: 6, armLen: 0.6, crownH: 3.0, padR: 0.78, fruits: 40, trunkR: 0.15, lowPads: false, fruitDrop: 0.1 }),
  // cây đặc trưng Hà Nội: bàng tán tầng xoè ngang, hoa sữa tán cao tròn, lộc vừng thân cổ thụ toả rộng ven hồ
  bang: () => buildLeafy({ seed: 211, trunkH: 3.0, trunkR: 0.28, branches: 6, reach: 2.6, crownR: 1.6, flat: 0.38, dark: true, cards: "bangCards" }),
  hoasua: () => buildLeafy({ seed: 223, trunkH: 4.6, trunkR: 0.26, branches: 4, reach: 1.4, crownR: 2.2, flat: 0.95, dark: false, cards: "hoasuaCards" }),
  locvung: () => buildLeafy({ seed: 227, trunkH: 2.55, trunkR: 0.32, branches: 5, reach: 2.7, crownR: 1.75, flat: 0.56, dark: true, cards: "locvungCards" }),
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

export function CardsMesh({ g, part, wilted, castShadow = true }: { wilted?: boolean; g: THREE.BufferGeometry; part: string; castShadow?: boolean }) {
  const tex = useTexture(part === "pointedCards" ? TEX.leafPointed : part in TEX && part.endsWith("Cards") ? TEX[part as keyof typeof TEX] : TEX.leafRound);
  tex.colorSpace = THREE.SRGBColorSpace;
  return (
    // tấm lá không nhận bóng: tự đổ bóng lên nhau thành mảng đen kịt trong tán
    <mesh geometry={twoSided(g)} castShadow={castShadow}>
      <meshStandardMaterial color={wilted ? "#ff7840" : "#ffffff"} map={tex} vertexColors alphaTest={0.5} roughness={0.9} />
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
  wilted,
  fruit = 1,
  fruitCount,
  castShadow = true,
}: {
  kind: TreeKind;
  position?: [number, number, number];
  rotationY?: number;
  scale?: number;
  wilted?: boolean;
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
            <CardsMesh g={g} part={p} wilted={wilted} castShadow={castShadow} />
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
  capacity: number;
  maxDistance?: number;
  canopyBounds?: THREE.Box3;
}
// Complementary screen-door masks keep depth writes and avoid a transparent pass.
// Finish before leaf cards enter the CPU culling band at 90?105 m.
export function treeDetailMask(maxDistance?: number) {
  const end = maxDistance === undefined ? 85 : maxDistance - 10;
  const distance = positionWorld.xz.sub(cameraPosition.xz).length();
  const fade = varying(smoothstep(maxDistance === undefined ? 69 : end - 35, end, distance));
  const noise = fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.982);
  return fract(noise).greaterThanEqual(fade);
}

function StreetTreePart({ part, geometry, instances, capacity, maxDistance, canopyBounds }: StreetTreePartProps) {
  const cards = part.endsWith("Cards");
  const leafUrl =
    part === "pointedCards"
      ? TEX.leafPointed
      : part in TEX
        ? TEX[part as keyof typeof TEX]
        : TEX.leafRound;
  const { bark, leaf } = useTexture({ bark: TEX.bark, leaf: leafUrl });
  const source = cards ? twoSided(geometry) : geometry;
  const material = useMemo(() => {
    bark.colorSpace = leaf.colorSpace = THREE.SRGBColorSpace;
    bark.wrapS = bark.wrapT = THREE.RepeatWrapping;
    const Material = maxDistance === undefined ? THREE.MeshStandardMaterial : THREE.MeshStandardNodeMaterial;
    const material = new Material({
      map: cards ? leaf : BARK_PARTS.has(part) ? bark : null,
      vertexColors: true,
      alphaTest: cards ? 0.5 : 0,
      roughness: 0.95,
    });
    if (material instanceof THREE.MeshStandardNodeMaterial)
      material.maskNode = treeDetailMask(cards ? undefined : maxDistance);
    return material;
  }, [bark, leaf, cards, part, maxDistance]);
  useDispose(material, (material) => material.dispose());
  const mesh = useStreetTreeInstances(instances, cards, source, material, capacity, maxDistance, canopyBounds);
  useDisposeMeshes(() => [mesh.current]);
  // Cached tree geometry and leaf/bark maps are also used by farm trees.
  return (
    <instancedMesh
      ref={mesh}
      args={[source, material, capacity]}
      dispose={null}
      castShadow={!cards}
      receiveShadow={!cards}
    />
  );
}
interface StreetTreesProps {
  instances: readonly StreetTreeInstance[];
  capacity?: number;
  kind?: TreeKind;
  maxDistance?: number;
  occludeCanopy?: boolean;
}
export function StreetTrees({ instances, capacity = instances.length, kind = "sau", maxDistance, occludeCanopy = false }: StreetTreesProps) {
  const parts = useMemo(() => (cache[kind] ??= BUILDERS[kind]()), [kind]);
  const canopyBounds = useMemo(() => {
    if (!occludeCanopy) return undefined;
    const bounds = new THREE.Box3();
    for (const [part, geometry] of parts) {
      if (!isCanopyPart(part)) continue;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      if (geometry.boundingBox) bounds.union(geometry.boundingBox);
    }
    return bounds;
  }, [occludeCanopy, parts]);
  return (
    <group name={`hanoi:street-trees:${kind}`}>
      {parts.map(([part, geometry]) => (
        <StreetTreePart key={part} part={part} geometry={geometry} instances={instances} capacity={Math.max(capacity, instances.length)} maxDistance={maxDistance} canopyBounds={isCanopyPart(part) ? canopyBounds : undefined} />
      ))}
    </group>
  );
}

function isCanopyPart(part: string) {
  return part.endsWith("Cards") || part === "core" || part === "leafCore";
}

// hoa khế thật nhỏ li ti mọc chùm: hạt tròn nhỏ, nhiều hạt/chùm (khối 20 mặt to cũ trông như cục đá tím)
const FLOWER_GEO = new THREE.SphereGeometry(0.022, 6, 4);
// Quả = ảnh vẽ tay (quả + cuống + 2 lá) dán 2 tấm bắt chéo có chiếu sáng; 2 ảnh riêng quả xanh / quả chín vàng
let fruitTex: THREE.Texture | undefined, greenTex: THREE.Texture | undefined;
const loadTex = (url: string) => new THREE.TextureLoader().load(url, (t) => (t.colorSpace = THREE.SRGBColorSpace));
const FRUIT_CROSS = (() => {
  const a = new THREE.PlaneGeometry(0.25 * (138 / 256), 0.25).translate(0, -0.125, 0);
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
  useDispose(mesh, (group) => {
    group.traverse((object) => {
      const part = object as THREE.Mesh;
      if (part.isMesh) for (const material of Array.isArray(part.material) ? part.material : [part.material]) material.dispose();
    });
    disposeModelObjects(group);
  });
  return <primitive object={mesh} />;
}
