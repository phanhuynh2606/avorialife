// Bộ dựng công trình bằng code dùng chung (chuồng, nhà): gộp hình theo vật liệu → mỗi vật liệu 1 lần vẽ,
// màu từng thanh lệch nhẹ qua vertex color, hạt giống cố định nên công trình nào cũng y hệt nhau.
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export type V3 = [number, number, number];
export const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Lớp đánh dấu vật che khuất (nhà, cây): tia kiểm tra che bảng tên chỉ thử lớp này, không quét cỏ/đất cả cảnh. */
export const OCCLUDER_LAYER = 2;
export const markOccluder = (o: THREE.Object3D) => void o.layers.enable(OCCLUDER_LAYER);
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

export function makeKit<P extends string>(colors: Record<P, string>, seed = 7) {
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
    const geo = g.applyMatrix4(m).toNonIndexed();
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
