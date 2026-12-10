// Nông trại riêng 44 × 36 m theo ảnh mẫu (bố cục 4 khu, cao ~6 m): lối đất cam chữ thập rộng 3 m, cổng gỗ tròn giữa mặt trước (+z).
// Sau trái: nhà + cây khế + ngõ đá + bàn ghế · Sau phải: ruộng lưới 8 × 6 ô riêng, mỗi ô 1 cây · Trước trái: ao viền đá có sen, cầu ao
// · Trước phải: khu gà nền cỏ khô, đống rơm. Rào nan dọc bao ngoài; rào trong chỉ quanh ruộng, khu gà, mép khu nhà.
// Bụi tre rậm ở các góc trong vườn, lũy tre thưa ngoài xa che mép thế giới. Gộp theo vật liệu → ~10 lần vẽ.
import { useDispose } from "./hooks/use-dispose";
import { useDisposeMeshes } from "./hooks/use-dispose-meshes";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { calculatePlotUnlockCost } from "@avoria/game-config";
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { positionLocal, sin, time, vec3 } from "three/tsl";
import { CardsMesh, Tree } from "./trees";
import { QUALITY, type Quality } from "./world";

// ── Mặt đất một lớp duy nhất: cỏ, cỏ khô, đất pha nhau bằng màu đỉnh (lưới 0,5 m) với mép nhiễu và vùng chuyển ~1 m,
// không cắt mảng có viền (cách cũ trông như giấy dán). Texture chỉ là vân xám (nét lá + hạt), màu do đỉnh quyết định.
// Luật dựng cảnh 29: không dùng ảnh chụp thật.
import { FARM, HD, HW, PATH, PLOT, courtyard, pondFloor, plotCenters, pondEdge, pondInset, smooth } from "./farm/layout";
import { buildYardGeometry } from "./farm/yard-geometry";
import { restoreGeometry } from "./geometry-transfer";
import type { FarmGeometryResponse } from "./farm/farm-geometry";

export { FARM, FARM_BOUNDS, FARM_FENCE_MAX_HEIGHT, FARM_FENCE_RAIL_TOP, POND_LEVEL, houseFootprint, innerFences, insidePond, pondFloor } from "./farm/layout";

const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/** Vân xám gần trắng: nét lá ngắn + hạt đất; nhân với màu đỉnh nên dùng chung cho cỏ lẫn đất. Ô 256 px phủ 2 m. */
function detailTexture() {
  const r = seeded(11);
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#e9e9e9";
  g.fillRect(0, 0, 256, 256);
  const wrap = (f: (dx: number, dy: number) => void) => {
    for (const dx of [-256, 0, 256]) for (const dy of [-256, 0, 256]) f(dx, dy);
  };
  g.lineCap = "round";
  for (let i = 0; i < 2200; i++) {
    const x = r() * 256,
      y = r() * 256,
      len = 3 + r() * 6,
      a = -Math.PI / 2 + (r() - 0.5) * 1.1;
    g.strokeStyle = i % 3 ? "#ffffff" : "#bdbdbd";
    g.lineWidth = 1 + r();
    g.globalAlpha = 0.5 + r() * 0.4;
    wrap((dx, dy) => {
      g.beginPath();
      g.moveTo(x + dx, y + dy);
      g.lineTo(x + dx + Math.cos(a) * len, y + dy + Math.sin(a) * len);
      g.stroke();
    });
  }
  for (let i = 0; i < 1500; i++) {
    const x = r() * 256,
      y = r() * 256,
      s = 0.8 + r() * 1.5;
    g.fillStyle = i % 2 ? "#a9a9a9" : "#ffffff";
    g.globalAlpha = 0.3 + r() * 0.3;
    wrap((dx, dy) => g.fillRect(x + dx, y + dy, s, s));
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

// Nhiễu mềm rẻ (tổng sin lệch pha) cho mép đất và mảng loang
const wobble = (x: number, z: number) =>
  0.5 * Math.sin(x * 1.3 + z * 0.7) + 0.3 * Math.sin(x * 2.9 - z * 2.3 + 1.7) + 0.2 * Math.sin(x * 5.1 + z * 4.4 + 0.5);

// Bụi tre ở góc vườn như ảnh nông trại
const BAMBOO_SPOTS: [number, number][] = [
  [-20, -16],
  [-20.3, 3],
  [20, -16.3],
  [20.3, 9],
];

// Khu gà: chỗ gà hay bới (quanh chuồng, quanh đống rơm) là đất cỏ khô, hình bầu dục mép nhiễu
const COOP_YARD: [number, number, number, number][] = [
  [15, 6.5, 6, 4.8],
  [7, 12.4, 3.2, 2.4],
];

/** Tỉ lệ đất lối đi (`dirt`) và cỏ khô khu gà (`hay`) tại (x, z), 0–1, chuyển mềm ~1 m. */
function groundMix(x: number, z: number) {
  const n = wobble(x, z);
  const inFarm = Math.abs(x) < HW && Math.abs(z) < HD + 1;
  const edge = Math.min(Math.abs(x), Math.abs(z)) - PATH + 0.22 * n;
  let dirt = inFarm ? 1 - smooth(-0.45, 0.45, edge) : 0;
  // Lối đất nhỏ từ trong vườn qua cửa hông trái (z = 12.5) ra sân Lán xe và nối xuống ngõ (z = 18.8)
  if (x >= -27.5 && x <= -16.5 && z >= 10.8 && z <= 14.2) {
    const sidePath = Math.max(Math.abs(z - 12.5) - 1.0, x - -17.2, -26.8 - x) + 0.2 * n;
    dirt = Math.max(dirt, 1 - smooth(-0.4, 0.4, sidePath));
  }
  if (x >= -30.2 && x <= -22.2 && z >= 7.8 && z <= 19.3) {
    const garageYard = Math.max(Math.abs(x - -26.0) - 3.2, 8.6 - z, z - 18.9) + 0.2 * n;
    dirt = Math.max(dirt, 1 - smooth(-0.4, 0.4, garageYard));
  }
  let hay = 0;
  for (const [cx, cz, rx, rz] of COOP_YARD) {
    const q = Math.hypot((x - cx) / rx, (z - cz) / rz) + 0.18 * n;
    hay = Math.max(hay, 1 - smooth(0.75, 1.15, q));
  }
  return { dirt, hay, n };
}

const WET_MUD = new THREE.Color("#5e4a32"),
  POND_BED = new THREE.Color("#3b3a24");
const GRASS = new THREE.Color("#7db33d"),
  GRASS_DRY = new THREE.Color("#a7bf55"),
  HAY = new THREE.Color("#cdb46a"),
  DIRT = new THREE.Color("#d8a163"),
  DAMP = new THREE.Color("#a97a4c"),
  RUT = new THREE.Color("#a5764a"),
  LITTER = new THREE.Color("#a8935a");

/** Màu đất tại (x, z): cỏ loang xanh/vàng → cỏ khô → đất; dải chuyển giữa đất và cỏ sẫm hơn như đất ẩm mép lối. */
function groundColor(x: number, z: number, out: THREE.Color) {
  const { dirt, hay, n } = groundMix(x, z);
  const patch = 0.5 + 0.5 * Math.sin(x * 0.19 + z * 0.13) * Math.sin(x * 0.07 - z * 0.17 + 2);
  out.copy(GRASS).lerp(GRASS_DRY, patch * 0.6 + 0.1 * n);
  out.lerp(HAY, hay);
  out.lerp(DIRT, dirt);
  // Lá tre khô rụng quanh gốc bụi tre: loang mép nhiễu, không thành vòng tròn đều
  for (const [bx, bz] of BAMBOO_SPOTS) {
    const q = Math.hypot(x - bx, z - bz) / 2.2 + 0.2 * n;
    out.lerp(LITTER, (1 - smooth(0.6, 1.1, q)) * 0.85);
  }
  out.lerp(DAMP, 4 * dirt * (1 - dirt) * 0.35);
  // Dấu vết đi lại: 2 vệt bánh xe rùa nén sẫm cách tâm lối 0,5 m, giữa lối lún phún cỏ khô
  const lat = Math.min(Math.abs(x), Math.abs(z)) + 0.04 * n;
  const rut = Math.exp(-(((lat - 0.5) / 0.11) ** 2));
  out.lerp(RUT, rut * dirt * (0.55 + 0.25 * n));
  out.lerp(GRASS_DRY, dirt * smooth(0.18, 0.04, lat) * 0.35);
  return out;
}

// Gạch đỏ xây so le, mạch vữa sáng; mỗi viên 0,4 × 0,2 m nên lặp texture theo kích thước sân
let brickCanvas: HTMLCanvasElement | null = null;
function brickTex(w: number, d: number) {
  if (!brickCanvas) {
    brickCanvas = document.createElement("canvas");
    brickCanvas.width = brickCanvas.height = 128;
    const g = brickCanvas.getContext("2d")!;
    g.fillStyle = "#e6b08f";
    g.fillRect(0, 0, 128, 128);
    for (let r = 0; r < 4; r++)
      for (let c = -1; c < 2; c++) {
        const tone = 200 + ((r * 7 + c * 13) % 5) * 6;
        g.fillStyle = `rgb(${tone + 15},${tone - 95},${tone - 125})`;
        g.fillRect(c * 64 + (r % 2) * 32 + 2, r * 32 + 2, 60, 28);
      }
  }
  const t = new THREE.CanvasTexture(brickCanvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(w / 0.8, d / 0.8); // 1 ô texture = 2 viên ngang × 4 hàng = 0,8 × 0,8 m
  return t;
}

// Bảng tên cổng vẽ canvas: nền gỗ sẫm vân ngang, viền vàng, chữ vàng (không dùng ảnh chụp, luật dựng cảnh 29)
let signCache: THREE.CanvasTexture | null = null;
function signTex() {
  if (signCache) return signCache;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 134;
  const g = c.getContext("2d")!;
  g.fillStyle = "#6b3d1c";
  g.fillRect(0, 0, 512, 134);
  for (let i = 0; i < 14; i++) {
    g.fillStyle = i % 2 ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.05)";
    g.fillRect(0, i * 10 + 2, 512, 4);
  }
  g.strokeStyle = "#d9a441";
  g.lineWidth = 6;
  g.strokeRect(10, 10, 492, 114);
  g.fillStyle = "#f2c454";
  g.font = "bold 64px 'Be Vietnam Pro', serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("VƯỜN NHÀ", 256, 70);
  signCache = new THREE.CanvasTexture(c);
  signCache.colorSpace = THREE.SRGBColorSpace;
  return signCache;
}

/** Biển chữ MUA vẽ bằng canvas, dán lên tấm gỗ của ô kế tiếp. */
function BuySign({ at, index }: { at: [number, number]; index: number }) {
  const tex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 128;
    const g = c.getContext("2d")!;
    // biển gỗ ghi "MUA" + giá Xu của ô kế tiếp (tính cùng công thức server)
    g.fillStyle = "#5a3412";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = "bold 58px sans-serif";
    g.fillText("MUA", 128, 38);
    g.fillStyle = "#8a4a10";
    g.font = "bold 40px sans-serif";
    g.fillText(`${calculatePlotUnlockCost(index).goldCost.toLocaleString("vi-VN")} Xu`, 128, 95);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [index]);
  useDispose(tex, (t) => t.dispose());
  return (
    <mesh position={[at[0], 0.75, at[1] + 0.37]}>
      <planeGeometry args={[0.64, 0.32]} />
      <meshStandardMaterial map={tex} transparent roughness={0.9} />
    </mesh>
  );
}

/** `unlocked`: số ô đất đã mở (6 lúc mới vào, tối đa 48); `houseLevel` để ngõ đá không đè lên thềm/sân nhà. */
/** Chỗ không mọc cỏ: lối đất, nền khu gà, ao, ruộng, sân gạch + ngõ, thân nhà. */
function bare(x: number, z: number, houseLevel: number) {
  const { dirt, hay } = groundMix(x, z);
  if (dirt > 0.25 || hay > 0.55) return true;
  const [px, , pz] = FARM.pond;
  const a = Math.atan2(z - pz, x - px);
  const [ex, ez] = pondEdge(a, 0.55);
  if (Math.hypot(x - px, z - pz) < Math.hypot(ex, ez)) return true;
  const span = (n: number) => (n * (PLOT.size + PLOT.gap)) / 2 + 0.2;
  if (Math.abs(x - PLOT.cx) < span(PLOT.cols) && Math.abs(z - PLOT.cz) < span(PLOT.rows)) return true;
  const y = courtyard(houseLevel);
  if (x > y.x0 && x < y.x1 && z > y.z0 - 5.5 && z < y.z1) return true;
  return Math.abs(x - FARM.house[0]) < y.walkW / 2 && z > y.z1 - 0.1 && z < -PATH;
}

/** Búi cỏ 3 lá vẽ instancing (1 lần vẽ); mật độ giảm theo mức đồ họa để nhẹ máy yếu. */
function GrassTufts({ houseLevel, count }: { houseLevel: number; count: number }) {
  const mesh = useMemo(() => {
    if (count <= 0) return null;
    const blade = (yaw: number) =>
      new THREE.BufferGeometry()
        .setAttribute("position", new THREE.Float32BufferAttribute([-0.035, 0, 0, 0.035, 0, 0, 0.01, 0.28, 0.05], 3))
        .rotateY(yaw);
    const geo = mergeGeometries([blade(0), blade(2.1), blade(4.2)])!;
    geo.computeVertexNormals();
    const r = seeded(97);
    const spots: [number, number][] = [];
    const tryAdd = (x: number, z: number) => {
      if (Math.abs(x) < HW - 0.1 && Math.abs(z) < HD - 0.1 && !bare(x, z, houseLevel)) spots.push([x, z]);
    };
    const fieldCount = Math.round(count * 0.62);
    const edgeCount = count - fieldCount;
    for (let i = 0; i < fieldCount; i++) tryAdd((r() - 0.5) * 2 * HW, (r() - 0.5) * 2 * HD);
    // Chân rào ngoài và mép lối đất: cỏ mọc dày nơi ít bị giẫm
    for (let i = 0; i < edgeCount; i++) {
      const t = r(),
        o = r() * 0.7;
      const [x, z] = [
        [(t - 0.5) * 2 * HW, -HD + 0.15 + o],
        [(t - 0.5) * 2 * HW, HD - 0.15 - o],
        [-HW + 0.15 + o, (t - 0.5) * 2 * HD],
        [HW - 0.15 - o, (t - 0.5) * 2 * HD],
        [(t - 0.5) * 2 * HW, (i % 2 ? 1 : -1) * (PATH + 0.2 + o)],
        [(i % 2 ? 1 : -1) * (PATH + 0.2 + o), (t - 0.5) * 2 * HD],
      ][i % 6] as [number, number];
      tryAdd(x, z);
    }
    const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1 }), spots.length);
    const mat = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      c = new THREE.Color();
    const tones = ["#6f9f36", "#86b843", "#9cc94f", "#a8b84a", "#5f8f30"];
    spots.forEach(([x, z], i) => {
      const s = 0.7 + r() * 0.8;
      mat.compose(new THREE.Vector3(x, 0, z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6.3), new THREE.Vector3(s, s * (0.8 + r() * 0.6), s));
      m.setMatrixAt(i, mat);
      m.setColorAt(i, c.set(tones[i % tones.length]!));
    });
    m.receiveShadow = true;
    return m;
  }, [houseLevel, count]);
  useDispose(mesh, (m) => {
    if (!m) return;
    m.geometry.dispose();
    (m.material as THREE.Material).dispose();
  });
  return mesh ? <primitive object={mesh} /> : null;
}

// Lá + hoa sen nhấp nhô theo sóng ao: cùng pha theo vị trí nên lá và hoa trên nó lên xuống cùng nhau
const FLOAT = new Set<string>(["lily", "lotus", "lotusCore"]);
const floatMats = new Map<string, THREE.MeshStandardNodeMaterial>();
function floatMat(p: string) {
  let m = floatMats.get(p);
  if (!m) {
    m = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.9, side: p === "lily" ? THREE.DoubleSide : THREE.FrontSide });
    const bob = sin(time.mul(1.3).add(positionLocal.x.mul(0.9)).add(positionLocal.z.mul(0.7))).mul(0.012);
    m.positionNode = positionLocal.add(vec3(0, bob, 0));
    floatMats.set(p, m);
  }
  return m;
}

// Giữ lần dựng gần nhất: vào lại vườn không tính lại; geometry đã dispose được three tự nạp lại lên GPU.
let lastBuild: { key: string; geos: ReturnType<typeof buildYardGeometry> } | undefined;
export function Yard({ unlocked = 6, houseLevel = 1, quality = "Trung", onReady }: {
  unlocked?: number;
  houseLevel?: number;
  quality?: Quality;
  onReady?: () => void;
}) {
  const key = `${unlocked}:${houseLevel}`;
  const [current, setCurrent] = useState(() => lastBuild?.key === key ? lastBuild : undefined);
  useEffect(() => {
    const publish = (geos: ReturnType<typeof buildYardGeometry>) => {
      lastBuild = { key, geos };
      setCurrent(lastBuild);
    };
    if (lastBuild?.key === key) {
      setCurrent(lastBuild);
      return;
    }
    let worker: Worker | undefined;
    const fallback = () => {
      worker?.terminate();
      publish(buildYardGeometry(unlocked, houseLevel));
    };
    try {
      worker = new Worker(new URL("./scene-geometry.worker.js", import.meta.url), { type: "module" });
      worker.onmessage = ({ data }: MessageEvent<FarmGeometryResponse>) => {
        if (data.kind !== "yard") return;
        publish(data.geos.map(([part, geometry]) => [part, restoreGeometry(geometry)] as const));
        worker?.terminate();
      };
      worker.onerror = fallback;
      worker.onmessageerror = fallback;
      worker.postMessage({ kind: "yard", unlocked, houseLevel });
    } catch {
      fallback();
    }
    return () => worker?.terminate();
  }, [houseLevel, key, unlocked]);
  useEffect(() => {
    if (current?.key === key) onReady?.();
  }, [current, key, onReady]);
  if (!current) return null;
  return <YardScene geos={current.geos} unlocked={unlocked} houseLevel={houseLevel} quality={quality} />;
}

function YardScene({ geos, unlocked, houseLevel, quality }: {
  geos: ReturnType<typeof buildYardGeometry>;
  unlocked: number;
  houseLevel: number;
  quality: Quality;
}) {
  const q = QUALITY[quality];
  // tự huỷ hình cũ; mesh để dispose={null} vì vật liệu mặt nước (floatMat) dùng chung giữa các lần dựng
  useDispose(geos, (gs) => gs.forEach(([, g]) => g.dispose()));
  const meshRefs = useRef<(THREE.Mesh | null)[]>([]);
  useDisposeMeshes(() => meshRefs.current);
  const lawn = useMemo(() => {
    // Một mặt đất 120 m, mật độ lưới theo mức đồ họa (96–140 thay vì 240) để nhẹ CPU/GPU lúc vào vườn
    const size = 120;
    const segs = q.groundSegs;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs).rotateX(-Math.PI / 2);
    const pos = geo.getAttribute("position");
    const col = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const [px, , pz] = FARM.pond;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        z = pos.getZ(i);
      groundColor(x, z, c);
      if (Math.hypot(x - px, z - pz) < 8) {
        // bờ: cỏ → đất ẩm sẫm sát mép nước → bùn đáy ô liu sẫm dần theo độ sâu
        const y = pondFloor(x, z),
          t = pondInset(x, z);
        pos.setY(i, y);
        c.lerp(WET_MUD, smooth(-0.35, 0.2, t));
        c.lerp(POND_BED, smooth(0.15, 0.6, -y));
      }
      c.toArray(col, i * 3);
    }
    geo.computeVertexNormals();
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const tex = detailTexture();
    tex.repeat.set(size / 2, size / 2);
    return { geo, tex };
  }, [q.groundSegs]);
  useDispose(lawn, (l) => {
    l.geo.dispose();
    l.tex.dispose();
  });
  const bricks = useMemo(() => {
    const y = courtyard(houseLevel);
    return (
      [
        [(y.x0 + y.x1) / 2, (y.z0 + y.z1) / 2, y.x1 - y.x0, y.z1 - y.z0],
        [FARM.house[0], (y.z1 - PATH) / 2, y.walkW, -PATH - y.z1 + 0.15],
      ] as const
    ).map(([x, z, w, d]) => ({ x, z, w, d: Math.abs(d), tex: brickTex(w, Math.abs(d)) }));
  }, [houseLevel]);
  useDispose(bricks, (parts) => parts.forEach(({ tex }) => tex.dispose()));
  return (
    <>
      {/* Bãi cỏ chung trong vườn và quanh khu phố: texture nét lá + loang màu theo đỉnh */}
      <mesh geometry={lawn.geo} receiveShadow>
        <meshStandardMaterial map={lawn.tex} vertexColors roughness={1} />
      </mesh>
      <GrassTufts houseLevel={houseLevel} count={q.grassTufts} />
      {/* Bụi tre góc vườn (mô hình chung trees.tsx) */}
      {BAMBOO_SPOTS.map(([x, z], i) => (
        <Tree key={`bamboo${i}`} kind="bamboo" position={[x, 0, z]} rotationY={i * 1.7} scale={1.1} />
      ))}
      {/* Chuối sau hông phải nhà, đu đủ sau hông trái (theo ảnh mẫu khu nhà) */}
      {(() => {
        const y = courtyard(houseLevel);
        const [, , hz] = FARM.house;
        return (
          <>
            <Tree kind="banana" position={[y.x1 - 0.2, 0, hz - 1.4]} rotationY={0.6} />
            <Tree kind="banana" position={[y.x1 + 1.2, 0, hz + 0.6]} rotationY={2.2} scale={0.85} />
            <Tree kind="papaya" position={[y.x0 + 0.6, 0, hz - 1.6]} rotationY={1.1} />
            <Tree kind="papaya" position={[y.x0 - 1.4, 0, hz - 0.2]} rotationY={-0.4} scale={0.9} />
            {/* Chậu đào thế + chậu quất hai bên bậc thềm, sát chân bệ đá hiên (bệ nhô D/2 + hiên + 0,2 m) */}
            {(() => {
              const front = hz + (houseLevel === 1 ? 2 + 0.5 : 2.25 + 1.4) + 0.2 + 0.45;
              const [hx] = FARM.house;
              return (
                <>
                  <Tree kind="peach" position={[hx - 1.6, 0, front]} rotationY={0.4} />
                  <Tree kind="kumquat" position={[hx + 1.6, 0, front]} rotationY={1.3} />
                  {/* 2 chậu hoa giấy như trụ cổng ở đầu ngõ gạch, sát khe rào */}
                  {[-1, 1].map((s) => (
                    <Tree key={`bg${s}`} kind="bougainvillea" position={[hx + s * (y.walkW / 2 + 0.5), 0, -PATH - 0.6]} rotationY={s * 1.1} />
                  ))}
                </>
              );
            })()}
          </>
        );
      })()}
      {/* Sân gạch trước thềm + ngõ gạch thẳng ra khe rào (theo ảnh mẫu khu nhà) */}
      {bricks.map(({ x, z, w, d, tex }, i) => (
        <mesh key={`b${i}`} rotation-x={-Math.PI / 2} position={[x, 0.003 + i * 0.001, z]} receiveShadow>
          <planeGeometry args={[w, d]} />
          <meshStandardMaterial map={tex} roughness={0.9} />
        </mesh>
      ))}
      {geos.map(([p, g], index) =>
        p.endsWith("Cards") ? (
          <Suspense key={p} fallback={null}>
            <CardsMesh g={g} part={p} />
          </Suspense>
        ) : (
        <mesh key={p} ref={(mesh) => { meshRefs.current[index] = mesh; }} geometry={g} dispose={null} castShadow={p !== "lily" && p !== "straw"} receiveShadow material={FLOAT.has(p) ? floatMat(p) : undefined} userData={{ camBlock: p === "roof" || p === "tileRib" }}>
          {!FLOAT.has(p) && <meshStandardMaterial
            vertexColors
            roughness={p === "pot" ? 0.6 : 0.9}
            flatShading={p === "stone" || p === "bush" || p === "mound"}
            side={p === "leaf" || p === "lily" ? THREE.DoubleSide : THREE.FrontSide}
          />}
        </mesh>
        ),
      )}
      {unlocked < plotCenters.length && <BuySign at={plotCenters[unlocked]!} index={unlocked} />}
      {/* Bảng tên cổng: gỗ sẫm viền, chữ vàng khắc, treo giữa 2 xà, mặt quay ra ngõ */}
      <mesh position={[0, 2.11, HD + 0.12]} castShadow>
        <boxGeometry args={[1.6, 0.42, 0.06]} />
        <meshStandardMaterial attach="material-4" map={signTex()} roughness={0.8} />
        <meshStandardMaterial attach="material-0" color="#5a3418" />
        <meshStandardMaterial attach="material-1" color="#5a3418" />
        <meshStandardMaterial attach="material-2" color="#5a3418" />
        <meshStandardMaterial attach="material-3" color="#5a3418" />
        <meshStandardMaterial attach="material-5" color="#5a3418" />
      </mesh>
    </>
  );
}
