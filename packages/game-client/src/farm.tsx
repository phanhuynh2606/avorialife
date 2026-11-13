// Nông trại riêng 44 × 36 m theo ảnh mẫu (bố cục 4 khu, cao ~6 m): lối đất cam chữ thập rộng 3 m, cổng gỗ tròn giữa mặt trước (+z).
// Sau trái: nhà + cây khế + ngõ đá + bàn ghế · Sau phải: ruộng lưới 8 × 6 ô riêng, mỗi ô 1 cây · Trước trái: ao viền đá có sen, cầu ao
// · Trước phải: khu gà nền cỏ khô, đống rơm. Rào nan dọc bao ngoài; rào trong chỉ quanh ruộng, khu gà, mép khu nhà.
// Bụi tre rậm ở các góc trong vườn, lũy tre thưa ngoài xa che mép thế giới. Gộp theo vật liệu → ~10 lần vẽ.
import { useMemo } from "react";
import * as THREE from "three/webgpu";
import { E, makeKit, v } from "./kit";

const HW = 22, // nửa rộng
  HD = 18, // nửa sâu
  PATH = 1.5; // nửa bề rộng lối đất

// Ruộng: lưới 8 × 6 = 48 ô riêng (tối đa Lv 20), mỗi ô 1 cây; thứ tự mở từ hàng sát lối đi chính ra sau
const PLOT = { size: 1.6, gap: 0.35, cols: 8, rows: 6, cx: 11.75, cz: -9.75 };
const plotCenters = Array.from({ length: PLOT.cols * PLOT.rows }, (_, i) => {
  const step = PLOT.size + PLOT.gap;
  return [
    PLOT.cx + ((i % PLOT.cols) - (PLOT.cols - 1) / 2) * step,
    PLOT.cz + ((PLOT.rows - 1) / 2 - Math.floor(i / PLOT.cols)) * step,
  ] as [number, number];
});

/** Vị trí đặt công trình theo khu; trang chơi và trang thử dùng chung để khỏi lệch nhau. */
export const FARM = {
  house: [-10, 0, -12] as [number, number, number],
  tree: [-17.5, 0, -10] as [number, number, number],
  pond: [-10.5, 0, 8.5] as [number, number, number],
  coop: [15, 0, 6] as [number, number, number],
  spawn: [0, 0, 13] as [number, number, number],
  /** Tâm 48 ô đất theo thứ tự mở khóa (ô 0 sát lối đi). */
  plots: plotCenters,
};

const COLORS = {
  wood: "#d97f2e",
  woodLight: "#f0a040",
  bolt: "#6b6b66",
  stone: "#a8a49a",
  soil: "#6e4a2c",
  culm: "#a3b83c",
  node: "#7d8a2a",
  leaf: "#9cc43a",
  mound: "#a8b95a",
  rim: "#a87848",
  hay: "#e8c25a",
  pot: "#c46a3c",
  bush: "#6a9c38",
  lily: "#4f8f3a",
  lotus: "#f2a3b8",
} as const;

function build(unlocked: number, houseLevel: number) {
  const { add, box, rod, rnd, finish } = makeKit(COLORS, 23);
  const UP = v(0, 1, 0);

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
      post(a.clone().lerp(b, t), end ? 1.2 : 1.0, end ? 0.16 : 0.12, yaw);
    }
    const cuts = [0, ...gaps.flat(), 1];
    for (let k = 0; k < cuts.length; k += 2) {
      const t0 = cuts[k]!,
        t1 = cuts[k + 1]!;
      if (t1 - t0 < 0.01) continue;
      const mid = a.clone().lerp(b, (t0 + t1) / 2).addScaledVector(side, 0.08);
      for (const y of [0.35, 0.7]) {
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
  fence(v(-HW, 0, -HD), v(-HW, 0, HD));
  fence(v(HW, 0, -HD), v(HW, 0, HD));
  fence(v(-HW, 0, HD), v(HW, 0, HD), [gap(2 * HW, HW, 3.4)]);
  for (const s of [-1, 1]) {
    const x = s * 1.45;
    add("wood", box(0.4, 0.22, 0.4), [x, 0.11, HD], E(0, 0, 0), 0.05);
    add("wood", box(0.3, 1.6, 0.3), [x, 0.22 + 0.8, HD], E(0, 0, 0), 0.08);
    // Giằng chéo từ cột lên xà
    add("woodLight", box(0.12, 0.7, 0.1), [x - s * 0.28, 1.55, HD], E(0, 0, s * 0.8), 0.08);
    // Bọc đầu xà
    add("wood", box(0.34, 0.36, 0.36), [s * 1.45, 1.95, HD], E(0, 0, 0), 0.05);
  }
  add("woodLight", box(3.9, 0.3, 0.3), [0, 1.95, HD], E(0, 0, 0), 0.06);

  // ── Rào trong như ảnh: mép dưới khu nhà; trái + dưới ruộng; trái + trên khu gà. Khu ao để trống.
  const zl = HW - PATH,
    zd = HD - PATH;
  fence(v(-HW, 0, -PATH), v(-PATH, 0, -PATH), [gap(zl, zl - 3)]);
  fence(v(PATH, 0, -HD), v(PATH, 0, -PATH), [gap(zd, zd - 4)]);
  fence(v(PATH, 0, -PATH), v(HW, 0, -PATH), [gap(zl, zl / 2)]);
  fence(v(PATH, 0, PATH), v(HW, 0, PATH));
  fence(v(PATH, 0, PATH), v(PATH, 0, HD), [gap(zd, zd / 2)]);

  // ── Ruộng: ô đã mở = đất nâu đắp cao viền đất sáng; ô chưa mở = cỏ viền mờ; ô kế tiếp cắm biển MUA
  const half = PLOT.size / 2;
  plotCenters.forEach(([x, z], i) => {
    if (i < unlocked) {
      add("soil", box(PLOT.size - 0.16, 0.14, PLOT.size - 0.16), [x, 0.07, z], E(0, 0, 0), 0.05);
      for (const s of [-1, 1]) {
        add("rim", box(PLOT.size, 0.1, 0.08), [x, 0.05, z + s * (half - 0.04)], E(0, 0, 0), 0.04);
        add("rim", box(0.08, 0.1, PLOT.size - 0.16), [x + s * (half - 0.04), 0.05, z], E(0, 0, 0), 0.04);
      }
    } else {
      for (const s of [-1, 1]) {
        add("bush", box(PLOT.size, 0.02, 0.05), [x, 0.012, z + s * (half - 0.025)], E(0, 0, 0), 0.02);
        add("bush", box(0.05, 0.02, PLOT.size - 0.1), [x + s * (half - 0.025), 0.012, z], E(0, 0, 0), 0.02);
      }
    }
    if (i === unlocked) {
      add("wood", box(0.08, 0.75, 0.08), [x, 0.37, z + 0.3]);
      add("woodLight", box(0.7, 0.36, 0.05), [x, 0.75, z + 0.34], E(0, 0, 0), 0.02);
    }
  });

  // ── Khu nhà: ngõ đá cong từ bậc cửa ra lối giữa, bàn ghế gỗ, chậu cây
  const [hx, , hz] = FARM.house;
  // Ngõ bắt đầu ngay chân bậc thềm; cấp 3 có sân gạch phủ trước nhà nên bắt đầu từ góc sân
  const [sx0, sz0] = houseLevel === 3 ? [hx + 6.3, hz + 6.6] : [hx, hz + (houseLevel === 2 ? 4.7 : 3.5)];
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const x = THREE.MathUtils.lerp(sx0, -PATH - 0.6, t) + Math.sin(t * Math.PI) * (houseLevel === 3 ? 0.4 : 1.2);
    const z = THREE.MathUtils.lerp(sz0, -4.5, t * t);
    for (const s of [-1, 1])
      add("stone", new THREE.CylinderGeometry(0.42, 0.45, 0.08, 7), [x + s * 0.45 + rnd() * 0.15, 0.04, z + rnd() * 0.2], E(0, rnd() * 3, 0), 0.12);
  }
  const bench = (x: number, z: number, table = false) => {
    const w = table ? 1.2 : 1.4,
      h = table ? 0.72 : 0.45,
      d = table ? 0.7 : 0.38;
    add("woodLight", box(w, 0.07, d), [x, h, z]);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) add("wood", box(0.07, h, 0.07), [x + sx * (w / 2 - 0.08), h / 2, z + sz * (d / 2 - 0.06)]);
  };
  bench(hx - 4.5, hz + 4.6, true);
  bench(hx - 4.5, hz + 3.9);
  bench(hx - 4.5, hz + 5.3);
  const pot = (x: number, z: number, big: boolean) => {
    const r = big ? 0.3 : 0.2;
    add("pot", new THREE.CylinderGeometry(r, r * 0.75, r * 1.5, 10), [x, r * 0.75, z]);
    add("bush", new THREE.IcosahedronGeometry(r * 1.4, 1), [x, r * 1.5 + r * 0.9, z], E(rnd(), rnd(), 0), 0.15);
  };
  for (const [x, z, big] of [
    [hx + 3.3, hz + 4.6, true],
    [hx + 4.0, hz + 4.2, false],
    [hx - 1.6, hz + 4.6, false],
    [hx + 1.6, hz + 4.6, false],
    [hx + 5.5, hz + 4.5, true],
  ] as const)
    pot(x, z, big);

  // ── Ao: viền đá xám quanh mép, lá sen + hoa, cầu ao ván gỗ chìa ra nước, chum sành
  const [px, , pz] = FARM.pond;
  const R = 4.6;
  for (let a = 0; a < Math.PI * 2; a += 0.21) {
    const r = R + 0.25 + rnd() * 0.15;
    add("stone", new THREE.DodecahedronGeometry(0.42 + rnd() * 0.12, 0).scale(1, 0.55, 1), [px + Math.cos(a) * r, 0.14, pz + Math.sin(a) * r], E(rnd(), rnd() * 3, rnd()), 0.15);
  }
  for (let i = 0; i < 9; i++) {
    const a = rnd() * Math.PI * 2,
      r = Math.min(1 + Math.abs(rnd()) * 5, 3.6);
    const x = px + Math.cos(a) * r,
      z = pz + Math.sin(a) * r;
    add("lily", new THREE.CircleGeometry(0.42, 10, 0.3, Math.PI * 1.8).rotateX(-Math.PI / 2), [x, 0.05, z], E(0, rnd() * 6, 0), 0.12);
    if (i % 3 === 0) add("lotus", new THREE.ConeGeometry(0.16, 0.22, 6), [x + 0.1, 0.16, z], E(Math.PI, 0, 0));
  }
  for (let i = 0; i < 6; i++) add("woodLight", box(0.32, 0.06, 1.4), [px + 2.7 + i * 0.34, 0.22, pz + 2.6], E(0, 0.75, 0), 0.1);
  add("pot", new THREE.SphereGeometry(0.36, 12, 8).scale(1, 1.15, 1), [px - 4.2, 0.4, pz + 4.4]);

  // ── Khu gà: đống rơm vàng + rơm vương
  add("hay", new THREE.SphereGeometry(1.1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.55, 1), [6.5, 0, 12], E(0, 0, 0), 0.1);
  for (let i = 0; i < 18; i++) add("hay", box(0.5, 0.02, 0.05), [6.5 + rnd() * 3, 0.03, 12 + rnd() * 3], E(0, rnd() * 3, 0), 0.15);

  // ── Tre theo bảng bụi tre: gốc ụ đất 3 m có đá + dương xỉ, 8–12 thân 6–9 m mọc gần thẳng hơi xòe, có đốt;
  // từ 40% thân trở lên mọc cành ngắn chĩa ra, đầu cành là chùm 5–6 lá lưỡi mác xòe rủ.
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0);
  leafShape.quadraticCurveTo(0.07, 0.2, 0, 0.62);
  leafShape.quadraticCurveTo(-0.07, 0.2, 0, 0);
  const leafGeo = new THREE.ShapeGeometry(leafShape, 3);
  const rot = (axis: THREE.Vector3, a: number) => new THREE.Quaternion().setFromAxisAngle(axis, a);
  const X = v(1, 0, 0);
  /** Chùm lá xòe quạt ở đầu cành, hướng `yaw`, lá rủ dần xuống. */
  const spray = (at: THREE.Vector3, yaw: number, n: number) => {
    for (let k = 0; k < n; k++) {
      const fan = (k / (n - 1) - 0.5) * 1.4;
      const q = rot(UP, yaw + fan).multiply(rot(X, Math.PI / 2 + 0.25 + Math.abs(fan) * 0.4 + rnd() * 0.2));
      add("leaf", leafGeo.clone().scale(1 + rnd() * 0.3, 1 + rnd() * 0.3, 1), at, q, 0.16);
    }
  };
  const culm = (base: THREE.Vector3, h: number, out: THREE.Vector3, branches: number) => {
    const at = (t: number) => base.clone().addScaledVector(UP, h * t).addScaledVector(out, h * 0.12 * t * t);
    for (let i = 0; i < 6; i++) rod("culm", at(i / 6), at((i + 1) / 6), 0.075 * (1 - i * 0.1), { nodePart: "node" });
    for (let i = 0; i < branches; i++) {
      const t = 0.4 + (0.6 * (i + 0.5)) / branches;
      const yaw = Math.atan2(out.x, out.z) + rnd() * 2.4;
      const dir = v(Math.sin(yaw), 0.35, Math.cos(yaw)).normalize();
      const p0 = at(t),
        p1 = p0.clone().addScaledVector(dir, 0.45 + Math.abs(rnd()) * 0.3);
      rod("culm", p0, p1, 0.015);
      spray(p1, yaw, 5 + (i % 2));
    }
    spray(at(1), rnd() * 6, 6); // ngọn
  };
  const clump = (p: THREE.Vector3, culms: number, h: number, branches: number) => {
    add("mound", new THREE.SphereGeometry(1.5, 12, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.12, 1), [p.x, 0, p.z], E(0, 0, 0), 0.06);
    for (let k = 0; k < 4; k++)
      add("stone", new THREE.DodecahedronGeometry(0.18 + Math.abs(rnd()) * 0.12, 0).scale(1, 0.6, 1), p.clone().add(v(rnd() * 2.4, 0.1, rnd() * 2.4)), E(rnd(), rnd(), 0), 0.15);
    for (let k = 0; k < 5; k++) spray(p.clone().add(v(rnd() * 2.2, 0.05, rnd() * 2.2)), rnd() * 6, 5); // dương xỉ gốc
    for (let k = 0; k < culms; k++) {
      const base = p.clone().add(v(rnd() * 1.1, 0.1, rnd() * 1.1));
      const out = base.clone().sub(p).setY(0);
      if (out.lengthSq() < 1e-4) out.set(rnd(), 0, rnd());
      culm(base, h + rnd() * 2.5, out.normalize(), branches);
    }
  };
  // Bụi rậm ở góc vườn như ảnh nông trại
  for (const [x, z] of [
    [-20, -16],
    [-20.3, -6],
    [-20.3, 3],
    [20, -16.3],
    [20.3, 9],
  ] as const)
    clump(v(x, 0, z), 11, 6.5, 7);
  // Lũy tre ngoài cách rào 10 m, thưa và ít cành hơn (ở xa, sau sương), chừa trống trước cổng
  for (let x = -HW - 10; x <= HW + 10; x += 8) {
    clump(v(x + rnd() * 2, 0, -HD - 10), 8, 7, 4);
    if (Math.abs(x) > 10) clump(v(x + rnd() * 2, 0, HD + 10), 8, 7, 4);
  }
  for (let z = -HD - 2; z <= HD + 2; z += 8) {
    clump(v(-HW - 10, 0, z + rnd() * 2), 8, 7, 4);
    clump(v(HW + 10, 0, z + rnd() * 2), 8, 7, 4);
  }

  return finish();
}

/** Nền + lối đất + ao + rào + ruộng + đồ trang trí + tre của nông trại. */
/** Biển chữ MUA vẽ bằng canvas, dán lên tấm gỗ của ô kế tiếp. */
function BuySign({ at }: { at: [number, number] }) {
  const tex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 128;
    const g = c.getContext("2d")!;
    g.fillStyle = "#5a3412";
    g.font = "bold 92px sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("MUA", 128, 70);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  return (
    <mesh position={[at[0], 0.75, at[1] + 0.37]}>
      <planeGeometry args={[0.64, 0.32]} />
      <meshStandardMaterial map={tex} transparent roughness={0.9} />
    </mesh>
  );
}

/** `unlocked`: số ô đất đã mở (6 lúc mới vào, tối đa 48); `houseLevel` để ngõ đá không đè lên thềm/sân nhà. */
export function Yard({ unlocked = 6, houseLevel = 1 }: { unlocked?: number; houseLevel?: number }) {
  const geos = useMemo(() => build(unlocked, houseLevel), [unlocked, houseLevel]);
  return (
    <>
      {/* Đất ngoài đủ rộng để mép nằm sau sương mù */}
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <circleGeometry args={[320, 48]} />
        <meshStandardMaterial color="#8db544" roughness={1} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.005, 0]} receiveShadow>
        <planeGeometry args={[2 * HW, 2 * HD]} />
        <meshStandardMaterial color="#93c043" roughness={1} />
      </mesh>
      {/* Lối đất cam chữ thập, sân đất trước nhà, nền cỏ khô khu gà */}
      {(
        [
          [0, 0, 2 * PATH, 2 * HD + 2],
          [0, 0, 2 * HW, 2 * PATH],
          [FARM.house[0], FARM.house[2] + 4.2, 13, 4.5],
          [(HW + PATH) / 2, (HD + PATH) / 2, HW - PATH, HD - PATH],
        ] as const
      ).map(([x, z, w, d], i) => (
        <mesh key={i} rotation-x={-Math.PI / 2} position={[x, 0.01 + i * 0.002, z]} receiveShadow>
          <planeGeometry args={[w, d]} />
          <meshStandardMaterial color={i === 3 ? "#c9b25a" : "#e0aa6c"} roughness={1} />
        </mesh>
      ))}
      <mesh rotation-x={-Math.PI / 2} position={[FARM.pond[0], 0.02, FARM.pond[2]]}>
        <circleGeometry args={[4.6, 40]} />
        <meshStandardMaterial color="#5aa7b0" roughness={0.12} metalness={0.1} />
      </mesh>
      {geos.map(([p, g]) => (
        <mesh key={p} geometry={g} castShadow={p !== "lily"} receiveShadow>
          <meshStandardMaterial
            vertexColors
            roughness={p === "pot" ? 0.6 : 0.9}
            flatShading={p === "stone" || p === "bush" || p === "mound"}
            side={p === "leaf" || p === "lily" ? THREE.DoubleSide : THREE.FrontSide}
          />
        </mesh>
      ))}
      {unlocked < plotCenters.length && <BuySign at={plotCenters[unlocked]!} />}
    </>
  );
}
