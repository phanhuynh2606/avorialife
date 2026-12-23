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
import { BAMBOO_SPOTS, FARM, HD, HOUSE_TREES, HW, PATH, PLOT, courtyard, houseSize, potLine, pondFloor, plotCenters, pondEdge, pondInset, smooth } from "./farm/layout";
import { YARD_SURFACES, buildYardGeometry } from "./farm/yard-geometry";
import { earthYard } from "./farm/earth-yard";
import { barnFeet } from "./player-walk";
import { surfaceTexture } from "./surface-textures";
import { restoreGeometry } from "./geometry-transfer";
import type { FarmGeometryResponse } from "./farm/farm-geometry";
import { keepYardWorkerForCity } from "./hanoi/geometry-resource";

export { FARM, FARM_BOUNDS, FARM_FENCE_MAX_HEIGHT, FARM_FENCE_RAIL_TOP, POND_LEVEL, houseFootprint, houseSize, innerFences, insidePond, pondFloor } from "./farm/layout";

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

const BANK = new THREE.Color("#b98a55"),
  WET_MUD = new THREE.Color("#7a5c3a"),
  POND_BED = new THREE.Color("#4a5a3a");
const GRASS = new THREE.Color("#7db33d"),
  GRASS_DRY = new THREE.Color("#a7bf55"),
  HAY = new THREE.Color("#cdb46a"),
  DIRT = new THREE.Color("#d8a163"),
  DAMP = new THREE.Color("#a97a4c"),
  RUT = new THREE.Color("#a5764a"),
  LITTER = new THREE.Color("#a8935a"),
  FIELD = new THREE.Color("#9c6f45");

/** Tỉ lệ đất ruộng tại (x, z): phủ các ô đã mở, mép nhiễu tan vào cỏ như lối đất. */
function fieldMix(x: number, z: number, unlocked: number) {
  const half = (PLOT.size + PLOT.gap) / 2;
  if (Math.abs(x - PLOT.cx) > PLOT.cols * half + 1 || Math.abs(z - PLOT.cz) > PLOT.rows * half + 1) return 0;
  let near = Infinity;
  for (const [cx, cz] of plotCenters.slice(0, unlocked)) near = Math.min(near, Math.hypot(Math.max(Math.abs(x - cx) - half, 0), Math.max(Math.abs(z - cz) - half, 0)));
  return 1 - smooth(0.1, 0.75, near + 0.12 * wobble(x, z));
}

/** Vành bờ ao lưới dày (nền chung ô ~1 m làm nhòe mép): gờ cỏ → đất bờ → bùn ướt → đáy. `uv` khớp mặt cỏ cạnh `size`. */
function pondBank(size: number) {
  const N = 112, rings = [1.5, 0.95, 0.72, 0.6, 0.48, 0.3, 0.1, -0.12, -0.5, -1.2, -2.2, -4];
  const [px, , pz] = FARM.pond;
  const pos: number[] = [], uv: number[] = [], col: number[] = [], index: number[] = [];
  const c = new THREE.Color();
  rings.forEach((extra, k) => {
    for (let i = 0; i <= N; i++) {
      const a = ((i % N) / N) * Math.PI * 2;
      const [ex, ez] = pondEdge(a, extra);
      const x = px + ex, z = pz + ez, floor = pondFloor(x, z);
      // mép cỏ gồ nhẹ 5 cm rồi sụt xuống nước, nên bờ đọc được từ xa
      pos.push(x, k === 0 ? -0.01 : floor + 0.004 + 0.05 * smooth(1.3, 0.75, extra) * smooth(0.1, 0.5, extra), z);
      uv.push((x + size / 2) / size, 1 - (z + size / 2) / size);
      groundColor(x, z, c);
      const jag = 0.1 * Math.sin(a * 17) + 0.06 * Math.sin(a * 41 + 1);
      c.lerp(BANK, smooth(0.78, 0.56, extra + jag));
      c.lerp(WET_MUD, smooth(-0.02, -0.12, floor));
      c.lerp(POND_BED, smooth(-0.15, -0.55, floor));
      c.toArray(col, col.length);
      if (k && i < N) {
        const p = (k - 1) * (N + 1) + i, q = k * (N + 1) + i;
        index.push(p, q, p + 1, p + 1, q, q + 1);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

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

// Gạch đỏ lát so le 0,4 × 0,2 m; một ô ảnh phủ 3,2 m để từng viên khác màu, sứt cạnh, mạch bám rêu mà không lộ lặp
const BRICK_TILE = 3.2;
let brickCanvas: HTMLCanvasElement | null = null;
function brickTex(w: number, d: number) {
  if (!brickCanvas) {
    brickCanvas = document.createElement("canvas");
    const S = (brickCanvas.width = brickCanvas.height = 768);
    const g = brickCanvas.getContext("2d")!;
    let seed = 611;
    const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    g.fillStyle = "#c39a7d";
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 130; i++) {
      g.fillStyle = i % 3 ? "rgba(96,78,58,0.3)" : "rgba(104,122,62,0.4)";
      g.beginPath();
      g.arc(r() * S, r() * S, 6 + r() * 22, 0, 6.3);
      g.fill();
    }
    const bw = S / 8, bh = S / 16;
    for (let row = 0; row < 16; row++)
      for (let col = 0; col < 8; col++) {
        const tone = 0.8 + r() * 0.26, warm = r();
        const x0 = col * bw + (row % 2) * (bw / 2), y = row * bh;
        const skew = r() * 1.6 - 0.8, chip = r(), chipX = r() * bw, spots = Array.from({ length: 14 }, () => [r() * bw, r() * bh, 0.6 + r() * 2.2, r()] as const);
        // viên vắt mép phải vẽ lại bên trái để ô ảnh ghép liền
        for (const x of [x0, x0 - S]) {
          g.fillStyle = `rgb(${(208 + warm * 14) * tone},${(104 + warm * 22) * tone},${(76 + warm * 20) * tone})`;
          g.beginPath();
          g.roundRect(x + 2.5 + skew, y + 2.5, bw - 5, bh - 5, 3);
          g.fill();
          g.save();
          g.clip();
          for (const [sx, sy, k, a] of spots) {
            g.fillStyle = a > 0.45 ? `rgba(70,30,18,${0.1 + a * 0.16})` : `rgba(255,214,180,${0.12 + a * 0.3})`;
            g.beginPath();
            g.arc(x + sx, y + sy, k, 0, 6.3);
            g.fill();
          }
          g.fillStyle = "rgba(255,224,196,0.24)";
          g.fillRect(x, y + 2, bw, 2.5);
          g.fillStyle = "rgba(60,26,14,0.28)";
          g.fillRect(x, y + bh - 5.5, bw, 3);
          if (chip > 0.8) {
            g.fillStyle = "#b08a6c";
            g.beginPath();
            g.arc(x + chipX, y + (chip > 0.9 ? 2 : bh - 2), 4 + chip * 4, 0, 6.3);
            g.fill();
          }
          g.restore();
        }
      }
  }
  const t = new THREE.CanvasTexture(brickCanvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.repeat.set(w / BRICK_TILE, d / BRICK_TILE);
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
  if (x > y.x0 && x < y.x1 && z > y.z0 - houseSize(houseLevel).D - 0.3 && z < y.z1) return true;
  return Math.abs(x - FARM.house[0]) < y.walkW / 2 && z > y.z1 - 0.1 && z < -PATH;
}

/** Khóm cỏ thấp + hoa dại (2 lần vẽ instancing); mọc thành đám, màu lấy từ nền ngay dưới gốc; số khóm theo mức đồ họa. */
function GrassTufts({ houseLevel, count }: { houseLevel: number; count: number }) {
  const meshes = useMemo(() => {
    if (count <= 0) return [];
    const r = seeded(97);
    // Pháp tuyến hướng lên như mặt cỏ nên khóm không bị tối thành gai; ngọn sáng hơn gốc
    const finish = (pos: number[], col: number[]) => new THREE.BufferGeometry()
      .setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
      .setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
      .setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    const pos: number[] = [], col: number[] = [];
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + r(), d = 0.02 + r() * 0.07, h = 0.1 + r() * 0.09, w = 0.014;
      const x = Math.cos(a) * d, z = Math.sin(a) * d, sx = -Math.sin(a) * w, sz = Math.cos(a) * w;
      const p = [x - sx, 0, z - sz], n = [x + sx, 0, z + sz], tip = [x + Math.cos(a) * h * 0.5, h, z + Math.sin(a) * h * 0.5];
      const root = [0.85, 0.85, 0.85], top = [1.4, 1.4, 1.2];
      // dựng cả hai mặt: để DoubleSide thì mặt sau lật pháp tuyến xuống đất, lá thành gai đen
      pos.push(...p, ...n, ...tip, ...n, ...p, ...tip);
      col.push(...root, ...root, ...top, ...root, ...root, ...top);
    }
    const tuft = finish(pos, col);
    const fp: number[] = [], fc: number[] = [];
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2, p = (o: number, d: number, y: number) => [Math.cos(a + o) * d, y, Math.sin(a + o) * d];
      fp.push(...p(0, 0, 0.17), ...p(0.5, 0.05, 0.185), ...p(-0.5, 0.05, 0.185));
      fc.push(1, 0.75, 0.2, 1, 1, 1, 1, 1, 1);
    }
    fp.push(-0.006, 0, 0, 0.006, 0, 0, 0, 0.17, 0, 0.006, 0, 0, -0.006, 0, 0, 0, 0.17, 0);
    for (let k = 0; k < 6; k++) fc.push(0.25, 0.5, 0.15);
    const flower = finish(fp, fc);

    const spots: [number, number][] = [];
    // Chừa sẵn cỡ chuồng lớn nhất để nâng cấp chuồng không bị cỏ mọc xuyên nền
    const pens = barnFeet({ CHICKEN: 3, COW: 3, PIG: 3 });
    const inPen = (x: number, z: number) => pens.some(([x0, z0, x1, z1]) => x > x0 && x < x1 && z > z0 && z < z1);
    const tryAdd = (x: number, z: number) => {
      if (Math.abs(x) < HW - 0.1 && Math.abs(z) < HD - 0.1 && !bare(x, z, houseLevel) && !inPen(x, z)) spots.push([x, z]);
    };
    // 6 phần 10 mọc thành đám 9 khóm giữa bãi, còn lại dày ở chân rào và mép lối nơi ít bị giẫm
    const patches = Math.round((count * 0.6) / 9);
    for (let i = 0; i < patches; i++) {
      const cx = (r() - 0.5) * 2 * HW, cz = (r() - 0.5) * 2 * HD, spread = 0.35 + r() * 0.6;
      for (let k = 0; k < 9; k++) {
        const a = r() * 6.3, d = spread * Math.sqrt(r());
        tryAdd(cx + Math.cos(a) * d, cz + Math.sin(a) * d);
      }
    }
    for (let i = 0; i < count - patches * 9; i++) {
      const t = r(),
        o = r() * r() * 0.8;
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
    const mat = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      c = new THREE.Color(),
      up = new THREE.Vector3(0, 1, 0);
    const place = (geo: THREE.BufferGeometry, at: [number, number][], paint: (x: number, z: number) => void) => {
      const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true }), at.length);
      at.forEach(([x, z], i) => {
        const s = 0.8 + r() * 0.7;
        m.setMatrixAt(i, mat.compose(new THREE.Vector3(x, 0, z), q.setFromAxisAngle(up, r() * 6.3), new THREE.Vector3(s, s * (0.8 + r() * 0.5), s)));
        paint(x, z);
        m.setColorAt(i, c);
      });
      m.receiveShadow = true;
      return m;
    };
    const petals = ["#ffffff", "#ffe066", "#f6b3d0", "#c9b8f2"];
    return [
      place(tuft, spots, (x, z) => groundColor(x, z, c).multiplyScalar(0.88 + r() * 0.24)),
      // hoa dại cùng đám với cỏ, mỗi đám một màu
      place(flower, spots.slice(0, patches * 9).filter((_, i) => i % 27 < 5), (x, z) => c.set(petals[Math.floor(Math.abs(Math.sin(Math.round(x / 2) * 7 + Math.round(z / 2) * 13)) * 4) % 4]!)),
    ];
  }, [houseLevel, count]);
  useDispose(meshes, (ms) => ms.forEach((m) => {
    m.geometry.dispose();
    (m.material as THREE.Material).dispose();
  }));
  return <>{meshes.map((m, i) => <primitive key={i} object={m} />)}</>;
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
        if (worker) keepYardWorkerForCity(worker);
        worker = undefined;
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
    const plane = new THREE.PlaneGeometry(size, size, segs, segs).rotateX(-Math.PI / 2);
    const pos = plane.getAttribute("position");
    const col = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const [px, , pz] = FARM.pond;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        z = pos.getZ(i);
      groundColor(x, z, c).lerp(FIELD, fieldMix(x, z, unlocked));
      if (Math.hypot(x - px, z - pz) < 8) {
        // lòng ao hạ sâu hơn để nằm dưới vành bờ lưới dày (pondBank)
        const t = pondInset(x, z);
        pos.setY(i, t > -1 ? pondFloor(x, z) - 0.6 * smooth(-1, 0.6, t) : 0);
      }
      c.toArray(col, i * 3);
    }
    plane.computeVertexNormals();
    plane.setAttribute("color", new THREE.BufferAttribute(col, 3));
    // gộp chung mặt cỏ để không thêm lần vẽ
    const bank = pondBank(size);
    const geo = mergeGeometries([plane, bank])!;
    plane.dispose();
    bank.dispose();
    const tex = detailTexture();
    tex.repeat.set(size / 2, size / 2);
    return { geo, tex };
  }, [q.groundSegs, unlocked]);
  useDispose(lawn, (l) => {
    l.geo.dispose();
    l.tex.dispose();
  });
  const bricks = useMemo(() => {
    // Nhà tranh cấp 1: sân đất nện, từ cấp 2 mới lát gạch
    if (houseLevel === 1) return [earthYard()];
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
      {/* Chuối sau nhà, đu đủ hông trái (theo ảnh mẫu khu nhà) */}
      {(() => {
        const y = courtyard(houseLevel);
        return (
          <>
            {(["banana", "papaya"] as const).flatMap((kind) => HOUSE_TREES[kind].map(([x, z], i) => (
              <Tree key={kind + i} kind={kind} position={[x, 0, z]} rotationY={0.6 + i * 1.6} scale={1 - i * 0.12} />
            )))}
            {/* Chậu đào thế + chậu quất hai bên bậc thềm, sát chân bệ đá hiên (bệ nhô D/2 + hiên + 0,2 m) */}
            {(() => {
              const front = potLine(houseLevel);
              const [hx] = FARM.house;
              return (
                <>
                  <Tree kind="peach" position={[hx - 1.9, 0, front]} rotationY={0.4} />
                  <Tree kind="kumquat" position={[hx + 1.9, 0, front]} rotationY={1.3} />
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
      {/* Sân trước thềm + ngõ thẳng ra khe rào (theo ảnh mẫu khu nhà) */}
      {bricks.map(({ x, z, w, d, tex }, i) => (
        <mesh key={`b${i}`} rotation-x={-Math.PI / 2} position={[x, 0.003 + i * 0.001, z]} receiveShadow>
          <planeGeometry args={[w, d]} />
          <meshStandardMaterial key={houseLevel === 1 ? "earth" : "brick"} map={tex} roughness={houseLevel === 1 ? 1 : 0.9} transparent={houseLevel === 1} depthWrite={houseLevel !== 1} />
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
            map={YARD_SURFACES[p] ? surfaceTexture(YARD_SURFACES[p]) : null}
            roughness={p === "pot" || p === "porcelain" ? 0.35 : p === "jar" ? 0.5 : 0.9}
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
