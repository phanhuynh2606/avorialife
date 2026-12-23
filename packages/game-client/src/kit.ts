// Bộ dựng công trình bằng code dùng chung (chuồng, nhà): gộp hình theo vật liệu → mỗi vật liệu 1 lần vẽ,
// màu từng thanh lệch nhẹ qua vertex color, hạt giống cố định nên công trình nào cũng y hệt nhau.
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { surfaceUV, type Surface } from "./surface-textures";

export type V3 = [number, number, number];
export const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const E = (x: number, y: number, z: number) => new THREE.Euler(x, y, z);
const UP = new THREE.Vector3(0, 1, 0);

/**
 * Hướng của một mặt mái: trục X dọc nóc, Y pháp tuyến hướng lên, Z dốc xuống.
 * Hệ trục phải thuận tay phải (X×Y=Z) thì quaternion mới đúng; pháp tuyến chúi xuống thì đảo chiều dọc nóc.
 */
export function slopeFrame(down: THREE.Vector3, across: THREE.Vector3) {
  let x = across.clone().normalize();
  const z = down.clone().normalize();
  let y = z.clone().cross(x);
  if (y.y < 0) {
    x = x.negate();
    y = z.clone().cross(x);
  }
  y.normalize();
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  return { q, normal: y, across: x };
}

/** `surfaces`: vật liệu nào có vân (gỗ, vữa, đá, gạch) thì hình được ghi lại UV theo mét cho ảnh `surfaceTexture`. */
export function makeKit<P extends string>(colors: Record<P, string>, seed = 7, surfaces: Partial<Record<P, Surface>> = {}) {
  const parts = Object.fromEntries(
    Object.keys(colors).map((p) => [p, [] as THREE.BufferGeometry[]]),
  ) as Record<P, THREE.BufferGeometry[]>;
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647 - 0.5;
  const m = new THREE.Matrix4();
  const tmp = new THREE.Color();

  /** Đặt hình vào chỗ, nhuộm màu vật liệu lệch sáng ±tone để không đều màu như nhựa. */
  const add = (
    part: P,
    g: THREE.BufferGeometry,
    pos: V3 | THREE.Vector3,
    rot: THREE.Euler | THREE.Quaternion = new THREE.Quaternion(),
    tone = 0.08,
  ) => {
    const q = rot instanceof THREE.Quaternion ? rot : new THREE.Quaternion().setFromEuler(rot);
    m.compose(Array.isArray(pos) ? v(...pos) : pos, q, new THREE.Vector3(1, 1, 1));
    const surface = surfaces[part];
    const geo = g.index ? g.toNonIndexed() : g;
    // lệch vân theo chỗ đặt để các thanh cạnh nhau không trùng thớ gỗ
    if (surface === "wood") surfaceUV(geo, surface, m.elements[12]! * 0.37 + m.elements[13]! * 0.53 + m.elements[14]! * 0.71);
    geo.applyMatrix4(m);
    if (surface && surface !== "wood") surfaceUV(geo, surface);
    // Hình đùn (Extrude) có thêm nhóm/thuộc tính khác; chỉ giữ vị trí + pháp tuyến + uv để gộp được
    for (const k of Object.keys(geo.attributes))
      if (!["position", "normal", "uv"].includes(k)) geo.deleteAttribute(k);
    tmp.set(colors[part]).multiplyScalar(1 + rnd() * tone * 2);
    const n = geo.getAttribute("position").count;
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) tmp.toArray(c, i * 3);
    geo.setAttribute("color", new THREE.BufferAttribute(c, 3));
    parts[part].push(geo);
  };
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

  /** Thanh tròn a→b (tre/cột gỗ); `nodes` thêm đốt tre bằng vật liệu `nodePart`. */
  const rod = (
    part: P,
    a: THREE.Vector3,
    b: THREE.Vector3,
    r: number,
    opts: { open?: boolean; inner?: P; nodePart?: P } = {},
  ) => {
    const dir = b.clone().sub(a);
    const len = dir.length();
    const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize());
    const at = (t: number) => a.clone().addScaledVector(dir, t);
    add(part, new THREE.CylinderGeometry(r, r, len, 10, 1, opts.open), at(0.5), q);
    if (opts.open && opts.inner) {
      // Thành trong + miệng ống để thấy độ dày tre khi nhìn từ trên
      add(opts.inner, new THREE.CylinderGeometry(r * 0.8, r * 0.8, len * 0.98, 10, 1, true), at(0.5), q, 0);
      add(part, new THREE.RingGeometry(r * 0.8, r, 10).rotateX(-Math.PI / 2), at(1), q);
    }
    if (opts.nodePart) {
      const nodes = Math.max(1, Math.round(len / 0.4));
      for (let i = 1; i < nodes; i++)
        add(opts.nodePart, new THREE.CylinderGeometry(r * 1.1, r * 1.1, 0.03, 10), at(i / nodes), q, 0.04);
    }
  };

  /** Gộp mỗi vật liệu thành 1 hình; vật liệu không dùng tới thì bỏ. */
  const finish = () =>
    (Object.keys(parts) as P[])
      .filter((p) => parts[p].length)
      .map((p) => [p, mergeGeometries(parts[p])!] as const);

  return { add, box, rod, rnd, finish };
}

type Kit<P extends string> = ReturnType<typeof makeKit<P>>;

/** Một mặt mái rơm: lớp lót phẳng, trên phủ từng nắm rơm dài ngắn, đậm nhạt khác nhau. `top` là giữa mép nóc. */
export function strawSlope<P extends string>({ add, box, rnd }: Pick<Kit<P>, "add" | "box" | "rnd">, [light, dark]: readonly [P, P], top: THREE.Vector3, down: THREE.Vector3, along: THREE.Vector3, width: number, len: number) {
  const { q, normal, across } = slopeFrame(down, along);
  const d = down.clone().normalize();
  const rows = Math.max(3, Math.round(len / 0.5));
  add(dark, box(width - 0.1, 0.2, len), top.clone().addScaledVector(d, len / 2), q, 0.02);
  for (let k = 0; k < rows; k++)
    for (let x = -width / 2; x <= width / 2; x += 0.085) {
      const l = (len / rows) * 1.5 + rnd() * 0.3;
      const at = top.clone().addScaledVector(across, x + rnd() * 0.06).addScaledVector(normal, 0.12 + rnd() * 0.04).addScaledVector(d, ((k + 0.7) * len) / rows + rnd() * 0.12);
      // nắm rơm: ống 3 cạnh, gốc to ngọn nhỏ, chĩa nhẹ ra ngoài và lệch hướng nhau
      const tuft = new THREE.CylinderGeometry(0.035, 0.07, l, 3, 1, true).rotateX(-Math.PI / 2).rotateX(0.07).rotateY(rnd() * 0.16);
      add(rnd() > 0.2 ? dark : light, tuft, at, q, 0.2);
    }
}

/**
 * Mặt mái ngói: tấm mái, gân ngói ống dọc mỗi `pitch` mét, hàng ngói ngang mỗi 0,38 m, ván diềm mép dưới.
 * Gân ngói là ống hở nên vật liệu ngói phải vẽ hai mặt. `top` là giữa mép trên.
 */
export function tileSlope<P extends string>({ add, box }: Pick<Kit<P>, "add" | "box">, [tile, ridge]: readonly [P, P], top: THREE.Vector3, down: THREE.Vector3, along: THREE.Vector3, len: number, width: number, pitch = 0.26) {
  const { q, normal, across } = slopeFrame(down, along);
  const d = down.clone().normalize();
  add(tile, box(width, 0.08, len), top.clone().addScaledVector(d, len / 2), q, 0.03);
  const n = Math.round(width / pitch);
  const qRib = q.clone().multiply(new THREE.Quaternion().setFromEuler(E(Math.PI / 2, 0, 0)));
  for (let i = 0; i <= n; i++) {
    const p = top.clone().addScaledVector(across, -width / 2 + (i * width) / n).addScaledVector(d, len / 2).addScaledVector(normal, 0.07);
    add(tile, new THREE.CylinderGeometry(0.07, 0.07, len, 6, 1, true), p, qRib, 0.12);
  }
  // Mỗi hàng ngói ngang là một gờ nhô thấp tạo bậc
  for (let s = 0.38; s < len; s += 0.38) add(tile, box(width, 0.05, 0.12), top.clone().addScaledVector(d, s).addScaledVector(normal, 0.1), q, 0.06);
  add(ridge, box(width, 0.16, 0.08), top.clone().addScaledVector(d, len).addScaledVector(normal, 0.02), q);
}

/** Bó rơm khô [rộng, cao, sâu]: lõi hộp, cọng rơm tua ra ở mặt trên và mặt trước, hai vòng dây buộc. */
export function strawBale<P extends string>({ add, box, rnd }: Pick<Kit<P>, "add" | "box" | "rnd">, [hay, light, band]: readonly [P, P, P], [x, y, z]: V3, [w, h, d]: V3, yaw = 0) {
  const turn = E(0, yaw, 0);
  const put = (part: P, g: THREE.BufferGeometry, lx: number, ly: number, lz: number, rot = E(0, 0, 0), tone = 0.1) =>
    add(part, g, v(lx, ly, lz).applyEuler(turn).add(v(x, y, z)), new THREE.Quaternion().setFromEuler(turn).multiply(new THREE.Quaternion().setFromEuler(rot)), tone);
  put(hay, box(w, h, d), 0, 0, 0);
  for (let i = 0; i < 70; i++) {
    const top = i % 2 === 0, lx = rnd() * w, t = rnd();
    put(rnd() > 0 ? hay : light, box(0.16 + Math.abs(rnd()) * 0.24, 0.016, 0.016), lx, top ? h / 2 + 0.005 : t * h, top ? t * d : d / 2 + 0.005,
      E(rnd() * 0.3, top ? rnd() * 1.4 : 0, rnd() * (top ? 0.2 : 1.2)), 0.22);
  }
  for (const side of [-1, 1]) put(band, box(0.03, h + 0.03, d + 0.03), side * w * 0.26, 0, 0);
}

/** Nền đất giẫm quanh chuồng: chữ nhật mép lượn, lấn ra cỏ chỗ nhiều chỗ ít thay vì cắt thẳng như tấm ván. */
export function groundShape(w: number, d: number, rnd: () => number) {
  const phase = rnd() * 6;
  const pts = Array.from({ length: 72 }, (_, i) => {
    const t = (i / 72) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
    const k = Math.min(w / 2 / Math.max(1e-6, Math.abs(c)), d / 2 / Math.max(1e-6, Math.abs(s)));
    const out = 0.12 + 0.06 * Math.sin(5 * t + phase) + 0.05 * Math.sin(13 * t + phase * 2) + rnd() * 0.05;
    return new THREE.Vector2(c * (k + out), s * (k + out));
  });
  return new THREE.ShapeGeometry(new THREE.Shape(pts)).rotateX(-Math.PI / 2);
}

/** Mảng đất, vũng nước nằm sát mặt sân: mép lượn không đều để không thành hình đĩa. */
export function puddleShape(r: number, rnd: () => number, stretch = 1.3) {
  const a = rnd() * 6, b = rnd() * 6;
  const pts = Array.from({ length: 22 }, (_, i) => {
    const t = (i / 22) * Math.PI * 2;
    const k = r * (1 + 0.2 * Math.sin(2 * t + a) + 0.12 * Math.sin(3 * t + b));
    return new THREE.Vector2(Math.cos(t) * k * stretch, Math.sin(t) * k);
  });
  return new THREE.ShapeGeometry(new THREE.Shape(pts)).rotateX(-Math.PI / 2);
}
