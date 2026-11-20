// Người đi bộ trên vỉa hè: 1 InstancedMesh (1 draw call), bước đi vung tay chân tính trong vertex shader.
import { memo, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { attribute, cos, float, instancedBufferAttribute, max, mix, positionGeometry, positionLocal, sin, step, time, vec3 } from "three/tsl";
import {
  HANOI_MAP,
  HANOI_SURFACE,
  SIDEWALK_WIDTH,
  hanoiFootHeight,
  isPedestrianPath,
  roadWidth,
  type HanoiPoint as Point,
} from "@avoria/game-config";

// mobile: ít người thôi, đủ cho phố có sinh khí
const COUNT = 60;
// chỉ giữ người trong vòng này quanh camera; ra ngoài thì sinh lại ở chỗ khác trong vòng
const SPAWN_MIN = 25;
const SPAWN_MAX = 150;
const KEEP = 175;
// đi sát bó vỉa: phía trong vỉa hè là cây (0,55 vỉa hè) và quán cóc sát nhà
const CURB_OFFSET = 0.75;
const STRIDE = 1.4; // m mỗi chu kỳ 2 bước
// tỉ lệ chibi khớp S trong character.tsx để đám đông cùng phong cách NPC
const HIP = 0.63,
  KNEE = 0.32,
  SHOULDER = 1.04,
  HEAD = 1.28,
  HEAD_R = 0.17;

const SHIRTS = ["#f2efe6", "#3d5a80", "#c44536", "#e9c46a", "#2a9d8f", "#6d597a", "#f4a261", "#8d99ae", "#264653", "#e5e5e5"];
const PANTS = ["#2b2d42", "#3a3a3a", "#5c4b3b", "#1d3557", "#6b705c", "#22223b"];
const SKINS = ["#e8b98f", "#d9a47a", "#c68a62", "#f0c9a2"];
const HAIRS = ["#1b1714", "#2b211b", "#3b2f2a", "#6e6e6e"];

// thuộc tính theo người, xen kẽ trong 1 buffer (WebGPU chỉ cho 8 vertex buffer)
const INSTANCE_ATTRS = ["aShirt", "aPants", "aSkin", "aHair", "aMisc", "aStyle"] as const;

interface Lane {
  pts: Point[];
  y: number;
}

/** Tuyến đi: 2 bên mỗi phố có xe (lệch ra vỉa hè) + lối đi bộ OSM. */
function planLanes(): Lane[] {
  const lanes: Lane[] = [];
  for (const r of HANOI_MAP.roads) {
    if (r.line.length < 2) continue;
    if (isPedestrianPath(r.kind)) {
      const mid = r.line[Math.floor(r.line.length / 2)]!;
      lanes.push({ pts: r.line, y: hanoiFootHeight(mid) });
      continue;
    }
    const off = roadWidth(r.kind) / 2 + Math.min(CURB_OFFSET, SIDEWALK_WIDTH / 2);
    for (const side of [-1, 1]) lanes.push({ pts: offsetLine(r.line, off * side), y: HANOI_SURFACE.sidewalk });
  }
  return lanes.filter((l) => l.pts.length > 1);
}

function offsetLine(line: Point[], d: number): Point[] {
  return line.map((p, i) => {
    const a = line[Math.max(0, i - 1)]!,
      b = line[Math.min(line.length - 1, i + 1)]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: p.x - ((b.y - a.y) / len) * d, y: p.y + ((b.x - a.x) / len) * d };
  });
}

/** Hình người chibi ~1,2k đỉnh; `rig` = (ô màu, bộ phận) để shader tô màu, xoay khớp, ẩn phụ kiện. */
function personGeometry() {
  // ô màu: 0 áo, 1 quần, 2 da, 3 tóc/giày, 4 nón, 5 mắt
  // bộ phận: 0 thân, 1-2 đùi T/P, 3-4 tay T/P, 5 nón lá, 6-7 cẳng chân T/P, 8 váy, 9 tóc dài
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, x: number, y: number, z: number, slot: number, part: number) => {
    g.translate(x, y, z);
    const geo = g.index ? g.toNonIndexed() : g;
    geo.deleteAttribute("uv");
    const n = geo.getAttribute("position").count;
    geo.setAttribute("rig", new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [slot, part]).flat(), 2));
    parts.push(geo);
  };
  // khối bo tròn treo từ gốc khớp xuống -Y
  const capsule = (len: number, r: number) => new THREE.CapsuleGeometry(r, Math.max(0.001, len - 2 * r), 2, 6).translate(0, -len / 2, 0);
  for (const [s, thigh, shin] of [[1, 1, 6], [-1, 2, 7]] as const) {
    add(capsule(0.35, 0.065), s * 0.1, HIP + 0.02, 0, 1, thigh);
    add(capsule(0.32, 0.05), s * 0.1, KNEE + 0.01, 0, 1, shin);
    add(new THREE.CapsuleGeometry(0.05, 0.1, 2, 6).rotateX(Math.PI / 2), s * 0.1, 0.04, 0.04, 3, shin);
  }
  add(new THREE.SphereGeometry(0.145, 8, 5).scale(1, 0.72, 0.84), 0, 0.66, 0, 1, 0);
  add(new THREE.CylinderGeometry(0.15, 0.24, 0.32, 10, 1, true), 0, 0.5, 0, 1, 8);
  add(new THREE.CylinderGeometry(0.145, 0.15, 0.27, 10).scale(1, 1, 0.82), 0, 0.82, 0, 0, 0);
  add(new THREE.CylinderGeometry(0.15, 0.145, 0.22, 10).scale(1, 1, 0.8), 0, 0.98, 0, 0, 0);
  for (const [s, arm] of [[1, 3], [-1, 4]] as const) {
    add(capsule(0.24, 0.05), s * 0.17, SHOULDER, 0, 0, arm);
    add(capsule(0.21, 0.038), s * 0.17, SHOULDER - 0.22, 0, 2, arm);
    add(new THREE.SphereGeometry(0.045, 5, 4).scale(0.9, 1.2, 0.7), s * 0.17, SHOULDER - 0.46, 0, 2, arm);
  }
  add(new THREE.CylinderGeometry(0.045, 0.05, 0.08, 6), 0, 1.1, 0, 2, 0);
  add(new THREE.SphereGeometry(HEAD_R, 12, 9).scale(1, 1.05, 0.95), 0, HEAD, 0, 2, 0);
  add(new THREE.SphereGeometry(HEAD_R * 1.07, 12, 5, 0, Math.PI * 2, 0, Math.PI * 0.55), 0, HEAD + 0.01, -0.01, 3, 0);
  add(new THREE.CylinderGeometry(HEAD_R * 1.02, HEAD_R * 1.1, 0.3, 8, 1, true, Math.PI * 0.6, Math.PI * 0.8), 0, HEAD - 0.08, -0.005, 3, 9);
  for (const s of [1, -1]) add(new THREE.SphereGeometry(0.028, 5, 4).scale(0.85, 1.15, 0.5), s * 0.06, HEAD - 0.01, HEAD_R * 0.9, 5, 0);
  add(new THREE.ConeGeometry(0.34, 0.2, 10, 1, true), 0, HEAD + HEAD_R * 0.95, 0, 4, 5);
  const g = mergeGeometries(parts)!;
  g.computeBoundingSphere();
  return g;
}

function crowdMaterial(buf: THREE.InstancedInterleavedBuffer) {
  const rig = attribute<"vec2">("rig", "vec2");
  const slot = rig.x,
    part = rig.y;
  const eq = (v: typeof part, k: number) => step(k - 0.5, v).mul(step(v, k + 0.5));
  const inst = (name: (typeof INSTANCE_ATTRS)[number]) =>
    instancedBufferAttribute(buf, "vec3", buf.stride, INSTANCE_ATTRS.indexOf(name) * 3) as unknown as THREE.Node<"vec3">;
  const shirt = inst("aShirt"),
    pants = inst("aPants"),
    skin = inst("aSkin"),
    hair = inst("aHair"),
    misc = inst("aMisc"), // (pha bước, có nón, tần số bước rad/s)
    style = inst("aStyle"); // (mặc váy, tóc dài, hướng đi rad)

  const phase = time.mul(misc.z).add(misc.x);
  const swing = sin(phase).mul(0.45);
  // xoay quanh trục X qua điểm (0, pivotY, 0); góc dương đưa phần dưới khớp ra sau
  const rotX = (p: THREE.Node<"vec3">, pivotY: THREE.Node<"float"> | number, a: THREE.Node<"float">) => {
    const dy = p.y.sub(pivotY);
    return vec3(p.x, dy.mul(cos(a)).sub(p.z.mul(sin(a))).add(pivotY), dy.mul(sin(a)).add(p.z.mul(cos(a))));
  };
  const legL = eq(part, 1).add(eq(part, 6)),
    legR = eq(part, 2).add(eq(part, 7));
  const legAngle = swing.mul(legL.sub(legR)).negate();
  // gập gối khi chân đang đưa lên trước (nửa chu kỳ của từng chân)
  const bend = max(float(0), cos(phase)).mul(eq(part, 6)).add(max(float(0), cos(phase).negate()).mul(eq(part, 7))).mul(0.7);
  // positionLocal đã nhân ma trận instance trước positionNode: tạo dáng trên hình gốc,
  // rồi cộng phần lệch (xoay theo hướng đi) vào vị trí đã instance
  const g0 = positionGeometry;
  let p: THREE.Node<"vec3"> = rotX(g0, KNEE, bend);
  p = rotX(p, HIP, legAngle);
  const armAngle = swing.mul(eq(part, 3).sub(eq(part, 4))).mul(0.8);
  p = rotX(p, SHOULDER, armAngle);
  // phụ kiện không mặc: co về tâm đầu cho khuất
  const hide = eq(part, 5).mul(float(1).sub(misc.y)).add(eq(part, 8).mul(float(1).sub(style.x))).add(eq(part, 9).mul(float(1).sub(style.y)));
  const d = mix(p, vec3(0, HEAD, 0), hide).sub(g0);
  const cy = cos(style.z),
    sy = sin(style.z);
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.85, side: THREE.DoubleSide });
  m.positionNode = positionLocal.add(vec3(d.x.mul(cy).add(d.z.mul(sy)), d.y, d.z.mul(cy).sub(d.x.mul(sy))));
  let c = shirt;
  c = mix(c, pants, eq(slot, 1));
  c = mix(c, skin, eq(slot, 2));
  c = mix(c, hair, eq(slot, 3));
  c = mix(c, vec3(0.85, 0.77, 0.55), eq(slot, 4));
  c = mix(c, vec3(0.16, 0.11, 0.09), eq(slot, 5));
  m.colorNode = c;
  return m;
}

interface Walker {
  lane: Lane;
  i: number; // đoạn đang đi: pts[i] -> pts[i+1]
  t: number; // mét đã đi trong đoạn
  dir: 1 | -1;
  speed: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)]!;

export const HanoiCrowd = memo(function HanoiCrowd() {
  const group = useRef<THREE.Group>(null);
  const { mesh, buf, lanes, walkers } = useMemo(() => {
    const geo = personGeometry();
    const data = new Float32Array(COUNT * INSTANCE_ATTRS.length * 3);
    const buf = new THREE.InstancedInterleavedBuffer(data, INSTANCE_ATTRS.length * 3);
    const tmp = new THREE.Color();
    for (let i = 0; i < COUNT; i++) {
      [SHIRTS, PANTS, SKINS, HAIRS].forEach((list, j) => tmp.set(pick(list)).toArray(data, i * 18 + j * 3));
      const female = Math.random() < 0.5;
      data[i * 18 + 15] = female && Math.random() < 0.45 ? 1 : 0;
      data[i * 18 + 16] = female && Math.random() < 0.7 ? 1 : 0;
    }
    const mesh = new THREE.InstancedMesh(geo, crowdMaterial(buf), COUNT);
    mesh.castShadow = false;
    mesh.frustumCulled = false; // người rải quanh camera, bounding sphere 1 người không đại diện cả đám
    return { mesh, buf, lanes: planLanes(), walkers: [] as Walker[] };
  }, []);
  useEffect(
    () => () => {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    },
    [mesh],
  );

  const cam = useMemo(() => new THREE.Vector3(), []);
  const m4 = useMemo(() => new THREE.Matrix4(), []);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const up = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const pos = useMemo(() => new THREE.Vector3(), []);
  const one = useMemo(() => new THREE.Vector3(1, 1, 1), []);

  /** Đặt lại người k vào một điểm ngẫu nhiên trên tuyến trong vòng [min, max] quanh camera. */
  const spawn = (k: number, min: number, max: number) => {
    for (let tries = 0; tries < 40; tries++) {
      const lane = pick(lanes);
      const i = Math.floor(Math.random() * (lane.pts.length - 1));
      const a = lane.pts[i]!,
        b = lane.pts[i + 1]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 0.5) continue;
      const t = Math.random() * len;
      const x = a.x + ((b.x - a.x) * t) / len,
        y = a.y + ((b.y - a.y) * t) / len;
      const d = Math.hypot(x - cam.x, y - cam.z);
      if (d < min || d > max) continue;
      walkers[k] = { lane, i, t, dir: Math.random() < 0.5 ? 1 : -1, speed: rand(0.9, 1.45) };
      const o = k * buf.stride + 12; // aMisc
      buf.array[o] = Math.random() * 6.28;
      buf.array[o + 1] = Math.random() < 0.3 ? 1 : 0;
      buf.array[o + 2] = (walkers[k]!.speed / STRIDE) * Math.PI * 2;
      buf.needsUpdate = true;
      return;
    }
  };

  useFrame(({ camera }, delta) => {
    if (!group.current) return;
    cam.copy(camera.position);
    group.current.worldToLocal(cam);
    const dt = Math.min(delta, 0.1);
    for (let k = 0; k < COUNT; k++) {
      let w = walkers[k];
      if (!w) {
        spawn(k, 0, SPAWN_MAX);
        w = walkers[k];
        if (!w) continue;
      }
      const pts = w.lane.pts;
      let a = pts[w.i]!,
        b = pts[w.i + 1]!;
      let len = Math.hypot(b.x - a.x, b.y - a.y);
      w.t += w.speed * dt * w.dir;
      // sang đoạn kế; hết tuyến thì quay đầu đi ngược lại
      while (w.t > len || w.t < 0) {
        if (w.t > len) {
          if (w.i + 2 < pts.length) {
            w.t -= len;
            w.i++;
          } else {
            w.t = len;
            w.dir = -1;
          }
        } else if (w.i > 0) {
          w.i--;
          a = pts[w.i]!;
          b = pts[w.i + 1]!;
          w.t += Math.hypot(b.x - a.x, b.y - a.y);
        } else {
          w.t = 0;
          w.dir = 1;
        }
        a = pts[w.i]!;
        b = pts[w.i + 1]!;
        len = Math.hypot(b.x - a.x, b.y - a.y) || 0.001;
      }
      const x = a.x + ((b.x - a.x) * w.t) / len,
        z = a.y + ((b.y - a.y) * w.t) / len;
      if (Math.hypot(x - cam.x, z - cam.z) > KEEP) {
        walkers[k] = undefined as unknown as Walker;
        spawn(k, SPAWN_MIN, SPAWN_MAX);
        continue;
      }
      const yaw = Math.atan2((b.x - a.x) * w.dir, (b.y - a.y) * w.dir);
      buf.array[k * buf.stride + 17] = yaw; // aStyle.z: shader cần hướng để xoay phần tay chân
      q.setFromAxisAngle(up, yaw);
      m4.compose(pos.set(x, w.lane.y, z), q, one);
      mesh.setMatrixAt(k, m4);
    }
    mesh.instanceMatrix.needsUpdate = true;
    buf.needsUpdate = true;
  });

  return (
    <group ref={group}>
      <primitive object={mesh} />
    </group>
  );
});
