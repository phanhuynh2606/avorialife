// Căn nhà đinh "Nhà ống phố cổ" dựng bằng code theo bảng 4 góc docs/references/landmark-houses/01-nha-ong-pho-co-sheet.png.
// Gốc toạ độ: giữa chân mặt tiền; mặt tiền hướng +Z, thân nhà lùi về -Z. Rộng 4 m, sâu 12 m, 3 tầng.
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { attribute, mix, positionLocal, smoothstep, texture, vec3 } from "three/tsl";

const C = {
  wall: "#d6ad45",
  wallLight: "#e3c46c",
  stain: "#a8924e",
  moss: "#6b7438",
  brick: "#a8573a",
  party: "#c9bfab",
  green: "#3f6b4c",
  greenDark: "#2c4d37",
  shutter: "#5b8061",
  roof: "#a4472e",
  roofDark: "#7f3522",
  iron: "#262422",
  step: "#9c9a94",
  tile: "#a86a4a",
  inner: "#e8e2d4",
  shelf: "#6e5a44",
  counter: "#b8bcbe",
  stool: "#d0222a",
  pot: "#a75a3a",
  leaf: "#4d7a34",
  flower: "#d6458a",
  vent: "#3a3226",
  dark: "#2a2622",
} as const;
const GOODS = ["#d9452b", "#f2b01e", "#2f78c4", "#3c9a4a", "#f4f1ea", "#e0782a"];

/** Kích thước chính (m) — dùng chung cho đặt lô và chọn mức chi tiết. */
export const NHA_ONG = { width: 4, depth: 12, eave: 9.6, ridge: 11.2 } as const;
/** Bề ngang/sâu chuẩn mỗi mẫu (m) để co giãn theo lô; biệt thự Pháp chiếm lô rộng. */
export const NHA_ONG_SIZE: Record<NhaOngVariant, { width: number; depth: number }> = {
  "pho-co": { width: 4, depth: 12 },
  "quan-pho": { width: 4, depth: 12 },
  "tap-hoa": { width: 4, depth: 14 },
  phap: { width: 8, depth: 12 },
  "goi-dau": { width: 4, depth: 12 },
};

// Kênh alpha của vertex color = mức phong hoá: vữa mặt tiền 1, tường bên 0.4 (ố nhẹ như ảnh mẫu), ngói 0.5; rêu chân tường khi > 0.3
const WALLS = {
  "pho-co": { wall: "#d6ad45", light: "#e3c46c" },
  "quan-pho": { wall: "#dccb98", light: "#e9dcb4" },
  "tap-hoa": { wall: "#a9c6dc", light: "#d9e6ee" },
  phap: { wall: "#e2b93e", light: "#f1e6c8" },
  // Tiệm gội đầu (Notion 28.6 mục 9b) theo bảng 4 góc docs/references/landmark-houses/05-tiem-goi-dau-sheet.webp
  "goi-dau": { wall: "#e8d6a6", light: "#f2e7c6" },
} as const;
export type NhaOngVariant = keyof typeof WALLS;
const WEATHER: Record<string, number> = {
  ...Object.fromEntries(Object.values(WALLS).flatMap((w) => [[w.wall, 1], [w.light, 1]])),
  "#7e8790": 0.5,
  [C.wall]: 1, [C.wallLight]: 1, [C.party]: 0.4, [C.stain]: 1, [C.roof]: 0.5, [C.roofDark]: 0.5 };

export function tinted(g: THREE.BufferGeometry, color: string) {
  const geo = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(color);
  const w = WEATHER[color] ?? 0;
  const colors = new Float32Array(geo.getAttribute("position").count * 4);
  for (let i = 0; i < colors.length; i += 4) {
    c.toArray(colors, i);
    colors[i + 3] = w;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 4));
  geo.deleteAttribute("uv");
  return geo;
}

/** UV chiếu hộp theo mét thật (2,5 m/ô) để vân vữa không giãn dù khối to hay nhỏ. */
function boxUV(geo: THREE.BufferGeometry) {
  const p = geo.getAttribute("position"),
    n = geo.getAttribute("normal");
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)),
      ay = Math.abs(n.getY(i)),
      az = Math.abs(n.getZ(i));
    const [u, v] = ay > ax && ay > az ? [p.getX(i), p.getZ(i)] : ax > az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)];
    uv[i * 2] = u / 2.5;
    uv[i * 2 + 1] = v / 2.5;
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

const hash = (x: number, y: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
};
// value noise lặp liền mạch theo chu kỳ p ô
function vnoise(x: number, y: number, p: number) {
  const xi = Math.floor(x),
    yi = Math.floor(y);
  const fx = x - xi,
    fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx),
    sy = fy * fy * (3 - 2 * fy);
  const h = (a: number, b: number) => hash(((a % p) + p) % p, ((b % p) + p) % p);
  const top = h(xi, yi) + (h(xi + 1, yi) - h(xi, yi)) * sx;
  const bot = h(xi, yi + 1) + (h(xi + 1, yi + 1) - h(xi, yi + 1)) * sx;
  return top + (bot - top) * sy;
}

let weatherTex: THREE.DataTexture | undefined;
/** Texture phong hoá dùng chung mọi nhà đinh: RGB = hệ số nhân màu (loang ố, vệt chảy, mảng bong lộ gạch), A = mặt nạ rêu. */
export function nhaOngWeatherTexture() {
  if (weatherTex) return weatherTex;
  const S = 512;
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const u = x / S,
        v = y / S;
      const fbm = vnoise(u * 6, v * 6, 6) * 0.5 + vnoise(u * 14, v * 14, 14) * 0.3 + vnoise(u * 40, v * 40, 40) * 0.2;
      // vệt chảy dọc: nhiễu kéo dài theo trục đứng
      const streak = vnoise(u * 28, v * 3, 28) > 0.72 ? 0.12 : 0;
      // mảng bong nhỏ, thưa; viền quanh mảng tối hơn như vữa vỡ
      const pn = vnoise(u * 8 + 3.1, v * 8 + 1.7, 8) * 0.8 + vnoise(u * 30, v * 30, 30) * 0.2;
      const peel = pn > 0.8;
      const rim = pn > 0.76 && !peel;
      let r: number, g: number, b: number;
      if (peel) {
        // gạch thẻ 22×6,5 cm lộ ra, mạch vữa sáng
        const by = Math.floor(v * 2.5 / 0.065),
          bx = (u * 2.5 + (by % 2) * 0.11) / 0.22;
        const mortar = (v * 2.5) % 0.065 < 0.01 || bx % 1 < 0.05;
        const tone = 0.85 + hash(Math.floor(bx), by) * 0.15;
        [r, g, b] = mortar ? [0.8, 0.76, 0.68] : [0.82 * tone, 0.5 * tone, 0.4 * tone];
      } else {
        // ố loang đậm theo fbm, mảng ẩm tối ở vùng fbm cao
        const damp = fbm > 0.62 ? (fbm - 0.62) * 1.2 : 0;
        const k = 1.12 - fbm * 0.5 - streak - damp - (rim ? 0.18 : 0);
        [r, g, b] = [k, k * 0.98, k * 0.93];
      }
      const i = (y * S + x) * 4;
      data[i] = Math.min(255, r * 235);
      data[i + 1] = Math.min(255, g * 235);
      data[i + 2] = Math.min(255, b * 235);
      data[i + 3] = vnoise(u * 9, v * 9, 9) * 255;
    }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return (weatherTex = t);
}

/** Vật liệu khối chính: màu đỉnh × phong hoá theo kênh alpha, rêu loang từ chân tường lên ~1 m. */
export function createNhaOngMaterial() {
  const tex = texture(nhaOngWeatherTexture());
  const vc = attribute<"vec4">("color", "vec4");
  const weathered = mix(vec3(1), tex.rgb.mul(1.09), vc.a);
  const mossLine = smoothstep(1.1, 0.15, positionLocal.y.add(tex.a.mul(0.6)));
  const moss = mix(vec3(1), vec3(0.55, 0.6, 0.36), mossLine.mul(vc.a.greaterThan(0.3).select(1, 0)));
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.88 });
  m.colorNode = vc.rgb.mul(weathered).mul(moss);
  return m;
}

/** Đường dẫn atlas lá 3×3 (hàng: lá hoa giấy, cụm hoa giấy, lá dương xỉ), nền trong suốt. */
export const FOLIAGE_ATLAS_URL = "/textures/foliage-atlas.webp";

/** Dựng thẻ lá cong (dải 3 đoạn) gắn tại cuống; pháp tuyến pha giữa mặt thẻ và hướng toả ra từ tâm tán để khỏi lộ mặt phẳng. */
export function foliageBuilder(seed = 11) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const pos: number[] = [],
    nor: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  // kind: 0 lá, 1 hoa, 2 dương xỉ — hàng tương ứng trong atlas
  // col bỏ trống = chọn ngẫu nhiên 1 trong 3 biến thể của hàng
  const strip = (root: THREE.Vector3, dir: THREE.Vector3, len: number, width: number, kind: number, droop: number, crown: THREE.Vector3, col = Math.floor(rnd() * 3)) => {
    const u0 = col / 3 + 0.005,
      u1 = (col + 1) / 3 - 0.005;
    const vTop = 1 - kind / 3 - 0.005,
      vBot = 1 - (kind + 1) / 3 + 0.005;
    const d = dir.clone().normalize();
    const side = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : up).normalize();
    side.applyAxisAngle(d, (rnd() - 0.5) * 1.2);
    const base = pos.length / 3;
    for (let k = 0; k <= 3; k++) {
      const t = k / 3;
      const c = root.clone().addScaledVector(d, len * t).addScaledVector(up, -droop * len * t * t);
      for (const e of [-0.5, 0.5]) {
        const p = c.clone().addScaledVector(side, e * width);
        pos.push(p.x, p.y, p.z);
        const face = new THREE.Vector3().crossVectors(side, d).normalize();
        const n = p.clone().sub(crown).normalize().multiplyScalar(0.65).addScaledVector(face, 0.35).normalize();
        nor.push(n.x, n.y, n.z);
        uv.push(e < 0 ? u0 : u1, vBot + (vTop - vBot) * t);
      }
    }
    for (let k = 0; k < 3; k++) {
      const a = base + k * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  };
  return {
    rnd,
    card: strip,
    /** lá/hoa rải dọc cành từ t0 tới ngọn, hướng toả ra ngoài cành */
    alongCurve(curve: THREE.Curve<THREE.Vector3>, count: number, kind: number, size: number, t0: number, droop: number) {
      const crown = curve.getPoint(0.4);
      for (let i = 0; i < count; i++) {
        const t = t0 + ((1 - t0) * (i + rnd() * 0.8)) / count;
        const p = curve.getPoint(Math.min(t, 1));
        const tan = curve.getTangent(Math.min(t, 1));
        const out = new THREE.Vector3(rnd() - 0.5, rnd() * 0.6, rnd() - 0.5).normalize().addScaledVector(tan, 0.6);
        strip(p, out, size * (0.8 + rnd() * 0.4), size * (kind === 1 ? 0.9 : 0.55), kind, droop * 0.3, crown);
      }
    },
    /** lá dương xỉ mọc từ gốc chậu, nghiêng ra ngoài rồi rủ */
    frond(root: THREE.Vector3, angle: number, tilt: number, len: number) {
      const dir = new THREE.Vector3(Math.sin(angle) * Math.sin(tilt), Math.cos(tilt), Math.cos(angle) * Math.sin(tilt));
      strip(root, dir, len, 0.38, 2, 0.3, root.clone().add(new THREE.Vector3(0, 0.15, 0)));
    },
    geometry() {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      return g;
    },
  };
}

const cardMats = new Map<string, THREE.MeshStandardMaterial>();
/** Vật liệu thẻ ảnh dùng chung theo atlas: alpha test (không sort trong suốt), 2 mặt. */
export function createFoliageMaterial(url = FOLIAGE_ATLAS_URL) {
  let m = cardMats.get(url);
  if (m) return m;
  const map = new THREE.TextureLoader().load(url);
  map.colorSpace = THREE.SRGBColorSpace;
  m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.7 });
  cardMats.set(url, m);
  return m;
}

/** Trả về 4 lưới: khối chính (vertex color), kính tủ, đèn tuýp phát sáng, thẻ lá — 4 draw call cho cả căn. */
// Hình dựng 1 lần mỗi mẫu rồi dùng chung: gắn lại component (đổi scene, đổi đồ hoạ) không phải ghép lại hàng nghìn khối
const buildNhaOngGeometryCache = new Map<NhaOngVariant, ReturnType<typeof buildNhaOngGeometryRaw>>();
export function buildNhaOngGeometry(variant: NhaOngVariant = "pho-co") {
  let g = buildNhaOngGeometryCache.get(variant);
  if (!g) buildNhaOngGeometryCache.set(variant, (g = buildNhaOngGeometryRaw(variant)));
  return g;
}

/**
 * Lòng tiệm gội đầu tầng trệt (gốc giữa chân mặt tiền, lòng tiệm z ∈ [RZ, -0.25], sàn y = 0,24):
 * ghế gội ngả lưng + bồn sứ sát tường hậu, gương, kệ dầu gội + khăn, đồng hồ, dương xỉ treo, xe đẩy dụng cụ.
 */
function buildSalonInterior(box: BoxFn, add: (g: THREE.BufferGeometry, color: string) => void, foliage: THREE.BufferGeometry[], W: number, RZ: number) {
  const F = 0.24;
  const LEATHER = "#94583c", LEATHER_DARK = "#6a3a26", CERAMIC = "#f4f2ec", CHROME = "#b9bec2", WOOD = "#8a5a32";
  // Tường trong vữa be ấm (lớp áp lên tường chung xám) cho lòng tiệm sáng như ảnh mẫu
  box(-W + 0.1, W - 0.1, F, 3.35, RZ + 0.001, RZ + 0.012, "#ead3a8");
  for (const s of [-1, 1]) box(s * (W - 0.1) - (s > 0 ? 0.012 : 0), s * (W - 0.1) + (s < 0 ? 0.012 : 0), F, 3.35, RZ, -0.25, "#e3c99a");
  // Bồn gội sát tường hậu bên trái: chân đen + chậu sứ (nửa cầu) + vòi inox cắm tường
  const bx = -0.75, bz = RZ + 0.32;
  box(bx - 0.2, bx + 0.2, F, F + 0.72, bz - 0.2, bz + 0.2, "#3b2f2a");
  add(new THREE.SphereGeometry(0.3, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(0.9, 0.55, 0.8).translate(bx, F + 0.98, bz), CERAMIC);
  add(new THREE.CylinderGeometry(0.29, 0.29, 0.05, 16).scale(1, 1, 0.85).translate(bx, F + 0.98, bz), CERAMIC);
  add(new THREE.CylinderGeometry(0.02, 0.02, 0.32, 6).translate(bx, F + 1.16, RZ + 0.06), CHROME);
  add(new THREE.CylinderGeometry(0.018, 0.018, 0.18, 6).rotateX(Math.PI / 2).translate(bx, F + 1.31, RZ + 0.14), CHROME);
  // Ghế gội nằm ngang dọc tường hậu: đệm da dày bo tròn, lưng ngả đầu kê vào mép bồn (trái), gác chân sang phải
  const cz = bz + 0.18, c0 = bx + 0.32;
  const cushion = (w: number, h: number, d: number, x: number, y: number, rz: number) =>
    add(new THREE.CapsuleGeometry(h / 2, w - h, 4, 10).rotateZ(Math.PI / 2).scale(1, 1, d / h).rotateZ(rz).translate(x, y, cz), LEATHER);
  box(c0 + 0.2, c0 + 0.9, F, F + 0.28, cz - 0.24, cz + 0.24, LEATHER_DARK);
  cushion(0.85, 0.26, 0.62, c0 + 0.52, F + 0.42, 0);
  cushion(0.72, 0.24, 0.58, c0 + 0.0, F + 0.7, -0.6);
  cushion(0.62, 0.2, 0.54, c0 + 1.12, F + 0.38, -0.3);
  for (const s of [-1, 1]) add(new THREE.CapsuleGeometry(0.06, 0.45, 4, 8).rotateZ(Math.PI / 2).translate(c0 + 0.42, F + 0.64, cz + s * 0.33), LEATHER_DARK);
  // Gương khung gỗ bo tròn phía trên bồn
  box(bx - 0.36, bx + 0.36, F + 1.3, F + 1.95, RZ + 0.012, RZ + 0.05, WOOD);
  box(bx - 0.3, bx + 0.3, F + 1.36, F + 1.89, RZ + 0.05, RZ + 0.06, "#cfe2e4");
  // Kệ gỗ treo tường hậu bên phải: hàng chai dầu gội nhiều màu trên, khăn gấp xếp chồng dưới
  const sx0 = 0.55, sx1 = 1.55;
  for (const y of [F + 1.15, F + 1.55]) box(sx0, sx1, y, y + 0.04, RZ, RZ + 0.28, WOOD);
  ["#e98fb0", "#b48ad8", "#f2c94c", "#7cc47a", "#5fb8c0", "#e98fb0"].forEach((c, i) =>
    add(new THREE.CylinderGeometry(0.05, 0.055, 0.26, 8).translate(sx0 + 0.1 + i * 0.16, F + 1.72, RZ + 0.14), c));
  ["#f3eadb", "#e7a6c1", "#c7a6e0"].forEach((c, i) => box(sx0 + 0.08, sx1 - 0.08, F + 1.19 + i * 0.075, F + 1.26 + i * 0.075, RZ + 0.04, RZ + 0.24, c));
  // Đồng hồ treo tường: mặt trắng viền nâu + 2 kim
  // (dưới mép cửa cuốn kéo nửa 2,05 m để nhìn thấy từ phố)
  const kx = 0.1, ky = F + 1.62;
  add(new THREE.CylinderGeometry(0.15, 0.15, 0.04, 16).rotateX(Math.PI / 2).translate(kx, ky, RZ + 0.03), "#6b4a2c");
  add(new THREE.CylinderGeometry(0.12, 0.12, 0.02, 16).rotateX(Math.PI / 2).translate(kx, ky, RZ + 0.055), "#fbf8f0");
  box(kx - 0.01, kx + 0.01, ky, ky + 0.09, RZ + 0.066, RZ + 0.07, "#2a2622");
  box(kx, kx + 0.07, ky - 0.01, ky + 0.01, RZ + 0.066, RZ + 0.07, "#2a2622");
  // Dương xỉ treo trần góc trái: dây + chậu + chùm lá rủ
  const fx = -1.3, fz = -0.9, fy = F + 1.72;
  box(fx - 0.006, fx + 0.006, fy + 0.09, 3.35, fz - 0.006, fz + 0.006, "#6b5a44");
  add(new THREE.CylinderGeometry(0.15, 0.11, 0.18, 10).translate(fx, fy, fz), "#b4643a");
  const leaf = foliageBuilder(23);
  // lá vươn ra rồi rủ xuống quanh miệng chậu (tilt > π/2 = chúc xuống)
  for (let i = 0; i < 10; i++) leaf.frond(new THREE.Vector3(fx, fy + 0.06, fz), (i / 10) * Math.PI * 2, 1.2 + (i % 3) * 0.35, 0.5);
  foliage.push(leaf.geometry());
  // Xe đẩy inox 2 tầng bên trái ghế: chai xịt + khăn tím
  const tx = -1.4, tz = -1.9;
  for (const y of [F + 0.35, F + 0.85]) box(tx - 0.22, tx + 0.22, y, y + 0.03, tz - 0.18, tz + 0.18, CHROME);
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const)
    box(tx + dx * 0.2 - 0.012, tx + dx * 0.2 + 0.012, F, F + 0.9, tz + dz * 0.16 - 0.012, tz + dz * 0.16 + 0.012, CHROME);
  add(new THREE.CylinderGeometry(0.04, 0.045, 0.2, 8).translate(tx - 0.08, F + 0.98, tz), "#e7e2f2");
  add(new THREE.CylinderGeometry(0.035, 0.04, 0.16, 8).translate(tx + 0.08, F + 0.96, tz - 0.04), "#3a3a3a");
  box(tx + 0.16, tx + 0.21, F + 0.45, F + 0.88, tz - 0.12, tz + 0.12, "#c7a6e0");
  // nền gạch hồng nhạt khác tạp hoá cho lòng tiệm sáng
  box(-W + 0.1, W - 0.1, F, F + 0.005, RZ, -0.25, "#d9a28c");
}

function buildNhaOngGeometryRaw(variant: NhaOngVariant = "pho-co") {
  if (variant === "phap") return buildVillaGeometry();
  const pho = variant === "quan-pho",
    taphoa = variant === "tap-hoa",
    salon = variant === "goi-dau";
  const wall = WALLS[variant].wall,
    wallLight = WALLS[variant].light;
  const EAVE = taphoa ? 13.2 : NHA_ONG.eave;
  const D = taphoa ? 14 : NHA_ONG.depth;
  const solid: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const glow: THREE.BufferGeometry[] = [];
  const foliage: THREE.BufferGeometry[] = [];
  const W = NHA_ONG.width / 2;
  // hộp theo cận min/max để đọc thẳng toạ độ từ bản vẽ
  const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: string, into = solid) =>
    into.push(tinted(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), color));
  const add = (g: THREE.BufferGeometry, color: string) => solid.push(tinted(g, color));

  // Thân: 2 tường chung + tường hậu (vữa xám, rêu chân tường)
  for (const s of [-1, 1]) {
    box(s * W - 0.1, s * W + 0.1, 0, EAVE, -D, -0.25, C.party);
    box(s * W - 0.11, s * W + 0.11, 0, 0.45, -D, -0.25, "#8e8a62");
  }
  box(-W, W, 0, EAVE, -D - 0.2, -D, C.party);

  // Bậc tam cấp + vỉa hè trước cửa
  box(-W - 0.2, W + 0.2, 0, 0.2, 0, 0.75, C.step);
  box(-W - 0.2, W + 0.2, 0, 0.1, 0.75, 1.25, C.step);

  // Mặt tiền tầng trệt: 2 trụ + lanh tô quanh cửa 2,7 m
  const OX = 1.35,
    OY = 2.8,
    FZ = -0.25;
  box(-W, -OX, 0.2, 3.6, FZ, 0, wall);
  box(OX, W, 0.2, 3.6, FZ, 0, wall);
  box(-OX, OX, OY, 3.6, FZ, 0, wall);
  // rêu + mảng vữa bong lộ gạch ở chân trụ
  for (const s of [-1, 1]) {
    box(s > 0 ? OX : -W, s > 0 ? W : -OX, 0.2, 0.75, 0.001, 0.012, C.moss);
    box(s * 1.65 - 0.14, s * 1.65 + 0.14, 1.6, 1.95, 0.001, 0.014, C.brick);
  }

  // Lòng cửa hàng nhìn xuyên: nền gạch, trần, tường trong, cửa sau
  const RZ = -3.6;
  box(-W + 0.1, W - 0.1, 0.2, 0.24, RZ, FZ, C.tile);
  box(-W + 0.1, W - 0.1, 3.35, 3.4, RZ, FZ, C.inner);
  box(-W + 0.1, W - 0.1, 0.24, 3.35, RZ - 0.1, RZ, C.inner);
  // cửa sau gỗ; tiệm gội bỏ để tường hậu treo gương + kệ
  if (!salon) box(-0.45, 0.45, 0.24, 2.3, RZ + 0.001, RZ + 0.03, C.shelf);
  if (!pho) {
  if (salon) buildSalonInterior(box, add, foliage, W, RZ);
  else {
  // kệ hàng 2 bên + kệ sau, mỗi tầng kệ xếp hộp màu
  const shelf = (x0: number, x1: number, z0: number, z1: number) => {
    for (let k = 0; k < 4; k++) {
      const y = 0.45 + k * 0.6;
      box(x0, x1, y, y + 0.04, z0, z1, C.shelf);
      const across = x1 - x0 > z1 - z0;
      const len = across ? x1 - x0 : z1 - z0;
      for (let i = 0; i < Math.floor(len / 0.22); i++) {
        const t = (across ? x0 : z0) + 0.04 + i * 0.22;
        const h = 0.18 + ((i * 7 + k * 3) % 4) * 0.06;
        const col = GOODS[(i + k * 2) % GOODS.length]!;
        if (across) box(t, t + 0.16, y + 0.04, y + 0.04 + h, z0 + 0.04, z1 - 0.04, col);
        else box(x0 + 0.04, x1 - 0.04, y + 0.04, y + 0.04 + h, t, t + 0.16, col);
      }
    }
  };
  shelf(-W + 0.1, -W + 0.5, RZ + 0.2, -0.6);
  shelf(W - 0.5, W - 0.1, RZ + 0.2, -0.6);
  shelf(-1.4, -0.55, RZ + 0.05, RZ + 0.4);
  shelf(0.55, 1.4, RZ + 0.05, RZ + 0.4);
  // tủ kính bán hàng: khung inox + kính + hàng bày trong tủ
  box(-0.95, 0.35, 0.24, 0.32, -1.6, -1.05, C.counter);
  box(-0.95, 0.35, 1.08, 1.12, -1.6, -1.05, C.counter);
  for (const [x, z] of [[-0.95, -1.05], [0.35, -1.05], [-0.95, -1.6], [0.35, -1.6]] as const)
    box(x - 0.025, x + 0.025, 0.24, 1.12, z - 0.025, z + 0.025, C.counter);
  for (let i = 0; i < 5; i++) box(-0.88 + i * 0.25, -0.7 + i * 0.25, 0.32, 0.5, -1.5, -1.15, GOODS[i]!);
  for (let i = 0; i < 5; i++) {
    const x = -0.82 + i * 0.25;
    solid.push(tinted(new THREE.CylinderGeometry(0.07, 0.07, 0.2, 8).translate(x, 1.22, -1.3), "#e9d6a0"));
    solid.push(tinted(new THREE.CylinderGeometry(0.075, 0.075, 0.04, 8).translate(x, 1.34, -1.3), C.stool));
  }
  box(-0.95, 0.35, 0.32, 1.08, -1.06, -1.04, C.counter, glass);
  box(-0.95, 0.35, 0.32, 1.08, -1.61, -1.59, C.counter, glass);
  }
  // đèn tuýp trên trần
  box(-0.65, 0.65, 3.3, 3.35, -1.25, -1.15, C.inner);
  box(-0.6, 0.6, 3.26, 3.3, -1.23, -1.17, "#ffffff", glow);

  if (!pho) {
  // Cửa cuốn kéo nửa: hộp cuốn + lá cuốn có gân ngang
  const shutterCol = taphoa ? "#b9bcbf" : salon ? "#8fc2a8" : C.shutter;
  box(-OX - 0.05, OX + 0.05, OY - 0.05, OY + 0.28, 0, 0.18, shutterCol);
  box(-OX, OX, 2.05, OY, -0.04, 0.0, shutterCol);
  for (let y = 2.1; y < OY; y += 0.09) box(-OX, OX, y, y + 0.025, 0, 0.015, C.greenDark);
  for (const s of [-1, 1]) box(s * OX - 0.04, s * OX + 0.04, 0.2, OY, -0.06, 0.02, C.greenDark);
  }

    if (taphoa || salon) {
      // mái hiên bạt sọc nhô ra vỉa hè: tạp hoá xanh–trắng, tiệm gội hồng–trắng có diềm vỏ sò
      const stripe = salon ? "#e2848a" : "#2f6fb0";
      for (let i = 0; i < 8; i++) {
        const x0 = -W + i * 0.5;
        add(new THREE.BoxGeometry(0.5, 0.03, 1.1).rotateX(0.35).translate(x0 + 0.25, 3.35, 0.5), i % 2 ? "#f4f1ea" : stripe);
        if (salon)
          add(new THREE.CylinderGeometry(0.25, 0.25, 0.03, 10, 1, false, Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(x0 + 0.25, 3.15, 1.03), i % 2 ? "#f4f1ea" : stripe);
      }
    }
  } else {
    // quán phở: quầy inox + nồi nước dùng ở mặt tiền, bàn inox thấp + ghế đỏ trong lòng quán
    box(-1.3, -0.1, 0.24, 1.0, -0.9, -0.35, C.counter);
    add(new THREE.CylinderGeometry(0.22, 0.2, 0.42, 14).translate(-0.95, 1.21, -0.62), "#c9ccce");
    add(new THREE.CylinderGeometry(0.235, 0.235, 0.03, 14).translate(-0.95, 1.43, -0.62), "#9a9d9f");
    for (let i = 0; i < 3; i++) add(new THREE.CylinderGeometry(0.07, 0.05, 0.05, 10).translate(-0.5 + i * 0.15, 1.03, -0.6), "#f2f0ea");
    box(-1.1, -0.2, 1.0, 1.35, -0.9, -0.84, "#f0f6f8", glass);
    for (const z of [-1.6, -2.5]) {
      box(-0.2, 1.1, 0.7, 0.73, z - 0.3, z + 0.3, C.counter);
      for (const [x, zz] of [[-0.1, -0.25], [1.0, -0.25], [-0.1, 0.25], [1.0, 0.25]] as const) box(x - 0.02, x + 0.02, 0.24, 0.7, z + zz - 0.02, z + zz + 0.02, C.counter);
    }
    box(-W + 0.1, W - 0.1, 1.9, 2.5, RZ + 0.001, RZ + 0.02, "#8a6a4a");
  }
  // Ghế nhựa đỏ trên bậc
  const stool = (x: number, z: number, col: string = C.stool) => {
    box(x - 0.16, x + 0.16, 0.6, 0.64, z - 0.16, z + 0.16, col);
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const)
      add(new THREE.CylinderGeometry(0.025, 0.035, 0.4, 5).translate(x + dx * 0.12, 0.4, z + dz * 0.12), col);
  };
  if (salon) {
    // ghế nhựa xanh + chậu cây lá to ngoài bậc (theo ảnh mẫu), không bày 3 ghế đỏ như quán
    stool(0.95, 0.42, "#6f8fd8");
    add(new THREE.CylinderGeometry(0.2, 0.15, 0.36, 10).translate(1.55, 0.38, 0.4), C.pot);
    add(new THREE.CylinderGeometry(0.21, 0.21, 0.04, 10).translate(1.55, 0.57, 0.4), "#5a3a22");
    // cây lá to bằng thẻ lá (atlas), vươn lên rồi xoè ra như ảnh mẫu, không dùng khối đa giác
    const P = foliageBuilder(57);
    const root = new THREE.Vector3(1.55, 0.58, 0.4), crown = root.clone().add(new THREE.Vector3(0, 0.45, 0));
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + P.rnd() * 0.4, up = 0.55 + P.rnd() * 0.9;
      P.card(root, new THREE.Vector3(Math.sin(a), up, Math.cos(a)), 0.45 + P.rnd() * 0.25, 0.26, 0, 0.35, crown);
    }
    foliage.push(P.geometry());
  } else {
    stool(-1.55, 0.42);
    stool(-1.05, 0.42);
    stool(1.5, 0.42);
  }
  if (pho) for (const [x, z] of [[-0.1, -1.6], [1.25, -1.6], [-0.1, -2.5], [1.25, -2.5], [0.9, 0.42]] as const) stool(x, z);
  // biển hiệu đỏ quán phở trên cửa
  if (pho) {
    box(-W + 0.1, W - 0.1, 2.88, 3.5, 0, 0.06, "#b3261e");
    box(-W + 0.2, W - 0.2, 3.38, 3.42, 0.06, 0.07, "#f2c84b");
  }

  if (taphoa) buildTapHoaUpper(box, add, foliage, W, D, wall, wallLight);
  else {
  // Trụ góc + gờ phân tầng (mặt tiền tầng 2–3)
  const F2 = 3.6,
    F3 = 6.6;
  box(-W, W, F2, NHA_ONG.eave, FZ, 0, wall);
  for (const s of [-1, 1]) {
    box(s * W - (s > 0 ? 0.32 : 0), s * W + (s < 0 ? 0.32 : 0), 0.2, NHA_ONG.eave, 0, 0.12, wallLight);
    for (const y of [F2 - 0.45, F3 - 0.4, NHA_ONG.eave - 0.45])
      box(s * W - (s > 0 ? 0.38 : 0), s * W + (s < 0 ? 0.38 : 0), y, y + 0.25, 0, 0.2, wallLight);
  }
  for (const [y, p] of [[F2 - 0.12, 0.2], [F3 - 0.1, 0.18], [NHA_ONG.eave - 0.2, 0.3]] as const) {
    box(-W - 0.05, W + 0.05, y, y + 0.22, 0, p, wallLight);
    box(-W - 0.05, W + 0.05, y - 0.06, y, 0, p * 0.6, C.stain);
  }
  // vệt ố dưới gờ + mảng loang
  for (const [x, y, w, h] of [[-1.2, 5.6, 0.5, 0.8], [1.1, 8.0, 0.4, 1.1], [-1.5, 8.6, 0.3, 0.6], [0.9, 4.3, 0.35, 0.5]] as const)
    box(x - w / 2, x + w / 2, y - h / 2, y + h / 2, 0.001, 0.01, C.stain);

  // Cửa chớp lá sách: khung + các nan ngang; open = góc mở cánh ra ngoài
  const louvre = (x0: number, x1: number, y0: number, y1: number, z: number) => {
    box(x0, x1, y0, y1, z - 0.04, z, C.green);
    for (let y = y0 + 0.1; y < y1 - 0.08; y += 0.09) box(x0 + 0.05, x1 - 0.05, y, y + 0.03, z, z + 0.03, C.greenDark);
    box(x0, x0 + 0.05, y0, y1, z, z + 0.04, C.green);
    box(x1 - 0.05, x1, y0, y1, z, z + 0.04, C.green);
  };
  const leaf = (hinge: number, side: number, w: number, y0: number, y1: number) => {
    const g: THREE.BufferGeometry[] = [];
    const tmp = solid.length;
    louvre(0, w, y0, y1, 0);
    g.push(...solid.splice(tmp));
    for (const p of g) {
      if (side < 0) p.translate(-w, 0, 0);
      // cánh mở gần áp tường như ảnh mẫu, chỉ hé ra ~17°
      p.rotateY(side * -0.3).translate(hinge, 0, 0.03);
      solid.push(p);
    }
  };

  // Tầng 2: cửa đi 2 cánh chớp + ô thoáng, ban công đúc hẫng, lan can sắt uốn, 2 chậu cây
  box(-0.8, 0.8, F2 + 0.25, 6.25, FZ + 0.05, 0.02, C.dark);
  louvre(-0.75, -0.01, F2 + 0.3, 5.75, 0.02);
  louvre(0.01, 0.75, F2 + 0.3, 5.75, 0.02);
  box(-0.75, 0.75, 5.8, 6.2, 0.02, 0.05, C.green);
  for (let x = -0.68; x < 0.7; x += 0.12) box(x, x + 0.04, 5.85, 6.15, 0.05, 0.07, C.greenDark);
  box(-0.95, 0.95, 6.25, 6.4, 0, 0.12, wallLight);
  box(-1.75, 1.75, F2 + 0.05, F2 + 0.2, 0, 0.7, wallLight);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.16, 0.3, 0.45).translate(s * 1.5, F2 - 0.1, 0.25), wallLight);
  const RY = F2 + 0.2,
    RH = 0.95,
    RZF = 0.66;
  box(-1.72, 1.72, RY + RH - 0.04, RY + RH, RZF - 0.02, RZF + 0.02, C.iron);
  box(-1.72, 1.72, RY + 0.08, RY + 0.11, RZF - 0.02, RZF + 0.02, C.iron);
  // 2 mặt bên lan can: tay vịn, thanh dưới, cột góc và song sắt như mặt trước
  for (const s of [-1, 1]) {
    const x = s * 1.72;
    box(x - 0.02, x + 0.02, RY + RH - 0.04, RY + RH, 0, RZF, C.iron);
    box(x - 0.02, x + 0.02, RY + 0.08, RY + 0.11, 0, RZF, C.iron);
    box(x - 0.02, x + 0.02, RY, RY + RH, RZF - 0.02, RZF + 0.02, C.iron);
    for (let z = 0.08; z < RZF - 0.05; z += 0.16) box(x - 0.01, x + 0.01, RY + 0.11, RY + RH - 0.04, z - 0.01, z + 0.01, C.iron);
  }
  for (let x = -1.6; x <= 1.61; x += 0.16) box(x - 0.01, x + 0.01, RY + 0.11, RY + RH - 0.04, RZF - 0.01, RZF + 0.01, C.iron);
  // hoa văn cuộn: vòng xoắn đôi giữa mỗi ô
  for (let x = -1.44; x <= 1.45; x += 0.48)
    for (const dy of [0.32, 0.6])
      add(new THREE.TorusGeometry(0.09, 0.008, 4, 12).translate(x, RY + dy, RZF), C.iron);
  for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.16, 0.12, 0.3, 10).translate(s * 1.3, RY + 0.15, 0.35), C.pot);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.14, 0.24, 0.35).translate(s * 0.7, F2 - 0.06, 0.2), wallLight);
  // Cây thật bằng thẻ lá: chậu dương xỉ trái, hoa giấy phải, dây leo rủ ngoài lan can trái
  const F = foliageBuilder();
  const stem = (pts: THREE.Vector3[], r: number) =>
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 4, r, 4), "#5a4a2e");
  const potTop = new THREE.Vector3(-1.3, RY + 0.3, 0.35);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + F.rnd() * 0.4;
    F.frond(potTop, a, 0.25 + F.rnd() * 0.5, 0.65 + F.rnd() * 0.25);
  }
  // hoa giấy: 7 cành vươn lên rồi rủ ra ngoài lan can, lá dọc cành, cụm hoa ở ngọn
  const bTop = new THREE.Vector3(1.3, RY + 0.3, 0.35);
  for (let i = 0; i < 7; i++) {
    const a = -0.9 + i * 0.3 + F.rnd() * 0.2;
    const out = new THREE.Vector3(Math.sin(a) * 0.35, 0, Math.cos(a) * 0.35);
    const pts = [
      bTop.clone(),
      bTop.clone().add(new THREE.Vector3(out.x * 0.4, 0.45 + F.rnd() * 0.2, out.z * 0.4)),
      bTop.clone().add(new THREE.Vector3(out.x, 0.75, out.z + 0.1)),
      bTop.clone().add(new THREE.Vector3(out.x * 1.3, 0.55 - F.rnd() * 0.3, Math.max(out.z * 1.2, 0.42))),
    ];
    stem(pts, 0.008);
    F.alongCurve(new THREE.CatmullRomCurve3(pts), 40, 0, 0.17, 0.1, 1);
    F.alongCurve(new THREE.CatmullRomCurve3(pts), 12, 1, 0.24, 0.55, 1);
  }
  // dây leo: bò dọc tay vịn rồi rủ xuống, dừng ở mép sàn
  const vine = [
    new THREE.Vector3(-1.7, RY + RH, RZF + 0.04),
    new THREE.Vector3(-1.2, RY + RH + 0.03, RZF + 0.05),
    new THREE.Vector3(-1.0, RY + 0.6, RZF + 0.06),
    new THREE.Vector3(-1.05, RY + 0.05, RZF + 0.06),
  ];
  stem(vine, 0.006);
  F.alongCurve(new THREE.CatmullRomCurve3(vine), 46, 0, 0.16, 0, 0);
  foliage.push(F.geometry());

  // Tầng 3: cửa sổ 2 cánh chớp + 2 cánh mở ra hai bên, bậu + mày cửa
  box(-0.85, 0.85, 7.0, 8.9, FZ + 0.05, 0.02, C.dark);
  louvre(-0.82, -0.01, 7.05, 8.85, 0.02);
  louvre(0.01, 0.82, 7.05, 8.85, 0.02);
  leaf(-0.88, -1, 0.5, 7.05, 8.85);
  leaf(0.88, 1, 0.5, 7.05, 8.85);
  box(-1.0, 1.0, 6.88, 7.0, 0, 0.16, wallLight);
  box(-1.0, 1.0, 8.92, 9.05, 0, 0.12, wallLight);

  // Đầu hồi mặt tiền: tam giác + gờ mái 2 bên + lỗ thông gió hoa thị + 2 quả cầu trụ
  const peak = NHA_ONG.ridge;
  const gable = new THREE.Shape([new THREE.Vector2(-W, 0), new THREE.Vector2(W, 0), new THREE.Vector2(0, peak - NHA_ONG.eave)]);
  add(new THREE.ExtrudeGeometry(gable, { depth: 0.25, bevelEnabled: false }).translate(0, NHA_ONG.eave, FZ), wall);
  const slope = Math.atan2(peak - NHA_ONG.eave, W);
  const rake = Math.hypot(W, peak - NHA_ONG.eave) + 0.3;
  for (const s of [-1, 1])
    add(
      new THREE.BoxGeometry(rake, 0.16, 0.36).rotateZ(-s * slope).translate((s * W) / 2, (NHA_ONG.eave + peak) / 2 + 0.08, -0.1),
      C.roofDark,
    );
  add(new THREE.TorusGeometry(0.3, 0.05, 6, 20).translate(0, 10.25, 0.02), wallLight);
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2 + Math.PI / 4;
    add(new THREE.CircleGeometry(0.11, 10).translate(Math.cos(a) * 0.12, 10.25 + Math.sin(a) * 0.12, 0.03), C.vent);
  }
  for (const s of [-1, 1]) box(s * 1.84 - 0.18, s * 1.84 + 0.18, NHA_ONG.eave, NHA_ONG.eave + 0.45, -0.05, 0.25, wallLight);

  // Mái ngói 2 mái dọc theo chiều sâu, nhô 0,35 m ra hai bên và trùm lên đầu hồi để nhìn thẳng vẫn thấy mép ngói
  const OH = 0.35,
    lift = 0.12;
  const len = Math.hypot(W + OH, peak - NHA_ONG.eave + OH * Math.tan(slope));
  const RZ0 = 0.15; // mép trước mái, nhô qua mặt đầu hồi
  for (const s of [-1, 1]) {
    const cx = (s * (W + OH)) / 2,
      cy = (NHA_ONG.eave - OH * Math.tan(slope) + peak) / 2 + lift;
    add(new THREE.BoxGeometry(len, 0.08, D + RZ0 + 0.25).rotateZ(-s * slope).translate(cx, cy, (RZ0 - D - 0.25) / 2), C.roof);
    for (let z = RZ0 - 0.15; z > -D - 0.2; z -= 0.32)
      add(new THREE.BoxGeometry(len, 0.06, 0.08).rotateZ(-s * slope).translate(cx, cy + 0.06, z), C.roofDark);
    // con sơn gỗ đỡ mái dưới mép trước
    for (const t of [0.2, 0.5, 0.8]) {
      const x = s * t * (W + OH);
      const y = peak + lift - t * (peak - NHA_ONG.eave + OH * Math.tan(slope)) - 0.25;
      box(x - 0.05, x + 0.05, y - 0.35, y, 0, RZ0, "#5a3a26");
    }
  }
  box(-0.12, 0.12, peak + lift - 0.05, peak + lift + 0.15, -D - 0.25, RZ0, C.roofDark);
  // đầu hồi sau (vữa trơn)
  add(new THREE.ExtrudeGeometry(gable, { depth: 0.2, bevelEnabled: false }).translate(0, NHA_ONG.eave, -D - 0.2), C.party);

  }
  const merge = (parts: THREE.BufferGeometry[]) => {
    if (!parts.length) return new THREE.BufferGeometry();
    const g = mergeGeometries(parts);
    parts.forEach((p) => p.dispose());
    g.computeVertexNormals();
    return g;
  };
  const body = merge(solid);
  boxUV(body);
  // gộp mọi cụm lá (ban công, cây trước cửa, dương xỉ trong tiệm), giữ pháp tuyến tự đặt của thẻ lá
  return { solid: body, glass: merge(glass), glow: merge(glow), foliage: foliage.length > 1 ? mergeGeometries(foliage) : foliage[0]! };
}

type BoxFn = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: string, into?: THREE.BufferGeometry[]) => void;
type AddFn = (g: THREE.BufferGeometry, color: string) => void;

/** Tạp hoá nhà ống hiện đại (bảng 03): 3 tầng lầu có chuồng cọp, cục nóng, chậu cây; sân thượng lan can + bồn inox + mái tôn. */
function buildTapHoaUpper(box: BoxFn, add: AddFn, foliage: THREE.BufferGeometry[], W: number, D: number, wall: string, wallLight: string) {
  const FL = [3.6, 6.8, 10.0],
    EAVE = 13.2,
    steel = "#c9ccd0",
    cage = "#e8eaec";
  const F = foliageBuilder(31);
  box(-W, W, 3.6, EAVE, -0.25, 0, wall);
  for (const y0 of FL) {
    const y1 = y0 + 3.2;
    box(-W - 0.02, W + 0.02, y0 - 0.1, y0 + 0.12, 0, 0.65, wallLight);
    // cửa sổ khung trắng có song + cửa đi kính
    box(-1.5, -0.2, y0 + 0.9, y0 + 2.4, -0.2, 0.01, "#2a3238");
    for (let x = -1.45; x < -0.2; x += 0.16) box(x, x + 0.03, y0 + 0.9, y0 + 2.4, 0.01, 0.04, "#f4f4f2");
    box(0.2, 1.3, y0 + 0.15, y0 + 2.5, -0.2, 0.01, "#3a4a52");
    box(0.2, 1.3, y0 + 2.5, y0 + 2.6, 0, 0.03, "#f4f4f2");
    // chuồng cọp: lưới song đứng + 3 thanh ngang, kín 3 mặt
    for (const y of [y0 + 0.15, y0 + 1.05, y1 - 0.35]) {
      box(-W, W, y, y + 0.03, 0.6, 0.63, cage);
      for (const s of [-1, 1]) box(s * W - 0.015, s * W + 0.015, y, y + 0.03, 0, 0.63, cage);
    }
    for (let x = -W; x <= W + 0.01; x += 0.14) box(x - 0.01, x + 0.01, y0 + 0.12, y1 - 0.32, 0.6, 0.62, cage);
    for (const s of [-1, 1]) for (let z = 0.1; z < 0.6; z += 0.14) box(s * W - 0.01, s * W + 0.01, y0 + 0.12, y1 - 0.32, z - 0.01, z + 0.01, cage);
    // cục nóng máy lạnh + chậu cây trong lồng
    box(1.05, 1.8, y0 + 0.12, y0 + 0.62, 0.15, 0.48, "#eceeef");
    add(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 14).rotateX(Math.PI / 2).translate(1.33, y0 + 0.37, 0.485), "#8d9297");
    for (const x of [-1.6, -1.0]) {
      add(new THREE.CylinderGeometry(0.13, 0.1, 0.24, 10).translate(x, y0 + 0.24, 0.35), "#a75a3a");
      for (let i = 0; i < 9; i++) F.frond(new THREE.Vector3(x, y0 + 0.36, 0.35), (i / 9) * Math.PI * 2 + F.rnd(), 0.3 + F.rnd() * 0.5, 0.45 + F.rnd() * 0.2);
    }
  }
  // sân thượng: sàn, lan can inox, bồn nước trên chân đế, tum cầu thang, mái tôn dốc trên 4 cột
  box(-W, W, EAVE, EAVE + 0.15, -D, 0.1, wallLight);
  box(-W, W, EAVE + 1.0, EAVE + 1.04, 0.05, 0.09, steel);
  for (const s of [-1, 1]) box(s * W - 0.02, s * W + 0.02, EAVE + 1.0, EAVE + 1.04, -D, 0.09, steel);
  for (let x = -W; x <= W + 0.01; x += 0.25) box(x - 0.012, x + 0.012, EAVE + 0.15, EAVE + 1.0, 0.06, 0.08, steel);
  box(-1.6, -0.6, EAVE + 0.15, EAVE + 0.75, -1.6, -0.6, "#bfc2c4");
  add(new THREE.CylinderGeometry(0.5, 0.5, 1.2, 16).translate(-1.1, EAVE + 1.35, -1.1), "#d7dadd");
  add(new THREE.SphereGeometry(0.5, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.35, 1).translate(-1.1, EAVE + 1.95, -1.1), "#d7dadd");
  box(0.4, W, EAVE + 0.15, EAVE + 2.6, -4.2, -1.8, wall);
  const slope = 0.18;
  for (const [x, z] of [[-W + 0.1, -0.05], [W - 0.1, -0.05], [-W + 0.1, -3.5], [W - 0.1, -3.5]] as const)
    box(x - 0.04, x + 0.04, EAVE + 0.15, EAVE + 2.7 + (z < -1 ? 0.6 : 0), z - 0.04, z + 0.04, "#6c7176");
  add(new THREE.BoxGeometry(2 * W + 0.3, 0.04, 3.8).rotateX(slope).translate(0, EAVE + 3.0, -1.75), "#7e8790");
  for (let x = -W; x <= W; x += 0.2) add(new THREE.BoxGeometry(0.05, 0.05, 3.8).rotateX(slope).translate(x, EAVE + 3.03, -1.75), "#6d757d");
  foliage.push(F.geometry());
}

/** Biệt thự Pháp ven hồ (bảng 02): 8 m, 2 tầng + mái mansard đá đen 3 cửa sổ mái; trệt 3 vòm, lầu 3 cửa chớp cao + ban công sắt giữa. */
function buildVillaGeometry() {
  const solid: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const glow: THREE.BufferGeometry[] = [];
  const { wall, light } = WALLS.phap;
  const W = 4,
    D = 12,
    F2 = 4.0,
    EAVE = 7.8,
    TOP = 10.6;
  const box: BoxFn = (x0, x1, y0, y1, z0, z1, color, into = solid) =>
    into.push(tinted(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), color));
  const add: AddFn = (g, color) => solid.push(tinted(g, color));
  const green = C.green,
    slate = "#5c6066",
    slateDark = "#45484d",
    stone = "#d9d4c6";
  // thân + chân tường đá + bậc thềm giữa
  for (const s of [-1, 1]) box(s * W - 0.12, s * W + 0.12, 0, EAVE, -D, 0, C.party);
  box(-W, W, 0, EAVE, -D - 0.2, -D, C.party);
  box(-W - 0.15, W + 0.15, 0, 0.55, -0.2, 0.1, stone);
  for (let k = 0; k < 3; k++) box(-1.0 - k * 0.15, 1.0 + k * 0.15, 0, 0.55 - k * 0.18, 0.1 + k * 0.3, 0.4 + k * 0.3, stone);
  // tường mặt tiền trệt khoét 3 vòm: cửa giữa, 2 cửa sổ
  const ops = [
    { cx: -2.4, r: 0.65, y0: 1.0, h: 2.0 },
    { cx: 0, r: 0.8, y0: 0.55, h: 2.55 },
    { cx: 2.4, r: 0.65, y0: 1.0, h: 2.0 },
  ];
  const front = new THREE.Shape();
  front.moveTo(-W, 0.55);
  front.lineTo(W, 0.55);
  front.lineTo(W, F2);
  front.lineTo(-W, F2);
  front.closePath();
  for (const o of ops) {
    const h = new THREE.Path();
    h.moveTo(o.cx - o.r, o.y0);
    h.lineTo(o.cx + o.r, o.y0);
    h.lineTo(o.cx + o.r, o.y0 + o.h - o.r);
    h.absarc(o.cx, o.y0 + o.h - o.r, o.r, 0, Math.PI, false);
    h.closePath();
    front.holes.push(h);
  }
  add(new THREE.ExtrudeGeometry(front, { depth: 0.3, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -0.3), wall);
  for (const o of ops) {
    // khung vòm sáng, cánh chớp xanh trong lòng vòm, đá khoá đỉnh vòm
    add(new THREE.TorusGeometry(o.r + 0.06, 0.06, 4, 16, Math.PI).translate(o.cx, o.y0 + o.h - o.r, 0.02), light);
    box(o.cx - o.r + 0.05, o.cx + o.r - 0.05, o.y0, o.y0 + o.h - o.r, -0.22, -0.18, green);
    for (let y = o.y0 + 0.15; y < o.y0 + o.h - o.r - 0.1; y += 0.12) box(o.cx - o.r + 0.1, o.cx + o.r - 0.1, y, y + 0.04, -0.18, -0.15, C.greenDark);
    add(new THREE.CircleGeometry(o.r - 0.05, 12, 0, Math.PI).translate(o.cx, o.y0 + o.h - o.r, -0.2), "#3a4a3e");
    box(o.cx - 0.1, o.cx + 0.1, o.y0 + o.h - 0.05, o.y0 + o.h + 0.25, 0, 0.08, light);
  }
  // tường lầu + 3 cửa chớp cao có mày cửa và bậu
  box(-W, W, F2, EAVE, -0.3, 0, wall);
  for (const cx of [-2.4, 0, 2.4]) {
    box(cx - 0.6, cx + 0.6, F2 + 0.5, F2 + 3.0, -0.25, 0.01, "#2a2e2a");
    for (const s of [-1, 1]) {
      const x0 = cx + (s < 0 ? -0.58 : 0.02),
        x1 = cx + (s < 0 ? -0.02 : 0.58);
      box(x0, x1, F2 + 0.52, F2 + 2.98, 0, 0.04, green);
      for (let y = F2 + 0.65; y < F2 + 2.9; y += 0.1) box(x0 + 0.05, x1 - 0.05, y, y + 0.035, 0.04, 0.06, C.greenDark);
    }
    box(cx - 0.75, cx + 0.75, F2 + 3.05, F2 + 3.2, 0, 0.18, light);
    add(new THREE.BoxGeometry(1.3, 0.25, 0.14).translate(cx, F2 + 3.35, 0.05), light);
    box(cx - 0.72, cx + 0.72, F2 + 0.4, F2 + 0.5, 0, 0.14, light);
  }
  // ban công sắt giữa + con sơn
  box(-1.0, 1.0, F2 + 0.3, F2 + 0.45, 0, 0.75, light);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.16, 0.4, 0.5).translate(s * 0.75, F2 + 0.1, 0.3), light);
  box(-0.98, 0.98, F2 + 1.4, F2 + 1.44, 0.71, 0.75, C.iron);
  for (let x = -0.92; x <= 0.93; x += 0.11) box(x - 0.01, x + 0.01, F2 + 0.45, F2 + 1.4, 0.72, 0.74, C.iron);
  for (let x = -0.75; x <= 0.76; x += 0.5) add(new THREE.TorusGeometry(0.1, 0.008, 4, 12).translate(x, F2 + 0.9, 0.73), C.iron);
  // trụ áp tường có đầu cột, gờ phân tầng, phào mái có răng cưa
  for (const x of [-W + 0.15, -1.2, 1.2, W - 0.15]) {
    box(x - 0.18, x + 0.18, 0.55, EAVE - 0.4, 0, 0.12, light);
    box(x - 0.24, x + 0.24, EAVE - 0.7, EAVE - 0.4, 0, 0.18, light);
    box(x - 0.24, x + 0.24, F2 - 0.3, F2 - 0.05, 0, 0.18, light);
  }
  box(-W - 0.1, W + 0.1, F2 - 0.1, F2 + 0.1, 0, 0.22, light);
  box(-W - 0.2, W + 0.2, EAVE - 0.35, EAVE, 0, 0.3, light);
  for (let x = -W; x <= W; x += 0.35) box(x - 0.06, x + 0.06, EAVE - 0.5, EAVE - 0.35, 0, 0.2, light);
  // mái mansard: mặt cắt gãy dốc đùn theo chiều sâu, vát 2 đầu; vạch ngói đá, 3 cửa sổ mái vòm, 2 chóp cầu
  const roof = new THREE.Shape();
  roof.moveTo(-W - 0.2, 0);
  roof.lineTo(W + 0.2, 0);
  roof.lineTo(W - 0.6, TOP - EAVE - 0.4);
  roof.lineTo(W - 1.0, TOP - EAVE);
  roof.lineTo(-W + 1.0, TOP - EAVE);
  roof.lineTo(-W + 0.6, TOP - EAVE - 0.4);
  roof.closePath();
  const pitch = 1.1;
  add(
    new THREE.ExtrudeGeometry(roof, { depth: D + 0.3 - 2 * pitch, bevelEnabled: true, bevelThickness: pitch, bevelSize: 0.01, bevelSegments: 1 }).translate(0, EAVE, -D - 0.15 + pitch),
    slate,
  );
  for (let y = EAVE + 0.25; y < TOP - 0.4; y += 0.28) {
    const k = (y - EAVE) / (TOP - EAVE - 0.4);
    box(-W - 0.1 + k * 0.7, W + 0.1 - k * 0.7, y, y + 0.03, 0.12 - k * pitch, 0.15 - k * pitch, slateDark);
  }
  for (const cx of [-2.2, 0, 2.2]) {
    box(cx - 0.55, cx + 0.55, EAVE + 0.2, EAVE + 1.8, -1.2, 0.25, light);
    box(cx - 0.4, cx + 0.4, EAVE + 0.4, EAVE + 1.5, 0.251, 0.28, "#2a2e2a");
    for (const s of [-1, 1]) box(cx + s * 0.2 - 0.17, cx + s * 0.2 + 0.17, EAVE + 0.42, EAVE + 1.48, 0.28, 0.31, green);
    add(new THREE.CylinderGeometry(0.58, 0.58, 1.45, 12, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(cx, EAVE + 1.8, -0.47), light);
  }
  for (const s of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.06, 0.1, 0.5, 8).translate(s * (W - 1.0), TOP + 0.25, -D / 2), slateDark);
    add(new THREE.SphereGeometry(0.12, 8, 6).translate(s * (W - 1.0), TOP + 0.6, -D / 2), slateDark);
  }
  // đèn ấm sau cửa vòm giữa (ban đêm) + kính cửa giữa
  box(-0.5, 0.5, 2.6, 2.65, -0.6, -0.5, "#ffffff", glow);
  box(-0.7, 0.7, 0.55, 2.6, -0.24, -0.23, "#ffffff", glass);
  const merge = (parts: THREE.BufferGeometry[]) => {
    if (!parts.length) return new THREE.BufferGeometry();
    const g = mergeGeometries(parts);
    parts.forEach((p) => p.dispose());
    g.computeVertexNormals();
    return g;
  };
  const body = merge(solid);
  boxUV(body);
  return { solid: body, glass: merge(glass), glow: merge(glow), foliage: foliageBuilder().geometry() };
}
