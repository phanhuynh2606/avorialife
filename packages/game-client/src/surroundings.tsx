// Cảnh quanh vườn riêng (Notion 28.6: vườn là không gian riêng trong Xóm Vườn, phố Z1 là zone khác).
// Gần: ngõ bê tông Xóm Vườn trước cổng + cổng vườn nhà bên kia ngõ; sau/hông là vườn hàng xóm (bờ dâm bụt, nhà cấp 4 mái ngói,
// tre, chuối, cây tán tròn). Xa (90–160 m): dải mái nhà ống + khối nhà cao mờ trong sương, chỉ để nhìn.
// Phố thật (nhà ống chi tiết, cột điện) dựng ở zone Z1 khi làm task 23, không đặt ở đây.
import { useDispose } from "./hooks/use-dispose";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three/webgpu";
import { useFrame } from "@react-three/fiber";
import { useTexture } from "@react-three/drei";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { CardsMesh, Tree, type TreeKind } from "./trees";
import { restoreGeometry } from "./geometry-transfer";
import type { FarmGeometryResponse } from "./farm/farm-geometry";

import { useDisposeMeshes } from "./hooks/use-dispose-meshes";
import { surfaceTexture } from "./surface-textures";
import { BANYAN, LANE, SURROUNDINGS_SURFACES, buildSurroundingsGeometry } from "./farm/surroundings-geometry";
export { CITY_GATE, GARDEN_BENCH_SEATS, LANE } from "./farm/surroundings-geometry";

type PlantSpot = {
  kind: TreeKind;
  x: number;
  z: number;
  yaw: number;
  s: number;
};

// Ánh xạ sang 4 cột hàng đầu trong cay_ve_tay.webp: 0 = tán tròn, 1 = chuối, 2 = tre, 3 = đu đủ
const SPRITE_SPEC: Record<
  string,
  { col: number; w: number; h: number; tint?: string }
> = {
  mango: { col: 0, w: 4.6, h: 6, tint: "#8fd07c" },
  longan: { col: 0, w: 4.4, h: 5.8, tint: "#80c274" },
  sau: { col: 0, w: 4.8, h: 6.6, tint: "#74b56c" },
  banana: { col: 1, w: 2.3, h: 3.2 },
  bamboo: { col: 2, w: 3.2, h: 4.6 },
  papaya: { col: 3, w: 2.7, h: 3.8 },
};

/** Tạo 2 tấm giao chữ thập neo sát gốc (y=0) theo khung UV trong atlas cay_ve_tay.webp. */
function makeCrossedPlantGeo(col: number, w: number, h: number) {
  const u0 = col * 0.25 + 0.002;
  const u1 = (col + 1) * 0.25 - 0.002;
  const v0 = 0.746;
  const v1 = 0.994;
  const makeQuad = (ry: number) => {
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) > 0.5 ? u1 : u0, uv.getY(i) > 0.5 ? v1 : v0);
    }
    if (ry) g.rotateY(ry);
    g.translate(0, h * 0.45, 0);
    return g;
  };
  // Mỗi tấm có mặt trước và mặt sau riêng, pháp tuyến hướng trời: DoubleSide lật pháp tuyến làm cây đen khi ngược nắng.
  const quads = [0, 1, 2, 3].map((k) => makeQuad((k * Math.PI) / 2));
  const merged = mergeGeometries(quads);
  quads.forEach((quad) => quad.dispose());
  const normal = merged.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < normal.count; i++) normal.setXYZ(i, 0, 1, 0);
  return merged;
}

/** Toàn bộ cây nền ngoài hàng rào gộp thành tối đa 4 InstancedMesh (không đổ bóng) để giảm draw call. */
function BackgroundPlants({ plants }: { plants: PlantSpot[] }) {
  const tex = useTexture("/textures/surroundings/cay_ve_tay.webp");
  tex.colorSpace = THREE.SRGBColorSpace;
  const groups = useMemo(() => {
    const byCol = new Map<
      number,
      { spot: PlantSpot; w: number; h: number; tint?: string }[]
    >();
    for (const spot of plants) {
      const spec = SPRITE_SPEC[spot.kind] ?? SPRITE_SPEC.mango!;
      const arr = byCol.get(spec.col) ?? [];
      arr.push({ spot, w: spec.w, h: spec.h, tint: spec.tint });
      byCol.set(spec.col, arr);
    }
    return [...byCol.entries()].map(([col, items]) => ({
      col,
      items,
      geo: makeCrossedPlantGeo(col, items[0]!.w, items[0]!.h),
    }));
  }, [plants]);

  useDispose(groups, (groups) => groups.forEach((g) => g.geo.dispose()));

  return (
    <>
      {groups.map(({ col, items, geo }) => (
        <PlantBatch key={col} geo={geo} tex={tex} items={items} />
      ))}
    </>
  );
}

function PlantBatch({
  geo,
  tex,
  items,
}: {
  geo: THREE.BufferGeometry;
  tex: THREE.Texture;
  items: { spot: PlantSpot; tint?: string }[];
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    items.forEach(({ spot, tint }, i) => {
      dummy.position.set(spot.x, 0, spot.z);
      dummy.rotation.set(0, spot.yaw, 0);
      dummy.scale.setScalar(spot.s);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      m.setColorAt(i, color.set(tint ?? "#ffffff"));
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [items]);
  return (
    <instancedMesh ref={ref} args={[geo, undefined, items.length]}>
      <meshStandardMaterial
        map={tex}
        alphaTest={0.5}
        roughness={0.95}
      />
    </instancedMesh>
  );
}

/** Dải đường chân trời 2.5D ở xa (~122 m) thay cho hàng trăm khối hộp: 1 trụ hở, phản ứng sương & ngày/đêm tự nhiên. */
function skylineTexture() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, 512, 128);
  let seed = 91;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // Vài nhà cao mờ ở rất xa, thưa để đây vẫn là xóm vườn ven đô
  for (let x = 0; x < 512;) {
    const w = 10 + rnd() * 12;
    const h = 40 + rnd() * 30;
    g.fillStyle = rnd() > 0.5 ? "#c9d8df" : "#d3e0e5";
    g.fillRect(x, 128 - h, w, h);
    x += w + 26 + rnd() * 60;
  }
  // Hai lớp rặng cây xa nhạt dần, che chân trời
  for (const [base, amp, color] of [[38, 12, "#b4cbb9"], [27, 9, "#97b796"]] as const) {
    g.fillStyle = color;
    for (let x = -10; x < 522; x += 7) {
      const r = amp * (0.7 + rnd() * 0.6);
      g.beginPath();
      g.ellipse(x, 128 - base + rnd() * 5, r, r * 0.8, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.fillRect(0, 128 - base, 512, base);
  }
  // Lớp mái ngói & rặng cây thấp phía trước
  for (let x = 0; x < 512;) {
    const w = 14 + rnd() * 12;
    const h = 12 + rnd() * 7;
    g.fillStyle = rnd() > 0.5 ? "#e3d9bf" : "#d8cdb6";
    g.fillRect(x, 128 - h, w, h);
    g.fillStyle = rnd() > 0.4 ? "#c08a72" : "#a99a90";
    g.beginPath();
    g.moveTo(x - 2, 128 - h);
    g.lineTo(x + w / 2, 128 - h - 6);
    g.lineTo(x + w + 2, 128 - h);
    g.fill();
    x += w + 10 + rnd() * 34;
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.set(6, 1);
  return t;
}

/** Đom đóm bay nhẹ quanh vườn & bờ ao khi trời tối, chỉ dùng 1 InstancedMesh. */
export function Fireflies({ night, crowns }: { night: number; crowns: [number, number, number][] }) {
  const tex = useTexture("/textures/surroundings/particle_dom_dom.png");
  tex.colorSpace = THREE.SRGBColorSpace;
  return <Swarm night={night} tex={tex} crowns={crowns} />;
}

function DayInsects({ bee }: { bee: boolean }) {
  const tex = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 96;
    const ctx = canvas.getContext("2d")!;
    const oval = (x: number, y: number, rx: number, ry: number, angle: number, color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
      ctx.fill();
    };
    for (const side of [-1, 1]) {
      const x = 48 + side * 21;
      if (bee) oval(x, 31, 14, 22, side * 0.7, "#eefaff");
      else {
        oval(x, 62, 16, 19, -side * 0.65, "#5473cd");
        oval(x, 34, 19, 30, side * 0.68, "#294068");
        oval(x, 34, 15, 24, side * 0.68, "#73dcff");
        oval(x + side * 7, 24, 6, 7, 0, "#fff9da");
      }
    }
    oval(48, 54, bee ? 34 : 5, bee ? 20 : 28, 0, "#38252b");
    if (bee) for (const x of [36, 53]) oval(x, 54, 6, 18, 0, "#ffcb39");
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    return map;
  }, [bee]);
  useDispose(tex, map => map.dispose());
  return <Swarm night={0} tex={tex} bee={bee} />;
}

function Swarm({ night, tex, bee, crowns }: { crowns?: [number, number, number][]; night: number; tex: THREE.Texture; bee?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const seeds = useMemo(() => {
    let s = bee ? 91 : 37;
    const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    return Array.from({ length: bee === undefined ? 28 : 10 }, () => ({
      x: (r() - 0.5) * 38,
      y: 0.7 + r() * 2.1,
      z: (r() - 0.5) * 32,
      p: r() * Math.PI * 2,
      sp: 0.6 + r() * 0.9,
    }));
  }, [bee]);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    dummy.scale.setScalar(0);
    dummy.updateMatrix();
    for (let i = 0; i < seeds.length; i++) m.setMatrixAt(i, dummy.matrix);
    m.instanceMatrix.needsUpdate = true;
  }, [dummy, seeds.length]);
  useFrame(({ clock, camera }) => {
    const m = ref.current;
    if (!m) return;
    const t = clock.elapsedTime;
    for (let i = 0; i < seeds.length; i++) {
      const f = seeds[i]!;
      const pulse = 0.55 + 0.45 * Math.sin(t * f.sp * 2.2 + f.p);
      dummy.position.set(
        f.x + Math.sin(t * f.sp + f.p) * 0.6,
        f.y + Math.sin(t * f.sp * 1.4 + f.p) * 0.25,
        f.z + Math.cos(t * f.sp * 0.8 + f.p) * 0.6,
      );
      const crown = crowns?.[Math.floor(i / 5)];
      if (crown) {
        dummy.position.x = crown[0] + 1.4 * Math.sin(t * f.sp + f.p);
        dummy.position.z = crown[2] + 1.4 * Math.cos(t * f.sp + f.p);
      }
      dummy.quaternion.copy(camera.quaternion);
      if (night) dummy.scale.setScalar((0.14 + 0.08 * pulse) * Math.min(1, night * 1.4));
      else {
        const size = bee ? 0.19 : 0.29;
        dummy.rotateZ(Math.sin(t * 3 + f.p) * 0.35);
        dummy.scale.set(size * (0.7 + 0.3 * Math.sin(t * (bee ? 35 : 13) + f.p)), size, 1);
      }
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh
      ref={ref}
      args={[undefined, undefined, seeds.length]}
      frustumCulled={false}
    >
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial
        map={tex}
        transparent
        opacity={0.9}
        blending={night ? THREE.AdditiveBlending : THREE.NormalBlending}
        depthWrite={false}
        side={THREE.FrontSide}
      />
    </instancedMesh>
  );
}

/** Bê tông ngõ đổ từng tấm 3 m, khe co giãn sẫm. */
function laneTexture(len: number) {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#b8b4ac";
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = i % 2 ? "#a6a29a" : "#c8c4bc";
    g.fillRect(Math.random() * 128, Math.random() * 128, 1.5, 1.5);
  }
  g.fillStyle = "#8c8880";
  g.fillRect(0, 0, 2, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(len / 3, 1);
  return t;
}

// Ngõ quanh vườn không đổi: dựng một lần cho cả phiên, vào lại vườn không tính lại (~0,4 s).
let built: ReturnType<typeof buildSurroundingsGeometry> | undefined;

export function Surroundings({ low, night = 0, onReady }: { low?: boolean; night?: number; onReady?: () => void }) {
  const [data, setData] = useState(built);
  useEffect(() => {
    if (built) {
      setData(built);
      return;
    }
    let worker: Worker | undefined;
    const fallback = () => {
      worker?.terminate();
      setData((built ??= buildSurroundingsGeometry()));
    };
    try {
      worker = new Worker(new URL("./light-geometry.worker.js", import.meta.url), { type: "module" });
      worker.onmessage = ({ data }: MessageEvent<FarmGeometryResponse>) => {
        if (data.kind !== "surroundings") return;
        setData((built ??= {
          plants: data.plants,
          geos: data.geos.map(([part, geometry]) => [part, restoreGeometry(geometry)] as const),
        }));
        worker?.terminate();
      };
      worker.onerror = fallback;
      worker.onmessageerror = fallback;
      worker.postMessage({ kind: "surroundings" });
    } catch {
      fallback();
    }
    return () => worker?.terminate();
  }, []);
  useEffect(() => {
    if (data) onReady?.();
  }, [data, onReady]);
  if (!data) return null;
  return <SurroundingsScene low={low} data={data} night={night} />;
}

function SurroundingsScene({ data: { geos, plants }, low, night }: {
  low?: boolean;
  data: ReturnType<typeof buildSurroundingsGeometry>;
  night: number;
}) {
  const laneTex = useMemo(() => laneTexture(140), []);
  const skyTex = useMemo(skylineTexture, []);
  useDispose(laneTex, (texture) => texture.dispose());
  useDispose(skyTex, (texture) => texture.dispose());
  useDispose(geos, (parts) => parts.forEach(([, geometry]) => geometry.dispose()));
  const meshRefs = useRef<(THREE.Mesh | null)[]>([]);
  useDisposeMeshes(() => meshRefs.current);
  return (
    <>
      <mesh
        rotation-x={-Math.PI / 2}
        position={[0, 0.03, (LANE.z0 + LANE.z1) / 2]}
        receiveShadow
      >
        <planeGeometry args={[140, LANE.z1 - LANE.z0]} />
        <meshStandardMaterial map={laneTex} roughness={0.95} />
      </mesh>
      <mesh position={[0, 9, 0]}>
        <cylinderGeometry args={[122, 122, 26, 36, 1, true]} />
        {/* không nhận nắng: mặt trong trụ quay lưng với mặt trời nên vật liệu thường ra màu đen */}
        <meshBasicMaterial map={skyTex} alphaTest={0.5} side={THREE.BackSide} color={new THREE.Color().setScalar(1 - 0.86 * night)} />
      </mesh>
      {geos.map(([p, g], index) =>
        p.endsWith("Cards") ? (
          <Suspense key={p} fallback={null}>
            <CardsMesh g={g} part={p} castShadow={false} />
          </Suspense>
        ) : (
          // Đồ ở xa và nhà hàng xóm không đổ bóng: vùng bóng chỉ bao vườn, bóng xa bị cắt cạnh
          <mesh
            key={p}
            ref={(mesh) => { meshRefs.current[index] = mesh; }}
            geometry={g}
            dispose={null}
            castShadow={
              p === "hedgeCore" ||
              p === "pillar" ||
              p.startsWith("gate") ||
              p === "stoneBench"
            }
            receiveShadow
          >
            <meshStandardMaterial
              vertexColors
              map={SURROUNDINGS_SURFACES[p] ? surfaceTexture(SURROUNDINGS_SURFACES[p]) : null}
              roughness={0.9}
              flatShading={p !== "far" && p !== "farRoof"}
            />
          </mesh>
        ),
      )}
      {/* Miếu dưới gốc đa quay ra ngõ (mặt trước mô hình là +z, ngõ nằm phía -z) */}
      <Tree
        kind="banyan"
        position={[BANYAN.x, 0, BANYAN.z]}
        rotationY={Math.PI}
        castShadow={false}
      />
      <Suspense fallback={null}>
        <BackgroundPlants plants={plants} />
        {!low && night <= 0.15 && <><DayInsects bee /><DayInsects bee={false} /></>}
      </Suspense>
    </>
  );
}
