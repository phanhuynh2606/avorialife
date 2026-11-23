// Vẽ đồ vật đường phố bằng InstancedMesh: mỗi loại 1 draw call dù hàng trăm món.
import { useDispose } from "../hooks/use-dispose";
import { memo, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { HANOI_SURFACE } from "@avoria/game-config";
import { planStreetLife, type Placement } from "./street-life";


function colored(g: THREE.BufferGeometry, color: string) {
  const geo = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(color);
  const col = new Float32Array(geo.getAttribute("position").count * 3);
  for (let i = 0; i < col.length; i += 3) c.toArray(col, i);
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.deleteAttribute("uv");
  return geo;
}

function flagTexture() {
  const c = document.createElement("canvas");
  c.width = 96;
  c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = "#da251d";
  g.fillRect(0, 0, 96, 64);
  g.fillStyle = "#ffcd00";
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 9 : 22;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    g.lineTo(48 + Math.cos(a) * r, 32 + Math.sin(a) * r);
  }
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function instanced(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  list: Placement[],
  place: (m: THREE.Matrix4, p: Placement, i: number) => void,
  color?: (p: Placement) => string,
) {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, list.length));
  mesh.count = list.length;
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  list.forEach((p, i) => {
    place(m, p, i);
    mesh.setMatrixAt(i, m);
    if (color) mesh.setColorAt(i, c.set(color(p)));
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  return mesh;
}

// Đèn đường: cột gang 4,6 m, tay vươn ra lòng đường 1,1 m, bóng tròn ở đầu tay
const LAMP = { height: 4.6, arm: 1.1, poolRadius: 5.5, realLights: 6, lightRange: 16 } as const;

function poolTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,214,150,0.85)");
  grad.addColorStop(0.45, "rgba(255,196,120,0.35)");
  grad.addColorStop(1, "rgba(255,180,100,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/** 6 đèn thật đi theo 6 cột đèn gần camera nhất (mọi cột khác chỉ phát sáng giả + vệt sáng đất). */
function NearLampLights({ heads, glow, count }: { heads: THREE.Vector3[]; glow: number; count: number }) {
  const lights = useRef<(THREE.PointLight | null)[]>([]);
  const group = useRef<THREE.Group>(null);
  const since = useRef(1);
  const origin = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }, dt) => {
    if ((since.current += dt) < 0.5 || !group.current) return;
    since.current = 0;
    group.current.getWorldPosition(origin);
    const x = camera.position.x - origin.x,
      z = camera.position.z - origin.z;
    const near = heads
      .map((h) => ({ h, d: Math.hypot(h.x - x, h.z - z) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, count);
    near.forEach(({ h }, i) => lights.current[i]?.position.copy(h));
  });
  // luôn gắn sẵn (ban ngày cường độ 0): thêm/bớt đèn giữa chừng bắt mọi vật liệu biên dịch lại shader → khựng
  if (count <= 0) return null;
  return (
    <group ref={group}>
      {Array.from({ length: count }, (_, i) => (
        <pointLight
          key={i}
          ref={(l) => {
            lights.current[i] = l;
          }}
          color="#ffd29a"
          intensity={glow * 40}
          distance={LAMP.lightRange}
          decay={2}
        />
      ))}
    </group>
  );
}

// Vật liệu đèn dùng chung suốt phiên, không huỷ: StrictMode gỡ/gắn lại component sẽ huỷ vật liệu mesh còn đang vẽ
let LAMP_MATS: ReturnType<typeof makeLampMaterials> | null = null;
function makeLampMaterials() {
  return {
    lantern: new THREE.MeshStandardMaterial({ color: "#ffffff", emissive: "#ff9a3c", emissiveIntensity: 0.2, roughness: 0.6 }),
    bulb: new THREE.MeshStandardMaterial({ color: "#fff3d6", emissive: "#ffd59a", emissiveIntensity: 0.05, roughness: 0.3 }),
    pool: new THREE.MeshBasicMaterial({ map: poolTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }),
  };
}
const lampMaterials = () => (LAMP_MATS ??= makeLampMaterials());

export const HanoiStreetLife = memo(function HanoiStreetLife({
  night = 0,
  lampLights = 2,
}: {
  night?: number;
  /** số đèn thật bám theo cột gần nhất (mỗi đèn tăng chi phí tô sáng mọi điểm ảnh): Thấp 0 · Trung 2 · Cao 6 */
  lampLights?: number;
}) {
  const glow = Math.min(1, Math.max(0, (night - 0.15) / 0.5));
  const L = useMemo(() => planStreetLife(HANOI_SURFACE.sidewalk), []);
  const heads = useMemo(
    () =>
      L.lamps.map(
        (l) => new THREE.Vector3(l.x + Math.cos(l.yaw) * LAMP.arm, l.y + LAMP.height - 0.25, l.z - Math.sin(l.yaw) * LAMP.arm),
      ),
    [L],
  );
  const mats = lampMaterials();
  useEffect(() => {
    mats.lantern.emissiveIntensity = 0.2 + glow * 1.6;
    mats.bulb.emissiveIntensity = 0.05 + glow * 4;
    mats.pool.opacity = glow;
    mats.pool.visible = glow > 0.01;
  }, [glow, mats]);
  const meshes = useMemo(() => {
    const vc = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
    const plain = (color: string, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
      new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const pos = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);
    const at = (m: THREE.Matrix4, p: Placement, yaw = p.yaw, y = p.y, s = one) =>
      m.compose(pos.set(p.x, y, p.z), q.setFromAxisAngle(up, yaw), s);

    const out: THREE.Object3D[] = [];
    out.push(
      instanced(
        new THREE.CylinderGeometry(0.17, 0.2, 0.42, 10).translate(0, 0.21, 0),
        plain("#ffffff", { roughness: 0.5 }),
        L.stools,
        (m, p) => at(m, p),
        (p) => (p.k ? "#2f6ec2" : "#cc4238"),
      ),
    );
    out.push(instanced(new THREE.BoxGeometry(0.72, 0.45, 0.72).translate(0, 0.225, 0), plain("#8a5f3b"), L.tables, (m, p) => at(m, p)));
    // cờ cắm chéo ra phố trên cán ngắn
    const flagGeo = mergeGeometries([
      new THREE.PlaneGeometry(0.9, 0.6).translate(0.5, 0, 0),
    ]);
    const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.6);
    out.push(
      instanced(flagGeo, new THREE.MeshStandardMaterial({ map: flagTexture(), side: THREE.DoubleSide, roughness: 0.9 }), L.flags, (m, p) => {
        q.setFromAxisAngle(up, p.yaw + Math.PI / 2).multiply(tilt);
        m.compose(pos.set(p.x, p.y, p.z), q, one);
      }),
    );
    out.push(
      instanced(
        new THREE.CylinderGeometry(0.02, 0.02, 1.2, 4).rotateZ(Math.PI / 2).translate(0.5, 0, 0),
        plain("#c9c4b8"),
        L.flags,
        (m, p) => {
          q.setFromAxisAngle(up, p.yaw + Math.PI / 2).multiply(tilt);
          m.compose(pos.set(p.x, p.y + 0.3, p.z), q, one);
        },
      ),
    );
    out.push(
      instanced(
        new THREE.SphereGeometry(0.2, 10, 8).scale(1, 1.25, 1),
        mats.lantern,
        L.lanterns,
        (m, p) => at(m, p),
        (p) => (p.k ? "#d62d20" : "#f2b632"),
      ),
    );
    // cột điện bê tông 7,5 m + xà ngang và cụm dây rối
    const poleGeo = mergeGeometries([
      colored(new THREE.CylinderGeometry(0.11, 0.16, 7.5, 6).translate(0, 3.75, 0), "#9c9a92"),
      colored(new THREE.BoxGeometry(1.4, 0.1, 0.1).translate(0, 7.0, 0), "#6a6862"),
      colored(new THREE.TorusGeometry(0.28, 0.06, 5, 10).rotateX(Math.PI / 2).translate(0, 6.6, 0), "#1f2023"),
      colored(new THREE.BoxGeometry(0.3, 0.4, 0.2).translate(0.18, 5.2, 0), "#5b5f58"),
    ]);
    out.push(instanced(poleGeo, vc, L.poles, (m, p) => at(m, p)));
    // dây điện võng: mỗi dây 4 đoạn bám theo parabol giữa 2 cột
    const SEG = 4;
    const segs: { a: THREE.Vector3; b: THREE.Vector3 }[] = [];
    for (const w of L.wires)
      for (const lane of [-0.5, 0, 0.5])
        for (let i = 0; i < SEG; i++) {
          const pt = (t: number) =>
            new THREE.Vector3(
              w.a.x + (w.b.x - w.a.x) * t,
              HANOI_SURFACE.sidewalk + 6.95 + lane * 0.15 - w.sag * 4 * t * (1 - t),
              w.a.y + (w.b.y - w.a.y) * t,
            );
          segs.push({ a: pt(i / SEG), b: pt((i + 1) / SEG) });
        }
    const wire = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.018, 0.018, 1, 3).translate(0, 0.5, 0),
      plain("#15161a", { roughness: 0.6 }),
      Math.max(1, segs.length),
    );
    wire.count = segs.length;
    const m = new THREE.Matrix4();
    const dir = new THREE.Vector3();
    segs.forEach(({ a, b }, i) => {
      dir.subVectors(b, a);
      const len = dir.length();
      q.setFromUnitVectors(up, dir.normalize());
      m.compose(a, q, new THREE.Vector3(1, len, 1));
      wire.setMatrixAt(i, m);
    });
    wire.frustumCulled = false;
    out.push(wire);
    // cột đèn gang xanh rêu: đế, thân, vòng trang trí, tay vươn ra lòng đường
    const lampGeo = mergeGeometries([
      colored(new THREE.CylinderGeometry(0.22, 0.28, 0.5, 8).translate(0, 0.25, 0), "#26322b"),
      colored(new THREE.CylinderGeometry(0.07, 0.1, LAMP.height, 8).translate(0, LAMP.height / 2, 0), "#2e3b33"),
      colored(new THREE.TorusGeometry(0.13, 0.03, 5, 10).rotateX(Math.PI / 2).translate(0, LAMP.height * 0.6, 0), "#c9a64a"),
      colored(new THREE.CylinderGeometry(0.03, 0.03, LAMP.arm, 5).rotateZ(Math.PI / 2).translate(LAMP.arm / 2, LAMP.height - 0.05, 0), "#2e3b33"),
      colored(new THREE.ConeGeometry(0.22, 0.2, 8).translate(LAMP.arm, LAMP.height - 0.1, 0), "#26322b"),
    ]);
    out.push(instanced(lampGeo, vc, L.lamps, (m, p) => at(m, p)));
    const headList = L.lamps.map((p, i) => ({ ...p, x: heads[i]!.x, y: heads[i]!.y, z: heads[i]!.z }));
    out.push(instanced(new THREE.SphereGeometry(0.17, 10, 8), mats.bulb, headList, (m, p) => at(m, p)));
    // vệt sáng tròn dưới mỗi bóng đèn (cộng sáng, chỉ hiện ban đêm)
    const poolList = headList.map((p) => ({ ...p, y: HANOI_SURFACE.sidewalk + 0.03 }));
    out.push(
      instanced(
        new THREE.PlaneGeometry(LAMP.poolRadius * 2, LAMP.poolRadius * 2).rotateX(-Math.PI / 2),
        mats.pool,
        poolList,
        (m, p) => at(m, p, 0),
      ),
    );
    return out;
  }, [L, heads, mats]);
  useDispose(meshes, () =>
      meshes.forEach((o) => {
        const mesh = o as THREE.InstancedMesh;
        mesh.geometry.dispose();
        // vật liệu đổi theo đêm do mats quản lý
        if (!Object.values(mats).includes(mesh.material as never)) (mesh.material as THREE.Material).dispose();
      }));
  return (
    <>
      {meshes.map((o, i) => (
        <primitive key={i} object={o} />
      ))}
      <NearLampLights heads={heads} glow={glow} count={Math.min(lampLights, LAMP.realLights)} />
    </>
  );
});
