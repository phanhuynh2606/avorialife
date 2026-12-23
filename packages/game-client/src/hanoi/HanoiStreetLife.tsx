// Vẽ đồ vật đường phố bằng InstancedMesh: mỗi loại 1 draw call dù hàng trăm món.
import { useDispose } from "../hooks/use-dispose";
import { useNearbyInstances } from "../hooks/use-nearby-instances";
import { memo, useContext, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { positionView } from "three/tsl";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { HANOI_MAP, HANOI_STREET_POST, HANOI_SURFACE, planStreetLife, type HanoiPoint, type HanoiStreetPlacement } from "@avoria/game-config";
import { HanoiFlagMapContext } from "./street-flags";
import { CHUNK } from "./ChunkedMesh";
import { DISTRICT_TREE_PIT_WIDTH, planDistrictTrees } from "./street-trees-plan";

const HO_GUOM_WIRE_CLEARANCE_METERS = 35;

function containsPoint(point: HanoiPoint, ring: readonly HanoiPoint[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!, b = ring[j]!;
    if ((a.y > point.y) !== (b.y > point.y) && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function distanceToSegment(point: HanoiPoint, a: HanoiPoint, b: HanoiPoint) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(point.x - a.x - dx * t, point.y - a.y - dy * t);
}

// HANOI_MAP.water không có tên; neo vào POI Tháp Rùa để chọn polygon bao Hồ Gươm.
const turtleTower = HANOI_MAP.pois?.find(({ name }) => name === "Tháp Rùa");
const hoGuom = turtleTower && HANOI_MAP.water.find(({ outline }) => containsPoint(turtleTower, outline));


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
  list: HanoiStreetPlacement[],
  place: (m: THREE.Matrix4, p: HanoiStreetPlacement, i: number) => void,
  color?: (p: HanoiStreetPlacement) => string,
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
  return mesh;
}

// Đèn đường: cột gang 4,6 m, tay vươn ra lòng đường 1,1 m, bóng tròn ở đầu tay
// Đèn lồng gang kiểu Pháp phố Hà Nội (Tràng Tiền, ven hồ): cột xanh chai, đèn lồng kính 4 mặt trên đỉnh, không tay vươn
const LAMP = { height: 4.2, lantern: 0.36, poolRadius: 5.5, realLights: 6, lightRange: 16, green: "#24503d", gold: "#b8954a" } as const;

function poolTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  // Tâm dịu để vệt sáng đất không trắng loá cạnh đèn thật; mép kéo dài cho mềm.
  grad.addColorStop(0, "rgba(255,214,150,0.32)");
  grad.addColorStop(0.5, "rgba(255,196,120,0.14)");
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
    if (!count || !glow || (since.current += dt) < 0.5 || !group.current) return;
    since.current = 0;
    group.current.getWorldPosition(origin);
    const x = camera.position.x - origin.x,
      z = camera.position.z - origin.z;
    const near = heads
      .map((h) => ({ h, d: Math.hypot(h.x - x, h.z - z) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, count);
    lights.current.forEach((light, i) => {
      if (!light) return;
      const item = near[i];
      light.intensity = item && item.d < CHUNK.streetDetailDistance ? glow * 40 : 0;
      if (item) light.position.copy(item.h);
    });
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
  const lantern = new THREE.MeshStandardNodeMaterial({ color: "#ffffff", emissive: "#ff9a3c", emissiveIntensity: 0.2, roughness: 0.6 });
  // Đứng sát cửa tiệm, camera lọt giữa dãy đèn lồng: bỏ quả nào quá gần cho khỏi choán màn hình.
  lantern.maskNode = positionView.z.lessThan(-2.2);
  return {
    lantern,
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
  const map = useContext(HanoiFlagMapContext);
  const L = useMemo(() => planStreetLife(HANOI_SURFACE.sidewalk, map), [map]);
  const heads = useMemo(
    () =>
      L.lamps.map(
        (l) => new THREE.Vector3(l.x, l.y + LAMP.height + LAMP.lantern, l.z),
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
    const at = (m: THREE.Matrix4, p: HanoiStreetPlacement, yaw = p.yaw, y = p.y, s = one) =>
      m.compose(pos.set(p.x, y, p.z), q.setFromAxisAngle(up, yaw), s);

    const out: THREE.InstancedMesh[] = [];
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
      colored(new THREE.CylinderGeometry(0.11, HANOI_STREET_POST.utility.radius, 7.5, HANOI_STREET_POST.utility.sides).translate(0, 3.75, 0), "#9c9a92"),
      colored(new THREE.BoxGeometry(1.4, 0.1, 0.1).translate(0, 7.0, 0), "#6a6862"),
      colored(new THREE.TorusGeometry(0.28, 0.06, 5, 10).rotateX(Math.PI / 2).translate(0, 6.6, 0), "#1f2023"),
      colored(new THREE.BoxGeometry(0.3, 0.4, 0.2).translate(0.18, 5.2, 0), "#5b5f58"),
    ]);
    out.push(instanced(poleGeo, vc, L.poles, (m, p) => at(m, p)));
    if (map.cityId === HANOI_MAP.cityId) {
      const width = DISTRICT_TREE_PIT_WIDTH;
      const pit = mergeGeometries([
        colored(new THREE.BoxGeometry(width, 0.09, width).translate(0, 0.045, 0), "#a59580"),
        colored(new THREE.BoxGeometry(width - 0.13, 0.02, width - 0.13).translate(0, 0.091, 0), "#594435"),
      ]);
      const roots = planDistrictTrees().map(t => ({ ...t, y: HANOI_SURFACE.sidewalk, k: 0 }));
      out.push(instanced(pit, vc, roots, (m, p) => at(m, p)));
    }
    // dây điện võng: mỗi dây 4 đoạn bám theo parabol giữa 2 cột
    const SEG = 4;
    const segs: { a: THREE.Vector3; b: THREE.Vector3 }[] = [];
    for (const w of L.wires) {
      const midpoint = { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 };
      if (hoGuom && hoGuom.outline.some((a, i, ring) => distanceToSegment(midpoint, a, ring[(i + 1) % ring.length]!) < HO_GUOM_WIRE_CLEARANCE_METERS)) continue;
      for (const lane of [-0.5, 0, 0.5])
        for (let i = 0; i < SEG; i++) {
          const pt = (t: number) =>
            new THREE.Vector3(
              w.a.x + (w.b.x - w.a.x) * t,
              HANOI_SURFACE.sidewalk + 6.95 + lane * 0.15 - w.sag * (1 - lane * 0.55) * 4 * t * (1 - t),
              w.a.y + (w.b.y - w.a.y) * t,
            );
          segs.push({ a: pt(i / SEG), b: pt((i + 1) / SEG) });
        }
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
    out.push(wire);
    // cột đèn gang xanh rêu: đế, thân, vòng trang trí, tay vươn ra lòng đường
    const lampGeo = mergeGeometries([
      // đế gang 2 bậc, thân thon dần, 2 vòng đai đồng, cổ đỡ đèn
      colored(new THREE.CylinderGeometry(0.2, HANOI_STREET_POST.lamp.radius, 0.55, HANOI_STREET_POST.lamp.sides).translate(0, 0.27, 0), LAMP.green),
      colored(new THREE.CylinderGeometry(0.13, 0.2, 0.5, 8).translate(0, 0.8, 0), LAMP.green),
      colored(new THREE.CylinderGeometry(0.055, 0.09, LAMP.height - 1, 8).translate(0, 0.5 + LAMP.height / 2, 0), LAMP.green),
      colored(new THREE.TorusGeometry(0.1, 0.025, 5, 10).rotateX(Math.PI / 2).translate(0, 1.15, 0), LAMP.gold),
      colored(new THREE.TorusGeometry(0.075, 0.02, 5, 10).rotateX(Math.PI / 2).translate(0, LAMP.height - 0.2, 0), LAMP.gold),
      colored(new THREE.CylinderGeometry(0.16, 0.06, 0.18, 4).rotateY(Math.PI / 4).translate(0, LAMP.height + 0.05, 0), LAMP.green),
      // khung đèn lồng: 4 thanh đứng + mũ chóp 4 mặt + núm
      ...[0, 1, 2, 3].map((k) =>
        colored(
          new THREE.BoxGeometry(0.03, LAMP.lantern * 2, 0.03).translate(Math.cos((k * Math.PI) / 2 + Math.PI / 4) * 0.2, LAMP.height + LAMP.lantern, Math.sin((k * Math.PI) / 2 + Math.PI / 4) * 0.2),
          LAMP.green,
        ),
      ),
      colored(new THREE.ConeGeometry(0.3, 0.26, 4).rotateY(Math.PI / 4).translate(0, LAMP.height + LAMP.lantern * 2 + 0.13, 0), LAMP.green),
      colored(new THREE.SphereGeometry(0.05, 6, 4).translate(0, LAMP.height + LAMP.lantern * 2 + 0.3, 0), LAMP.gold),
    ]);
    out.push(instanced(lampGeo, vc, L.lamps, (m, p) => at(m, p)));
    const headList = L.lamps.map((p, i) => ({ ...p, x: heads[i]!.x, y: heads[i]!.y, z: heads[i]!.z }));
    // kính đèn lồng phát sáng (loe lên trên như đèn thật)
    out.push(instanced(new THREE.CylinderGeometry(0.2, 0.14, LAMP.lantern * 2, 4).rotateY(Math.PI / 4), mats.bulb, headList, (m, p) => at(m, p)));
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
  }, [L, heads, mats, map.cityId]);
  useNearbyInstances(meshes, CHUNK.streetDetailDistance);
  useDispose(meshes, () =>
      meshes.forEach((mesh) => {
        mesh.geometry.dispose();
        mesh.dispose();
        // vật liệu đổi theo đêm do mats quản lý
        if (!Object.values(mats).includes(mesh.material as never)) {
          const material = mesh.material as THREE.MeshStandardMaterial;
          material.map?.dispose();
          material.dispose();
        }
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
