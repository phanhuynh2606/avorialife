import { HANOI_VEHICLE_FOOTPRINTS, type VehicleCode, type VehiclePose } from "@avoria/game-config";

// Đồ vỉa hè, đồ rong, ghế đá… chỉ dựng ở client nên không có trong HANOI_WALK: chân các món được đăng ký ở đây
// để người đi bộ và xe không đi xuyên, theo cùng cách street-tree-trunks chặn gốc cây.

/** Hình chữ nhật chân một món (toạ độ thế giới): dài 2·halfL theo trục X cục bộ, sâu 2·halfD theo trục Z cục bộ, quay `yaw` như rotation.y. */
export interface PropBox {
  x: number;
  z: number;
  halfL: number;
  halfD: number;
  yaw: number;
}

// Hình chữ nhật tuỳ ý: tâm + trục A (đơn vị) + nửa dài theo A (ha) và theo trục vuông góc (hb)
interface Rect {
  x: number;
  z: number;
  ax: number;
  az: number;
  ha: number;
  hb: number;
}

const CELL = 8;
interface Entry extends PropBox {
  walk: boolean; // false = chỉ chặn xe (ghế đá: người đi bộ dùng hitsBench với lề hẹp hơn để còn đứng sát ghế ngồi xuống)
}
let entries: Entry[] = [];
let cells = new Map<string, Entry[]>();

function index(list: Entry[]) {
  entries = list;
  cells = new Map();
  for (const entry of list) {
    const reach = Math.hypot(entry.halfL, entry.halfD);
    for (let x = Math.floor((entry.x - reach) / CELL); x <= Math.floor((entry.x + reach) / CELL); x++)
      for (let z = Math.floor((entry.z - reach) / CELL); z <= Math.floor((entry.z + reach) / CELL); z++) {
        const key = `${x}:${z}`;
        const cell = cells.get(key);
        if (cell) cell.push(entry);
        else cells.set(key, [entry]);
      }
  }
}

function near(x: number, z: number, reach: number, walkOnly: boolean) {
  const out: Entry[] = [];
  for (let i = Math.floor((x - reach) / CELL); i <= Math.floor((x + reach) / CELL); i++)
    for (let j = Math.floor((z - reach) / CELL); j <= Math.floor((z + reach) / CELL); j++)
      for (const entry of cells.get(`${i}:${j}`) ?? []) if (!walkOnly || entry.walk) out.push(entry);
  return out;
}

const propRect = (b: PropBox): Rect => ({ x: b.x, z: b.z, ax: Math.cos(b.yaw), az: -Math.sin(b.yaw), ha: b.halfL, hb: b.halfD });

function vehicleRect(pose: VehiclePose, code: VehicleCode): Rect {
  const [half, rear, front] = HANOI_VEHICLE_FOOTPRINTS[code]!;
  // khung xe tính từ tâm xe: lùi `rear`, tiến `front` theo hướng đi (sin, cos)
  return {
    x: pose.x + Math.sin(pose.yaw) * ((front - rear) / 2),
    z: pose.y + Math.cos(pose.yaw) * ((front - rear) / 2),
    ax: Math.sin(pose.yaw),
    az: Math.cos(pose.yaw),
    ha: (front + rear) / 2,
    hb: half,
  };
}

/** Thân tròn bán kính r chạm hình chữ nhật không. */
function touches(rect: Rect, x: number, z: number, r: number) {
  const dx = x - rect.x, dz = z - rect.z;
  const a = Math.max(0, Math.abs(dx * rect.ax + dz * rect.az) - rect.ha);
  const b = Math.max(0, Math.abs(dx * rect.az - dz * rect.ax) - rect.hb);
  return a * a + b * b < r * r;
}

/** Hai hình chữ nhật chồng nhau không (tách theo 4 trục). */
function overlaps(a: Rect, b: Rect) {
  for (const rect of [a, b])
    for (const [nx, nz] of [[rect.ax, rect.az], [-rect.az, rect.ax]] as const) {
      const gap = Math.abs((b.x - a.x) * nx + (b.z - a.z) * nz);
      const reach = (q: Rect) => q.ha * Math.abs(q.ax * nx + q.az * nz) + q.hb * Math.abs(-q.az * nx + q.ax * nz);
      if (gap > reach(a) + reach(b)) return false;
    }
  return true;
}

/** Ghi chân các món chặn cả người đi bộ lẫn xe; thay toàn bộ danh sách cũ. */
export function setPropBoxes(list: readonly PropBox[]) {
  index([...list.map((box) => ({ ...box, walk: true })), ...entries.filter((entry) => !entry.walk)]);
}

/** Ghi chân các món chỉ chặn xe (ghế đá); thay toàn bộ danh sách cũ. */
export function setVehicleBoxes(list: readonly PropBox[]) {
  index([...entries.filter((entry) => entry.walk), ...list.map((box) => ({ ...box, walk: false }))]);
}

/** Thân người bán kính r (toạ độ thế giới) chạm chân món đồ nào không. */
export const bodyHitsProp = (x: number, z: number, r: number) =>
  near(x, z, r, true).some((entry) => touches(propRect(entry), x, z, r));

/** Khung xe (theo HANOI_VEHICLE_FOOTPRINTS) chạm chân món đồ hoặc ghế đá nào không. */
export function vehicleHitsProp(pose: VehiclePose, code: VehicleCode) {
  const [half, rear, front] = HANOI_VEHICLE_FOOTPRINTS[code]!;
  const rect = vehicleRect(pose, code);
  return near(pose.x, pose.y, Math.hypot(half, Math.max(rear, front)), false).some((entry) =>
    overlaps(rect, propRect(entry)),
  );
}
