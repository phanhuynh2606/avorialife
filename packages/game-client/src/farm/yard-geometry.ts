import * as THREE from "three/webgpu";
import { E, makeKit, v } from "../kit";
import type { Surface } from "../surface-textures";
import { curveTube } from "../trees";
import { CLOTHESLINE, FARM, FARM_BOUNDS, FARM_FENCE_MAX_HEIGHT, FARM_FENCE_RAIL_TOP, HD, HW, PATH, PLOT, POND_LEVEL, courtyard, houseSize, innerFences, plotCenters, pondEdge, pondFloor, yardJars } from "./layout";

const COLORS = {
  wood: "#a8703c",
  woodLight: "#c89358",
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
export const YARD_SURFACES: Partial<Record<string, Surface>> = { wood: "wood", woodLight: "wood", rim: "wood", roof: "plaster", tileRib: "plaster" };

export function buildYardGeometry(unlocked: number, houseLevel: number) {
  const { add, box, rod, rnd, finish } = makeKit(COLORS, 23, YARD_SURFACES);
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
  // Vài cục đất lăn ở chân luống cho mép ruộng tự nhiên
  for (const [x, z] of plotCenters.slice(0, unlocked))
    for (let k = 0; k < 4; k++) {
      const a = rnd() * Math.PI * 2, d = half + 0.02 + rnd() * 0.1, m = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
      add("soil", new THREE.IcosahedronGeometry(0.03 + Math.abs(rnd()) * 0.045, 0).scale(1, 0.6, 1), [x + (Math.cos(a) / m) * d, 0.012, z + (Math.sin(a) / m) * d], E(rnd(), rnd() * 6, 0), 0.25);
    }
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
    // Mặt ghép ván hở khe, diềm dưới mặt và thanh giằng chân
    const planks = table ? 4 : 2;
    for (let k = 0; k < planks; k++) add("woodLight", box(w, 0.055, d / planks - 0.012), [x, h, z - d / 2 + ((k + 0.5) * d) / planks], E(0, 0, 0), 0.09);
    for (const sz of [-1, 1]) add("wood", box(w - 0.14, 0.09, 0.03), [x, h - 0.07, z + sz * (d / 2 - 0.06)]);
    add("wood", box(w - 0.16, 0.05, 0.05), [x, h * 0.35, z]);
    for (const sx of [-1, 1]) add("wood", box(0.05, 0.05, d - 0.12), [x + sx * (w / 2 - 0.08), h * 0.35, z]);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) add("wood", box(0.07, h, 0.07), [x + sx * (w / 2 - 0.08), h / 2, z + sz * (d / 2 - 0.06)]);
  };
  // Bàn trà + ghế tựa + ghế đẩu dưới tán khế, bên trái sân
  const [tx, , tz] = FARM.tree;
  const seatX = tx + 1.9,
    seatZ = tz + 2.6;
  bench(seatX, seatZ, true);
  bench(seatX, seatZ - 0.75);
  // Tựa lưng: hai trụ, tay vịn trên và hàng nan đứng
  for (const y of [0.62, 0.98]) add("woodLight", box(1.4, 0.08, 0.045), [seatX, y, seatZ - 0.95 - (y - 0.6) * 0.15], E(-0.15, 0, 0), 0.06);
  for (let k = 0; k <= 8; k++) add("wood", box(k % 8 ? 0.045 : 0.07, 0.56, 0.035), [seatX - 0.66 + k * 0.165, 0.73, seatZ - 0.97], E(-0.15, 0, 0), 0.08);
  bench(seatX, seatZ + 0.7);
  // Khay trà: ấm có nắp, vòi, quai và bốn chén trên đĩa lót
  const teaX = seatX - 0.12, teaY = 0.755;
  add("wood", box(0.62, 0.025, 0.36), [teaX + 0.1, teaY, seatZ], E(0, 0, 0), 0.05);
  add("porcelain", new THREE.LatheGeometry([[0, 0], [0.06, 0], [0.105, 0.055], [0.09, 0.115], [0.045, 0.14], [0.05, 0.15], [0.02, 0.17], [0, 0.17]].map(([r, y]) => new THREE.Vector2(r, y)), 18), [teaX, teaY + 0.013, seatZ], E(0, 0, 0), 0.02);
  add("clothBlue", new THREE.SphereGeometry(0.018, 8, 6), [teaX, teaY + 0.195, seatZ], E(0, 0, 0), 0.02);
  add("clothBlue", new THREE.TorusGeometry(0.103, 0.006, 5, 20).rotateX(Math.PI / 2), [teaX, teaY + 0.075, seatZ], E(0, 0, 0), 0.02);
  add("porcelain", curveTube(v(-0.09, 0.05, 0), v(-0.15, 0.07, 0), v(-0.17, 0.14, 0), 0.02, 0.01, 6, 6), [teaX, teaY + 0.013, seatZ], E(0, 0, 0), 0.02);
  add("porcelain", new THREE.TorusGeometry(0.045, 0.009, 6, 12, Math.PI).rotateZ(-Math.PI / 2), [teaX + 0.095, teaY + 0.085, seatZ], E(0, 0, 0), 0.02);
  for (const [dx, dz] of [[0.2, -0.09], [0.33, -0.09], [0.2, 0.08], [0.33, 0.08]] as const) {
    add("porcelain", new THREE.CylinderGeometry(0.05, 0.035, 0.01, 14), [teaX + dx, teaY + 0.018, seatZ + dz], E(0, 0, 0), 0.02);
    add("porcelain", new THREE.CylinderGeometry(0.036, 0.024, 0.045, 14, 1, true), [teaX + dx, teaY + 0.045, seatZ + dz], E(0, 0, 0), 0.02);
    add("jar", new THREE.CircleGeometry(0.033, 12).rotateX(-Math.PI / 2), [teaX + dx, teaY + 0.058, seatZ + dz], E(0, 0, 0), 0.02);
  }

  // 2 chum men nâu hông trái nhà (hông phải là chái bếp cấp 3)
  for (const [x, z] of yardJars(houseLevel)) jar(x, z, 1.15);

  // Dấu người ở: 2 đôi dép tổ ong trước bậc cửa, cuốc dựng tường, rổ rau mới hái, dây phơi quần áo góc trái vườn
  const { W: houseW, porch } = houseSize(houseLevel);
  const stepZ = yard.z0 + porch + 0.75; // mép ngoài bậc thềm
  for (const [dx, part] of [[-0.35, "slipper"], [0.25, "slipperRed"]] as const)
    for (const k of [0, 1]) {
      // Đế thon ở gót, bè ở mũi; hai quai chụm về kẽ ngón
      const at: [number, number, number] = [hx + dx + k * 0.14, 0.012, stepZ + 0.2 + k * 0.03];
      const turn = E(0, (k - 0.5) * 0.25 + dx, 0);
      const sole = new THREE.Shape();
      sole.moveTo(-0.035, 0.13);
      sole.bezierCurveTo(-0.055, 0.02, -0.045, 0, -0.056, -0.07);
      sole.bezierCurveTo(-0.06, -0.15, 0.05, -0.16, 0.056, -0.07);
      sole.bezierCurveTo(0.05, 0, 0.05, 0.02, 0.035, 0.13);
      sole.bezierCurveTo(0.03, 0.155, -0.03, 0.155, -0.035, 0.13);
      add(part, new THREE.ExtrudeGeometry(sole, { depth: 0.022, bevelEnabled: false, curveSegments: 6 }).rotateX(Math.PI / 2).translate(0, 0.022, 0), at, turn, 0.04);
      for (const s of [-1, 1]) add("cloth", curveTube(v(0, 0.022, -0.075), v(s * 0.035, 0.075, -0.03), v(s * 0.05, 0.022, 0.03), 0.008, 0.008, 6, 5), at, turn, 0.03);
    }
  const wallX = hx + houseW / 2 - 0.5;
  add("wood", box(0.04, 1.5, 0.04), [wallX, 0.72, yard.z0 + 0.25], E(-0.22, 0, 0), 0.05);
  add("bolt", box(0.22, 0.2, 0.025), [wallX, 0.08, yard.z0 + 0.42], E(-0.22, 0, 0), 0.05);
  add("basket", new THREE.CylinderGeometry(0.26, 0.2, 0.18, 12, 1, true), [hx - 2.6, 0.09, stepZ + 0.1], E(0, 0, 0), 0.06);
  for (const [y, r] of [[0.03, 0.21], [0.1, 0.235], [0.18, 0.262]] as const) add("basket", new THREE.TorusGeometry(r, 0.014, 5, 18).rotateX(Math.PI / 2), [hx - 2.6, y, stepZ + 0.1], E(0, 0, 0), 0.12);
  for (let i = 0; i < 7; i++)
    add("veg", new THREE.IcosahedronGeometry(0.09, 0).scale(1, 0.6, 1.4), [hx - 2.6 + rnd() * 0.3, 0.17, stepZ + 0.1 + rnd() * 0.3], E(0, rnd() * 3, 0), 0.12);
  {
    // dây chạy dọc rào trái, không che mặt tiền nhà
    const { x, z0: za, z1: zb } = CLOTHESLINE;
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
    [1.75, 3],
    [2.3, 5],
    [3.4, 4],
    [4.2, 3],
    [5.1, 6],
  ] as const)
    for (let k = 0; k < n; k++) {
      // rải từ trên bờ xuống dốc: viên thấp nằm nửa chìm nửa nổi ở mép nước
      const [x, z] = at(a0 + k * 0.16 + rnd() * 0.05, -0.15 + Math.abs(rnd()) * 0.5);
      add("stone", new THREE.DodecahedronGeometry(0.15 + Math.abs(rnd()) * 0.34, 0).scale(1, 0.6, 1), [x, pondFloor(x, z) + 0.05, z], E(rnd(), rnd() * 3, rnd()), 0.15);
    }
  // Khóm sậy mọc sát mép nước
  for (const a0 of [1.6, 2.9, 3.9, 4.7, 5.9]) {
    if (nearDock(a0)) continue;
    // lá dài cong ra ngoài quanh gốc sậy, che chỗ thân cắm xuống bùn
    for (let k = 0; k < 16; k++) {
      const [x, z] = at(a0 + rnd() * 0.32, 0.05 + rnd() * 0.45);
      const h = 0.4 + Math.abs(rnd()) * 0.6;
      add("leaf", new THREE.ConeGeometry(0.035, h, 3).translate(0, h / 2, 0), [x, pondFloor(x, z) - 0.02, z], E(rnd() * 0.9, rnd() * 6, rnd() * 0.9), 0.2);
    }
    for (let k = 0; k < 9; k++) {
      const [x, z] = at(a0 + rnd() * 0.25, -0.2 + rnd() * 0.25);
      const h = 0.6 + Math.abs(rnd()) * 0.5;
      const y0 = pondFloor(x, z);
      const top = v(x + rnd() * 0.12, y0 + h, z + rnd() * 0.12);
      rod("culm", v(x, y0, z), top, 0.014);
      // bông cỏ nến nâu trên ngọn
      if (k % 2) add("rim", new THREE.CylinderGeometry(0.03, 0.03, 0.16, 6), top, E(0, 0, 0), 0.08);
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
  // Cầu ao: ván hở khe trên 2 đà dọc, 3 đôi cọc nhô khỏi mặt ván
  {
    const dir = v(-Math.cos(DOCK_A), 0, -Math.sin(DOCK_A)); // hướng vào tâm ao
    const [bx, bz] = at(DOCK_A, 0.6);
    const yaw = Math.atan2(dir.x, dir.z);
    for (let i = 0; i < 8; i++) add("rim", box(1.1 + rnd() * 0.08, 0.05, 0.27), [bx + dir.x * i * 0.32, 0.18, bz + dir.z * i * 0.32], E(0, yaw + rnd() * 0.03, 0), 0.16);
    for (const s of [-0.48, 0.48]) {
      const ox = Math.cos(yaw) * s,
        oz = -Math.sin(yaw) * s;
      for (const t of [0.1, 1.15, 2.2]) {
        const cx = bx + dir.x * t + ox, cz = bz + dir.z * t + oz;
        rod("rim", v(cx, pondFloor(cx, cz) - 0.1, cz), v(cx, 0.42, cz), 0.055);
        add("rope", new THREE.TorusGeometry(0.06, 0.016, 4, 8).rotateX(Math.PI / 2), [cx, 0.33, cz], E(0, 0, 0), 0.05);
      }
      rod("rim", v(bx + ox, 0.12, bz + oz), v(bx + dir.x * 2.3 + ox, 0.12, bz + dir.z * 2.3 + oz), 0.045);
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

  // Sân đất cấp 1: sỏi, cục đất và cọng rơm nổi hẳn lên mặt sân, dồn về hai mép, chừa lối mòn giữa sân.
  // Dựng sau cùng vì add() tiêu số ngẫu nhiên, chen lên trên sẽ xáo mọi thứ phía sau.
  if (houseLevel === 1)
    for (let i = 0; i < 70; i++) {
      const side = i % 2 ? 1 : -1;
      const x = hx + side * (1.3 + Math.sqrt(Math.abs(rnd()) * 2) * (yard.x1 - hx - 1.4)),
        z = yard.z0 + 1.6 + (rnd() + 0.5) * (yard.z1 - yard.z0 - 1.7),
        k = 0.018 + Math.abs(rnd()) * 0.05;
      if (i % 5 === 0) add("straw", box(0.16 + Math.abs(rnd()) * 0.2, 0.01, 0.014), [x, 0.012, z], E(0, rnd() * 6, 0), 0.15);
      else add(i % 3 ? "stone" : "soil", new THREE.DodecahedronGeometry(k, 0).scale(1.2, 0.65, 1), [x, k * 0.3, z], E(rnd() * 0.4, rnd() * 6, 0), 0.18);
    }

  return finish();
}
