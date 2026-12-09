// Nông trại riêng 44 × 36 m theo ảnh mẫu (bố cục 4 khu, cao ~6 m): lối đất cam chữ thập rộng 3 m, cổng gỗ tròn giữa mặt trước (+z).
// Sau trái: nhà + cây khế + ngõ đá + bàn ghế · Sau phải: ruộng lưới 8 × 6 ô riêng, mỗi ô 1 cây · Trước trái: ao viền đá có sen, cầu ao
// · Trước phải: khu gà nền cỏ khô, đống rơm. Rào nan dọc bao ngoài; rào trong chỉ quanh ruộng, khu gà, mép khu nhà.
// Bụi tre rậm ở các góc trong vườn, lũy tre thưa ngoài xa che mép thế giới. Gộp theo vật liệu → ~10 lần vẽ.
import { useDispose } from "./hooks/use-dispose";
import { Suspense, useMemo } from "react";
import { calculatePlotUnlockCost } from "@avoria/game-config";
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { positionLocal, sin, time, vec3 } from "three/tsl";
import { E, makeKit, v } from "./kit";
import { CardsMesh, curveTube, Tree } from "./trees";
import { QUALITY, type Quality } from "./world";

const HW = 22, // nửa rộng
  HD = 18, // nửa sâu
  PATH = 1.5; // nửa bề rộng lối đất

// Ruộng: lưới 8 × 6 = 48 ô riêng (tối đa Lv 20), mỗi ô 1 cây; thứ tự mở từ hàng sát lối đi chính ra sau
const PLOT = { size: 1.1, gap: 0.25, cols: 8, rows: 6, cx: 11.75, cz: -9.75 };
const plotCenters = Array.from({ length: PLOT.cols * PLOT.rows }, (_, i) => {
  const step = PLOT.size + PLOT.gap;
  return [
    PLOT.cx + ((i % PLOT.cols) - (PLOT.cols - 1) / 2) * step,
    PLOT.cz + ((PLOT.rows - 1) / 2 - Math.floor(i / PLOT.cols)) * step,
  ] as [number, number];
});

// Mép ao lượn tự nhiên (bầu dục + 2 nhịp sóng); `extra` > 0 ra ngoài bờ, < 0 vào trong nước. Trả [x, z] tương đối tâm ao
const POND_R = 4.6;
function pondEdge(a: number, extra = 0): [number, number] {
  const r = POND_R * (1 + 0.1 * Math.sin(3 * a + 1) + 0.06 * Math.sin(5 * a + 2)) + extra;
  return [Math.cos(a) * r * 1.15, Math.sin(a) * r];
}

/** Sân gạch trước nhà rộng hơn thân nhà 2,5 m mỗi bên, từ chân tường tới cách rào trong 2,8 m; ngõ gạch rộng 2,2 m. */
function courtyard(houseLevel: number) {
  const [hx, , hz] = FARM.house;
  const W = houseLevel === 1 ? 5 : 7.2,
    D = houseLevel === 1 ? 4 : 4.5;
  return { x0: hx - W / 2 - 2.5, x1: hx + W / 2 + 2.5, z0: hz + D / 2, z1: -PATH - 2.8, walkW: 2.2 };
}

// ── Mặt đất một lớp duy nhất: cỏ, cỏ khô, đất pha nhau bằng màu đỉnh (lưới 0,5 m) với mép nhiễu và vùng chuyển ~1 m,
// không cắt mảng có viền (cách cũ trông như giấy dán). Texture chỉ là vân xám (nét lá + hạt), màu do đỉnh quyết định.
// Luật dựng cảnh 29: không dùng ảnh chụp thật.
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

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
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

type FenceSeg = [[number, number], [number, number], [number, number][]];
export const FARM_FENCE_MAX_HEIGHT = 1.2;
export const FARM_FENCE_RAIL_TOP = 0.76;
/** Rào trong (đầu mút x,z + khe theo t 0–1); dùng chung cho dựng hình và va chạm người chơi (player.tsx). */
export function innerFences(houseLevel: number): FenceSeg[] {
  const zl = HW - PATH,
    zd = HD - PATH;
  const gap = (len: number, at: number, w = 3): [number, number] => [(at - w / 2) / len, (at + w / 2) / len];
  return [
    [[-HW, -PATH], [-PATH, -PATH], [gap(zl, FARM.house[0] + HW, courtyard(houseLevel).walkW + 0.2)]],
    [[PATH, -HD], [PATH, -PATH], [gap(zd, zd - 4)]],
    [[PATH, -PATH], [HW, -PATH], [gap(zl, zl / 2)]],
    [[PATH, PATH], [HW, PATH], []],
    [[PATH, PATH], [PATH, HD], [gap(zd, zd / 2)]],
  ];
}

/** Chân nhà theo cấp (thân + hiên + bệ đá; cấp 3 thêm chái bếp riêng), các hình chữ nhật [x0, z0, x1, z1]; khớp house.tsx. */
export function houseFootprint(level: number): [number, number, number, number][] {
  const [hx, , hz] = FARM.house;
  const W = level === 1 ? 5 : 7.2,
    D = level === 1 ? 4 : 4.5,
    porch = level === 1 ? 0.5 : 1.4;
  const main: [number, number, number, number] = [hx - W / 2 - 0.2, hz - D / 2 - 0.2, hx + W / 2 + 0.2, hz + D / 2 + porch + 0.2];
  // chái bếp cấp 3: rộng 2 m bên phải, chỉ sâu tới D/2 + 0,3 (không chặn khoảng sân trước chái)
  if (level !== 3) return [main];
  return [main, [hx + W / 2, hz - D / 2 - 0.2, hx + W / 2 + 2.2, hz + D / 2 + 0.5]];
}

/** Kích thước vườn dùng chung cho dựng hình và va chạm: nửa rộng/nửa sâu rào ngoài, nửa bề rộng lối, khe cổng chính & cửa hông trái. */
export const FARM_BOUNDS = { HW, HD, PATH, gateW: 3.4, sideGateZ: 12.5, sideGateW: 2.4 };

// Đa giác mép bờ đất ao (cách mép nước danh nghĩa 0,5 m), đỉnh theo toạ độ tương đối tâm ao
const POND_POLY = Array.from({ length: 64 }, (_, i) => pondEdge((i / 64) * Math.PI * 2, 0.5));
/** Khoảng cách vuông góc từ (x, z) vào trong mép bờ đất ao (âm = ở ngoài ao). */
function pondInset(x: number, z: number) {
  const px = x - FARM.pond[0],
    pz = z - FARM.pond[2];
  let inside = false,
    near = Infinity;
  for (let i = 0, j = POND_POLY.length - 1; i < POND_POLY.length; j = i++) {
    const [ax, az] = POND_POLY[i]!,
      [bx, bz] = POND_POLY[j]!;
    if (az > pz !== bz > pz && px < ((bx - ax) * (pz - az)) / (bz - az) + ax) inside = !inside;
    const dx = bx - ax,
      dz = bz - az;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)));
    near = Math.min(near, Math.hypot(px - ax - dx * t, pz - az - dz * t));
  }
  return inside ? near : -near;
}
/** Điểm (x, z) nằm trong bờ ao, hoặc cách mép bờ (khoảng cách vuông góc tới cạnh đa giác) dưới `margin`. */
export const insidePond = (x: number, z: number, margin = 0) => pondInset(x, z) > -margin;

// Lòng ao: bờ thoai thoải từ mép bờ đất xuống đáy bùn sâu 0,9 m cách mép 2,4 m; mặt nước thấp hơn mặt cỏ 12 cm
// nên mép nước tự nằm trên dốc bờ (~0,6 m trong mép bờ đất), không còn đường cắt cứng
export const POND_LEVEL = -0.12;
const POND_DEEP = 0.9;
export const pondFloor = (x: number, z: number) => {
  const t = pondInset(x, z);
  return t <= 0 ? 0 : -POND_DEEP * smooth(0, 2.4, t);
};

/** Vị trí đặt công trình theo khu; trang chơi và trang thử dùng chung để khỏi lệch nhau. */
export const FARM = {
  house: [-10, 0, -12] as [number, number, number],
  tree: [-18.3, 0, -8.6] as [number, number, number],
  // cây táo/cam mua ở bảng Nhà & Vườn: dãy trái vườn, tránh bụi tre và ao
  orchard: { tree_apple: [-18.8, 0, -1.5], tree_orange: [-19.3, 0, 9.5] } as Record<string, [number, number, number]>,
  pond: [-10.5, 0, 8.5] as [number, number, number],
  coop: [15, 0, 6] as [number, number, number],
  // khu chăn nuôi gom ở góc phải trước cùng chuồng gà: chuồng bò sát rào ngoài, quay cửa vào trong (xoay π);
  // chuồng lợn cạnh lối vào, trái chuồng gà
  cowBarn: [14, 0, 15.3] as [number, number, number],
  pigSty: [7, 0, 6] as [number, number, number],
  // giếng góc sân trước nhà, ngoài chân nhà mọi cấp và cách rào lối giữa > 2 m
  well: [-4.4, 0, -5.4] as [number, number, number],
  // nhà tắm 2×2 m ở sân gạch trước-trái nhà, cửa quay ra lối giữa (+z)
  bath: [-15, 0, -6.2] as [number, number, number],
  // rương Nhà kho hông trái nhà; bếp lò trước chái bếp nhà cấp 3 (chái chiếm x −6,4…−4,2, z tới −9,25);
  // bảng Nhật ký vườn mép phải sân gạch, giữa chái và giếng
  chest: [-14.4, 0, -11] as [number, number, number],
  stove: [-5.3, 0, -8.5] as [number, number, number],
  logBoard: [-3.6, 0, -8.4] as [number, number, number],
  // xuất hiện giữa lối đất, cách cổng 7 m: camera sau lưng (5,5 m) vẫn nằm trong sân, không lọt vào mái cổng
  spawn: [0, 0, 11] as [number, number, number],
  /** Tâm 48 ô đất theo thứ tự mở khóa (ô 0 sát lối đi). */
  plots: plotCenters,
  /** Cạnh ô đất (m). */
  plotSize: PLOT.size,
  /** Mặt luống sát sân để nhân vật đứng ở Y=0 không bị che chân. */
  plotSoilTop: 0.004,
};

const COLORS = {
  wood: "#d97f2e",
  woodLight: "#f0a040",
  bolt: "#6b6b66",
  stone: "#a8a49a",
  soil: "#6e4a30",
  culm: "#a3b83c",
  node: "#7d8a2a",
  leaf: "#9cc43a",
  mound: "#a8b95a",
  rim: "#8c6440",
  hay: "#f2d27a",
  band: "#9a6a2c",
  straw: "#f0cf70",
  roof: "#b2552f",
  tileRib: "#c4653a",
  pot: "#c46a3c",
  bush: "#6a9c38",
  potCore: "#4f7f30",
  leafCards: "#c8e6a0",
  bloomCards: "#ffffff",
  slipper: "#3f6fa8",
  slipperRed: "#c84a3a",
  cloth: "#e9e4d6",
  clothBlue: "#5b86b8",
  clothFlower: "#d98a8a",
  rope: "#d8cfb8",
  basket: "#b98a4a",
  veg: "#5fa83a",
  lily: "#4f8f3a",
  lotus: "#f2a3b8",
  lotusCore: "#f2c84a",
  jar: "#7a4a2a",
  jarRim: "#9a6438",
  jarWater: "#2e3b3a",
  porcelain: "#f2f0ea",
  flowerW: "#fbf6ee",
  flowerP: "#f29ab8",
  flowerY: "#f5d04a",
} as const;

function build(unlocked: number, houseLevel: number) {
  const { add, box, rod, rnd, finish } = makeKit(COLORS, 23);
  const UP = v(0, 1, 0);
  // Chum sành: thân phình, cổ thắt, miệng loe (dùng ở sân nhà và bờ ao)
  // Vai xuôi, cổ ngắn: cổ thắt sâu cũ nhìn từ trên thành 2 vòng tròn chồng nhau (hình số 8)
  const jarGeo = new THREE.LatheGeometry(
    [[0, 0], [0.24, 0.01], [0.36, 0.22], [0.38, 0.36], [0.31, 0.55], [0.25, 0.63], [0.26, 0.68]].map(([r, y]) => new THREE.Vector2(r, y)),
    16,
  );
  // Miệng: vành men sáng + mặt nước bên trong, không lộ lòng rỗng tối
  const jar = (x: number, z: number, k = 1) => {
    add("jar", jarGeo.clone().scale(k, k, k), [x, 0, z], E(0, 0, 0), 0.06);
    add("jarRim", new THREE.TorusGeometry(0.26 * k, 0.025 * k, 5, 16).rotateX(Math.PI / 2), [x, 0.68 * k, z], E(0, 0, 0), 0.04);
    add("jarWater", new THREE.CircleGeometry(0.25 * k, 16).rotateX(-Math.PI / 2), [x, 0.6 * k, z], E(0, 0, 0), 0.02);
  };

  /** Cọc vuông đầu chóp nhọn (bảng rào: 120 mm, cao 1000 mm; cột góc 1200 mm). */
  const post = (p: THREE.Vector3, h: number, w: number, yaw: number) => {
    add("wood", box(w, h - w, w), [p.x, (h - w) / 2, p.z], E(0, yaw, 0), 0.1);
    add("woodLight", new THREE.ConeGeometry(w * 0.71, w, 4).rotateY(Math.PI / 4), [p.x, h - w / 2, p.z], E(0, yaw, 0), 0.08);
  };
  /** Rào theo bảng thiết kế: cọc nhọn mỗi 600 mm, 2 thanh ngang bản 120 mm có đinh, cột góc cao hơn; `gaps` theo t 0–1. */
  const fence = (a: THREE.Vector3, b: THREE.Vector3, gaps: [number, number][] = []) => {
    const len = a.distanceTo(b);
    const dir = b.clone().sub(a).normalize();
    const side = v(-dir.z, 0, dir.x); // pháp tuyến ngang: thanh ngang ốp mặt ngoài cọc
    const yaw = Math.atan2(dir.x, dir.z) - Math.PI / 2;
    const open = (t: number) => gaps.some(([g0, g1]) => t > g0 && t < g1);
    const n = Math.max(1, Math.round(len / 0.6));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      if (open(t)) continue;
      const end = i === 0 || i === n || open((i - 1) / n) || open((i + 1) / n);
      post(a.clone().lerp(b, t), end ? FARM_FENCE_MAX_HEIGHT : 1.0, end ? 0.16 : 0.12, yaw);
    }
    const cuts = [0, ...gaps.flat(), 1];
    for (let k = 0; k < cuts.length; k += 2) {
      const t0 = cuts[k]!,
        t1 = cuts[k + 1]!;
      if (t1 - t0 < 0.01) continue;
      const mid = a.clone().lerp(b, (t0 + t1) / 2).addScaledVector(side, 0.08);
    for (const y of [0.35, FARM_FENCE_RAIL_TOP - 0.06]) {
        add("woodLight", box((t1 - t0) * len, 0.12, 0.04), [mid.x, y, mid.z], E(0, yaw, 0), 0.08);
        // Đinh tại mỗi cọc
        for (let i = Math.ceil(t0 * n); i <= Math.floor(t1 * n); i++) {
          const p = a.clone().lerp(b, i / n).addScaledVector(side, 0.105);
          add("bolt", box(0.035, 0.035, 0.02), [p.x, y, p.z], E(0, yaw, 0), 0);
        }
      }
    }
  };
  const gap = (len: number, at: number, w = 3): [number, number] => [(at - w / 2) / len, (at + w / 2) / len];

  // ── Rào ngoài + cổng (bảng rào: rộng 3200, cao 2100, cột 300 có đế, xà 300 chìa đầu, giằng chéo)
  fence(v(-HW, 0, -HD), v(HW, 0, -HD));
  fence(v(-HW, 0, -HD), v(-HW, 0, HD), [gap(2 * HD, FARM_BOUNDS.sideGateZ + HD, FARM_BOUNDS.sideGateW)]);
  fence(v(HW, 0, -HD), v(HW, 0, HD));
  fence(v(-HW, 0, HD), v(HW, 0, HD), [gap(2 * HW, HW, FARM_BOUNDS.gateW)]);
  // Cửa đi hông trái ra Lán xe: 2 trụ gỗ trên chân đá + xà ngang + giằng góc
  for (const sz of [-1, 1]) {
    const gz = FARM_BOUNDS.sideGateZ + sz * (FARM_BOUNDS.sideGateW / 2 - 0.08);
    add("stone", box(0.36, 0.2, 0.36), [-HW, 0.1, gz], E(0, 0, 0), 0.05);
    rod("wood", v(-HW, 0.2, gz), v(-HW, 2.05, gz), 0.095);
    rod("woodLight", v(-HW, 1.55, gz), v(-HW, 1.92, gz - sz * 0.38), 0.04);
  }
  rod("wood", v(-HW, 1.98, FARM_BOUNDS.sideGateZ - FARM_BOUNDS.sideGateW / 2 - 0.28), v(-HW, 1.98, FARM_BOUNDS.sideGateZ + FARM_BOUNDS.sideGateW / 2 + 0.28), 0.08);
  // Cổng làng: 2 cột gỗ tròn trên chân đá tảng có đầu cột, xà đôi chìa đầu, giằng góc; mái ngói 2 dốc có hàng ngói
  // úp nổi + bờ nóc + 2 đầu đao cong vểnh; bảng tên khắc chữ (mesh riêng trong Yard vì cần ảnh chữ)
  for (const s of [-1, 1]) {
    const x = s * 1.55;
    add("stone", box(0.56, 0.3, 0.56), [x, 0.15, HD], E(0, 0, 0), 0.06);
    add("stone", box(0.42, 0.08, 0.42), [x, 0.34, HD], E(0, 0, 0), 0.04);
    rod("wood", v(x, 0.38, HD), v(x, 2.5, HD), 0.14);
    add("woodLight", new THREE.CylinderGeometry(0.17, 0.17, 0.08, 10), [x, 2.15, HD], E(0, 0, 0), 0.04);
    rod("woodLight", v(x, 1.75, HD), v(x - s * 0.5, 2.18, HD), 0.05);
  }
  rod("wood", v(-2.2, 2.27, HD), v(2.2, 2.27, HD), 0.11);
  rod("wood", v(-1.9, 1.95, HD), v(1.9, 1.95, HD), 0.07);
  // Mái: 2 dốc 30°, mỗi dốc 9 hàng ngói úp nổi chạy dọc dốc
  for (const sz of [-1, 1]) {
    add("roof", box(4.9, 0.07, 0.8), [0, 2.66, HD + sz * 0.34], E(sz * 0.52, 0, 0), 0.05);
    for (let i = 0; i < 9; i++)
      add("tileRib", new THREE.CylinderGeometry(0.045, 0.045, 0.8, 5).rotateX(Math.PI / 2), [-2.2 + i * 0.55, 2.7, HD + sz * 0.34], E(sz * 0.52, 0, 0), 0.06);
  }
  rod("tileRib", v(-2.45, 2.88, HD), v(2.45, 2.88, HD), 0.08);
  // đầu đao: mũi cong vểnh ở 2 đầu bờ nóc
  for (const s of [-1, 1]) add("tileRib", curveTube(v(s * 2.4, 2.88, HD), v(s * 2.7, 2.9, HD), v(s * 2.8, 3.15, HD), 0.07, 0.025, 5, 5), v(0, 0, 0), E(0, 0, 0), 0.04);

  // ── Rào trong như ảnh: mép dưới khu nhà; trái + dưới ruộng; trái + trên khu gà. Khu ao để trống.
  // Khe rào khu nhà thẳng trục cửa nhà, đúng chỗ ngõ gạch đi ra
  for (const [a, b, gaps] of innerFences(houseLevel)) fence(v(a[0], 0, a[1]), v(b[0], 0, b[1]), gaps);

  // ── Ruộng: ô đã mở là đất nâu sát sân, không viền cao; ô kế tiếp cắm biển MUA
  const half = PLOT.size / 2;
  plotCenters.forEach(([x, z], i) => {
    // Ô đã mở do SoilLayer vẽ với viền mềm; không đặt đáy vuông lộ qua mask.
    if (i === unlocked) {
      // ô mua được: viền gỗ nét đứt cắm sẵn chờ khai hoang (khác hẳn ô bỏ hoang)
      for (let t = -half + 0.1; t < half - 0.1; t += 0.3)
        for (const s of [-1, 1]) {
          add("woodLight", box(0.18, 0.06, 0.06), [x + t + 0.09, 0.03, z + s * (half - 0.04)], E(0, 0, 0), 0.04);
          add("woodLight", box(0.06, 0.06, 0.18), [x + s * (half - 0.04), 0.03, z + t + 0.09], E(0, 0, 0), 0.04);
        }
    } else if (i > unlocked) {
      // ô chưa mua: bãi hoang cỏ mọc cao lẫn vài hòn đá, không viền gỗ
      for (let k = 0; k < 5; k++) {
        const gx = x + rnd() * PLOT.size * 0.8,
          gz = z + rnd() * PLOT.size * 0.8;
        for (let j = 0; j < 4; j++)
          add("leaf", new THREE.ConeGeometry(0.03, 0.3 + Math.abs(rnd()) * 0.2, 4).translate(0, 0.15, 0), [gx + rnd() * 0.08, 0, gz + rnd() * 0.08], E(rnd() * 0.6, rnd() * 3, rnd() * 0.6), 0.12);
      }
      for (let k = 0; k < 2; k++) add("stone", new THREE.DodecahedronGeometry(0.08 + Math.abs(rnd()) * 0.06, 0).scale(1, 0.6, 1), [x + rnd() * PLOT.size * 0.75, 0.03, z + rnd() * PLOT.size * 0.75], E(rnd(), rnd() * 3, 0), 0.1);
    }
    if (i === unlocked) {
      add("wood", box(0.08, 0.75, 0.08), [x, 0.37, z + 0.3]);
      add("woodLight", box(0.7, 0.36, 0.05), [x, 0.75, z + 0.34], E(0, 0, 0), 0.02);
    }
  });

  // ── Khu nhà theo ảnh mẫu: sân gạch trước thềm + ngõ gạch thẳng ra khe rào (vẽ ở Yard), bàn trà dưới gốc khế,
  // 2 chum góc phải sân, 2 chậu cây ở đầu ngõ, luống hoa dọc rào trong (chuối, đu đủ vẽ ở Yard bằng mô hình chung)
  const [hx] = FARM.house;
  const yard = courtyard(houseLevel);
  const bench = (x: number, z: number, table = false) => {
    const w = table ? 1.2 : 1.4,
      h = table ? 0.72 : 0.45,
      d = table ? 0.7 : 0.38;
    add("woodLight", box(w, 0.07, d), [x, h, z]);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) add("wood", box(0.07, h, 0.07), [x + sx * (w / 2 - 0.08), h / 2, z + sz * (d / 2 - 0.06)]);
  };
  // Bàn trà + ghế tựa + ghế đẩu dưới tán khế, bên trái sân
  const [tx, , tz] = FARM.tree;
  const seatX = tx + 1.9,
    seatZ = tz + 2.6;
  bench(seatX, seatZ, true);
  bench(seatX, seatZ - 0.75);
  add("woodLight", box(1.4, 0.45, 0.06), [seatX, 0.75, seatZ - 0.95], E(-0.15, 0, 0), 0.06); // tựa lưng
  bench(seatX, seatZ + 0.7);
  add("porcelain", new THREE.SphereGeometry(0.11, 10, 8).scale(1, 0.8, 1), [seatX - 0.15, 0.84, seatZ]);
  for (const k of [0, 1, 2]) add("porcelain", new THREE.CylinderGeometry(0.04, 0.03, 0.05, 8), [seatX + 0.15 + k * 0.12, 0.78, seatZ + 0.1]);


  // 2 chum men nâu góc phải-sau sân, sát tường
  for (const k of [0, 1]) jar(yard.x1 - 0.6 - k * 0.95, yard.z0 + 0.6 + k * 0.15, 1.15);

  // Dấu người ở: 2 đôi dép tổ ong trước bậc cửa, cuốc dựng tường, rổ rau mới hái, dây phơi quần áo bên phải sân
  for (const [dx, part] of [[-0.35, "slipper"], [0.25, "slipperRed"]] as const)
    for (const k of [0, 1]) add(part, box(0.1, 0.03, 0.25), [hx + dx + k * 0.13, 0.03, yard.z0 + 1.05 + k * 0.03], E(0, (k - 0.5) * 0.25 + dx, 0), 0.05);
  const wallX = hx + (yard.x1 - yard.x0) / 2 - 2.5 - 0.5;
  add("wood", box(0.04, 1.5, 0.04), [wallX, 0.72, yard.z0 + 0.25], E(-0.22, 0, 0), 0.05);
  add("bolt", box(0.22, 0.2, 0.025), [wallX, 0.08, yard.z0 + 0.42], E(-0.22, 0, 0), 0.05);
  add("basket", new THREE.CylinderGeometry(0.26, 0.2, 0.18, 12, 1, true), [hx - 1.6, 0.09, yard.z0 + 1.6], E(0, 0, 0), 0.06);
  for (let i = 0; i < 7; i++)
    add("veg", new THREE.IcosahedronGeometry(0.09, 0).scale(1, 0.6, 1.4), [hx - 1.6 + rnd() * 0.3, 0.17, yard.z0 + 1.6 + rnd() * 0.3], E(0, rnd() * 3, 0), 0.12);
  {
    // dây chạy dọc mép phải sân (song song hướng nhìn ra cổng), không che mặt tiền nhà
    const x = yard.x1 - 0.6,
      za = yard.z0 + 1.6,
      zb = yard.z0 + 4.6;
    for (const z of [za, zb]) add("wood", box(0.07, 1.8, 0.07), [x, 0.9, z], E(0, 0, 0), 0.06);
    add("rope", box(0.012, 0.012, zb - za), [x, 1.72, (za + zb) / 2], E(0, 0, 0), 0.02);
    const clothes = ["cloth", "clothBlue", "clothFlower", "cloth"] as const;
    clothes.forEach((c, i) => {
      const w = 0.45 + rnd() * 0.2,
        h = 0.55 + rnd() * 0.3;
      add(c, box(0.01, h, w), [x, 1.72 - h / 2, za + 0.5 + i * 0.7], E(0, rnd() * 0.1, 0), 0.05);
    });
  }

  // Luống hoa thấp dọc rào trong phía trước khu nhà, chừa ngõ
  for (const [x0, x1] of [
    [-HW + 1, hx - yard.walkW / 2 - 1.2],
    [hx + yard.walkW / 2 + 1.2, -PATH - 0.8],
  ] as const) {
    const w = x1 - x0;
    if (w < 0.8) continue;
    // luống đất viền gạch thấp, trên là khóm lá + hoa 5 cánh có thân (bi tròn nằm trên tấm phẳng cũ trông như sỏi màu)
    add("soil", box(w, 0.12, 0.9), [(x0 + x1) / 2, 0.06, -PATH - 0.6], E(0, 0, 0), 0.04);
    for (const dz of [-0.47, 0.47]) add("stone", box(w + 0.1, 0.16, 0.08), [(x0 + x1) / 2, 0.08, -PATH - 0.6 + dz], E(0, 0, 0), 0.03);
    for (let i = 0; i < w * 4; i++) {
      const x = x0 + 0.1 + (rnd() + 0.5) * (w - 0.2), z = -PATH - 0.6 + rnd() * 0.6;
      add("bush", new THREE.SphereGeometry(0.13 + Math.abs(rnd()) * 0.06, 7, 5).scale(1, 0.55, 1), [x, 0.15, z], E(0, rnd() * 3, 0), 0.1);
    }
    for (let i = 0; i < w * 3; i++) {
      const x = x0 + 0.1 + (rnd() + 0.5) * (w - 0.2), z = -PATH - 0.6 + rnd() * 0.6, h = 0.3 + Math.abs(rnd()) * 0.15;
      const col = (["flowerW", "flowerP", "flowerY"] as const)[i % 3]!;
      add("leaf", new THREE.CylinderGeometry(0.008, 0.01, h, 4), [x, 0.12 + h / 2, z], E(0, 0, 0), 0.02);
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        add(col, new THREE.SphereGeometry(0.035, 6, 4).scale(1.4, 0.35, 0.8), [x + Math.cos(a) * 0.035, 0.12 + h, z + Math.sin(a) * 0.035], E(0, -a, 0), 0.01);
      }
      add("flowerY", new THREE.SphereGeometry(0.018, 6, 4), [x, 0.13 + h, z], E(0, 0, 0), 0.01);
    }
  }

  // ── Ao làng: mép lượn tự nhiên, bờ đất, đá chỉ vài cụm, khóm sậy, sen nở, cầu ao ván gỗ từ bờ ra nước, chum sành
  const [px, , pz] = FARM.pond;
  const at = (a: number, extra = 0) => pondEdge(a, extra).map((c, k) => c + (k ? pz : px)) as [number, number];
  const DOCK_A = 0.75; // hướng cầu ao (đông nam, phía lối đi); quanh chân cầu không đặt đá
  const nearDock = (a: number) => Math.abs(Math.atan2(Math.sin(a - DOCK_A), Math.cos(a - DOCK_A))) < 0.6;
  for (const [a0, n] of [
    [2.3, 4],
    [3.6, 3],
    [5.3, 4],
  ] as const)
    for (let k = 0; k < n; k++) {
      // rải từ trên bờ xuống dốc: viên thấp nằm nửa chìm nửa nổi ở mép nước
      const [x, z] = at(a0 + k * 0.16 + rnd() * 0.05, -0.15 + Math.abs(rnd()) * 0.5);
      add("stone", new THREE.DodecahedronGeometry(0.2 + Math.abs(rnd()) * 0.18, 0).scale(1, 0.5, 1), [x, pondFloor(x, z) + 0.04, z], E(rnd(), rnd() * 3, rnd()), 0.15);
    }
  // Khóm sậy mọc sát mép nước
  for (const a0 of [1.6, 4.4, 5.9]) {
    if (nearDock(a0)) continue;
    for (let k = 0; k < 9; k++) {
      const [x, z] = at(a0 + rnd() * 0.25, -0.2 + rnd() * 0.25);
      const h = 0.6 + Math.abs(rnd()) * 0.5;
      const y0 = pondFloor(x, z);
      rod("culm", v(x, y0, z), v(x + rnd() * 0.12, y0 + h, z + rnd() * 0.12), 0.018);
    }
  }
  const tilt = (yaw: number, t: number) =>
    new THREE.Quaternion().setFromAxisAngle(UP, yaw).multiply(new THREE.Quaternion().setFromAxisAngle(v(1, 0, 0), t));
  for (let i = 0; i < 10; i++) {
    const a = rnd() * Math.PI * 2;
    const [ex, ez] = pondEdge(a, -1.2);
    const s = 0.25 + Math.abs(rnd()) * 0.6; // rải giữa tâm và cách mép 1,2 m
    const x = px + ex * s,
      z = pz + ez * s;
    add("lily", new THREE.CircleGeometry(0.42, 10, 0.3, Math.PI * 1.8).rotateX(-Math.PI / 2), [x, POND_LEVEL + 0.012, z], E(0, rnd() * 6, 0), 0.12);
    // Hoa sen: 6 cánh nhọn xòe quanh nhụy vàng, đứng trên lá
    if (i % 3 === 0) {
      for (let k = 0; k < 6; k++) add("lotus", new THREE.ConeGeometry(0.06, 0.22, 5), [x + 0.1, POND_LEVEL + 0.1, z], tilt((k * Math.PI) / 3, 0.55), 0.1);
      add("lotusCore", new THREE.SphereGeometry(0.05, 8, 6), [x + 0.1, POND_LEVEL + 0.07, z]);
    }
  }
  // Cầu ao: 2 cọc + ván nằm ngang, chạy từ bờ ra 1,6 m trên mặt nước
  {
    const dir = v(-Math.cos(DOCK_A), 0, -Math.sin(DOCK_A)); // hướng vào tâm ao
    const [bx, bz] = at(DOCK_A, 0.6);
    const yaw = Math.atan2(dir.x, dir.z);
    for (let i = 0; i < 7; i++) add("woodLight", box(1.1, 0.06, 0.3), [bx + dir.x * i * 0.32, 0.18, bz + dir.z * i * 0.32], E(0, yaw, 0), 0.1);
    for (const s of [-0.45, 0.45]) {
      const ox = Math.cos(yaw) * s,
        oz = -Math.sin(yaw) * s;
      rod("wood", v(bx + dir.x * 1.9 + ox, -0.2, bz + dir.z * 1.9 + oz), v(bx + dir.x * 1.9 + ox, 0.16, bz + dir.z * 1.9 + oz), 0.06);
    }
  }
  // Chum sành men nâu trên bờ: thân phình, cổ thắt, miệng loe
  {
    const [x, z] = at(2.6, 1.3);
    jar(x, z);
  }

  // ── Khu gà: 3 kiện rơm buộc dây (2 dưới, 1 trên) sáng hơn nền cỏ khô cho dễ nhìn + rơm vương nằm sát đất
  for (const [x, y, z, yaw] of [
    [6.0, 0.25, 12, 0.1],
    [7.15, 0.25, 12.1, -0.05],
    [6.6, 0.75, 12.05, 0.3],
  ] as const) {
    add("hay", box(1.1, 0.5, 0.65), [x, y, z], E(0, yaw, 0), 0.1);
    for (const s of [-0.28, 0.28])
      add("band", box(0.04, 0.52, 0.67), [x + Math.cos(yaw) * s, y, z - Math.sin(yaw) * s], E(0, yaw, 0), 0.05);
  }
  for (let i = 0; i < 12; i++) add("straw", box(0.45, 0.012, 0.04), [6.6 + rnd() * 2.6, 0.022, 12.4 + rnd() * 1.8], E(0, rnd() * 3, 0), 0.15);

  return finish();
}

/** Nền + lối đất + ao + rào + ruộng + đồ trang trí + tre của nông trại. */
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
let lastBuild: { key: string; geos: ReturnType<typeof build> } | undefined;
function cachedBuild(unlocked: number, houseLevel: number) {
  const key = `${unlocked}:${houseLevel}`;
  if (lastBuild?.key !== key) lastBuild = { key, geos: build(unlocked, houseLevel) };
  return lastBuild.geos;
}

export function Yard({ unlocked = 6, houseLevel = 1, quality = "Trung" }: { unlocked?: number; houseLevel?: number; quality?: Quality }) {
  const q = QUALITY[quality];
  const geos = useMemo(() => cachedBuild(unlocked, houseLevel), [unlocked, houseLevel]);
  // tự huỷ hình cũ; mesh để dispose={null} vì vật liệu mặt nước (floatMat) dùng chung giữa các lần dựng
  useDispose(geos, (gs) => gs.forEach(([, g]) => g.dispose()));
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
      {geos.map(([p, g]) =>
        p.endsWith("Cards") ? (
          <Suspense key={p} fallback={null}>
            <CardsMesh g={g} part={p} />
          </Suspense>
        ) : (
        <mesh key={p} geometry={g} dispose={null} castShadow={p !== "lily" && p !== "straw"} receiveShadow material={FLOAT.has(p) ? floatMat(p) : undefined} userData={{ camBlock: p === "roof" || p === "tileRib" }}>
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
      {/* texture bảng tên lưu đệm (signCache): không để R3F huỷ khi rời vườn */}
      <mesh position={[0, 2.11, HD + 0.12]} castShadow dispose={null}>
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
