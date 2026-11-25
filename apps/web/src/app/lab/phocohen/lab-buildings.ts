// Bộ dựng dãy nhà phố cổ + nhà hiện đại + 7 lớp phong hóa (wear) + bít khe hở + 2 con ngõ
// Học trực tiếp công thức frontage.js, facade-phap.js, facade-moi.js, wear.js của Phố Có Hẹn.
// Toàn bộ ~65 căn nhà gộp chung thành 5 BufferGeometry (walls, details, glass, lit, signs) → ~5 draw calls.
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { LAB_SIGNS } from "./lab-textures";

// Bảng 11 màu vữa chuẩn Phố Có Hẹn (WALLW, 62% vàng mù tạt/ochre, L_avg = 0.786, C_avg = 0.100)
const WALLW: readonly [string, number][] = [
  ["#e3b750", 16], ["#deaf56", 14], ["#dea645", 12], ["#d8953d", 11], ["#d18e45", 9],
  ["#ecddb9", 8], ["#e9d1a8", 6], ["#b0cea9", 7], ["#e2afaf", 6], ["#ca7b57", 5], ["#dad7cf", 6],
];
const SHUTTERS = ["#355e43", "#274a38", "#436e4d", "#2c5b5c", "#2d4c49", "#4f3a2b"];
const MOD_PAINT = ["#e8e0cc", "#ecebe5", "#e4d299", "#cde0d4", "#e3c5c0", "#c4d4e3", "#e2cb8b"];
const TILE_ROOF = ["#a64b33", "#b25538", "#94402c", "#ba603d", "#456852"];
const MANSARD = ["#8c3e2b", "#3d424b", "#9b4830"];
const BRICKS = ["#9c4b34", "#8a402c", "#ab573c"];
const MORTAR = "#b5ab99";

export const h01 = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h / 4294967296;
};

function shadeHex(hex: string, dl: number, ds = 0, dh = 0) {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL((hsl.h + dh + 1) % 1, Math.max(0, Math.min(1, hsl.s + ds)), Math.max(0.06, Math.min(0.95, hsl.l + dl)));
  return `#${c.getHexString()}`;
}

function pickWall(r: number) {
  let acc = 0;
  for (const [hex, w] of WALLW) {
    acc += w / 100;
    if (r < acc) return hex;
  }
  return WALLW[0]![0];
}

export interface PlotDef {
  id: string;
  /** Tâm cạnh mặt tiền trên mặt phẳng XZ */
  x: number;
  z: number;
  /** Hướng pháp tuyến mặt tiền nhìn ra phố (radian, 0 = +Z) */
  yaw: number;
  w: number;
  d: number;
  alley?: boolean;
  far?: boolean;
}

export interface ShopOpening {
  x: number;
  z: number;
  yaw: number;
  w: number;
  alley: boolean;
  isShop: boolean;
}

/** Danh sách lô gọn: Phố chính dài 72 m (2 bên), Ngõ 42 Tây (chữ L), Ngõ Phở Đông, dãy chặn Bắc & bờ đối diện Hồ. */
export function buildCompactLayout(): PlotDef[] {
  const plots: PlotDef[] = [];

  // Helper xếp 1 dãy nhà sát vai nhau (bít kín khe hở), chừa đúng khoảng gap làm ngõ
  const addRow = (
    prefix: string,
    start: number,
    end: number,
    fixed: number,
    axis: "z" | "x",
    yaw: number,
    depth: number,
    gaps: readonly [number, number][],
    opts: { alley?: boolean; far?: boolean; minW?: number; maxW?: number } = {},
  ) => {
    let cur = start;
    let idx = 0;
    const minW = opts.minW ?? 3.6;
    const maxW = opts.maxW ?? 5.2;
    while (cur < end - 2.4) {
      const hitGap = gaps.find(([g0, g1]) => cur >= g0 - 0.5 && cur < g1);
      if (hitGap) {
        cur = hitGap[1];
        continue;
      }
      const nextGap = gaps.find(([g0]) => g0 > cur);
      const limit = nextGap ? Math.min(end, nextGap[0]) : end;
      const rem = limit - cur;
      if (rem < 2.4) break;
      let w = minW + h01(`${prefix}_${idx}_w`) * (maxW - minW);
      if (rem - w < 2.6) w = rem; // co giãn nhẹ để chạm khít mép ngõ/góc phố, không để khe trống chết
      const mid = cur + w / 2;
      plots.push({
        id: `${prefix}_${idx}`,
        x: axis === "z" ? fixed : mid,
        z: axis === "z" ? mid : fixed,
        yaw,
        w,
        d: depth,
        alley: opts.alley,
        far: opts.far,
      });
      cur += w;
      idx++;
    }
  };

  // 1. Dãy Tây phố chính (x = -6.3, mặt tiền hướng +X = Math.PI/2), mở Ngõ 42 tại z = [-24, -21.2]
  addRow("mainW", -56, 15, -6.3, "z", Math.PI / 2, 9.5, [[-24, -21.2]]);
  // 2. Dãy Đông phố chính (x = +6.3, mặt tiền hướng -X = -Math.PI/2), mở Ngõ Phở tại z = [-38, -35.4]
  addRow("mainE", -56, 15, 6.3, "z", -Math.PI / 2, 9.5, [[-38, -35.4]]);

  // 3. Ngõ 42 Hàng Hành (bên Tây, đi sâu vào -X từ x=-15.8 đến -36, lòng ngõ rộng 2.8 m: z=-24..-21.2)
  addRow("ngo42N", -36, -15.8, -24.0, "x", 0, 7.5, [], { alley: true, minW: 3.4, maxW: 4.5 });
  addRow("ngo42S", -36, -15.8, -21.2, "x", Math.PI, 7.5, [], { alley: true, minW: 3.4, maxW: 4.5 });
  // Nhà chặn cuối Ngõ 42 (x=-36, hướng +X) tạo ngõ cụt/chữ L ấm cúng không hở khoảng trắng
  plots.push({ id: "ngo42_end", x: -36, z: -22.6, yaw: Math.PI / 2, w: 6.0, d: 7.0, alley: true });

  // 4. Ngõ Phở (bên Đông, x=+15.8..+32, lòng ngõ rộng 2.6 m: z=-38..-35.4)
  addRow("ngoPN", 15.8, 32, -38.0, "x", 0, 7.0, [], { alley: true, minW: 3.4, maxW: 4.4 });
  addRow("ngoPS", 15.8, 32, -35.4, "x", Math.PI, 7.0, [], { alley: true, minW: 3.4, maxW: 4.4 });
  plots.push({ id: "ngoP_end", x: 32, z: -36.7, yaw: -Math.PI / 2, w: 5.5, d: 7.0, alley: true });

  // 5. Dãy phố cắt ngang phía Bắc (Hàng Gai, z = -64, mặt tiền hướng +Z) chặn kín tầm nhìn cuối phố
  addRow("north", -32, 32, -64, "x", 0, 10, [], { minW: 4.0, maxW: 5.6 });

  // 6. Dãy nhà ven hồ phía Tây & Đông đường ven hồ (z = 15, mặt tiền nhìn ra Hồ Gươm hướng +Z)
  addRow("lakeW", -48, -15.8, 15, "x", 0, 10, [], { minW: 4.2, maxW: 5.8 });
  addRow("lakeE", 15.8, 48, 15, "x", 0, 10, [], { minW: 4.2, maxW: 5.8 });

  // 7. Dãy nhà bờ đối diện Hồ Gươm (z = 92, mặt tiền hướng -Z) khóa kín đường chân trời qua hồ
  addRow("farShore", -62, 62, 92, "x", Math.PI, 12, [], { far: true, minW: 5.5, maxW: 8.0 });

  return plots;
}

interface Spec {
  mod: boolean;
  storeys: number;
  sh: number;
  body: number;
  top: number;
  baseWall: string;
  wall: string;
  trim: string;
  shut: string;
  shop: boolean;
  balcony: "baluster" | "iron" | null;
  win: "glass" | "shutter" | "mix";
  modType: "son" | "kinh" | "tum" | "gach" | "lam";
  age: number;
  modRun: number;
  lowRun: number;
}

function chooseSpec(p: PlotDef, prev: Spec | null): Spec {
  const r = (k: string) => h01(p.id + k);
  const modShare = p.alley ? 0.2 : p.far ? 0.45 : 0.48;
  let mod = r("mod") < modShare;
  if (mod && (prev?.modRun ?? 0) >= 3) mod = false;

  // Nhà Pháp cổ: 1 / 1.5 / 2 / 2.5 tầng; cấm 3 nhà thấp liền nhau
  const stoList = [1, 1.5, 2, 2.5];
  let si = r("si") < 0.14 ? 0 : r("si") < 0.34 ? 1 : r("si") < 0.72 ? 2 : 3;
  if (p.alley) si = r("si") < 0.45 ? 1 : 2;
  if (prev && !prev.mod && prev.storeys === stoList[si] && Math.abs(prev.body - 6) < 2) si = (si + 1) % 4;
  let lowRun = !mod && si <= 1 ? (prev?.lowRun ?? 0) + 1 : 0;
  if (lowRun >= 3) {
    si = r("up") < 0.5 ? 2 : 3;
    lowRun = 0;
  }

  let storeys = mod ? (r("ms") < 0.45 ? 3 : r("ms") < 0.85 ? 4 : 5) : stoList[si]!;
  const sh = mod ? 3.0 + r("mh") * 0.25 : 2.85 + r("ph") * 0.35;
  const body = (storeys === 2.5 ? 2 : storeys) * sh + 0.3;
  const top = storeys === 2.5 ? body + 2.1 : body;

  let baseWall = mod ? MOD_PAINT[Math.floor(r("mw") * MOD_PAINT.length)]! : pickWall(r("c"));
  if (prev && prev.baseWall === baseWall) {
    baseWall = mod
      ? MOD_PAINT[(MOD_PAINT.indexOf(baseWall) + 1) % MOD_PAINT.length]!
      : WALLW[(Math.floor(r("c2") * 9) + 1) % WALLW.length]![0];
  }
  const wall = shadeHex(baseWall, (r("jl") - 0.5) * 0.05, (r("jc") - 0.5) * 0.04, (r("jh") - 0.5) * 0.025);
  const trim = r("tr") < 0.35 ? "#ede4d0" : shadeHex(wall, 0.09, -0.08);
  const shut = SHUTTERS[Math.floor(r("sh") * SHUTTERS.length)]!;
  const shop = !p.far && (p.alley ? r("sp") < 0.28 : r("sp") < 0.68);
  let win: Spec["win"] = r("w") < 0.4 ? "glass" : r("w") < 0.86 ? "shutter" : "mix";
  let balcony: Spec["balcony"] = !mod && storeys >= 2 && r("b") < 0.58 ? (r("bt") < 0.7 ? "baluster" : "iron") : null;
  if (prev && !mod && prev.win === win && !!prev.balcony === !!balcony && storeys >= 2) {
    balcony = balcony ? null : "baluster";
  }
  const modTypes: Spec["modType"][] = ["son", "kinh", "tum", "gach", "lam"];
  let modType = modTypes[Math.floor(r("mt") * modTypes.length)]!;
  if (prev && prev.mod && prev.modType === modType) {
    modType = modTypes[(modTypes.indexOf(modType) + 1) % modTypes.length]!;
  }
  return {
    mod,
    storeys,
    sh,
    body,
    top,
    baseWall,
    wall,
    trim,
    shut,
    shop,
    balcony,
    win,
    modType,
    age: 0.3 + r("age") * 0.7,
    modRun: mod ? (prev?.modRun ?? 0) + 1 : 0,
    lowRun,
  };
}

export interface BuiltBuildings {
  walls: THREE.BufferGeometry;
  details: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  lit: THREE.BufferGeometry;
  signs: THREE.BufferGeometry;
  interiors: THREE.BufferGeometry;
  openings: ShopOpening[];
}

/** Dựng toàn bộ dãy nhà, mặt tiền, 7 lớp wear và biển hiệu thành 6 geometry gộp. */
export function buildPhoCoHenBuildings(plots: readonly PlotDef[]): BuiltBuildings {
  const walls: THREE.BufferGeometry[] = [];
  const details: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const lit: THREE.BufferGeometry[] = [];
  const signs: THREE.BufferGeometry[] = [];
  const interiors: THREE.BufferGeometry[] = [];
  const openings: ShopOpening[] = [];

  const tmpColor = new THREE.Color();
  const pushGeo = (
    target: THREE.BufferGeometry[],
    g: THREE.BufferGeometry,
    hex: string,
    mat: THREE.Matrix4,
    keepUV = false,
  ) => {
    const geo = g.index ? g.toNonIndexed() : g;
    geo.applyMatrix4(mat);
    const pos = geo.getAttribute("position");
    const cols = new Float32Array(pos.count * 3);
    tmpColor.set(hex);
    for (let i = 0; i < cols.length; i += 3) tmpColor.toArray(cols, i);
    geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    if (!keepUV) {
      // Chiếu UV hộp theo mét (3 m/ô) cho tường dùng texture vữa loang
      const nor = geo.getAttribute("normal");
      const uv = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        const ax = Math.abs(nor.getX(i));
        const ay = Math.abs(nor.getY(i));
        const az = Math.abs(nor.getZ(i));
        const u = ay > ax && ay > az ? pos.getX(i) : ax > az ? pos.getZ(i) : pos.getX(i);
        const v = ay > ax && ay > az ? pos.getZ(i) : pos.getY(i);
        uv[i * 2] = u / 3.0;
        uv[i * 2 + 1] = v / 3.0;
      }
      geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    }
    target.push(geo);
  };

  let prev: Spec | null = null;
  let lastPrefix = "";
  let signSeq = 0;

  for (const p of plots) {
    const prefix = p.id.split("_")[0]!;
    if (prefix !== lastPrefix) {
      prev = null;
      lastPrefix = prefix;
    }
    const f = chooseSpec(p, prev);
    prev = f;

    openings.push({ x: p.x, z: p.z, yaw: p.yaw, w: p.w, alley: !!p.alley, isShop: f.shop });

    // Hệ tọa độ cục bộ từng lô: X dọc mặt tiền (-w/2..+w/2), Y lên trời, +Z hướng ra phố, -Z lùi vào trong nhà
    const M = new THREE.Matrix4().makeRotationY(p.yaw).setPosition(p.x, 0, p.z);
    const box = (
      x0: number,
      x1: number,
      y0: number,
      y1: number,
      z0: number,
      z1: number,
      hex: string,
      slot: "wall" | "det" | "glass" | "lit" = "det",
    ) => {
      const dx = x1 - x0;
      const dy = y1 - y0;
      const dz = z1 - z0;
      if (dx <= 0.002 || dy <= 0.002 || dz <= 0.002) return;
      const g = new THREE.BoxGeometry(dx, dy, dz).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      const tgt = slot === "wall" ? walls : slot === "glass" ? glass : slot === "lit" ? lit : details;
      pushGeo(tgt, g, hex, M);
    };
    // Tấm quad nổi trên mặt tiền (off > 0 hướng ra phố +Z) cho 7 lớp wear & chi tiết mỏng
    const patch = (x0: number, x1: number, y0: number, y1: number, off: number, hex: string, slot: "det" | "glass" | "lit" = "det") => {
      const dx = x1 - x0;
      const dy = y1 - y0;
      if (dx <= 0.005 || dy <= 0.005) return;
      const g = new THREE.PlaneGeometry(dx, dy).translate((x0 + x1) / 2, (y0 + y1) / 2, off);
      const tgt = slot === "glass" ? glass : slot === "lit" ? lit : details;
      pushGeo(tgt, g, hex, M);
    };

    const W = p.w / 2;
    const D = p.d;
    // Chừa khoảng sạch phía trên cửa hàng để biển hiệu ngang không đụng lan can ban công tầng 2
    const gh = f.shop ? Math.min(2.4, f.sh - 0.62) : Math.min(2.7, f.sh - 0.25);
    const openShop = f.shop && !p.far && p.w >= 2.8;

    // 1. Thân nhà (walls — dùng texture vữa loang 512x512)
    if (openShop) {
      const rd = Math.min(3.8, D - 1.2);
      box(-W, W, gh, f.body, -D, 0, f.wall, "wall");
      box(-W, W, 0, gh, -D, -rd, f.wall, "wall");
      // 2 trụ biên mở lòng cửa hàng đi nhìn xuyên được
      box(-W, -W + 0.22, 0, gh, -rd, 0, f.wall, "wall");
      box(W - 0.22, W, 0, gh, -rd, 0, f.wall, "wall");
      // nội thất ấm bên trong shop: ảnh dán kệ hàng / menu tường sau + đèn tuýp HDR + quầy gỗ có đồ
      box(-W + 0.22, W - 0.22, 0.02, 0.06, -rd, 0.02, h01(p.id + "fl") < 0.5 ? "#9c593c" : "#b8ae98");
      const intGeo = makeInteriorPlane(p.w - 0.48, gh - 0.12, h01(p.id + "in") < 0.5 ? 0 : 1).translate(0, gh / 2, -rd + 0.04);
      pushGeo(interiors, intGeo, "#ffffff", M, true);
      box(-W + 0.24, W - 0.24, gh - 0.05, gh, -rd, 0, "#ede5d2");
      box(-Math.min(0.65, W * 0.45), Math.min(0.65, W * 0.45), gh - 0.1, gh - 0.05, -rd * 0.45 - 0.06, -rd * 0.45 + 0.06, "#fff6dc", "lit");
      // quầy gỗ + mặt đá + nồi inox / khay đồ nhỏ trên quầy
      box(-W + 0.42, W * 0.35, 0.06, 0.88, -rd + 0.85, -rd + 1.38, "#63432b");
      box(-W + 0.38, W * 0.38, 0.88, 0.94, -rd + 0.82, -rd + 1.42, "#dcd6ca");
      box(-W + 0.65, -W + 1.05, 0.94, 1.24, -rd + 0.95, -rd + 1.3, "#bfc5ca"); // nồi/bình inox
      box(-W + 1.22, -W + 1.65, 0.94, 1.18, -rd + 0.98, -rd + 1.28, "#c7422e"); // hộp/khay hàng
      // cửa cuốn kéo nửa trên miệng quán
      box(-W + 0.22, W - 0.22, gh - 0.28, gh, -0.02, 0.08, "#6f7d76");
    } else {
      box(-W, W, 0, f.body, -D, 0, f.wall, "wall");
    }

    if (p.far) {
      // Nhà bờ đối diện Hồ Gươm: thêm phào mái + cửa sổ đơn giản để chân trời có nhịp, không thành khối đặc trơn
      box(-W - 0.05, W + 0.05, f.body, f.body + 0.35, -0.25, 0.15, f.trim);
      const floors = Math.max(2, Math.floor(f.storeys));
      const cols = Math.max(2, Math.floor(p.w / 1.9));
      for (let fl = 1; fl < floors; fl++) {
        const wy0 = fl * f.sh + 0.7;
        const wy1 = Math.min(wy0 + 1.45, f.body - 0.4);
        for (let ci = 0; ci < cols; ci++) {
          const wx = -W + ((ci + 0.5) * p.w) / cols;
          const isLit = h01(`${p.id}_far_${fl}_${ci}`) < 0.28;
          patch(wx - 0.38, wx + 0.38, wy0, wy1, 0.02, isLit ? "#f5d790" : f.shut, isLit ? "lit" : "det");
        }
      }
      continue;
    }

    // 2. Mái (ngói dốc / tum mansard có cửa sổ mái / sân thượng mái bằng)
    const pitched = !f.mod && f.storeys !== 2.5 && h01(p.id + "rt") < 0.7;
    if (f.storeys === 2.5 && !f.mod) {
      const mc = MANSARD[Math.floor(h01(p.id + "mn") * MANSARD.length)]!;
      const mh = f.top - f.body;
      box(-W - 0.06, W + 0.06, f.body, f.body + 0.22, -0.2, 0.14, f.trim);
      const slopeLen = Math.hypot(1.2, mh);
      const ang = Math.atan2(1.2, mh);
      const sGeo = new THREE.BoxGeometry(p.w + 0.06, slopeLen, 0.12)
        .rotateX(-ang)
        .translate(0, f.body + mh / 2 + 0.1, -0.65);
      pushGeo(details, sGeo, mc, M);
      box(-W, W, f.body + 0.2, f.top, -D, -1.2, mc);
      // cửa sổ mái dormer
      if (p.w >= 3.2) {
        box(-0.48, 0.48, f.body + 0.35, f.body + 1.45, -1.2, -0.15, "#e8dec8");
        patch(-0.34, 0.34, f.body + 0.48, f.body + 1.3, -0.13, f.shut);
        box(-0.56, 0.56, f.body + 1.45, f.body + 1.62, -1.25, -0.05, shadeHex(mc, -0.08));
      }
    } else if (pitched) {
      const rc = TILE_ROOF[Math.floor(h01(p.id + "tc") * TILE_ROOF.length)]!;
      const rh = 1.5;
      const halfD = D / 2 + 0.32;
      const len = Math.hypot(halfD, rh);
      const tilt = Math.atan2(rh, halfD);
      const frontRoof = new THREE.BoxGeometry(p.w + 0.12, 0.12, len)
        .rotateX(tilt)
        .translate(0, f.body + rh / 2 - 0.05, -D / 4 + 0.16);
      const backRoof = new THREE.BoxGeometry(p.w + 0.12, 0.12, len)
        .rotateX(-tilt)
        .translate(0, f.body + rh / 2 - 0.05, -D * 0.75 - 0.16);
      pushGeo(details, frontRoof, rc, M);
      pushGeo(details, backRoof, shadeHex(rc, -0.06), M);
      box(-W - 0.06, W + 0.06, f.body + rh - 0.05, f.body + rh + 0.14, -D / 2 - 0.1, -D / 2 + 0.1, shadeHex(rc, -0.12));
    } else {
      // Mái bằng + lan can tường thu hồi + mũ phào trắng
      box(-W, W, f.body, f.body + 0.55, -0.2, 0, f.wall, "wall");
      box(-W - 0.05, W + 0.05, f.body + 0.55, f.body + 0.64, -0.24, 0.06, "#e8e0ce");
    }

    // 3. Mặt tiền chi tiết: 50% Pháp cổ vs 50% Hiện đại
    const key = p.id;
    const r = (k: string) => h01(key + k);

    if (!f.mod) {
      // --- MẶT TIỀN PHÁP CỔ ---
      // Viền chân tường & lanh tô tầng trệt
      box(-W, W, gh, gh + 0.15, 0, 0.09, f.trim);
      if (!openShop) {
        const dw = Math.min(p.w - 0.8, 2.1);
        box(-dw / 2 - 0.12, -dw / 2, 0, gh, 0, 0.06, f.trim);
        box(dw / 2, dw / 2 + 0.12, 0, gh, 0, 0.06, f.trim);
        const doorCol = r("dk") < 0.5 ? "#573d2b" : f.shut;
        patch(-dw / 2, dw / 2, 0.04, gh - 0.04, 0.015, doorCol);
        // nan dọc cửa gỗ/cửa xếp
        const nSlats = 6;
        for (let s = 1; s < nSlats; s++) {
          const sx = -dw / 2 + (dw * s) / nSlats;
          patch(sx - 0.012, sx + 0.012, 0.04, gh - 0.04, 0.02, shadeHex(doorCol, -0.1));
        }
        // Chân tường ẩm bậc thang (damp) + vạch muối trắng trên 2 trụ biên
        for (const [a0, a1] of [[-W, -dw / 2 - 0.12], [dw / 2 + 0.12, W]] as const) {
          addDamp(patch, a0, a1, f.wall, f.age, key + a0.toFixed(1));
        }
      } else {
        // Muội khói (soot) trên cửa quán
        addSoot(patch, -W + 0.08, W - 0.08, gh + 0.16, f.wall, f.age, key);
      }

      // Phào mái profile riêng từng căn + mảng đen mưa hắt (rain-blackened crown) + mốc chảy (streaks) + rêu góc (moss)
      const cH = 0.16 + r("cH") * 0.14;
      const cD = 0.12 + r("cD") * 0.14;
      box(-W - 0.04, W + 0.04, f.body - cH, f.body, 0, cD, f.trim);
      box(-W, W, f.body - cH - 0.08, f.body - cH, 0, cD * 0.55, shadeHex(f.trim, -0.06));
      addRainCrown(patch, -W, W, f.body - cH - 0.08, f.wall, f.age, key);
      addStreaks(patch, -W + 0.12, W - 0.12, f.body - cH - 0.1, f.wall, f.age, key + "top", 2 + Math.floor(f.age * 3));
      addMoss(patch, -W + 0.02, W - 0.02, f.body - cH - 0.08, key + "mt");

      // Mảng loang vữa (blotches) + mảng bong lộ gạch đỏ 220x65mm (fallen)
      addBlotches(patch, -W + 0.1, W - 0.1, gh + 0.3, f.body - 0.4, f.wall, key, 3 + Math.floor(f.age * 3));
      if (r("fr") < 0.45 && f.body > 4.5) {
        const pw = 0.48 + r("fw") * 0.45;
        const ph = 0.38 + r("fh") * 0.35;
        const fx = (r("fx") - 0.5) * Math.max(0.2, p.w - pw - 0.4);
        const fy = gh + 0.45 + r("fy") * Math.max(0.2, f.body - gh - ph - 1.0);
        addFallenBrick(patch, fx, fy, pw, ph, f.wall, key);
      }

      // Tầng 2+: gờ phân tầng, cửa sổ tỉ lệ 1:2 (hốc 9cm, mũ 14cm, bậu 10cm, cửa chớp xanh), ban công
      if (f.storeys >= 2) {
        const sh = f.sh;
        box(-W - 0.03, W + 0.03, sh - 0.12, sh + 0.06, 0, 0.16, f.trim);
        addStreaks(patch, -W + 0.12, W - 0.12, sh - 0.12, f.wall, f.age, key + "f1", 2 + Math.floor(f.age * 2));
        addMoss(patch, -W + 0.02, W - 0.02, sh - 0.12, key + "m1");

        const nWin = Math.max(1, Math.min(3, Math.floor((p.w - 0.3) / 1.35)));
        const bay = p.w / nWin;
        const ow = Math.min(0.88, bay - 0.52);
        const sill = f.balcony ? sh + 0.15 : sh + 0.82;
        const wTop = Math.min(sill + ow * 2.15, f.body - 0.58);

        for (let i = 0; i < nWin; i++) {
          const sx = -W + bay * (i + 0.5);
          const wKind = f.win === "mix" ? (i % 2 ? "glass" : "shutter") : f.win;
          const isLit = h01(`${key}gl${i}`) < 0.32;
          // mũ cửa + bậu cửa + 2 trụ hốc sâu 9 cm
          box(sx - ow / 2 - 0.16, sx + ow / 2 + 0.16, wTop, wTop + 0.13, 0, 0.14, f.trim);
          if (!f.balcony) box(sx - ow / 2 - 0.11, sx + ow / 2 + 0.11, sill - 0.08, sill, 0, 0.1, f.trim);
          box(sx - ow / 2 - 0.09, sx - ow / 2, sill, wTop, 0, 0.09, f.trim);
          box(sx + ow / 2, sx + ow / 2 + 0.09, sill, wTop, 0, 0.09, f.trim);

          if (wKind === "glass") {
            patch(sx - ow / 2, sx + ow / 2, sill, wTop, 0.014, isLit ? "#f5d790" : "#445c63", isLit ? "lit" : "glass");
            patch(sx - 0.02, sx + 0.02, sill, wTop, 0.022, f.trim);
          } else {
            const isOpen = h01(`${key}op${i}`) < 0.35;
            if (isOpen && bay - ow > 0.55) {
              patch(sx - ow / 2, sx + ow / 2, sill, wTop, 0.012, isLit ? "#f5d790" : "#1f1c18", isLit ? "lit" : "det");
              const lw = Math.min(ow * 0.48, (bay - ow) * 0.42);
              for (const side of [-1, 1]) {
                const lx0 = side < 0 ? sx - ow / 2 - 0.1 - lw : sx + ow / 2 + 0.1;
                patch(lx0, lx0 + lw, sill + 0.02, wTop - 0.02, 0.032, f.shut);
                for (let y = sill + 0.14; y < wTop - 0.08; y += 0.15) {
                  patch(lx0 + 0.03, lx0 + lw - 0.03, y, y + 0.025, 0.038, shadeHex(f.shut, -0.1));
                }
              }
            } else {
              patch(sx - ow / 2, sx + ow / 2, sill, wTop, 0.018, f.shut);
              for (let y = sill + 0.14; y < wTop - 0.08; y += 0.15) {
                patch(sx - ow / 2 + 0.04, sx + ow / 2 - 0.04, y, y + 0.025, 0.024, shadeHex(f.shut, -0.1));
              }
              // mảng sơn bong lộ gỗ xám trên cánh chớp
              if (h01(`${key}ch${i}`) < 0.55) {
                patch(sx - ow * 0.25, sx + ow * 0.1, sill + 0.25, sill + 0.5, 0.026, "#8d8272");
              }
              if (isLit) patch(sx - ow * 0.09, sx + ow * 0.09, sill + 0.05, wTop - 0.05, 0.028, "#f5d790", "lit");
            }
          }
          if (!f.balcony) addStreaks(patch, sx - ow / 2, sx + ow / 2, sill - 0.08, f.wall, f.age * 0.8, `${key}s${i}`, 2);
        }

        // Ban công đúc hẫng (70% con tiện sứ, 30% lan can sắt + vệt gỉ sắt)
        if (f.balcony) {
          const bw = p.w - 0.35;
          const bd = 0.68;
          box(-bw / 2, bw / 2, sh + 0.02, sh + 0.14, 0, bd, f.trim);
          for (const cs of [-bw / 2 + 0.18, bw / 2 - 0.18]) box(cs - 0.06, cs + 0.06, sh - 0.28, sh + 0.02, 0, bd - 0.18, f.trim);
          if (f.balcony === "baluster") {
            box(-bw / 2, bw / 2, sh + 0.86, sh + 0.96, bd - 0.11, bd, f.trim);
            for (const e of [-1, 1]) box(e * (bw / 2 - 0.06) - 0.06, e * (bw / 2 - 0.06) + 0.06, sh + 0.14, sh + 0.96, 0, bd, f.trim);
            const nb = Math.max(4, Math.floor((bw - 0.24) / 0.2));
            for (let b = 0; b <= nb; b++) {
              const bx = -bw / 2 + 0.12 + (b * (bw - 0.24)) / nb;
              box(bx - 0.03, bx + 0.03, sh + 0.14, sh + 0.86, bd - 0.08, bd - 0.02, f.trim);
              box(bx - 0.05, bx + 0.05, sh + 0.32, sh + 0.58, bd - 0.1, bd, f.trim);
            }
          } else {
            const iron = "#292d33";
            box(-bw / 2, bw / 2, sh + 0.9, sh + 0.95, bd - 0.05, bd, iron);
            box(-bw / 2, bw / 2, sh + 0.5, sh + 0.53, bd - 0.03, bd, iron);
            for (const e of [-1, 1]) box(e * (bw / 2 - 0.02) - 0.02, e * (bw / 2 - 0.02) + 0.02, sh + 0.14, sh + 0.95, 0, bd, iron);
            const nb = Math.max(5, Math.floor(bw / 0.16));
            for (let b = 1; b < nb; b++) {
              const bx = -bw / 2 + (b * bw) / nb;
              box(bx - 0.012, bx + 0.012, sh + 0.14, sh + 0.9, bd - 0.03, bd - 0.01, iron);
            }
            addRust(patch, -bw / 2 + 0.1, bw / 2 - 0.1, sh - 0.02, key + "ru", 3);
          }
        }
        // Cục nóng điều hòa (20%) & ống thoát nước (35%)
        if (r("ac") < 0.22) {
          box(W - 0.95, W - 0.2, sh + 0.25, sh + 0.78, 0.02, 0.34, "#d8dad6");
          patch(W - 0.84, W - 0.42, sh + 0.32, sh + 0.72, 0.35, "#4c5256");
        }
        if (r("pp") < 0.35) {
          box(-W + 0.04, -W + 0.12, 0.05, f.body - 0.2, 0, 0.09, "#36403c");
        }
      }
    } else {
      // --- MẶT TIỀN NHÀ ỐNG HIỆN ĐẠI (5 kiểu: son, kinh, tum, gach, lam) ---
      if (!openShop) {
        // Cửa cuốn inox kéo nửa + bậc đá granite
        box(-W, -W + 0.35, 0, gh, 0, 0.04, "#4b4b48");
        box(W - 0.35, W, 0, gh, 0, 0.04, "#4b4b48");
        patch(-W + 0.35, W - 0.35, 0.24, gh, 0.015, "#1f1d1b");
        const rollY = 0.95 + r("rl") * 0.9;
        patch(-W + 0.35, W - 0.35, rollY, gh, 0.025, "#aeb4ba");
        box(-W + 0.3, W - 0.3, gh - 0.04, gh + 0.14, 0, 0.22, "#9ca2a8");
        box(-W + 0.25, W - 0.25, 0, 0.12, 0, 0.42, "#555450");
      }
      for (let fl = 1; fl < f.storeys; fl++) {
        const y0 = fl * f.sh;
        const y1 = y0 + f.sh;
        const isLit = h01(`${fl}L${key}`) < 0.3;
        if (f.modType === "kinh") {
          patch(-W + 0.16, W - 0.16, y0 + 0.12, y1 - 0.16, 0.018, isLit ? "#f5d790" : "#567582", isLit ? "lit" : "glass");
          box(-W + 0.14, W - 0.14, y1 - 0.16, y1 - 0.08, 0, 0.06, "#555c63");
          box(-W + 0.14, W - 0.14, y0 + 0.06, y0 + 0.12, 0, 0.06, "#555c63");
          const nm = Math.max(2, Math.round((p.w - 0.32) / 1.15));
          for (let j = 0; j <= nm; j++) {
            const mx = -W + 0.16 + ((p.w - 0.32) * j) / nm;
            box(mx - 0.03, mx + 0.03, y0 + 0.1, y1 - 0.1, 0, 0.06, "#555c63");
          }
        } else if (f.modType === "lam" && fl <= 2) {
          box(-W, W, y0, y0 + 0.12, 0, 0.45, "#3a5646");
          box(-W, W, y1 - 0.12, y1, 0, 0.45, "#3a5646");
          patch(-W + 0.15, W - 0.15, y0 + 0.12, y1 - 0.12, 0.08, isLit ? "#f5d790" : "#3a4d54", isLit ? "lit" : "glass");
          for (let sx = -W + 0.2; sx < W - 0.12; sx += 0.2) {
            box(sx - 0.02, sx + 0.02, y0 + 0.12, y1 - 0.12, 0.38, 0.46, "#42634f");
          }
        } else {
          // son / gach / tum: ban công đua 0.7 m + lan can kính/inox + cửa kính
          const dw = Math.min(p.w - 0.7, 2.2);
          patch(-dw / 2, dw / 2, y0 + 0.14, y0 + 2.2, 0.018, isLit ? "#f5d790" : "#516e78", isLit ? "lit" : "glass");
          box(-dw / 2 - 0.05, dw / 2 + 0.05, y0 + 2.2, y0 + 2.26, 0, 0.06, "#e6e8ea");
          box(-W, W, y0 - 0.04, y0 + 0.12, 0, 0.72, shadeHex(f.wall, -0.05));
          patch(-W + 0.06, W - 0.06, y0 + 0.12, y0 + 1.0, 0.7, "#a6c2cc", "glass");
          box(-W + 0.04, W - 0.04, y0 + 1.0, y0 + 1.06, 0.67, 0.73, "#c4c9ce");
        }
      }
      // chân tường ẩm nhẹ chỉ trên 2 trụ biên khi không mở cửa hàng (tránh cắt ngang miệng quán)
      if (!openShop) {
        addDamp(patch, -W, -W + 0.35, f.wall, f.age * 0.35, key + "mdl");
        addDamp(patch, W - 0.35, W, f.wall, f.age * 0.35, key + "mdr");
      }
    }

    // 4. Biển hiệu ngang (nằm gọn dưới gờ/ban công tầng 2) + Biển vẫy đứng nhô ra ngoài mép ban công
    if (f.shop && !p.far) {
      const si = signSeq++ % 10; // 0..9 là biển quán (10..11 là biển ngõ)
      const sw = Math.min(p.w - 0.32, 3.4);
      // Khoảng hở thực từ đỉnh cửa gh lên đáy gờ tầng 2 (f.sh - 0.14)
      const maxH = Math.max(0.36, f.sh - 0.16 - (gh + 0.04));
      const shS = Math.min(0.54, maxH, sw * 0.2);
      const sy = gh + 0.04 + shS / 2;
      const sg = makeSignPlane(sw, shS, si).translate(0, sy, 0.15);
      const isBox = LAB_SIGNS[si]!.kind === "hopden";
      pushGeo(signs, sg, "#ffffff", M, true);
      if (isBox) {
        box(-sw / 2 - 0.025, sw / 2 + 0.025, sy - shS / 2 - 0.025, sy + shS / 2 + 0.025, 0.02, 0.13, "#ffd99a", "lit");
      }
      // Biển vẫy treo gọn dưới tầm đáy ban công tầng 2 (y ≈ gh + 0.24) và lùi vào W - 0.45 để không bao giờ đâm ban công nhà bên
      if (!p.alley && r("bl") < 0.52) {
        const bx = W - 0.45;
        const by = Math.min(gh + 0.28, f.sh - 0.42);
        const bz = 0.58;
        const bwB = 0.88;
        const bhB = 0.46;
        const bg1 = makeSignPlane(bwB, bhB, si, true).rotateY(Math.PI / 2).translate(bx + 0.02, by, bz);
        const bg2 = makeSignPlane(bwB, bhB, si, true).rotateY(-Math.PI / 2).translate(bx - 0.02, by, bz);
        pushGeo(signs, bg1, "#ffffff", M, true);
        pushGeo(signs, bg2, "#ffffff", M, true);
        box(bx - 0.022, bx + 0.022, by + bhB / 2, by + bhB / 2 + 0.035, 0, bz + bwB / 2 + 0.02, "#2b2f34");
        box(bx - 0.022, bx + 0.022, by - bhB / 2 - 0.035, by - bhB / 2, 0, bz + bwB / 2 + 0.02, "#2b2f34");
      }
    }
  }

  // Biển xanh tên 2 con ngõ ở ngay góc miệng ngõ
  const addAlleySign = (x: number, y: number, z: number, yaw: number, idx: number) => {
    const M = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
    pushGeo(signs, makeSignPlane(1.15, 0.34, idx), "#ffffff", M, true);
  };
  addAlleySign(-6.15, 3.15, -24.7, Math.PI / 2, 10); // NGÕ 42 HÀNG HÀNH
  addAlleySign(6.15, 3.15, -34.7, -Math.PI / 2, 11); // NGÕ PHỞ CỔ

  const mergeOrEmpty = (arr: THREE.BufferGeometry[]) => {
    if (!arr.length) return new THREE.BufferGeometry();
    const out = mergeGeometries(arr);
    arr.forEach((g) => g.dispose());
    return out;
  };
  return {
    walls: mergeOrEmpty(walls),
    details: mergeOrEmpty(details),
    glass: mergeOrEmpty(glass),
    lit: mergeOrEmpty(lit),
    signs: mergeOrEmpty(signs),
    interiors: mergeOrEmpty(interiors),
    openings,
  };
}

function makeInteriorPlane(w: number, h: number, variant: 0 | 1) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.getAttribute("uv");
  const v0 = variant === 0 ? 0.51 : 0.01;
  const v1 = variant === 0 ? 0.99 : 0.49;
  for (let i = 0; i < uv.count; i++) uv.setY(i, v0 + uv.getY(i) * (v1 - v0));
  return g;
}

function makeSignPlane(w: number, h: number, idx: number, blade = false) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.getAttribute("uv");
  const n = LAB_SIGNS.length;
  const u0 = blade ? 2 / 3 + 0.004 : 0.004;
  const u1 = blade ? 0.996 : 2 / 3 - 0.004;
  for (let i = 0; i < uv.count; i++) {
    uv.setX(i, u0 + uv.getX(i) * (u1 - u0));
    uv.setY(i, (n - 1 - idx + uv.getY(i)) / n);
  }
  return g;
}

// --- 7 LỚP PHONG HÓA (WEAR) ---
type PatchFn = (x0: number, x1: number, y0: number, y1: number, off: number, hex: string) => void;

function addBlotches(patch: PatchFn, a0: number, a1: number, h0: number, h1: number, wall: string, key: string, n: number) {
  for (let i = 0; i < n; i++) {
    const r = (k: string) => h01(`${key}bl${i}${k}`);
    const aw = 0.45 + r("w") * 1.2;
    const ah = 0.4 + r("h") * 1.1;
    if (a1 - a0 < aw + 0.1 || h1 - h0 < ah + 0.1) continue;
    const x = a0 + r("a") * (a1 - a0 - aw);
    const y = h0 + r("y") * (h1 - h0 - ah);
    patch(x, x + aw, y, y + ah, 0.004 + i * 0.0008, shadeHex(wall, (r("t") < 0.65 ? -1 : 0.6) * (0.04 + r("d") * 0.03), -0.02));
  }
}

function addDamp(patch: PatchFn, a0: number, a1: number, wall: string, age: number, _key: string) {
  if (a1 - a0 < 0.12) return;
  // Chân tường sơn sẫm/ốp len chân tường phẳng đều (tránh bậc thang vuông thô khi nhìn gần)
  const h = 0.24 + age * 0.14;
  patch(a0, a1, 0, h, 0.005, shadeHex(wall, -(0.09 + age * 0.04), -0.02));
  patch(a0, a1, 0, 0.08, 0.007, shadeHex(wall, -0.15, -0.03));
}

function addStreaks(patch: PatchFn, a0: number, a1: number, y: number, wall: string, age: number, key: string, k: number) {
  for (let i = 0; i < k; i++) {
    const ww = 0.1 + h01(`${key}${i}m`) * 0.22;
    const x = a0 + h01(`${key}${y.toFixed(1)}${i}`) * Math.max(0.02, a1 - a0 - ww);
    const len = 0.35 + age * 0.85 * h01(`${key}${i}l`);
    const col = shadeHex(wall, -(0.24 + h01(`${key}${i}d`) * 0.12), -0.05);
    patch(x, x + ww, y - len, y, 0.01, col);
    if (h01(`${key}${i}t`) < 0.5) patch(x + ww * 0.3, x + ww * 0.65, y - len * 1.4, y - len, 0.01, col);
  }
}

function addRainCrown(patch: PatchFn, a0: number, a1: number, y: number, wall: string, age: number, key: string) {
  const n = 5;
  const col = shadeHex(wall, -(0.18 + age * 0.08), -0.05);
  for (let i = 0; i < n; i++) {
    const x0 = a0 + ((a1 - a0) * i) / n;
    const x1 = a0 + ((a1 - a0) * (i + 1)) / n;
    const h = (0.14 + h01(`${key}rc${i}`) * 0.42) * age;
    patch(x0, x1, y - h, y, 0.005, col);
  }
}

function addSoot(patch: PatchFn, a0: number, a1: number, y: number, wall: string, age: number, key: string) {
  let x = a0;
  let i = 0;
  while (x < a1 - 0.1) {
    const x1 = Math.min(a1, x + 0.45 + h01(`${key}sw${i}`) * 0.7);
    const hh = 0.22 + (0.2 + age * 0.32) * h01(`${key}sh${i}`);
    patch(x, x1, y, y + hh * 0.5, 0.006, shadeHex(wall, -(0.28 + age * 0.08), -0.06));
    patch(x, x1, y + hh * 0.5, y + hh, 0.005, shadeHex(wall, -(0.14 + age * 0.05), -0.04));
    x = x1;
    i++;
  }
}

function addFallenBrick(patch: PatchFn, x: number, y: number, pw: number, ph: number, wall: string, key: string) {
  patch(x - 0.04, x + pw + 0.04, y - 0.03, y + ph + 0.04, 0.011, shadeHex(wall, 0.07, -0.05));
  patch(x, x + pw, y, y + ph, 0.012, MORTAR);
  let row = 0;
  for (let by = y + 0.008; by < y + ph - 0.03; by += 0.077, row++) {
    for (let bx = x - (row % 2) * 0.116; bx < x + pw; bx += 0.232) {
      const x0 = Math.max(x + 0.006, bx);
      const x1 = Math.min(x + pw - 0.006, bx + 0.22);
      if (x1 - x0 < 0.035) continue;
      const bc = BRICKS[Math.floor(h01(`${key}b${row}_${bx.toFixed(1)}`) * 3) % 3]!;
      patch(x0, x1, by, Math.min(y + ph - 0.006, by + 0.065), 0.014, bc);
    }
  }
}

function addMoss(patch: PatchFn, a0: number, a1: number, y: number, key: string) {
  for (const [e, a] of [[1, a0], [-1, a1]] as const) {
    if (h01(`${key}m${e}`) < 0.35) continue;
    const ww = 0.14 + h01(`${key}mw${e}`) * 0.2;
    const hh = 0.16 + h01(`${key}mh${e}`) * 0.3;
    const x0 = e > 0 ? a : a - ww;
    patch(x0, x0 + ww, y - hh, y, 0.009, e > 0 ? "#4d5e3a" : "#3f4f32");
  }
}

function addRust(patch: PatchFn, a0: number, a1: number, y: number, key: string, n: number) {
  for (let i = 0; i < n; i++) {
    const ww = 0.035 + h01(`${key}rw${i}`) * 0.045;
    const x = a0 + h01(`${key}rx${i}`) * Math.max(0.02, a1 - a0 - ww);
    const len = 0.28 + h01(`${key}rl${i}`) * 0.6;
    patch(x, x + ww, y - len, y, 0.009, i % 2 ? "#7a4d2c" : "#663c22");
  }
}
