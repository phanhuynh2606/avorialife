// Đồ vật phố Hoàn Kiếm dựng bằng code theo bảng 4 góc docs/references/street-props/*.png.
// Gốc mỗi món: giữa chân trên mặt đất, mặt trước hướng +Z. Hoa/quả/bánh mì dùng thẻ ảnh từ PROPS_ATLAS_URL.
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { foliageBuilder, tinted } from "./nha-ong";

/** Atlas 3×3: hàng 0 sen; hàng 1 cúc trắng | cúc vàng | hồng đỏ; hàng 2 quả | chuối | bánh mì. */
export const PROPS_ATLAS_URL = "/textures/props-atlas.webp";
export type StreetPropId = "ghe-da" | "ganh-hang" | "xe-dap-hoa" | "xe-banh-mi";

const C = {
  stone: "#a7a8a4",
  stoneDark: "#8d8e8a",
  iron: "#2f4a3a",
  bamboo: "#c29a5e",
  bambooDark: "#9a7444",
  rope: "#b8a27a",
  hat: "#d8c590",
  bike: "#26262a",
  chrome: "#b9bcc0",
  tyre: "#1c1c1c",
  leather: "#4a3426",
  wicker: "#a87e4c",
  steel: "#c6c9cc",
  white: "#f2f0ea",
  red: "#c8282a",
  yellow: "#f2bf2a",
  bread: "#d8964a",
  mango: "#e8a838",
  orange: "#6f9a34",
  bulb: "#fff2c0",
} as const;

/** Trả về khối đặc (vertex color), kính và thẻ ảnh — tối đa 3 draw call mỗi món. */
// Hình dựng 1 lần mỗi mẫu rồi dùng chung: gắn lại component (đổi scene, đổi đồ hoạ) không phải ghép lại hàng nghìn khối
const buildStreetPropCache = new Map<StreetPropId, ReturnType<typeof buildStreetPropRaw>>();
export function buildStreetProp(id: StreetPropId) {
  let g = buildStreetPropCache.get(id);
  if (!g) buildStreetPropCache.set(id, (g = buildStreetPropRaw(id)));
  return g;
}

function buildStreetPropRaw(id: StreetPropId) {
  const solid: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const F = foliageBuilder(id.length * 7 + 3);
  const add = (g: THREE.BufferGeometry, color: string, into = solid) => into.push(tinted(g, color));
  const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: string, into = solid) =>
    add(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), color, into);
  // thanh tròn nối 2 điểm (khung xe, chân, dây)
  const rod = (a: THREE.Vector3, b: THREE.Vector3, r: number, color: string) => {
    const d = b.clone().sub(a);
    const g = new THREE.CylinderGeometry(r, r, d.length(), 6);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    add(g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), color);
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // bánh xe: lốp + vành + nan, trục theo X
  const wheel = (c: THREE.Vector3, r: number, axis: "x" | "z") => {
    const rot = (g: THREE.BufferGeometry) => (axis === "x" ? g.rotateY(Math.PI / 2) : g);
    add(rot(new THREE.TorusGeometry(r, 0.025, 6, 24)).translate(c.x, c.y, c.z), C.tyre);
    add(rot(new THREE.TorusGeometry(r - 0.035, 0.008, 4, 24)).translate(c.x, c.y, c.z), C.chrome);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI;
      const o = axis === "x" ? V(0, Math.sin(a), Math.cos(a)) : V(Math.cos(a), Math.sin(a), 0);
      rod(c.clone().addScaledVector(o, r - 0.04), c.clone().addScaledVector(o, -(r - 0.04)), 0.003, C.chrome);
    }
  };
  // bó hoa/quả: thẻ ảnh toả quanh trục đứng, cuống cắm tại gốc
  const bunch = (root: THREE.Vector3, n: number, size: number, row: number, col?: number, spread = 0.5) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + F.rnd();
      const dir = V(Math.cos(a) * spread * F.rnd(), 1, Math.sin(a) * spread * F.rnd());
      F.card(root.clone().add(V((F.rnd() - 0.5) * 0.08, 0, (F.rnd() - 0.5) * 0.08)), dir, size * (0.8 + F.rnd() * 0.4), size * 0.85, row, 0, root.clone().add(V(0, -0.1, 0)), col);
    }
  };

  if (id === "ghe-da") {
    // Ghế đá mài ven hồ: mặt + lưng đá mài, 2 khung gang xanh có cuộn tay và vòng hoa văn
    const L = 1.6;
    box(-L / 2, L / 2, 0.42, 0.49, -0.2, 0.22, C.stone);
    box(-L / 2, L / 2, 0.4, 0.42, -0.18, 0.2, C.stoneDark);
    const back = new THREE.BoxGeometry(L, 0.32, 0.06).rotateX(-0.17).translate(0, 0.78, -0.24);
    add(back, C.stone);
    // hạt đá mài: chấm trắng/đen lấm tấm trên mặt ghế và mặt lưng (hạt nhỏ gộp chung, không cần texture)
    for (let i = 0; i < 280; i++) {
      const x = (F.rnd() - 0.5) * (L - 0.06),
        col = F.rnd() > 0.45 ? "#f2f1ec" : "#3a3b3a",
        r = 0.003 + F.rnd() * 0.004;
      const z = -0.18 + F.rnd() * 0.38;
      if (i % 2) box(x - r, x + r, 0.49, 0.4915, z - r, z + r, col);
      // đặt hạt lên mặt trước tấm lưng theo đúng phép xoay/dời của tấm lưng
      else add(new THREE.BoxGeometry(r * 2, r * 2, 0.002).translate(x, (F.rnd() - 0.5) * 0.28, 0.031).rotateX(-0.17).translate(0, 0.78, -0.24), col);
    }
    // khung gang đúc: tấm biên dạng cạnh (chân trước, chân sau, tay cuộn, cột tựa) khoét 3 lỗ hoa văn
    const frame = new THREE.Shape(
      ([[0.25, 0], [0.13, 0], [0.11, 0.2], [-0.11, 0.2], [-0.13, 0], [-0.25, 0], [-0.18, 0.3], [-0.2, 0.42], [-0.31, 0.95],
        [-0.27, 1.0], [-0.22, 0.97], [-0.14, 0.5], [0.16, 0.5], [0.2, 0.57], [0.26, 0.56], [0.27, 0.5], [0.2, 0.42], [0.17, 0.3]] as const)
        .map(([z, y]) => new THREE.Vector2(-z, y)),
    );
    for (const [z, y, r] of [[0, 0.33, 0.085], [0.13, 0.36, 0.035], [-0.13, 0.36, 0.035]] as const) {
      const h = new THREE.Path();
      h.absarc(-z, y, r, 0, Math.PI * 2, false);
      frame.holes.push(h);
    }
    for (const s of [-1, 1]) {
      const x = s * 0.68;
      add(new THREE.ExtrudeGeometry(frame, { depth: 0.045, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 1, curveSegments: 10 })
        .rotateY(Math.PI / 2).translate(x - 0.022, 0, 0), C.iron);
      add(new THREE.TorusGeometry(0.05, 0.008, 4, 14).rotateY(Math.PI / 2).translate(x, 0.33, 0), C.iron);
      for (const z of [0.22, -0.22]) box(x - 0.045, x + 0.045, 0, 0.04, z - 0.05, z + 0.05, C.iron);
    }
  } else if (id === "ganh-hang") {
    // Gánh hàng rong: đòn tre cong, 2 thúng đan, 4 dây mỗi bên, quả + chuối, nón lá trên thúng trái
    const pole = new THREE.CatmullRomCurve3([V(-0.85, 1.2, 0), V(0, 1.27, 0), V(0.85, 1.2, 0)]);
    add(new THREE.TubeGeometry(pole, 16, 0.025, 6), C.bamboo);
    for (const t of [0.15, 0.35, 0.65, 0.85]) add(new THREE.TorusGeometry(0.027, 0.006, 4, 8).rotateY(Math.PI / 2).translate(pole.getPoint(t).x, pole.getPoint(t).y, 0), C.bambooDark);
    const bowl = [V(0.001, 0, 0), V(0.22, 0.01, 0), V(0.31, 0.07, 0), V(0.34, 0.2, 0), V(0.34, 0.28, 0)].map((p) => new THREE.Vector2(p.x, p.y));
    for (const s of [-1, 1]) {
      const cx = s * 0.65;
      add(new THREE.LatheGeometry(bowl, 18).translate(cx, 0, 0), C.wicker);
      add(new THREE.TorusGeometry(0.34, 0.018, 5, 24).rotateX(Math.PI / 2).translate(cx, 0.28, 0), C.bambooDark);
      for (const y of [0.08, 0.15, 0.22]) add(new THREE.TorusGeometry(0.335, 0.006, 3, 24).rotateX(Math.PI / 2).translate(cx, y, 0), C.bambooDark);
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
        rod(V(cx + Math.cos(a) * 0.33, 0.28, Math.sin(a) * 0.33), V(cx, 1.2, 0), 0.005, C.rope);
      }
      // đống quả: mặt quả nhìn từ trên + vài quả khối nổi
      // đống quả vun cao hơn miệng thúng: lớp mặt ảnh + 2 vòng quả khối
      F.card(V(cx - 0.3, 0.27, 0), V(1, 0.05, 0), 0.6, 0.6, 2, 0, V(cx, 0, 0), 0);
      for (let k = 0; k < 16; k++) {
        const ring = k < 10 ? 0.22 : 0.1,
          a = k * 2.4 + F.rnd();
        add(new THREE.SphereGeometry(0.055 + F.rnd() * 0.015, 8, 6).scale(k % 2 ? 1.4 : 1, 1, 1).translate(cx + Math.cos(a) * ring, k < 10 ? 0.29 : 0.36, Math.sin(a) * ring), k % 2 ? C.mango : C.orange);
      }
      bunch(V(cx + 0.14, 0.3, -0.06), 3, 0.34, 2, 1, 0.4);
    }
    // nón lá: chóp + các vòng nan
    const hat = (g: THREE.BufferGeometry) => g.rotateZ(0.45).translate(-0.74, 0.42, 0.05);
    add(hat(new THREE.ConeGeometry(0.22, 0.15, 20)), C.hat);
    for (const t of [0.3, 0.55, 0.8]) add(hat(new THREE.TorusGeometry(0.22 * t, 0.004, 3, 20).rotateX(Math.PI / 2).translate(0, 0.075 - 0.15 * t, 0)), C.bambooDark);
  } else if (id === "xe-dap-hoa") {
    // Xe đạp Phượng Hoàng chở hoa: khung đen, giỏ lưới trước, sọt mây sau, hoa sen/cúc/hồng
    const R = 0.33,
      rear = V(-0.52, R, 0),
      front = V(0.55, R, 0);
    wheel(rear, R, "z");
    wheel(front, R, "z");
    const bb = V(-0.08, 0.3, 0),
      seatT = V(-0.2, 0.82, 0),
      headT = V(0.4, 0.9, 0),
      headB = V(0.44, 0.72, 0);
    rod(bb, seatT, 0.016, C.bike);
    rod(bb, headB, 0.018, C.bike);
    rod(V(-0.18, 0.72, 0), headT, 0.016, C.bike);
    for (const z of [-0.05, 0.05]) {
      rod(bb.clone().setZ(z), rear.clone().setZ(z), 0.01, C.bike);
      rod(seatT.clone().add(V(0, -0.06, z)), rear.clone().setZ(z), 0.01, C.bike);
      rod(headB.clone().setZ(z * 0.6), front.clone().setZ(z), 0.011, C.bike);
    }
    rod(headT, V(0.38, 1.0, 0), 0.012, C.chrome);
    rod(V(0.36, 1.0, -0.26), V(0.36, 1.0, 0.26), 0.011, C.chrome);
    for (const z of [-0.27, 0.27]) rod(V(0.36, 1.0, z), V(0.3, 1.0, z), 0.016, C.tyre);
    add(new THREE.BoxGeometry(0.24, 0.05, 0.13).translate(-0.22, 0.86, 0), C.leather);
    add(new THREE.CylinderGeometry(0.09, 0.09, 0.02, 12).rotateX(Math.PI / 2).translate(bb.x, bb.y, 0.07), C.bike);
    for (const s of [-1, 1]) rod(V(bb.x, bb.y, s * 0.08), V(bb.x + s * 0.12, bb.y - s * 0.1, s * 0.16), 0.008, C.chrome);
    rod(bb, V(-0.15, 0.0, 0.12), 0.01, C.chrome);
    for (const w of [rear, front]) add(new THREE.TorusGeometry(R + 0.04, 0.012, 3, 16, Math.PI * 0.9).rotateZ(0.15).translate(w.x, w.y, 0), C.bike);
    add(new THREE.CylinderGeometry(0.05, 0.04, 0.06, 10).rotateZ(Math.PI / 2).translate(0.5, 0.78, 0), C.chrome);
    // giỏ lưới trước + sọt mây sau trên baga
    const basket = (cx: number, cy: number, w: number, h: number, d: number, color: string) => {
      box(cx - w / 2, cx + w / 2, cy, cy + 0.015, -d / 2, d / 2, color);
      for (const s of [-1, 1]) {
        box(cx - w / 2, cx + w / 2, cy, cy + h, s * d / 2 - 0.008, s * d / 2 + 0.008, color);
        box(cx + s * w / 2 - 0.008, cx + s * w / 2 + 0.008, cy, cy + h, -d / 2, d / 2, color);
      }
    };
    // giỏ lưới: khung + song thưa, nhìn xuyên được
    for (const y of [0.8, 1.0]) for (const s of [-1, 1]) {
      rod(V(0.35, y, s * 0.16), V(0.65, y, s * 0.16), 0.004, C.chrome);
      rod(V(0.35 + (s > 0 ? 0.3 : 0), y, -0.16), V(0.35 + (s > 0 ? 0.3 : 0), y, 0.16), 0.004, C.chrome);
    }
    for (let k = 0; k <= 6; k++) for (const s of [-1, 1]) rod(V(0.35 + k * 0.05, 0.8, s * 0.16), V(0.35 + k * 0.05, 1.0, s * 0.16), 0.003, C.chrome);
    for (let k = 0; k <= 6; k++) for (const x of [0.35, 0.65]) rod(V(x, 0.8, -0.16 + k * 0.053), V(x, 1.0, -0.16 + k * 0.053), 0.003, C.chrome);
    box(0.35, 0.65, 0.8, 0.805, -0.16, 0.16, C.chrome);
    box(-0.75, -0.3, 0.7, 0.72, -0.12, 0.12, C.chrome);
    basket(-0.53, 0.72, 0.5, 0.22, 0.42, C.wicker);
    // nan mây đan: các vòng ngang sẫm quanh sọt
    for (let y = 0.75; y < 0.94; y += 0.035) {
      for (const sz of [-1, 1]) box(-0.78, -0.28, y, y + 0.012, sz * 0.21 - 0.01, sz * 0.21 + 0.01, C.bambooDark);
      for (const sx of [-1, 1]) box(-0.53 + sx * 0.25 - 0.01, -0.53 + sx * 0.25 + 0.01, y, y + 0.012, -0.21, 0.21, C.bambooDark);
    }
    // hoa: sen + cúc + hồng chen trong sọt sau và giỏ trước, thêm bó treo hai bên sườn
    for (let i = 0; i < 4; i++) bunch(V(-0.68 + i * 0.1, 0.82, (F.rnd() - 0.5) * 0.25), 5, 0.36, i % 2 ? 1 : 0, i % 2 ? i % 3 : undefined);
    for (let i = 0; i < 3; i++) bunch(V(-0.6 + i * 0.12, 0.85, 0.1 - i * 0.08), 4, 0.3, 1, i);
    for (let i = 0; i < 3; i++) bunch(V(0.45 + i * 0.05, 0.86, (i - 1) * 0.08), 4, 0.3, i ? 1 : 0, i ? i : undefined);
    for (const s of [-1, 1]) F.card(V(-0.45, 0.72, s * 0.24), V(0.15, -1, s * 0.15), 0.4, 0.26, 1, 0, V(-0.45, 0.9, 0), s > 0 ? 0 : 1);
  } else {
    // Xe bánh mì: thùng inox + panel trắng viền đỏ, tủ kính 2 tầng, mái bạt sọc đỏ–vàng, bóng đèn, 2 bánh lớn
    const W = 0.62,
      D = 0.3;
    box(-W, W, 0.3, 0.98, -D, D, C.steel);
    box(-W + 0.06, W - 0.06, 0.38, 0.9, D, D + 0.01, C.white);
    for (const [y0, y1] of [[0.4, 0.415], [0.875, 0.89]] as const) box(-W + 0.08, W - 0.08, y0, y1, D + 0.01, D + 0.015, C.red);
    for (const x of [-W + 0.08, W - 0.095]) box(x, x + 0.015, 0.4, 0.89, D + 0.01, D + 0.015, C.red);
    box(-W - 0.02, W + 0.02, 0.98, 1.0, -D - 0.02, D + 0.02, C.steel);
    for (const x of [-W + 0.03, W - 0.03]) for (const z of [-D + 0.03, D - 0.03]) rod(V(x, 0, z), V(x, 0.3, z), 0.015, C.steel);
    for (const s of [-1, 1]) wheel(V(s * (W + 0.05), 0.3, 0), 0.3, "x");
    rod(V(-W, 0.95, -D - 0.25), V(W, 0.95, -D - 0.25), 0.015, C.tyre);
    for (const x of [-W + 0.05, W - 0.05]) rod(V(x, 0.95, -D), V(x, 0.95, -D - 0.25), 0.012, C.steel);
    // tủ kính: khung inox + 4 mặt kính + 2 kệ
    const gx = W - 0.08,
      gz = D - 0.06;
    for (const x of [-gx, gx]) for (const z of [-gz, gz]) rod(V(x, 1.0, z), V(x, 1.6, z), 0.01, C.steel);
    for (const y of [1.28, 1.6]) box(-gx, gx, y - 0.01, y, -gz, gz, C.steel);
    box(-gx, gx, 1.0, 1.6, gz - 0.003, gz + 0.003, C.white, glass);
    for (const x of [-gx, gx]) box(x - 0.003, x + 0.003, 1.0, 1.6, -gz, gz, C.white, glass);
    // bánh mì từng ổ nằm dọc theo chiều sâu tủ, 2 lớp chồng so le
    for (let r = 0; r < 2; r++)
      for (let i = 0; i < 9 - r; i++)
        add(new THREE.CapsuleGeometry(0.032, 0.17, 3, 6).rotateX(Math.PI / 2).rotateY(0.15 * ((i % 3) - 1)).translate(-0.4 + i * 0.1 + r * 0.05, 1.32 + r * 0.055, 0), C.bread);
    for (let i = 0; i < 4; i++) box(-0.46 + i * 0.24, -0.26 + i * 0.24, 1.0, 1.04, -0.12, 0.12, ["#c98a7a", "#e8a050", "#4e9a3a", "#8fc06a"][i]!);
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.16, 8).translate(0.3, 1.08, 0.18), C.red);
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.16, 8).translate(0.38, 1.08, 0.18), C.yellow);
    box(-0.5, -0.2, 1.0, 1.03, 0.1, 0.26, C.bambooDark);
    // cột mái + mái bạt 2 dốc sọc đỏ–vàng + diềm lượn sóng
    for (const x of [-W + 0.02, W - 0.02]) for (const z of [-D + 0.02, D - 0.02]) rod(V(x, 1.0, z), V(x, 2.0, z), 0.012, C.steel);
    const sl = Math.atan2(0.2, D + 0.1);
    const half = Math.hypot(0.2, D + 0.1);
    const stripes = 8;
    for (let i = 0; i < stripes; i++) {
      const x0 = -W - 0.05 + ((2 * W + 0.1) * i) / stripes,
        w = (2 * W + 0.1) / stripes;
      for (const s of [-1, 1])
        add(new THREE.BoxGeometry(w, 0.015, half).rotateX(s * sl).translate(x0 + w / 2, 2.1, (s * (D + 0.1)) / 2), i % 2 ? C.yellow : C.red);
      for (const s of [-1, 1])
        add(new THREE.CylinderGeometry(w / 2, w / 2, 0.015, 8, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI).translate(x0 + w / 2, 1.99, s * (D + 0.1)), i % 2 ? C.yellow : C.red);
    }
    rod(V(0, 2.02, 0), V(0, 1.82, 0), 0.004, C.tyre);
    add(new THREE.SphereGeometry(0.045, 10, 8).translate(0, 1.78, 0), C.bulb);
  }

  const merge = (parts: THREE.BufferGeometry[]) => {
    if (!parts.length) return null;
    const g = mergeGeometries(parts);
    parts.forEach((p) => p.dispose());
    g.computeVertexNormals();
    return g;
  };
  return { solid: merge(solid)!, glass: merge(glass), cards: F.geometry() };
}
