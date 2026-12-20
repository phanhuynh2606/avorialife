import * as THREE from "three/webgpu";
import { E, makeKit, v } from "./kit";

export const UP = new THREE.Vector3(0, 1, 0);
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

/** Tán lá tỏa tự nhiên: rải thẻ lá xòe tự do trong thể tích cụm (không lõi cầu, không dán bọc vỏ bóng). */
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
  const r01 = () => rnd() + 0.5;
  // Rải nhiều thẻ lá đan xòe trong thể tích elipxoit để tán dày tự nhiên mà vẫn thấy khe hở bầu trời & cành cây
  const n = Math.round((14 + R * R * 10) * density);
  for (let i = 0; i < n; i++) {
    const u = v(rnd() * 2, rnd() * 2, rnd() * 2);
    if (u.lengthSq() > 1) u.normalize().multiplyScalar(0.35 + r01() * 0.65);
    // Đẩy một phần lá vươn ra rìa bất đối xứng (tới 1.15R) để mép tán xòe lởm chởm như lá thật
    const spread = 0.85 + r01() * 0.35;
    const off = v(u.x * R * spread, u.y * R * flat * (0.75 + r01() * 0.35), u.z * R * spread);
    const edge = Math.hypot(u.x, u.z);
    const out = v(off.x, 0, off.z);
    if (out.lengthSq() < 1e-4) out.set(1, 0, 0);
    else out.normalize();
    // Lá trên ngửa hứng nắng, lá rìa xòe nghiêng/rủ nhẹ ra ngoài thay vì dán tiếp tuyến vỏ cầu
    const face = v(0, 1, 0)
      .addScaledVector(out, 0.35 + edge * 1.1)
      .add(v(rnd() * 0.9, rnd() * 0.5 - (edge > 0.65 ? 0.45 : 0), rnd() * 0.9))
      .normalize();
    const size = R * (0.58 + r01() * 0.34);
    const g = card(face, size, r01() * Math.PI * 2);
    // Pháp tuyến chiếu sáng mềm theo khối tán để chuyển sáng-tối êm
    const nv = v(off.x / R, off.y / (R * flat) + 0.4, off.z / R).normalize();
    const nor = g.getAttribute("normal");
    for (let k = 0; k < nor.count; k++) nor.setXYZ(k, nv.x, nv.y, nv.z);
    add(parts.cards, g, c.clone().add(off), id, 0.14);
    // makeKit.add writes world positions and tint directly onto these non-indexed cards.
    const pos = g.getAttribute("position");
    const color = g.getAttribute("color");
    for (let k = 0; k < pos.count; k++) {
      const x = (pos.getX(k) - c.x) / R;
      const y = (pos.getY(k) - c.y) / (R * flat);
      const z = (pos.getZ(k) - c.z) / R;
      const ao = 1 - 0.22 * Math.max(0, 1 - x * x - y * y - z * z);
      color.setXYZ(k, color.getX(k) * ao, color.getY(k) * ao, color.getZ(k) * ao);
    }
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

export function buildPapaya() {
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

export function buildBanana() {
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

export function buildBanyan() {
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
export function buildLeafy(o: { seed: number; trunkH: number; trunkR: number; branches: number; reach: number; crownR: number; flat: number; dark: boolean; cards?: SpeciesCards }) {
  const { add, rnd, finish } = makeKit({ ...LEAFY_COLORS, ...(o.cards ? { [o.cards]: "#ffffff" } : {}) } as Record<string, string>, o.seed);

  const r01 = () => rnd() + 0.5;
  const top = v(rnd() * 0.3, o.trunkH, rnd() * 0.3);
  add("bark", curveTube(v(0, 0, 0), v(rnd() * 0.3, o.trunkH * 0.5, rnd() * 0.3), top, o.trunkR, o.trunkR * 0.7, 6, 8), v(0, 0, 0), new THREE.Quaternion(), 0.06);
  const parts = { cards: o.cards ?? (o.dark ? ("pointedCards" as const) : ("leafCards" as const)) };
  for (let i = 0; i < o.branches; i++) {
    const a = (i / o.branches) * Math.PI * 2 + rnd() * 0.5;
    const out = v(Math.sin(a), 0, Math.cos(a));
    const end = top.clone().addScaledVector(out, o.reach * (0.7 + r01() * 0.35)).add(v(0, o.crownR * (0.28 + r01() * 0.45), 0));
    add("bark", curveTube(top.clone().add(v(0, -0.3, 0)), top.clone().addScaledVector(out, o.reach * 0.4).add(v(0, 0.1, 0)), end, o.trunkR * 0.55, o.trunkR * 0.22, 5, 6), v(0, 0, 0), new THREE.Quaternion(), 0.06);
    // Chẻ 2 nhánh con ở đầu cành chính để tán lá xòe nhiều cụm tự nhiên thay vì 1 cục tròn
    for (const s of [-0.5, 0.5]) {
      const a2 = a + s + rnd() * 0.25;
      const d2 = v(Math.sin(a2), 0, Math.cos(a2));
      const tip = end.clone().addScaledVector(d2, o.crownR * (0.42 + r01() * 0.25)).add(v(0, o.crownR * (0.12 + r01() * 0.25), 0));
      add("bark", curveTube(end, end.clone().lerp(tip, 0.5).add(v(0, 0.12, 0)), tip, o.trunkR * 0.2, o.trunkR * 0.08, 4, 5), v(0, 0, 0), new THREE.Quaternion(), 0.06);
      foliage(add, rnd, tip, o.crownR * (0.58 + r01() * 0.22), parts, o.flat, 0.85);
    }
  }
  foliage(add, rnd, top.clone().add(v(0, o.crownR * 0.72, 0)), o.crownR * 0.85, parts, o.flat, 0.85);
  return finish();
}

/** Bụi tròn đứng riêng trên dải phân cách, rộng khoảng 0,9 m: hai cụm thẻ lá có lõi chồng lệch nhau. */
export function buildHedge() {
  const { add, rnd, finish } = makeKit(LEAFY_COLORS, 401);
  const parts = { core: "core" as const, cards: "pointedCards" as const };
  for (const x of [-0.15, 0.15]) foliage(add, rnd, v(x, 0.4 + rnd() * 0.08, rnd() * 0.1), 0.42, parts, 1, 1.8);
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
export const STARFRUIT_ANCHORS: THREE.Vector3[] = [];

export function buildStarfruit() {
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
export function buildOrchard(o: { seed: number; cards: "appleCards" | "orangeCards"; fruit: string; fruitR: number; forkH: number; arms: number; armLen: number; crownH: number; padR: number; fruits: number; trunkR: number; lowPads: boolean; fruitDrop: number }) {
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
