// Chuồng gà (task 18), dựng theo bảng thiết kế 29a: cao 2,2 m, cổng 1,2 m ở mặt trước (+z).
// Bậc 1/2/3 (game-config CHICKEN.tiers, sức chứa 4/6/8): sân rộng dần 5×4 → 6×4,6 → 7×5,2 m, mỗi bậc thêm 1 ngăn ổ đẻ,
// bậc 3 có thêm máng ăn và sào đậu thứ hai. Gộp hình theo vật liệu → 6 lần vẽ; gà là mô hình riêng.
import { useMemo } from "react";
import { useDispose } from "./hooks/use-dispose";
import * as THREE from "three/webgpu";
import { E, makeKit, slopeFrame, v } from "./kit";

// Bảng màu lấy từ ô màu của bản vẽ
const COLORS = {
  bamboo: "#e8b060",
  wood: "#b97d45",
  rope: "#6e4529",
  thatch: "#e2ad5c",
  soil: "#9c6a42",
  grass: "#7fa83a",
} as const;

export type CoopTier = 1 | 2 | 3;
/** Nửa rộng / nửa sâu hàng rào sân gà theo bậc (m); dùng chung cho dựng hình và va chạm người chơi. */
export const coopHalfSize = (tier: CoopTier): [number, number] => [2.4 + (tier - 1) * 0.5, 1.9 + (tier - 1) * 0.3];

function build(tier: CoopTier, open: boolean) {
  const { add, box, rod, rnd, finish } = makeKit(COLORS);
  /** Ống tre có đốt; open = đầu trên cắt rỗng như cột rào trong bản vẽ. */
  const bamboo = (a: THREE.Vector3, b: THREE.Vector3, r: number, open = false) =>
    rod("bamboo", a, b, r, { open, inner: "rope", nodePart: "wood" });
  /** Dây mây buộc chéo chữ X tại mối nối cột–thanh. */
  const lash = (p: THREE.Vector3, r: number, yaw = 0) => {
    for (const s of [-1, 1])
      add("rope", new THREE.TorusGeometry(r * 1.05, 0.012, 4, 10), p, E(Math.PI / 2 + s * 0.6, yaw, 0), 0.05);
  };
  const [W, D] = coopHalfSize(tier);

  // ── Nền sân: đất bo góc, viền cỏ lộ ra ngoài hàng rào
  const pad = (w: number, d: number, r: number) => {
    const s = new THREE.Shape();
    s.moveTo(-w / 2 + r, -d / 2);
    s.lineTo(w / 2 - r, -d / 2);
    s.quadraticCurveTo(w / 2, -d / 2, w / 2, -d / 2 + r);
    s.lineTo(w / 2, d / 2 - r);
    s.quadraticCurveTo(w / 2, d / 2, w / 2 - r, d / 2);
    s.lineTo(-w / 2 + r, d / 2);
    s.quadraticCurveTo(-w / 2, d / 2, -w / 2, d / 2 - r);
    s.lineTo(-w / 2, -d / 2 + r);
    s.quadraticCurveTo(-w / 2, -d / 2, -w / 2 + r, -d / 2);
    return new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false }).rotateX(-Math.PI / 2);
  };
  // Viền cỏ quanh đế bỏ: mặt đất vườn đã pha cỏ khô quanh chuồng, viền xanh riêng trông như tấm dán
  add("soil", pad(2 * W + 0.2, 2 * D + 0.2, 0.25), [0, 0.02, 0], E(0, 0, 0), 0);
  // Sỏi lấm tấm trên sân
  for (let i = 0; i < 26; i++)
    add("soil", new THREE.DodecahedronGeometry(0.03 + Math.abs(rnd()) * 0.04, 0), [rnd() * (2 * W - 0.4), 0.08, rnd() * (2 * D - 0.4)], E(rnd(), rnd(), 0), 0.25);

  // ── Hàng rào: cột tre to đầu rỗng, 3 thanh ngang buộc dây, chừa cổng 1,2 m giữa mặt trước
  const railY = [0.18, 0.5, 0.8];
  const fence = (a: THREE.Vector3, b: THREE.Vector3) => {
    const n = Math.max(1, Math.round(a.distanceTo(b) / 1.0));
    const yaw = Math.atan2(b.x - a.x, b.z - a.z);
    for (let i = 0; i <= n; i++) {
      const p = a.clone().lerp(b, i / n);
      bamboo(p, p.clone().setY(0.98 + rnd() * 0.06), 0.1, true);
      for (const y of railY.slice(1)) lash(p.clone().setY(y), 0.1, yaw);
    }
    for (const y of railY)
      bamboo(a.clone().setY(y), b.clone().setY(y), 0.05);
  };
  fence(v(-W, 0, -D), v(W, 0, -D));
  fence(v(-W, 0, -D), v(-W, 0, D));
  fence(v(W, 0, -D), v(W, 0, D));
  fence(v(-W, 0, D), v(-0.6, 0, D));
  fence(v(0.6, 0, D), v(W, 0, D));
  // Cánh cổng ván dọc + khung + giằng chéo chữ Z; ban ngày mở ra ngoài quanh cột trái cho gà vịt đi dạo
  const swing = open ? -1.9 : 0;
  const leaf = (g: THREE.BufferGeometry, x: number, y: number, z: number, roll = 0) =>
    add("wood", g.rotateZ(roll).translate(x + 0.55, y, z).rotateY(swing), [-0.55, 0, D]);
  for (let i = 0; i < 6; i++) leaf(box(0.17, 0.82, 0.04), -0.45 + i * 0.18, 0.5, 0, rnd() * 0.02);
  for (const y of [0.18, 0.82]) leaf(box(1.1, 0.08, 0.05), 0, y, 0.04);
  leaf(box(0.06, 0.82, 0.05), 0, 0.5, 0.04, Math.atan2(1.04, 0.64));

  // ── Thân chuồng nhà sàn: phòng ngủ trái, dãy ổ đẻ phải; sàn cao 0,75 m
  const x0 = -1.7,
    x1 = 0.9,
    z0 = -1.6,
    z1 = 0.1,
    fy = 0.75,
    wy = 1.6;
  for (const x of [x0, (x0 + x1) / 2, x1])
    for (const z of [z0, z1]) {
      bamboo(v(x, 0, z), v(x, wy + 0.1, z), 0.075);
      lash(v(x, fy, z), 0.075);
    }
  add("wood", box(x1 - x0 + 0.2, 0.08, z1 - z0 + 0.2), [(x0 + x1) / 2, fy, (z0 + z1) / 2]);
  bamboo(v(x0, fy - 0.05, z1 + 0.1), v(x1, fy - 0.05, z1 + 0.1), 0.06);
  // Vách ván dọc so le độ cao; mặt trước chừa cửa bên trái
  const planks = (from: THREE.Vector3, to: THREE.Vector3, top: number, skip?: [number, number]) => {
    const len = from.distanceTo(to);
    const n = Math.round(len / 0.2);
    const ang = Math.atan2(to.z - from.z, to.x - from.x);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      if (skip && t > skip[0] && t < skip[1]) continue;
      const h = top - fy - Math.abs(rnd()) * 0.04;
      const p = from.clone().lerp(to, t);
      add("wood", box(len / n - 0.015, h, 0.045), [p.x, fy + h / 2, p.z], E(0, -ang, rnd() * 0.015));
    }
  };
  planks(v(x0, 0, z0), v(x1, 0, z0), wy);
  planks(v(x0, 0, z0), v(x0, 0, z1), wy);
  planks(v(x1, 0, z0), v(x1, 0, z1), wy);
  planks(v(x0, 0, z1), v(x1, 0, z1), wy, [0.1, 0.4]);
  // Khung cửa + xà ngang dưới mái
  for (const x of [x0 + 0.24, x0 + 1.06]) bamboo(v(x, fy, z1 + 0.04), v(x, wy, z1 + 0.04), 0.04);
  for (const z of [z0, z1]) bamboo(v(x0 - 0.3, wy, z), v(x1 + 0.3, wy, z), 0.06);

  // Cầu dốc từ cửa xuống sân: ván + nẹp tre chống trượt
  const rx = x0 + 0.65,
    run = 1.25;
  const slope = Math.atan2(fy, run);
  const rampLen = Math.hypot(fy, run);
  add("wood", box(0.7, 0.05, rampLen), [rx, fy / 2, z1 + run / 2], E(slope, 0, 0));
  for (let i = 1; i < 6; i++)
    add("bamboo", new THREE.CylinderGeometry(0.022, 0.022, 0.7, 6), [rx, fy - (fy * i) / 6 + 0.045, z1 + (run * i) / 6], E(0, 0, Math.PI / 2));

  // ── Mái tranh 2 mái, nóc dọc trục x, cao 2,2 m
  const cx = (x0 + x1) / 2,
    cz = (z0 + z1) / 2,
    half = (z1 - z0) / 2 + 0.55,
    ridge = 2.15,
    eave = 1.4,
    span = x1 - x0 + 1.0;
  const pitch = Math.atan2(ridge - eave, half);
  const slopeLen = Math.hypot(ridge - eave, half);
  // Khung mái (tấm lót) để khe giữa các lá không lộ trời
  for (const s of [-1, 1])
    add("wood", box(span - 0.1, 0.04, slopeLen), [cx, (ridge + eave) / 2 - 0.05, cz + (s * half) / 2], E(s * pitch, 0, 0), 0);
  // Tam giác đầu hồi ván dọc
  for (const side of [x0, x1]) {
    const n = 8;
    for (let i = 0; i < n; i++) {
      const z = z0 + ((i + 0.5) / n) * (z1 - z0);
      const h = Math.max(0.05, (ridge - 0.1 - wy) * (1 - Math.abs(z - cz) / ((z1 - z0) / 2 + 0.2)));
      add("wood", box(0.045, h, (z1 - z0) / n - 0.015), [side, wy + h / 2, z]);
    }
  }
  /**
   * Lợp tranh như thực vật dạng thẻ (vegetation leaf cards): mỗi lá là thanh mỏng thuôn, xếp hàng từ
   * mép mái lên nóc, hàng trên đè hàng dưới; chiều dài + góc rủ ngẫu nhiên làm mép mái lởm chởm.
   */
  const thatchSlope = (
    origin: THREE.Vector3, // điểm giữa mép trên (nóc)
    down: THREE.Vector3, // hướng dốc xuống (đơn vị)
    across: THREE.Vector3, // hướng dọc nóc (đơn vị)
    length: number,
    width: number,
    rows: number,
  ) => {
    const { q: qBase, normal } = slopeFrame(down, across);
    for (let row = rows - 1; row >= 0; row--) {
      const t = (row + 0.5) / rows;
      const n = Math.round(width / 0.13);
      for (let i = 0; i < n; i++) {
        const bladeLen = length / rows + 0.3 + rnd() * 0.18 + (row === rows - 1 ? 0.12 : 0);
        const bw = width / n + 0.04 + rnd() * 0.04;
        // Lá thuôn đầu: hộp dẹt có đáy hẹp hơn
        const g = new THREE.CylinderGeometry(bw * 0.35, bw * 0.5, bladeLen, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 0.12).rotateX(Math.PI / 2);
        const off = (i + 0.5 + (row % 2) * 0.5) / n - 0.5;
        const p = origin
          .clone()
          .addScaledVector(across, off * width)
          .addScaledVector(down, t * length)
          .addScaledVector(normal, 0.05 + (rows - row) * 0.025);
        const q = qBase.clone().multiply(new THREE.Quaternion().setFromEuler(E(0.06 + rnd() * 0.12, rnd() * 0.15, rnd() * 0.08)));
        add("thatch", g, p, q, 0.12);
      }
    }
  };
  for (const s of [-1, 1])
    thatchSlope(v(cx, ridge, cz), v(0, -(ridge - eave), s * half).normalize(), v(1, 0, 0), slopeLen, span, 5);
  // Nóc: thanh tre lớn buộc dây + cặp tre chéo bắt chéo trên nóc ở hai đầu
  bamboo(v(x0 - 0.6, ridge + 0.12, cz), v(x1 + 0.6, ridge + 0.12, cz), 0.1, true);
  for (const x of [x0 - 0.2, x1 + 0.2]) {
    lash(v(x, ridge + 0.12, cz), 0.1, Math.PI / 2);
    for (const s of [-1, 1]) bamboo(v(x, ridge - 0.08, cz - s * 0.4), v(x, ridge + 0.4, cz + s * 0.15), 0.05, true);
  }

  // ── Dãy ổ đẻ bên phải: bậc 1/2/3 có 2/3/4 ngăn (mỗi ngăn 0,575 m) có bó rơm, mái hiên tranh dốc về +x
  const nx0 = x1,
    nests = tier + 1,
    nx1 = x1 + 0.575 * nests,
    nz0 = z0 + 0.15,
    nz1 = z1 - 0.05,
    ny = fy,
    nh = 0.5;
  const cell = (nx1 - nx0) / nests;
  for (let k = 1; k <= nests; k++)
    for (const z of [nz0, nz1]) bamboo(v(nx0 + k * cell, 0, z), v(nx0 + k * cell, ny + nh + 0.1, z), 0.06);
  add("wood", box(nx1 - nx0, 0.06, nz1 - nz0), [(nx0 + nx1) / 2, ny, (nz0 + nz1) / 2]);
  planks(v(nx0, 0, nz0), v(nx1, 0, nz0), ny + nh);
  planks(v(nx1, 0, nz0), v(nx1, 0, nz1), ny + nh);
  for (let k = 1; k < nests; k++)
    add("wood", box(0.05, nh, nz1 - nz0), [nx0 + k * cell, ny + nh / 2, (nz0 + nz1) / 2]);
  bamboo(v(nx0, ny + 0.12, nz1), v(nx1, ny + 0.12, nz1), 0.035); // gờ chắn trứng lăn
  for (let c = 0; c < nests; c++)
    for (let k = 0; k < 2; k++)
      add("thatch", box(cell - 0.15, 0.14, 0.3), [nx0 + (c + 0.5) * cell, ny + 0.1 + k * 0.12, (nz0 + nz1) / 2 + (k ? -0.12 : 0.1)], E(0, rnd() * 0.2, 0), 0.06);
  const lt = v(nx0 - 0.05, wy - 0.05, cz);
  const lb = v(nx1 + 0.35, ny + nh + 0.12, cz);
  thatchSlope(lt, lb.clone().sub(lt).normalize(), v(0, 0, 1), lt.distanceTo(lb), nz1 - nz0 + 0.7, 3);

  // ── Sào đậu trong sân
  bamboo(v(-0.9, 0, 1.2), v(-0.9, 0.5, 1.2), 0.05);
  bamboo(v(1.4, 0, 1.2), v(1.4, 0.5, 1.2), 0.05);
  bamboo(v(-1.05, 0.5, 1.2), v(1.55, 0.5, 1.2), 0.045);
  // Máng ăn gỗ dựng cho mọi bậc (cạnh hàng rào trái, phía trước sân) để dễ thấy khi đổ thức ăn.
  const tx = -W + 0.45,
    tz = 0.55;
  add("wood", box(0.36, 0.05, 1.2), [tx, 0.12, tz]);
  for (const s of [-1, 1]) add("wood", box(0.04, 0.14, 1.2), [tx + s * 0.18, 0.17, tz]);
  for (const dz of [-0.6, 0.6]) add("wood", box(0.36, 0.14, 0.04), [tx, 0.17, tz + dz]);
  if (tier === 3) {
    // Sào đậu thứ hai cao hơn ở bậc 3.
    bamboo(v(-1.8, 0, 0.6), v(-1.8, 0.85, 0.6), 0.05);
    bamboo(v(-1.8, 0, 1.6), v(-1.8, 0.85, 1.6), 0.05);
    bamboo(v(-1.8, 0.85, 0.45), v(-1.8, 0.85, 1.75), 0.045);
  }

  return finish();
}

/** Chuồng gà theo bậc; đặt theo tâm sân chuồng, mặt có cổng hướng +z. */
export function ChickenCoop(props: {
  position?: [number, number, number];
  rotationY?: number;
  tier?: CoopTier;
  feedRatio?: number;
  open?: boolean;
}) {
  const tier = props.tier ?? 1;
  const open = props.open ?? false;
  const geos = useMemo(() => build(tier, open), [tier, open]);
  useDispose(geos, (parts) => parts.forEach(([, geometry]) => geometry.dispose()));
  const [W] = coopHalfSize(tier);
  const r = Math.min(1, Math.max(0, props.feedRatio ?? 0));
  return (
    <group position={props.position} rotation-y={props.rotationY ?? 0}>
      {geos.map(([p, g]) => (
        <mesh key={p} geometry={g} castShadow receiveShadow>
          <meshStandardMaterial
            vertexColors
            roughness={p === "bamboo" ? 0.55 : 0.9}
            flatShading={p === "thatch" || p === "rope"}
            side={p === "bamboo" || p === "thatch" ? THREE.DoubleSide : THREE.FrontSide}
          />
        </mesh>
      ))}
      {r > 0 && (
        <mesh position={[-W + 0.45, 0.155 + 0.03 * r, 0.55]} castShadow receiveShadow>
          <boxGeometry args={[0.28, 0.03 + 0.06 * r, 1.12]} />
          <meshStandardMaterial color="#e3b63a" roughness={0.9} />
        </mesh>
      )}
    </group>
  );
}
