// Dựng hạ tầng, 4 lớp Hồ Gươm, bồn hoa cúc/hồng thẻ ảnh, bụi dương xỉ đảo Tháp Rùa
// và toạ độ đặt cây thật (StreetTrees), đồ phố thật (buildStreetProp) + Tháp Rùa GLB của dự án.
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { h01, HANG_HANH_ORIGIN, HANG_HANH_SHORE } from "@avoria/game-config/hang-hanh";
import type { StreetTreeInstance, TreeKind } from "../../trees";
import { foliageBuilder } from "../nha-ong";
import { STONE_BENCH, type StreetPropId } from "../street-props";
import type { ShopOpening } from "./buildings";

const ROAD_Y = -0.15;
const ROADS = [
  { w: 7, d: 82, x: 0, z: -23 },
  { w: 116, d: 5.8, x: 0, z: 20.4 },
  { w: 70, d: 8, x: 0, z: -60 },
];
export const HANG_HANH_BINS = [
  [-36, 0, 26.2, 0],
  [-22, 0, 26.2, 0],
  [-8, 0, 26.2, 0],
  [6, 0, 26.2, 0],
  [20, 0, 26.2, 0],
  [34, 0, 26.2, 0],
  [-4.2, 0, 4.5, Math.PI / 2],
  [4.2, 0, -14.5, -Math.PI / 2],
] as const;

export function hangHanhFloor(x: number, z: number) {
  const localX = x - HANG_HANH_ORIGIN.x;
  const localZ = z - HANG_HANH_ORIGIN.y;
  return ROADS.some((road) => Math.abs(localX - road.x) < road.w / 2 && Math.abs(localZ - road.z) < road.d / 2)
    ? ROAD_Y
    : 0;
}

export interface PropPlacement {
  id: StreetPropId;
  position: [number, number, number];
  rotationY: number;
}

export interface BuiltEnvironment {
  asphalt: THREE.BufferGeometry;
  sidewalk: THREE.BufferGeometry;
  solidProps: THREE.BufferGeometry;
  emissiveProps: THREE.BufferGeometry;
  flowerCards: THREE.BufferGeometry;
  foliageCards: THREE.BufferGeometry;
  lakeWater: THREE.BufferGeometry;
  lakeGlints: THREE.BufferGeometry;
  treeGroups: { kind: TreeKind; instances: StreetTreeInstance[] }[];
  propPlacements: PropPlacement[];
  thapRuaPos: [number, number, number];
}

export function paint(g: THREE.BufferGeometry, hex: string) {
  const geo = g.index ? g.toNonIndexed() : g;
  const pos = geo.getAttribute("position");
  const c = new THREE.Color(hex);
  const cols = new Float32Array(pos.count * 3);
  for (let i = 0; i < cols.length; i += 3) c.toArray(cols, i);
  geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  geo.deleteAttribute("uv");
  return geo;
}

function worldUVPlane(w: number, d: number, cx: number, y: number, cz: number, tileM: number) {
  const g = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(cx, y, cz);
  const pos = g.getAttribute("position");
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = pos.getX(i) / tileM;
    uv[i * 2 + 1] = pos.getZ(i) / tileM;
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g.index ? g.toNonIndexed() : g;
}

export function buildHangHanhEnvironment(openings: readonly ShopOpening[]): BuiltEnvironment {
  const asphaltParts: THREE.BufferGeometry[] = [];
  const sidewalkParts: THREE.BufferGeometry[] = [];
  const solid: THREE.BufferGeometry[] = [];
  const emissive: THREE.BufferGeometry[] = [];
  const glints: THREE.BufferGeometry[] = [];
  const propPlacements: PropPlacement[] = [];
  const treesByKind = new Map<TreeKind, StreetTreeInstance[]>();

  // Hai builder thẻ ảnh alpha dùng chung atlas thật của dự án (props-atlas cho hoa cúc/hồng, foliage-atlas cho dương xỉ/hoa giấy)
  const flowerF = foliageBuilder(31);
  const foliageF = foliageBuilder(73);

  const pushTree = (kind: TreeKind, x: number, z: number, scale = 1, rotY = h01(`${kind}_${x}_${z}`) * Math.PI * 2, withBasin = false) => {
    let arr = treesByKind.get(kind);
    if (!arr) treesByKind.set(kind, (arr = []));
    arr.push({ position: [x, 0, z], scale, rotationY: rotY });
    if (withBasin) {
      // Bồn gốc cây bó vỉa đá + đất ẩm để thân cây mọc tự nhiên thay vì cắm thẳng xuống gạch
      addBox(x, 0.06, z, 1.35, 0.12, 1.35, "#8f8c82");
      addBox(x, 0.1, z, 1.12, 0.06, 1.12, "#4a3e30");
    }
  };

  const addBox = (
    cx: number,
    cy: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    hex: string,
    rotY = 0,
    into: THREE.BufferGeometry[] = solid,
  ) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rotY) g.rotateY(rotY);
    g.translate(cx, cy, cz);
    into.push(paint(g, hex));
  };
  const addCyl = (
    cx: number,
    cy: number,
    cz: number,
    rt: number,
    rb: number,
    h: number,
    hex: string,
    seg = 8,
    into: THREE.BufferGeometry[] = solid,
  ) => {
    into.push(paint(new THREE.CylinderGeometry(rt, rb, h, seg).translate(cx, cy, cz), hex));
  };

  // --- 1. MẶT ĐƯỜNG NHỰA (y = -0.15) & VẠCH KẺ ĐƯỜNG ---
  for (const road of ROADS) asphaltParts.push(worldUVPlane(road.w, road.d, road.x, ROAD_Y, road.z, 4));
  for (let z = -53; z < 15; z += 5.5) addBox(0, -0.144, z, 0.14, 0.01, 2.5, "#dbd6c8");
  for (let x = -48; x <= 48; x += 6.0) addBox(x, -0.144, 20.4, 2.8, 0.01, 0.14, "#dbd6c8");
  for (let x = -3.0; x <= 3.0; x += 0.75) addBox(x, -0.144, 17.0, 0.35, 0.01, 1.9, "#e0dbd0");

  // --- 2. VỈA HÈ, LÒNG 2 CON NGÕ & ĐƯỜNG DẠO VEN HỒ (y = 0) + BÓ VỈA 15 CM ---
  // Vỉa hè phố chính (dừng đúng mép đường ngang z = 17.5 để không thò góc ra lòng đường)
  sidewalkParts.push(worldUVPlane(2.8, 73.5, -4.9, 0, -19.25, 2.0));
  sidewalkParts.push(worldUVPlane(2.8, 73.5, 4.9, 0, -19.25, 2.0));
  // Vỉa hè Bắc dãy nhà ven hồ rộng 2,6 m (z = 14.9..17.5) đủ chỗ cho gánh hàng, xe hoa, bàn trà đá
  sidewalkParts.push(worldUVPlane(54, 2.6, -30.5, 0, 16.2, 2.0));
  sidewalkParts.push(worldUVPlane(54, 2.6, 30.5, 0, 16.2, 2.0));
  sidewalkParts.push(worldUVPlane(116, 4.6, 0, 0, 25.5, 2.0));
  sidewalkParts.push(worldUVPlane(31, 3.0, -21, 0.004, -22.6, 1.6));
  sidewalkParts.push(worldUVPlane(26, 2.8, 19, 0.004, -36.7, 1.6));
  addBox(-3.55, -0.07, -19.25, 0.18, 0.16, 73.5, "#8f8d84");
  addBox(3.55, -0.07, -19.25, 0.18, 0.16, 73.5, "#8f8d84");
  addBox(-30.5, -0.07, 17.55, 54, 0.16, 0.18, "#8f8d84");
  addBox(30.5, -0.07, 17.55, 54, 0.16, 0.18, "#8f8d84");
  addBox(0, -0.07, 23.25, 116, 0.16, 0.18, "#8f8d84");

  // --- 3. HỒ GƯƠM 4 LỚP (Kè đá đứng + Rêu + Lá trôi + Đảo Tháp Rùa GLB + Lake Glints) ---
  const WATER_Y = -0.22;
  const SHORE_Z = HANG_HANH_SHORE;
  const lakeWater = worldUVPlane(124, 68, 0, WATER_Y, SHORE_Z + 33, 6.0);

  for (let x = -56; x < 56; x += 1.5) {
    const shade = 0.48 + h01(`ke_${x}`) * 0.08;
    const c = new THREE.Color().setRGB(shade, shade * 0.99, shade * 0.95);
    addBox(x + 0.75, -0.15, SHORE_Z, 1.46, 0.88, 0.36, `#${c.getHexString()}`);
    addBox(x, -0.14, SHORE_Z + 0.185, 0.04, 0.86, 0.02, "#2f3134");
    addBox(x + 0.75, WATER_Y + 0.04, SHORE_Z + 0.186, 1.48, 0.16, 0.02, "#394f3d");
    if (h01(`moss_${x}`) < 0.65) {
      const mh = 0.12 + h01(`mh_${x}`) * 0.18;
      addBox(x + 0.75, WATER_Y + 0.12 + mh / 2, SHORE_Z + 0.19, 0.55 + h01(`mw_${x}`) * 0.6, mh, 0.02, "#455c39");
    }
  }
  addBox(0, 0.34, SHORE_Z, 114, 0.1, 0.48, "#b7b3a8");

  // Lá vàng lộc vừng rụng trôi sát bờ nước
  const leafCols = ["#c49a3a", "#9c6d30", "#7c562c", "#74923e"];
  for (let i = 0; i < 65; i++) {
    const lx = -50 + h01(`lf_x_${i}`) * 100;
    const lz = SHORE_Z + 0.4 + h01(`lf_z_${i}`) * 2.4;
    addBox(lx, WATER_Y + 0.015, lz, 0.16, 0.01, 0.08, leafCols[i % leafCols.length]!, h01(`lf_r_${i}`) * 6.28);
  }

  // Đảo Tháp Rùa (x = 4, z = 54): gò cỏ bo tròn mượt, viền đá kè thấp sát mặt nước, vài cụm dương xỉ bất đối xứng (Tháp Rùa load GLB thật)
  const IX = 4;
  const IZ = 54;
  addCyl(IX, 0.06, IZ, 7.4, 8.6, 0.56, "#5c7544", 28);
  addCyl(IX, 0.34, IZ, 5.2, 6.4, 0.12, "#657d4b", 24);
  // Đá hộc bo tròn nửa chìm đúng mép nước (không cắt nhọn lên mặt cỏ)
  for (let i = 0; i < 20; i++) {
    const ang = (i / 20) * Math.PI * 2 + h01(`ir_${i}`) * 0.22;
    const rad = 8.45 + h01(`id_${i}`) * 0.35;
    const r = 0.36 + h01(`iw_${i}`) * 0.28;
    solid.push(
      paint(
        new THREE.DodecahedronGeometry(r, 0)
          .scale(1.3, 0.58, 1.1)
          .rotateY(ang)
          .translate(IX + Math.cos(ang) * rad, WATER_Y + 0.06, IZ + Math.sin(ang) * rad),
        i % 2 ? "#706e67" : "#5c5b55",
      ),
    );
  }
  // Bụi dương xỉ & khóm cây tự nhiên ở 2 cánh đảo (chừa mặt trước hướng bờ để khoe trọn Tháp Rùa GLB)
  for (const [ang, dist, nFronds] of [
    [-0.35, 5.6, 12],
    [0.25, 5.8, 10],
    [2.75, 5.5, 12],
    [3.35, 5.7, 10],
    [1.35, 6.0, 14],
    [1.85, 5.9, 12],
  ] as const) {
    const cx = IX + Math.cos(ang) * dist;
    const cz = IZ + Math.sin(ang) * dist;
    const root = new THREE.Vector3(cx, 0.35, cz);
    for (let k = 0; k < nFronds; k++) {
      const a = (k / nFronds) * Math.PI * 2 + foliageF.rnd() * 0.5;
      foliageF.frond(root, a, 0.55 + foliageF.rnd() * 0.45, 0.75 + foliageF.rnd() * 0.45);
    }
  }

  // --- 4. CÂY THẬT DỰ ÁN + BỒN HOA CÚC/HỒNG THẺ ẢNH + GHẾ ĐÁ THẬT + CỘT ĐÈN VEN HỒ ---
  const lakeSpecies: TreeKind[] = ["willow", "locvung", "willow", "flamboyant", "willow", "banglang", "locvung"];
  const benchZ = SHORE_Z - 3.2;
  let lakeIdx = 0;
  for (let x = -46; x <= 46; x += 14) {
    const kind = lakeSpecies[lakeIdx++ % lakeSpecies.length]!;
    const scale = kind === "willow" ? 1.08 : kind === "locvung" ? 1.05 : 0.98;
    // Liễu rủ xoay nhẹ quanh hướng +Z để tán rủ mềm ra mặt hồ
    const rotY = kind === "willow" ? (h01(`lt_${x}`) - 0.5) * 0.5 : h01(`lt_${x}`) * Math.PI * 2;
    pushTree(kind, x, SHORE_Z - 1.25, scale, rotY, true);

    // Bồn hoa bó vỉa đá granite + khóm hoa cúc vàng/trắng & hồng đỏ dùng thẻ ảnh PROPS_ATLAS_URL
    const fx = x + 6.4;
    const fz = SHORE_Z - 2.35;
    addBox(fx, 0.13, fz, 3.6, 0.26, 1.35, "#9c988e");
    addBox(fx, 0.24, fz, 3.3, 0.08, 1.05, "#473b2c"); // đất ẩm
    for (let k = 0; k < 14; k++) {
      const bx = fx - 1.35 + (k % 7) * 0.45 + (flowerF.rnd() - 0.5) * 0.12;
      const bz = fz - 0.26 + Math.floor(k / 7) * 0.52 + (flowerF.rnd() - 0.5) * 0.12;
      const root = new THREE.Vector3(bx, 0.28, bz);
      const col = (k + Math.abs(x)) % 3; // hàng 1 của props-atlas: 0=cúc trắng, 1=cúc vàng, 2=hồng đỏ
      for (let c = 0; c < 4; c++) {
        const a = (c / 4) * Math.PI * 2 + flowerF.rnd() * 0.6;
        const dir = new THREE.Vector3(Math.cos(a) * 0.42, 1, Math.sin(a) * 0.42);
        flowerF.card(root, dir, 0.36 + flowerF.rnd() * 0.14, 0.32, 1, 0.15, new THREE.Vector3(bx, 0.18, bz), col);
      }
      // vài lá xanh nền từ foliage-atlas
      foliageF.frond(root, flowerF.rnd() * 6.28, 0.85, 0.34);
    }

    // Ghế đá mài thật của dự án (buildStreetProp "ghe-da") quay mặt ra hồ
    propPlacements.push({ id: STONE_BENCH, position: [x + 10.6, 0, benchZ], rotationY: 0 });

    // Cột đèn gang cổ ven hồ + 8 dải lakeGlints hướng ra giữa hồ
    const lx = x + 3.2;
    addStreetLamp(lx, SHORE_Z - 1.2, solid, emissive);
    for (let i = 0; i < 8; i++) {
      const f = i / 8;
      const dist = 1.6 + f * 10.5;
      const w = (0.6 - f * 0.42) * (0.8 + h01(`gw_${x}_${i}`) * 0.4);
      const l = 0.45 + h01(`gl_${x}_${i}`) * 0.35;
      const off = (h01(`go_${x}_${i}`) - 0.5) * 0.55;
      const g = new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2).translate(lx + off, WATER_Y + 0.025, SHORE_Z + dist);
      const intensity = 1 - f * 0.72;
      const col = new THREE.Color(1.0 * intensity, 0.62 * intensity, 0.22 * intensity);
      glints.push(paint(g, `#${col.getHexString()}`));
    }
  }
  for (const x of [-14.5, 13.5]) {
    propPlacements.push({ id: STONE_BENCH, position: [x, 0, benchZ], rotationY: 0 });
  }

  // Hàng cây cổ thụ ven bờ đối diện (z = 87..89): tán lớn xen kẽ đa/liễu/phượng/bàng che mềm chân dãy nhà xa
  const farSpecies: TreeKind[] = ["banyan", "willow", "flamboyant", "bang", "locvung", "banyan", "willow"];
  let farIdx = 0;
  for (let x = -54; x <= 54; x += 11) {
    const kind = farSpecies[farIdx++ % farSpecies.length]!;
    const jitterZ = (h01(`fz_${x}`) - 0.5) * 2.2;
    const scale = kind === "banyan" ? 1.35 : 1.45 + h01(`fs_${x}`) * 0.3;
    const rotY = kind === "willow" ? Math.PI + (h01(`fr_${x}`) - 0.5) * 0.5 : h01(`fr_${x}`) * Math.PI * 2;
    pushTree(kind, x + (h01(`fx_${x}`) - 0.5) * 2.5, 87.5 + jitterZ, scale, rotY);
  }

  // --- 5. CÂY PHỐ CỔ (SẤU, BÀNG, HOA SỮA), ĐÈN PHỐ, ĐÈN NGÕ & ĐỒ PHỐ THẬT ---
  for (let z = -48; z <= 8; z += 18) {
    if (z < -26 || z > -19) pushTree(z % 36 === 0 ? "bang" : "sau", -4.45, z, 0.85, undefined, true);
    if (z < -40 || z > -33) pushTree(z % 36 === 0 ? "hoasua" : "sau", 4.45, z + 9, 0.85, undefined, true);
    addStreetLamp(-4.1, z + 6, solid, emissive);
    addStreetLamp(4.1, z - 3, solid, emissive);
  }
  // Vài cụm hoa giấy (bougainvillea) rực rỡ ở góc phố & đầu ngõ
  pushTree("bougainvillea", -6.0, -20.6, 0.72, 0.6);
  pushTree("bougainvillea", 6.0, -34.8, 0.72, -1.2);
  pushTree("bougainvillea", -6.1, 13.8, 0.78, 0.4);

  // Dây đèn vàng giăng ngang trên cao trong Ngõ 42 & Ngõ Phở
  for (let x = -11; x >= -33; x -= 4.5) {
    addBox(x, 3.65, -22.6, 0.04, 0.04, 2.8, "#1f2024");
    addCyl(x, 3.45, -22.6, 0.12, 0.12, 0.22, "#ffcb6b", 6, emissive);
  }
  for (let x = 11; x <= 29; x += 4.5) {
    addBox(x, 3.65, -36.7, 0.04, 0.04, 2.6, "#1f2024");
    addCyl(x, 3.45, -36.7, 0.12, 0.12, 0.22, "#ffcb6b", 6, emissive);
  }

  addShopfrontProps(openings, { addBox, addCyl, foliage: foliageF, propPlacements });

  // Quán trà đá góc miệng Ngõ 42 (bàn 4 chân + ghế nhựa + ô che nắng)
  addTeaTable(-7.4, -20.3, 0, addBox, addCyl);
  addCyl(-7.4, 1.15, -20.3, 0.03, 0.03, 2.3, "#9c9e9f");
  addCyl(-7.4, 2.3, -20.3, 0.1, 1.35, 0.38, "#336e46", 8);

  const mergeAll = (arr: THREE.BufferGeometry[]) => {
    const out = mergeGeometries(arr);
    arr.forEach((g) => g.dispose());
    return out;
  };
  return {
    asphalt: mergeAll(asphaltParts),
    sidewalk: mergeAll(sidewalkParts),
    solidProps: mergeAll(solid),
    emissiveProps: mergeAll(emissive),
    flowerCards: flowerF.geometry(),
    foliageCards: foliageF.geometry(),
    lakeWater,
    lakeGlints: mergeAll(glints),
    treeGroups: [...treesByKind.entries()].map(([kind, instances]) => ({ kind, instances })),
    propPlacements,
    thapRuaPos: [IX, 0.38, IZ],
  };
}

function addStreetLamp(x: number, z: number, solid: THREE.BufferGeometry[], emissive: THREE.BufferGeometry[]) {
  solid.push(paint(new THREE.CylinderGeometry(0.14, 0.2, 0.5, 7).translate(x, 0.25, z), "#243028"));
  solid.push(paint(new THREE.CylinderGeometry(0.05, 0.08, 4.4, 7).translate(x, 2.2, z), "#2b3830"));
  solid.push(paint(new THREE.ConeGeometry(0.24, 0.22, 8).translate(x, 4.55, z), "#243028"));
  emissive.push(paint(new THREE.SphereGeometry(0.18, 8, 6).translate(x, 4.35, z), "#ffd994"));
}

/** Bộ bàn trà đá vỉa hè Hà Nội có mặt bàn + 4 chân riêng, phích/khay chén và 3 ghế nhựa 4 chân. */
function addTeaTable(
  cx: number,
  cz: number,
  yaw: number,
  addBox: (cx: number, cy: number, cz: number, w: number, h: number, d: number, hex: string, rotY?: number) => void,
  addCyl: (cx: number, cy: number, cz: number, rt: number, rb: number, h: number, hex: string, seg?: number) => void,
) {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const pt = (lx: number, lz: number): [number, number] => [cx + lx * cos + lz * sin, cz - lx * sin + lz * cos];
  // Bàn gỗ thấp 4 chân
  addBox(cx, 0.42, cz, 0.62, 0.04, 0.44, "#7c5434", yaw);
  for (const [lx, lz] of [[-0.26, -0.17], [0.26, -0.17], [-0.26, 0.17], [0.26, 0.17]] as const) {
    const [px, pz] = pt(lx, lz);
    addBox(px, 0.2, pz, 0.04, 0.4, 0.04, "#5c3c24", yaw);
  }
  // Phích Rạng Đông + khay chén trà đá
  const [tx, tz] = pt(-0.16, -0.05);
  addCyl(tx, 0.56, tz, 0.055, 0.06, 0.24, "#b82d24", 8);
  addCyl(tx, 0.69, tz, 0.035, 0.045, 0.04, "#e8e3d6", 8);
  const [kx, kz] = pt(0.1, 0.04);
  addBox(kx, 0.45, kz, 0.24, 0.02, 0.18, "#3e5946", yaw);
  for (const [gx, gz] of [[0.04, 0.02], [0.14, 0.02], [0.09, 0.09]] as const) {
    const [gxW, gzW] = pt(gx, gz);
    addCyl(gxW, 0.49, gzW, 0.024, 0.02, 0.06, "#dbe8d8", 6);
  }
  // 3 ghế nhựa thấp 4 chân xung quanh bàn
  for (const [sx, sz, col] of [[-0.5, 0.04, "#c9352b"], [0.5, -0.02, "#2c64b0"], [0.02, 0.44, "#c9352b"]] as const) {
    const [gx, gz] = pt(sx, sz);
    addBox(gx, 0.27, gz, 0.26, 0.035, 0.26, col, yaw);
    for (const [lx, lz] of [[-0.1, -0.1], [0.1, -0.1], [-0.1, 0.1], [0.1, 0.1]] as const) {
      const [legX, legZ] = pt(sx + lx, sz + lz);
      addBox(legX, 0.13, legZ, 0.03, 0.26, 0.03, col, yaw);
    }
  }
}

type BoxFn = (cx: number, cy: number, cz: number, w: number, h: number, d: number, hex: string, rotY?: number) => void;
type CylFn = (cx: number, cy: number, cz: number, rt: number, rb: number, h: number, hex: string, seg?: number) => void;
export interface ShopfrontKit {
  addBox: BoxFn;
  addCyl: CylFn;
  foliage: ReturnType<typeof foliageBuilder>;
  propPlacements: PropPlacement[];
}

/** Đồ vỉa hè trước từng cửa tiệm (cờ, trà đá, gánh hàng, xe hoa, xe bánh mì, chậu dương xỉ); dùng chung cho phố cổ trên bản đồ. */
export function addShopfrontProps(openings: readonly ShopOpening[], kit: ShopfrontKit) {
  // Tiểu cảnh vỉa hè dùng đồ phố thật của dự án (ganh-hang, xe-dap-hoa, xe-banh-mi) + bàn trà đá & cờ đỏ
  const { addBox, addCyl, foliage: foliageF, propPlacements } = kit;
  openings.forEach((op, idx) => {
    const nx = Math.sin(op.yaw);
    const nz = Math.cos(op.yaw);
    const tx = nz;
    const tz = -nx;
    const at = (along: number, out: number): [number, number] => [op.x + tx * along + nx * out, op.z + tz * along + nz * out];

    if (!op.alley && h01(`flg_${idx}`) < 0.28) {
      const [fx, fz] = at(op.w * 0.35, 0.45);
      addBox(fx, 3.7, fz, 0.85, 0.56, 0.03, "#d4261c", op.yaw + 0.35);
      addBox(fx, 3.7, fz, 0.22, 0.22, 0.04, "#ffd22e", op.yaw + 0.35);
    }

    const r = h01(`prop_${idx}`);
    if (op.alley) {
      // Trong ngõ nhỏ: chậu gốm + dương xỉ thật sát mép tường
      if (r < 0.45) {
        const [px, pz] = at(0.4, 0.34);
        addCyl(px, 0.17, pz, 0.18, 0.13, 0.34, "#a65c3a");
        const root = new THREE.Vector3(px, 0.34, pz);
        for (let k = 0; k < 6; k++) foliageF.frond(root, (k / 6) * Math.PI * 2 + r, 0.6, 0.42);
      }
      return;
    }

    const mode = idx % 5;
    if (mode === 0 && op.isShop) {
      // Quán trà đá vỉa hè gọn trong vỉa hè (out = 1.0 m): bàn gỗ 4 chân, ấm trà + chén, 3 ghế nhựa Song Long 4 chân
      const [cx, cz] = at(0, 1.0);
      addTeaTable(cx, cz, op.yaw, addBox, addCyl);
    } else if (mode === 1 && r < 0.6) {
      const [gx, gz] = at(-0.1, 1.15);
      propPlacements.push({ id: "ganh-hang", position: [gx, 0, gz], rotationY: op.yaw + 0.15 });
    } else if (mode === 2 && r < 0.55) {
      const [bx, bz] = at(0.1, 1.2);
      propPlacements.push({ id: "xe-dap-hoa", position: [bx, 0, bz], rotationY: op.yaw + Math.PI / 2 + 0.1 });
    } else if (mode === 3 && r < 0.45) {
      const [mx, mz] = at(0, 1.05);
      propPlacements.push({ id: "xe-banh-mi", position: [mx, 0, mz], rotationY: op.yaw });
    } else if (r < 0.45) {
      // Chậu gốm đất nung trồng dương xỉ thật sát tường thay cho khối hộp thùng rác thô
      const [px, pz] = at(0.55, 0.52);
      addCyl(px, 0.2, pz, 0.24, 0.17, 0.4, "#a65c3a", 10);
      addCyl(px, 0.4, pz, 0.26, 0.25, 0.05, "#8f4a2c", 10);
      const root = new THREE.Vector3(px, 0.41, pz);
      for (let k = 0; k < 7; k++) foliageF.frond(root, (k / 7) * Math.PI * 2 + r, 0.62, 0.48);
    }
  });

}
