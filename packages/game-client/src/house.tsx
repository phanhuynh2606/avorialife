// Nhà của người chơi, mỗi cấp một dáng khác hẳn (số đo ở farm/layout.ts):
// Cấp 1 nhà tranh vách đất · Cấp 2 nhà ngói ba gian, hiên 4 cột gỗ, đèn lồng đỏ
// · Cấp 3 nhà hai tầng: ban công, cửa chớp xanh, giàn hoa giấy, chái bếp có lò gạch và ống khói.
import { useMemo } from "react";
import { useDispose } from "./hooks/use-dispose";
import * as THREE from "three/webgpu";
import { YARD_LAMP, houseSize } from "./farm/layout";
import { E, makeKit, slopeFrame, v } from "./kit";
import { Tree } from "./trees";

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
  mud: "#c69a66",
  mudBase: "#94704a",
  straw: "#e0b65c",
  strawDark: "#cc9f49",
  bamboo: "#b89a55",
  trim: "#f7ecd0",
  shutter: "#3f8268",
  lamp: "#ffe3a6",
} as const;
type Part = keyof typeof COLORS;

export type HouseLevel = 1 | 2 | 3;
type Opening = { x: number; w: number; y0: number; h: number; door?: boolean };

const PITCH = (32 * Math.PI) / 180;
// Mái hiên gãy dốc thoải hơn mái chính để mép mái nằm trên đầu cột, không che kín tường như mái thẳng một dốc
const PORCH_PITCH = (16 * Math.PI) / 180;
const GROUND_H3 = 2.7;
const BALCONY_Y = 0.4 + GROUND_H3 + 0.22; // mặt sàn ban công cấp 3
// Chậu hoa giấy sát lan can ban công: x, góc xoay, cỡ
const BALCONY_POTS = [[-4.45, 0.4, 1.05], [-3.5, 2.3, 0.9], [3.5, 1.2, 0.9], [4.45, 3.1, 1.05]] as const;
const T = 0.2; // dày tường
const BASE = 0.55; // chân tường đá

function build(level: HouseLevel) {
  const { add, box, rnd, finish } = makeKit(COLORS, 11);
  const { W, D, porch, wing } = houseSize(level),
    front = D / 2 + porch,
    P = level === 1 ? 0.22 : 0.4, // cao nền
    H = level === 1 ? 2.3 : level === 2 ? 2.5 : GROUND_H3, // cao tường trệt trên nền
    WALL: Part = level === 1 ? "mud" : "wall",
    FOOT: Part = level === 1 ? "mudBase" : "stone";
  const top = P + H,
    tanA = Math.tan(PITCH),
    ridgeY = top + (D / 2) * tanA;

  // ── Nền + bậc thềm trước cửa
  add(FOOT, box(W + 0.4, P, D + porch + 0.4), [0, P / 2, porch / 2], E(0, 0, 0), 0.04);
  for (const [i, h] of (level === 1 ? [0.11] : [0.14, 0.27]).entries())
    add("stone", box(level === 1 ? 1.8 : 2.9, h, 0.32), [0, h / 2, front + 0.2 + 0.3 * (1 - i) + 0.02], E(0, 0, 0), 0.05);

  type Put = (p: Part, g: THREE.BufferGeometry, lx: number, y: number, lz?: number) => void;
  /** Khung gỗ quanh lỗ; cửa sổ có chấn song + nền tối phía trong, cửa đi 2 cánh ô pa-nô. */
  const opening = (put: Put, o: Opening, floor: number) => {
    const y0 = floor + o.y0,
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
    if (level === 3) {
      // Hai cánh cửa chớp xanh mở áp tường, nan ngang nổi
      const sw = o.w / 2;
      for (const s of [-1, 1]) {
        const cx = o.x + s * (o.w / 2 + f + sw / 2);
        put("shutter", box(sw, o.h + 0.06, 0.05), cx, y0 + o.h / 2, fz + 0.01);
        for (let y = 0.12; y < o.h; y += 0.16) put("shutter", box(sw - 0.1, 0.05, 0.03), cx, y0 + y, fz + 0.045);
      }
    }
    const bars = Math.max(2, Math.round(o.w / 0.17) - 1);
    for (let i = 1; i <= bars; i++)
      put("wood", box(0.045, o.h, 0.045), o.x - o.w / 2 + (i * o.w) / (bars + 1), y0 + o.h / 2, 0.02);
  };

  /** Tường dài `len` có lỗ cửa; đặt tại `at`, xoay `yaw` (0 = mặt ngoài nhìn +z). Chân tường đá xám ốp ngoài. */
  const wall = (len: number, at: THREE.Vector3, yaw: number, holes: Opening[] = [], h = H, floor = P) => {
    const q = new THREE.Quaternion().setFromAxisAngle(v(0, 1, 0), yaw);
    const put: Put = (part, g, lx, y, lz = 0) =>
      add(part, g, at.clone().add(v(lx, y, lz).applyQuaternion(q)), q, part === WALL ? 0.03 : 0.08);
    let cur = -len / 2;
    for (const o of [...holes].sort((a, b) => a.x - b.x)) {
      const l = o.x - o.w / 2;
      if (l > cur) put(WALL, box(l - cur, h, T), (cur + l) / 2, floor + h / 2);
      if (o.y0 > 0) put(WALL, box(o.w, o.y0, T), o.x, floor + o.y0 / 2);
      const above = h - o.y0 - o.h;
      put(WALL, box(o.w, above, T), o.x, floor + o.y0 + o.h + above / 2);
      opening(put, o, floor);
      cur = o.x + o.w / 2;
    }
    if (cur < len / 2) put(WALL, box(len / 2 - cur, h, T), (cur + len / 2) / 2, floor + h / 2);
    if (floor !== P) return;
    // Chân tường đá: chừa lỗ cửa đi để không chắn lối
    const doors = holes.filter((o) => o.door);
    let c2 = -len / 2;
    for (const o of [...doors, { x: len / 2 + 1, w: 0 } as Opening]) {
      const l = Math.min(o.x - o.w / 2, len / 2);
      if (l > c2) put(FOOT, box(l - c2, BASE, T + 0.06), (c2 + l) / 2, floor + BASE / 2, 0.01);
      c2 = o.x + o.w / 2;
    }
  };

  const win = (x: number, w = 1): Opening => ({ x, w, y0: 0.8, h: level === 1 ? 0.85 : 1.15 });
  const door = (x: number, w = 1.3): Opening => ({ x, w, y0: 0, h: 2.05, door: true });
  const holes = level === 1 ? [door(0, 1.2), win(-1.9), win(1.9)] : level === 2 ? [door(0, 1.7), door(-3, 1.5), door(3, 1.5)] : [door(0, 1.7), win(-3.1, 1.3), win(3.1, 1.3)];
  wall(W, v(0, 0, D / 2 - T / 2), 0, holes);
  wall(W, v(0, 0, -D / 2 + T / 2), Math.PI);
  const sideLen = D - 2 * T;
  // Có chái bếp: cửa bên phải thông sang chái
  wall(sideLen, v(W / 2 - T / 2, 0, 0), Math.PI / 2, wing ? [door(0.4, 1)] : [win(0, 0.8)]);
  wall(sideLen, v(-W / 2 + T / 2, 0, 0), -Math.PI / 2, [win(0, 0.8)]);

  /** Hai đầu hồi tam giác khít dưới mái: nhà rộng `w`, sâu `d`, tâm z `cz`, chân ở `y`. */
  const gables = (w: number, d: number, y: number, cz = 0, slope = tanA) => {
    const shape = new THREE.Shape();
    shape.moveTo(-d / 2, 0);
    shape.lineTo(d / 2, 0);
    shape.lineTo(0, (d / 2) * slope);
    for (const s of [-1, 1])
      add(WALL, new THREE.ExtrudeGeometry(shape, { depth: T, bevelEnabled: false }).rotateY(Math.PI / 2), [s > 0 ? w / 2 - T : -w / 2, y, cz], E(0, 0, 0), 0.03);
  };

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
  /** Mái ngói hai dốc + bờ nóc cuộn đầu cho khối nhà `w` × `d`; `eave` là phần chìa mái trước và sau. */
  const gableRoof = (w: number, d: number, y: number, cz: number, eave: [number, number]) => {
    const rw = w + 0.8,
      ry = y + (d / 2) * tanA;
    const ridge = v(0, ry + 0.04, cz);
    tiles(ridge, v(0, -tanA, -1), v(1, 0, 0), (d / 2 + eave[1]) / Math.cos(PITCH), rw);
    tiles(ridge, v(0, -tanA, 1), v(1, 0, 0), (d / 2 + eave[0]) / Math.cos(PITCH), rw);
    add("ridge", new THREE.CylinderGeometry(0.17, 0.17, rw + 0.1, 10), [0, ry + 0.16, cz], E(0, 0, Math.PI / 2));
    for (const s of [-1, 1]) add("ridge", new THREE.TorusGeometry(0.17, 0.08, 6, 10), [s * (rw / 2 + 0.1), ry + 0.2, cz], E(0, Math.PI / 2, 0));
  };
  /** Mái dốc một phía phủ hiên trước, từ chân tường tầng trên ra ngoài hàng cột. */
  const porchRoof = (from: number, y: number) =>
    tiles(v(0, y + 0.04, from), v(0, -Math.tan(PORCH_PITCH), 1), v(1, 0, 0), (front + 0.3 - from) / Math.cos(PORCH_PITCH), W + 0.8);

  if (level === 1) {
    // ── Mái tranh dày: lớp lót phẳng, trên phủ từng nắm rơm dài ngắn, đậm nhạt khác nhau; nóc bó rơm nẹp tre
    const slope = 0.74,
      eave = 0.5,
      ry = top + (D / 2) * slope,
      rw = W + 1;
    gables(W, D, top, 0, slope);
    for (const s of [-1, 1]) {
      const { q } = slopeFrame(v(0, -slope, s), v(1, 0, 0));
      const run = D / 2 + eave,
        d = v(0, -slope, s).normalize(),
        len = run * Math.hypot(1, slope),
        n = 6;
      add("strawDark", box(rw - 0.1, 0.2, len), v(0, ry + 0.16, 0).addScaledVector(d, len / 2), q, 0.02);
      for (let k = 0; k < n; k++)
        for (let x = -rw / 2; x <= rw / 2; x += 0.085) {
          const l = (len / n) * 1.5 + rnd() * 0.3;
          const at = v(x + rnd() * 0.06, ry + 0.3 + rnd() * 0.05, 0).addScaledVector(d, ((k + 0.7) * len) / n + rnd() * 0.12);
          // nắm rơm: ống 3 cạnh, gốc to ngọn nhỏ, chĩa nhẹ ra ngoài và lệch hướng nhau
          const tuft = new THREE.CylinderGeometry(0.035, 0.07, l, 3, 1, true).rotateX(-Math.PI / 2).rotateX(0.07).rotateY(rnd() * 0.16);
          add(rnd() > 0.2 ? "strawDark" : "straw", tuft, at, q, 0.2);
        }
    }
    add("strawDark", new THREE.CylinderGeometry(0.2, 0.2, rw + 0.1, 8), [0, ry + 0.24, 0], E(0, 0, Math.PI / 2), 0.05);
    for (let x = -rw / 2 + 0.4; x < rw / 2; x += 0.9) add("bamboo", new THREE.TorusGeometry(0.23, 0.035, 5, 10), [x, ry + 0.24, 0], E(0, Math.PI / 2, 0));
    // Cột tre lộ ra ở góc và hai bên cửa, đòn tay tre đỡ mép mái
    for (const x of [-W / 2, -0.95, 0.95, W / 2]) add("bamboo", new THREE.CylinderGeometry(0.075, 0.085, H, 8), [x, P + H / 2, D / 2 + 0.05]);
    for (const x of [-W / 2, W / 2]) add("bamboo", new THREE.CylinderGeometry(0.075, 0.085, H, 8), [x, P + H / 2, -D / 2 - 0.05]);
    for (const s of [-1, 1]) add("bamboo", new THREE.CylinderGeometry(0.06, 0.06, rw, 8), [0, top - 0.06, s * (D / 2 + 0.12)], E(0, 0, Math.PI / 2));
    return finish();
  }

  // ── Hiên: 4 cột gỗ kê bệ đá, xà ngang, đèn lồng đỏ
  const cz = front - 0.25,
    beamAt = level === 2 ? D / 2 : D / 2 - 0.1,
    roofAt = top - (cz - beamAt) * Math.tan(PORCH_PITCH) - 0.05;
  const xs = [-W / 2 + 0.3, -W / 6, W / 6, W / 2 - 0.3];
  for (const x of xs) {
    add("stone", box(0.4, 0.45, 0.4), [x, P + 0.225, cz], E(0, 0, 0), 0.05);
    add("wood", new THREE.CylinderGeometry(0.13, 0.14, roofAt - P - 0.45, 10), [x, (roofAt + P + 0.45) / 2, cz]);
  }
  add("wood", box(W - 0.3, 0.18, 0.16), [0, roofAt - 0.09, cz]);
  for (const x of level === 2 ? [-3.7, -2.3, 2.3, 3.7] : [-0.95, 0.95]) {
    add("dark", box(0.02, 0.22, 0.02), [x, roofAt - 0.28, cz]);
    add("lantern", new THREE.SphereGeometry(0.17, 10, 8).scale(1, 1.25, 1), [x, roofAt - 0.56, cz], E(0, 0, 0), 0.05);
    for (const dy of [-0.21, 0.21]) add("dark", new THREE.CylinderGeometry(0.075, 0.075, 0.04, 8), [x, roofAt - 0.56 + dy, cz]);
  }
  porchRoof(beamAt, top);

  if (level === 2) {
    gables(W, D, top);
    gableRoof(W, D, top, 0, [0, 0.45]);
    // Lan can gỗ thấp hai gian bên của hiên
    for (const s of [-1, 1]) {
      const x0 = W / 6 + 0.2,
        x1 = W / 2 - 0.5;
      for (const y of [0.25, 0.62]) add("wood", box(x1 - x0, 0.07, 0.07), [(s * (x0 + x1)) / 2, P + y, cz]);
      for (let x = x0 + 0.15; x < x1; x += 0.22) add("wood", box(0.05, 0.4, 0.05), [s * x, P + 0.43, cz]);
    }
  }

  if (level === 3) {
    // ── Tầng hai lùi vào, trước là ban công lan can trắng, hai bên có mái diềm ngói
    const W2 = 8.4,
      D2 = 4.7,
      H2 = 2.35,
      cz2 = -D / 2 + D2 / 2,
      f2 = cz2 + D2 / 2,
      floor = BALCONY_Y,
      rail = D / 2 - 0.05;
    add("trim", box(W + 0.3, 0.22, D + 0.2), [0, top + 0.11, 0], E(0, 0, 0), 0.02);
    const up = (o: Opening): Opening => ({ ...o, h: o.door ? 1.95 : 1 });
    wall(W2, v(0, 0, f2 - T / 2), 0, [up(door(0, 1.5)), up(win(-2.6, 1.2)), up(win(2.6, 1.2))], H2, floor);
    wall(W2, v(0, 0, -D / 2 + T / 2), Math.PI, [up(win(-2.2)), up(win(2.2))], H2, floor);
    for (const s of [-1, 1]) {
      wall(D2 - 2 * T, v(s * (W2 / 2 - T / 2), 0, cz2), (s * Math.PI) / 2, [up(win(0, 0.9))], H2, floor);
      const a = v(s * W2 / 2, floor + 0.4, cz2);
      const e = v(s * (W / 2 + 0.45), floor - 0.02, cz2);
      tiles(a, e.clone().sub(a), v(0, 0, 1), a.distanceTo(e), D2);
    }
    const top2 = floor + H2;
    add("trim", box(W2 + 0.16, 0.14, D2 + 0.16), [0, top2 - 0.07, cz2], E(0, 0, 0), 0.02);
    gables(W2, D2, top2, cz2);
    gableRoof(W2, D2, top2, cz2, [0.55, 0.45]);
    // Lan can: trụ con tiện + tay vịn, chạy trước và hai bên
    const railBox = (x0: number, z0: number, x1: number, z1: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0),
        yaw = Math.atan2(-(z1 - z0), x1 - x0);
      add("trim", box(len + 0.1, 0.09, 0.14), [(x0 + x1) / 2, floor + 0.9, (z0 + z1) / 2], E(0, yaw, 0), 0.02);
      add("trim", box(len, 0.08, 0.12), [(x0 + x1) / 2, floor + 0.08, (z0 + z1) / 2], E(0, yaw, 0), 0.02);
      for (let k = 0, n = Math.round(len / 0.26); k <= n; k++)
        add("trim", new THREE.CylinderGeometry(0.04, 0.06, 0.75, 6), [x0 + ((x1 - x0) * k) / n, floor + 0.48, z0 + ((z1 - z0) * k) / n], E(0, 0, 0), 0.02);
    };
    const rx = W / 2 - 0.1;
    railBox(-rx, rail, rx, rail);
    for (const s of [-1, 1]) railBox(s * rx, f2 + 0.1, s * rx, rail);
    // Đôi đèn sân trước thềm
    for (const s of [-1, 1]) {
      const x = s * YARD_LAMP.x,
        z = front + YARD_LAMP.out;
      add("stone", box(0.3, 0.2, 0.3), [x, 0.1, z], E(0, 0, 0), 0.04);
      add("dark", new THREE.CylinderGeometry(0.045, 0.06, 1.7, 8), [x, 1, z]);
      add("lamp", new THREE.SphereGeometry(0.17, 10, 8), [x, 1.98, z], E(0, 0, 0), 0);
      add("dark", new THREE.ConeGeometry(0.2, 0.12, 8), [x, 2.18, z]);
    }
  }

  // ── Cấp 3: chái bếp mở bên phải
  if (wing) {
    const ax0 = W / 2,
      ax1 = ax0 + wing,
      az0 = -D / 2,
      az1 = D / 2 + 0.3,
      ah = 2,
      acz = (az0 + az1) / 2;
    add("stone", box(ax1 - ax0 + 0.05, P, az1 - az0 + 0.2), [(ax0 + ax1) / 2 + 0.225, P / 2, acz], E(0, 0, 0), 0.04);
    // Tường sau + tường bên ngoài; mặt trước để trống
    wall(ax1 - ax0, v((ax0 + ax1) / 2, 0, az0 + T / 2), Math.PI, [], ah);
    wall(az1 - az0, v(ax1 - T / 2, 0, acz), Math.PI / 2, [{ x: -0.2, w: 0.6, y0: 0.8, h: 0.6 }], ah);
    // Mái ngói dốc ra ngoài từ dưới mái chính xuống trên tường chái
    const lt = v(ax0 - 0.1, top - 0.12, acz);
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
    add("jar", new THREE.SphereGeometry(0.34, 12, 8).scale(1, 1.2, 1), [ax0 + 0.5, P + 0.4, az1 - 0.5]);
    add("dark", new THREE.CylinderGeometry(0.2, 0.2, 0.04, 12), [ax0 + 0.5, P + 0.82, az1 - 0.5]);
  }
  return finish();
}

const GLOW: Partial<Record<Part, number>> = { fire: 2.2, lantern: 0.6, lamp: 0.9 };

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
            flatShading={p === "tile" || p === "smoke" || p === "straw" || p === "strawDark"}
            side={p === "tile" ? THREE.DoubleSide : THREE.FrontSide}
            emissive={GLOW[p] ? COLORS[p] : "#000000"}
            emissiveIntensity={GLOW[p] ?? 0}
            transparent={p === "smoke"}
            opacity={p === "smoke" ? 0.75 : 1}
          />
        </mesh>
      ))}
      {level === 3 && BALCONY_POTS.map(([x, yaw, scale]) => (
        <Tree key={x} kind="bougainvillea" position={[x, BALCONY_Y, houseSize(3).D / 2 - 0.4]} rotationY={yaw} scale={scale} />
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
