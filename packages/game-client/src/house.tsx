// Nhà của người chơi theo bảng thiết kế "Nhà 3 cấp": tường vàng, chân tường đá xám, mái ngói đỏ 2 mái dốc 32° (hiên gãy 16°)
// có hàng ngói ngang + bờ nóc cuộn đầu. Cửa chính 2 cánh rộng 1,3 m hướng +z.
// Cấp 1 "Nhà nhỏ" 5 × 4 m, cao 4 m · Cấp 2 "Nhà mái hiên" 7,2 × 4,5 m, cao 4,5 m, hiên 4 cột gỗ kê bệ đá + đèn lồng đỏ
// · Cấp 3 "Nhà rộng + bếp" 9,2 m: cấp 2 + chái bếp mở bên phải (lò gạch đang cháy, củi, chum, ống khói tỏa khói), sân gạch tàu.
import { useMemo } from "react";
import { useDispose } from "./hooks/use-dispose";
import * as THREE from "three/webgpu";
import { E, makeKit, slopeFrame, v } from "./kit";

// Bảng màu lấy từ ô màu của bản vẽ
const COLORS = {
  wall: "#f6c24e",
  stone: "#8c8a86",
  tile: "#e2533a",
  ridge: "#c8422c",
  wood: "#8a5230",
  door: "#6e3f22",
  dark: "#2e2620",
  brick: "#d98a62",
  chimney: "#b55a3c",
  jar: "#8a5230",
  fire: "#ff8a2a",
  lantern: "#e0322a",
  smoke: "#d8d8d8",
} as const;
type Part = keyof typeof COLORS;

export type HouseLevel = 1 | 2 | 3;
type Opening = { x: number; w: number; y0: number; h: number; door?: boolean };

const PITCH = (32 * Math.PI) / 180;
// Mái hiên gãy dốc thoải hơn mái chính để mép mái nằm trên đầu cột, không che kín tường như mái thẳng một dốc
const PORCH_PITCH = (16 * Math.PI) / 180;
const P = 0.35; // cao nền
const H = 2.2; // cao tường trên nền
const T = 0.2; // dày tường
const BASE = 0.55; // chân tường đá

function build(level: HouseLevel) {
  const { add, box, rnd, finish } = makeKit(COLORS, 11);
  const W = level === 1 ? 5 : 7.2,
    D = level === 1 ? 4 : 4.5,
    porch = level === 1 ? 0.5 : 1.4,
    front = D / 2 + porch;
  const top = P + H,
    tanA = Math.tan(PITCH),
    ridgeY = top + (D / 2) * tanA;

  // ── Nền đá xám + bậc thềm trước cửa
  add("stone", box(W + 0.4, P, D + porch + 0.4), [0, P / 2, porch / 2], E(0, 0, 0), 0.04);
  for (const [i, h] of [0.12, 0.24].entries())
    add("stone", box(level === 1 ? 1.8 : 2.6, h, 0.32), [0, h / 2, front + 0.2 + 0.3 * (1 - i) + 0.02], E(0, 0, 0), 0.05);

  type Put = (p: Part, g: THREE.BufferGeometry, lx: number, y: number, lz?: number) => void;
  /** Khung gỗ quanh lỗ; cửa sổ có chấn song + nền tối phía trong, cửa đi 2 cánh ô pa-nô. */
  const opening = (put: Put, o: Opening) => {
    const y0 = P + o.y0,
      fz = T / 2 + 0.03,
      f = 0.1;
    put("wood", box(o.w + 2 * f, f, 0.08), o.x, y0 + o.h + f / 2, fz);
    if (!o.door) put("wood", box(o.w + 2 * f, f, 0.12), o.x, y0 - f / 2, fz + 0.02);
    for (const s of [-1, 1]) put("wood", box(f, o.h, 0.08), o.x + s * (o.w / 2 + f / 2), y0 + o.h / 2, fz);
    if (o.door) {
      for (const s of [-1, 1]) {
        const cx = o.x + (s * o.w) / 4;
        put("door", box(o.w / 2 - 0.02, o.h - 0.02, 0.06), cx, y0 + o.h / 2, -0.02);
        // Hai ô pa-nô nổi mỗi cánh
        for (const y of [o.h * 0.3, o.h * 0.72])
          put("wood", box(o.w / 2 - 0.2, o.h * 0.3, 0.03), cx, y0 + y, 0.025);
      }
      return;
    }
    put("dark", box(o.w, o.h, 0.04), o.x, y0 + o.h / 2, -0.04);
    const bars = Math.max(2, Math.round(o.w / 0.17) - 1);
    for (let i = 1; i <= bars; i++)
      put("wood", box(0.045, o.h, 0.045), o.x - o.w / 2 + (i * o.w) / (bars + 1), y0 + o.h / 2, 0.02);
  };

  /** Tường dài `len` có lỗ cửa; đặt tại `at`, xoay `yaw` (0 = mặt ngoài nhìn +z). Chân tường đá xám ốp ngoài. */
  const wall = (len: number, at: THREE.Vector3, yaw: number, holes: Opening[] = [], h = H) => {
    const q = new THREE.Quaternion().setFromAxisAngle(v(0, 1, 0), yaw);
    const put: Put = (part, g, lx, y, lz = 0) =>
      add(part, g, at.clone().add(v(lx, y, lz).applyQuaternion(q)), q, part === "wall" ? 0.03 : 0.08);
    let cur = -len / 2;
    for (const o of [...holes].sort((a, b) => a.x - b.x)) {
      const l = o.x - o.w / 2;
      if (l > cur) put("wall", box(l - cur, h, T), (cur + l) / 2, P + h / 2);
      if (o.y0 > 0) put("wall", box(o.w, o.y0, T), o.x, P + o.y0 / 2);
      const above = h - o.y0 - o.h;
      put("wall", box(o.w, above, T), o.x, P + o.y0 + o.h + above / 2);
      opening(put, o);
      cur = o.x + o.w / 2;
    }
    if (cur < len / 2) put("wall", box(len / 2 - cur, h, T), (cur + len / 2) / 2, P + h / 2);
    // Chân tường đá: chừa lỗ cửa đi để không chắn lối
    const doors = holes.filter((o) => o.door);
    let c2 = -len / 2;
    for (const o of [...doors, { x: len / 2 + 1, w: 0 } as Opening]) {
      const l = Math.min(o.x - o.w / 2, len / 2);
      if (l > c2) put("stone", box(l - c2, BASE, T + 0.06), (c2 + l) / 2, P + BASE / 2, 0.01);
      c2 = o.x + o.w / 2;
    }
  };

  const win = (x: number, w = 0.9): Opening => ({ x, w, y0: 0.75, h: 0.9 });
  const door: Opening = { x: 0, w: 1.3, y0: 0, h: 1.95, door: true };
  const wx = level === 1 ? 1.5 : 2.3;
  wall(W, v(0, 0, D / 2 - T / 2), 0, [door, win(-wx), win(wx)]);
  wall(W, v(0, 0, -D / 2 + T / 2), Math.PI);
  const sideLen = D - 2 * T;
  // Cấp 3: cửa bên phải sang chái bếp
  wall(sideLen, v(W / 2 - T / 2, 0, 0), Math.PI / 2, level === 3 ? [{ x: 0.4, w: 1, y0: 0, h: 1.9, door: true }] : [win(0, 0.7)]);
  wall(sideLen, v(-W / 2 + T / 2, 0, 0), -Math.PI / 2, [win(0, 0.7)]);

  // ── Đầu hồi tam giác khít dưới mái
  const gable = new THREE.Shape();
  gable.moveTo(-D / 2, 0);
  gable.lineTo(D / 2, 0);
  gable.lineTo(0, ridgeY - top);
  for (const s of [-1, 1])
    add("wall", new THREE.ExtrudeGeometry(gable, { depth: T, bevelEnabled: false }).rotateY(Math.PI / 2), [s > 0 ? W / 2 - T : -W / 2, top, 0], E(0, 0, 0), 0.03);

  /** Mặt mái ngói: tấm mái, gân ngói ống dọc mỗi 0,26 m, hàng ngói ngang so le mỗi 0,38 m, ván diềm mép dưới. */
  const tiles = (topEdge: THREE.Vector3, down: THREE.Vector3, across: THREE.Vector3, len: number, width: number) => {
    const { q, normal, across: ax } = slopeFrame(down, across);
    const d = down.clone().normalize();
    add("tile", box(width, 0.08, len), topEdge.clone().addScaledVector(d, len / 2), q, 0.03);
    const n = Math.round(width / 0.26);
    const qRib = q.clone().multiply(new THREE.Quaternion().setFromEuler(E(Math.PI / 2, 0, 0)));
    for (let i = 0; i <= n; i++) {
      const p = topEdge
        .clone()
        .addScaledVector(ax, -width / 2 + (i * width) / n)
        .addScaledVector(d, len / 2)
        .addScaledVector(normal, 0.07);
      add("tile", new THREE.CylinderGeometry(0.07, 0.07, len, 6, 1, true), p, qRib, 0.12);
    }
    // Hàng ngói ngang: mỗi hàng là một gờ nhô thấp tạo bậc
    for (let s = 0.38; s < len; s += 0.38)
      add("tile", box(width, 0.05, 0.12), topEdge.clone().addScaledVector(d, s).addScaledVector(normal, 0.1), q, 0.06);
    add("ridge", box(width, 0.16, 0.08), topEdge.clone().addScaledVector(d, len).addScaledVector(normal, 0.02), q);
  };
  const roofW = W + 0.8;
  const ridge = v(0, ridgeY + 0.04, 0);
  const mainLen = (D / 2) / Math.cos(PITCH);
  tiles(ridge, v(0, -tanA, -1), v(1, 0, 0), (D / 2 + 0.45) / Math.cos(PITCH), roofW);
  if (level === 1) tiles(ridge, v(0, -tanA, 1), v(1, 0, 0), (front + 0.3) / Math.cos(PITCH), roofW);
  else {
    tiles(ridge, v(0, -tanA, 1), v(1, 0, 0), mainLen, roofW);
    const brk = v(0, top + 0.04, D / 2);
    tiles(brk, v(0, -Math.tan(PORCH_PITCH), 1), v(1, 0, 0), (porch + 0.3) / Math.cos(PORCH_PITCH), roofW);
  }
  // Bờ nóc ngói bò tròn + đầu cuộn hai bên
  add("ridge", new THREE.CylinderGeometry(0.17, 0.17, roofW + 0.1, 10), [0, ridgeY + 0.16, 0], E(0, 0, Math.PI / 2));
  for (const s of [-1, 1])
    add("ridge", new THREE.TorusGeometry(0.17, 0.08, 6, 10), [s * (roofW / 2 + 0.1), ridgeY + 0.2, 0], E(0, Math.PI / 2, 0));

  // ── Hiên (cấp 2+): 4 cột gỗ kê bệ đá cao, xà ngang, đèn lồng đỏ treo giữa các cột
  if (level >= 2) {
    const cz = front - 0.25,
      roofAt = top - (cz - D / 2) * Math.tan(PORCH_PITCH) - 0.05;
    const xs = [-W / 2 + 0.3, -W / 6, W / 6, W / 2 - 0.3];
    for (const x of xs) {
      add("stone", box(0.4, 0.6, 0.4), [x, P + 0.3, cz], E(0, 0, 0), 0.05);
      add("wood", new THREE.CylinderGeometry(0.12, 0.13, roofAt - P - 0.6, 10), [x, (roofAt + P + 0.6) / 2, cz]);
    }
    add("wood", box(W - 0.3, 0.16, 0.16), [0, roofAt - 0.08, cz]);
    for (let i = 0; i < xs.length - 1; i++)
      for (const f of [0.3, 0.7]) {
        const x = xs[i]! + (xs[i + 1]! - xs[i]!) * f;
        add("dark", box(0.02, 0.25, 0.02), [x, roofAt - 0.28, cz]);
        add("lantern", new THREE.SphereGeometry(0.16, 10, 8).scale(1, 1.25, 1), [x, roofAt - 0.55, cz], E(0, 0, 0), 0.05);
        for (const dy of [-0.2, 0.2]) add("dark", new THREE.CylinderGeometry(0.07, 0.07, 0.04, 8), [x, roofAt - 0.55 + dy, cz]);
      }
  }

  // ── Cấp 3: chái bếp mở bên phải + sân gạch tàu
  if (level === 3) {
    const ax0 = W / 2,
      ax1 = ax0 + 2.0,
      az0 = -D / 2,
      az1 = D / 2 + 0.3,
      ah = 1.9,
      acz = (az0 + az1) / 2;
    add("stone", box(ax1 - ax0 + 0.05, P, az1 - az0 + 0.2), [(ax0 + ax1) / 2 + 0.225, P / 2, acz], E(0, 0, 0), 0.04);
    // Tường sau + tường bên ngoài; mặt trước để trống
    wall(ax1 - ax0, v((ax0 + ax1) / 2, 0, az0 + T / 2), Math.PI, [], ah);
    wall(az1 - az0, v(ax1 - T / 2, 0, acz), Math.PI / 2, [{ x: -0.2, w: 0.6, y0: 0.8, h: 0.6 }], ah);
    // Mái ngói dốc ra ngoài từ dưới mái chính xuống trên tường chái
    const lt = v(ax0 - 0.1, top - 0.05, acz);
    const lb = v(ax1 + 0.45, P + ah - 0.05, acz);
    tiles(lt, lb.clone().sub(lt), v(0, 0, 1), lt.distanceTo(lb), az1 - az0 + 0.6);
    // Lò gạch có miệng lửa sáng
    const sx = ax0 + 1.0,
      sz = az0 + 0.6;
    add("brick", box(1.3, 0.9, 0.9), [sx, P + 0.45, sz], E(0, 0, 0), 0.1);
    add("dark", box(0.5, 0.4, 0.05), [sx, P + 0.32, sz + 0.45]);
    add("fire", new THREE.ConeGeometry(0.15, 0.3, 6), [sx, P + 0.27, sz + 0.42]);
    // Ống khói gạch sau chái + 3 cụm khói
    const cx = ax0 + 1.0,
      czc = az0 + 0.25;
    add("chimney", box(0.5, ridgeY - P + 0.2, 0.5), [cx, (ridgeY + P + 0.2) / 2, czc], E(0, 0, 0), 0.1);
    add("dark", box(0.32, 0.04, 0.32), [cx, ridgeY + 0.22, czc]);
    for (const [i, r] of [0.25, 0.33, 0.42].entries())
      add("smoke", new THREE.IcosahedronGeometry(r, 1), [cx + i * 0.15, ridgeY + 0.55 + i * 0.5, czc - i * 0.1], E(rnd(), rnd(), 0), 0.04);
    // Củi xếp + chum sành ở góc trước chái
    for (let i = 0; i < 9; i++)
      add("wood", new THREE.CylinderGeometry(0.07, 0.07, 0.7, 6), [ax1 - 0.5 + (i % 3) * 0.14 - 0.14, P + 0.08 + Math.floor(i / 3) * 0.13, az1 - 0.4], E(0, 0, Math.PI / 2), 0.15);
    add("jar", new THREE.SphereGeometry(0.34, 12, 8).scale(1, 1.2, 1), [ax1 + 0.5, 0.4, az1 + 0.6]);
    add("dark", new THREE.CylinderGeometry(0.2, 0.2, 0.04, 12), [ax1 + 0.5, 0.82, az1 + 0.6]);
    // Sân gạch tàu cam trước nhà, ô 0,5 m màu so le
    const yz0 = front + 0.75;
    for (let x = -W / 2 - 0.5; x < ax1 + 0.49; x += 0.5)
      for (let z = 0; z < 3; z += 0.5) add("brick", box(0.48, 0.04, 0.48), [x + 0.25, 0.02, yz0 + z + 0.25], E(0, 0, 0), 0.1);
  }
  return finish();
}

const GLOW: Partial<Record<Part, number>> = { fire: 2.2, lantern: 0.6 };

/** Nhà người chơi theo cấp; đặt theo tâm nền nhà, cửa chính hướng +z. */
export function House(props: { inscription?: string | null; position?: [number, number, number]; rotationY?: number; level?: HouseLevel }) {
  const level = props.level ?? 1;
  const geos = useMemo(() => build(level), [level]);
  useDispose(geos, (parts) => parts.forEach(([, geometry]) => geometry.dispose()));
  return (
    <group position={props.position ?? [-7, 0, -5]} rotation-y={props.rotationY ?? 0}>
      {props.inscription && <Plaque text={props.inscription} porch={level !== 1} />}
      {geos.map(([p, g]) => (
        <mesh key={p} geometry={g} castShadow={p !== "smoke"} receiveShadow userData={{ camBlock: p !== "smoke" }}>
          <meshStandardMaterial
            vertexColors
            roughness={p === "jar" ? 0.4 : 0.85}
            flatShading={p === "tile" || p === "smoke"}
            side={p === "tile" ? THREE.DoubleSide : THREE.FrontSide}
            emissive={GLOW[p] ? COLORS[p] : "#000000"}
            emissiveIntensity={GLOW[p] ?? 0}
            transparent={p === "smoke"}
            opacity={p === "smoke" ? 0.75 : 1}
          />
        </mesh>
      ))}
    </group>
  );
}

function Plaque({ text, porch }: { text: string; porch: boolean }) {
  const face = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 960;
    canvas.height = 192;
    const ctx = canvas.getContext("2d")!;
    const red = ctx.createLinearGradient(0, 0, 0, 192);
    red.addColorStop(0, "#750e08");
    red.addColorStop(0.48, "#ce2111");
    red.addColorStop(1, "#8b1009");
    ctx.fillStyle = red;
    ctx.fillRect(0, 0, 960, 192);
    ctx.strokeStyle = "#ffca59";
    ctx.lineWidth = 4;
    ctx.strokeRect(16, 16, 928, 160);
    ctx.lineWidth = 2;
    ctx.strokeRect(23, 23, 914, 146);
    for (const x of [16, 910]) for (const y of [16, 142]) {
      ctx.fillRect(x, y, 34, 34);
      ctx.strokeRect(x, y, 34, 34);
      ctx.strokeRect(x + 7, y + 7, 20, 20);
    }
    ctx.font = "bold 104px Georgia, 'Times New Roman', serif";
    ctx.textAlign = "center";
    ctx.shadowColor = "#490703";
    ctx.shadowOffsetY = 5;
    ctx.fillStyle = "#ffdf82";
    ctx.fillText(text, 480, 130, 825);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }, [text]);
  useDispose(face, texture => texture.dispose());
  return (
    <group position={porch ? [0, 2.08, 4.02] : [0, 2.08, 2.87]}>
      <mesh>
        <boxGeometry args={[2.12, 0.49, 0.11]} />
        <meshStandardMaterial color="#811b12" />
      </mesh>
      <mesh position-z={0.056}>
        <planeGeometry args={[2.04, 0.41]} />
        <meshBasicMaterial map={face} />
      </mesh>
    </group>
  );
}
