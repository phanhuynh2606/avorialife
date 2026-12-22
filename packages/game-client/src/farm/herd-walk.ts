/** Đi dạo của vật nuôi: chỉ là hình ảnh trên máy người chơi, không ảnh hưởng sản lượng. */
export interface Walker {
  x: number;
  z: number;
  yaw: number;
  mode: "walk" | "idle" | "eat" | "sleep";
  /** Đang ở ngoài chuồng (gà vịt thả) hay trong sân chuồng. */
  out: boolean;
  /** Chỗ nằm trong chuồng. */
  bed: [number, number];
  target: [number, number] | null;
  wait: number;
}

export interface Roam {
  cells: [number, number][];
  /** Quãng đường (số ô) về cổng của từng ô; vật nuôi về chuồng bằng cách đi tới ô kề có số nhỏ hơn. */
  steps: Map<string, number>;
  gate?: [number, number];
}

const CELL = 0.4;
const at = (i: number) => i * CELL;
const index = (v: number) => Math.round(v / CELL);
const key = (x: number, z: number) => `${index(x)},${index(z)}`;

/** Lưới chỗ đi được. Có cổng thì chỉ giữ ô nối liền tới cổng, nên con nào cũng về được chuồng. */
export function makeRoam([x0, z0, x1, z1]: readonly [number, number, number, number], free: (x: number, z: number) => boolean, gate?: [number, number]): Roam {
  const all = new Map<string, [number, number]>();
  for (let i = Math.ceil(x0 / CELL); at(i) <= x1; i++)
    for (let k = Math.ceil(z0 / CELL); at(k) <= z1; k++)
      if (free(at(i), at(k))) all.set(`${i},${k}`, [at(i), at(k)]);
  if (!gate) return { cells: [...all.values()], steps: new Map() };
  const start = [...all.values()].sort((a, b) => Math.hypot(a[0] - gate[0], a[1] - gate[1]) - Math.hypot(b[0] - gate[0], b[1] - gate[1]))[0];
  const steps = new Map<string, number>();
  if (!start) return { cells: [], steps, gate };
  const queue = [start];
  steps.set(key(...start), 0);
  for (const cell of queue)
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const next = all.get(key(cell[0] + dx * CELL, cell[1] + dz * CELL));
      if (!next || steps.has(key(...next))) continue;
      steps.set(key(...next), steps.get(key(...cell))! + 1);
      queue.push(next);
    }
  return { cells: queue, steps, gate };
}

function clearLine(free: Set<string>, x: number, z: number, tx: number, tz: number) {
  const n = Math.ceil(Math.hypot(tx - x, tz - z) / (CELL / 2));
  for (let i = 1; i <= n; i++) if (!free.has(key(x + ((tx - x) * i) / n, z + ((tz - z) * i) / n))) return false;
  return true;
}

interface StepOptions {
  dt: number;
  speed: number;
  /** Khoảng trống giữa hai con (m). */
  body: number;
  others: readonly Walker[];
  goHome: boolean;
  /** Người chơi trong hệ toạ độ của chuồng; con đứng gần sẽ tránh ra. */
  scare?: { x: number; z: number };
  rnd?: () => number;
}

const freeCache = new WeakMap<Roam, Set<string>>();
const freeOf = (roam: Roam) => {
  let set = freeCache.get(roam);
  if (!set) freeCache.set(roam, (set = new Set(roam.cells.map((c) => key(...c)))));
  return set;
};

export function stepWalker(w: Walker, roam: Roam, { dt, speed, body, others, goHome, scare, rnd = Math.random }: StepOptions) {
  if (goHome && w.mode === "sleep") return;
  const scared = !goHome && !!scare && Math.hypot(scare.x - w.x, scare.z - w.z) < body + 0.7;
  if (scared && w.mode !== "walk") w.wait = 0;
  w.wait -= dt;

  if (!w.target && (w.wait <= 0 || goHome)) {
    const { gate } = roam;
    if (gate && w.out && goHome) {
      const here = roam.steps.get(key(w.x, w.z)) ?? Infinity;
      const next = roam.cells.find(([x, z]) => Math.hypot(x - w.x, z - w.z) < CELL * 1.5 && (roam.steps.get(key(x, z)) ?? Infinity) < here);
      if (next) w.target = next;
      else {
        w.out = false;
        w.target = gate;
      }
    } else if (goHome) {
      if (Math.hypot(w.bed[0] - w.x, w.bed[1] - w.z) < 0.05) {
        w.mode = "sleep";
        return;
      }
      w.target = w.bed;
    } else if (gate && !w.out) {
      const door = Math.hypot(gate[0] - w.x, gate[1] - w.z) < 0.05;
      w.target = door ? (roam.cells[0] ?? null) : gate;
      w.out = door;
    } else {
      const free = freeOf(roam);
      for (let tries = 0; tries < 12 && !w.target; tries++) {
        const cell = roam.cells[Math.floor(rnd() * roam.cells.length)];
        if (!cell) break;
        const far = Math.hypot(cell[0] - w.x, cell[1] - w.z);
        if (far < CELL || far > 3.2 || !clearLine(free, w.x, w.z, ...cell)) continue;
        if (others.some((o) => o !== w && Math.hypot(o.x - cell[0], o.z - cell[1]) < body)) continue;
        if (scared && Math.hypot(scare!.x - cell[0], scare!.z - cell[1]) < 1.6) continue;
        w.target = cell;
      }
      if (!w.target) w.wait = 0.5;
    }
  }

  if (!w.target) {
    if (w.mode === "walk" || w.mode === "sleep") w.mode = "idle";
    return;
  }
  const [tx, tz] = w.target;
  const dx = tx - w.x, dz = tz - w.z;
  const left = Math.hypot(dx, dz);
  const pace = speed * (scared || goHome ? 1.7 : 1) * dt;
  // Con đi trước đứng chắn thì chờ rồi chọn đường khác, trừ lúc về chuồng để không kẹt ở cổng.
  if (!goHome && w.out !== !roam.gate && others.some((o) => o !== w && Math.hypot(o.x - w.x, o.z - w.z) < body && (o.x - w.x) * dx + (o.z - w.z) * dz > 0)) {
    w.target = null;
    w.mode = "idle";
    w.wait = 0.4 + rnd();
    return;
  }
  w.mode = "walk";
  if (left > 0.01) {
    const want = Math.atan2(dx, dz);
    const turn = Math.atan2(Math.sin(want - w.yaw), Math.cos(want - w.yaw));
    w.yaw += turn * Math.min(1, dt * 6);
  }
  if (left <= pace) {
    w.x = tx;
    w.z = tz;
    w.target = null;
    if (goHome || (roam.gate && !w.out)) return;
    w.mode = rnd() < 0.6 ? "eat" : "idle";
    w.wait = 1.5 + rnd() * 4;
    return;
  }
  w.x += (dx / left) * pace;
  w.z += (dz / left) * pace;
}

/** Ban ngày rải sẵn ngoài bãi gần cổng, ban đêm nằm sẵn trong chuồng. */
export function newWalker(roam: Roam, i: number, bed: [number, number], sleeping: boolean): Walker {
  const near = roam.gate ? roam.cells.filter((c) => roam.steps.get(key(...c))! < 14) : roam.cells;
  const [x, z] = sleeping ? bed : near[(i * 37 + 11) % near.length]!;
  return { x, z, yaw: i * 2.3, mode: sleeping ? "sleep" : "idle", out: !sleeping && !!roam.gate, bed, target: null, wait: i * 0.7 };
}
