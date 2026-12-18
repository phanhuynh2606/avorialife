import { HANOI_VEHICLE_FOOTPRINTS, type Point, type VehicleCode, type VehiclePose } from "@avoria/game-config";

// Thực thể động (NPC, người chơi khác, xe NPC, tài xế, thú cưng, cây trồng đã lớn) đăng ký vị trí mỗi frame hoặc khi đổi danh sách.
// Chia theo nhóm nguồn để từng component tự dọn khi unmount mà không chạm nhau.

export type DynamicCollider =
  | { kind: "circle"; x: number; z: number; r: number; height: number }
  | { kind: "box"; x: number; z: number; halfL: number; halfD: number; yaw: number; height: number };

interface Rect {
  x: number;
  z: number;
  ax: number;
  az: number;
  ha: number;
  hb: number;
}

const groups = new Map<string, readonly DynamicCollider[]>();

/** Ghi lại danh sách vật cản của một nhóm nguồn; mảng rỗng thì gỡ hẳn nhóm đó. */
export function setDynamicGroup(name: string, list: readonly DynamicCollider[]) {
  if (list.length) groups.set(name, list);
  else groups.delete(name);
}

/** Xoá toàn bộ nhóm động (dùng trong test). */
export function clearDynamicColliders() {
  groups.clear();
}

const boxRect = (b: Extract<DynamicCollider, { kind: "box" }>): Rect => ({
  x: b.x,
  z: b.z,
  ax: Math.cos(b.yaw),
  az: -Math.sin(b.yaw),
  ha: b.halfL,
  hb: b.halfD,
});

function vehicleRect(pose: VehiclePose, code: VehicleCode): Rect {
  const [half, rear, front] = HANOI_VEHICLE_FOOTPRINTS[code]!;
  return {
    x: pose.x + Math.sin(pose.yaw) * ((front - rear) / 2),
    z: pose.y + Math.cos(pose.yaw) * ((front - rear) / 2),
    ax: Math.sin(pose.yaw),
    az: Math.cos(pose.yaw),
    ha: (front + rear) / 2,
    hb: half,
  };
}

function circleTouchesRect(rect: Rect, x: number, z: number, r: number) {
  const dx = x - rect.x, dz = z - rect.z;
  const a = Math.max(0, Math.abs(dx * rect.ax + dz * rect.az) - rect.ha);
  const b = Math.max(0, Math.abs(dx * rect.az - dz * rect.ax) - rect.hb);
  return a * a + b * b < r * r;
}

function rectContact(a: Rect, b: Rect) {
  let depth = Infinity, x = 0, y = 0;
  for (const rect of [a, b])
    for (const [nx, nz] of [[rect.ax, rect.az], [-rect.az, rect.ax]] as const) {
      const gap = (a.x - b.x) * nx + (a.z - b.z) * nz;
      const reach = (q: Rect) => q.ha * Math.abs(q.ax * nx + q.az * nz) + q.hb * Math.abs(-q.az * nx + q.ax * nz);
      const penetration = reach(a) + reach(b) - Math.abs(gap);
      if (penetration < 0) return null;
      if (penetration < depth) {
        depth = penetration;
        x = gap < 0 ? -nx : nx;
        y = gap < 0 ? -nz : nz;
      }
    }
  return { depth, x, y };
}

function bodyTouches(c: DynamicCollider, x: number, z: number, r: number) {
  if (c.kind === "circle") {
    const dx = x - c.x, dz = z - c.z, limit = c.r + r;
    return dx * dx + dz * dz < limit * limit;
  }
  return circleTouchesRect(boxRect(c), x, z, r);
}

/** Thân người bán kính r chạm vật cản động nào không (bỏ qua nhóm nằm trong `exclude` nếu truyền). */
export function bodyHitsDynamic(x: number, z: number, r: number, exclude?: ReadonlySet<string>) {
  for (const [name, list] of groups) {
    if (exclude?.has(name)) continue;
    for (const c of list) if (bodyTouches(c, x, z, r)) return true;
  }
  return false;
}

/** Danh sách vật cản động đang chạm thân người bán kính r — dùng cho tính đường nhảy/lộn nhào qua vật thấp. */
export function dynamicAt(x: number, z: number, r: number): DynamicCollider[] {
  const out: DynamicCollider[] = [];
  for (const list of groups.values())
    for (const c of list) if (bodyTouches(c, x, z, r)) out.push(c);
  return out;
}

/** Đường viền khép kín của vật cản động để `findVault` xác định mặt chống tay. */
export function dynamicOutline(c: DynamicCollider): Point[] {
  if (c.kind === "circle") {
    const { x, z, r } = c;
    return [
      { x: x - r, y: z - r }, { x: x + r, y: z - r },
      { x: x + r, y: z + r }, { x: x - r, y: z + r },
      { x: x - r, y: z - r },
    ];
  }
  const { x, z, ax, az, ha, hb } = boxRect(c);
  const bx = -az, bz = ax;
  const corner = (sa: number, sb: number): Point => ({
    x: x + ax * ha * sa + bx * hb * sb,
    y: z + az * ha * sa + bz * hb * sb,
  });
  const p0 = corner(-1, -1);
  return [p0, corner(1, -1), corner(1, 1), corner(-1, 1), p0];
}

/** Khung xe chạm thực thể động nào không (NPC, người chơi khác, xe NPC, tài xế, thú cưng). */
export function vehicleHitsDynamic(pose: VehiclePose, code: VehicleCode) {
  return vehicleDynamicHit(pose, code) !== null;
}

export function vehicleDynamicHit(pose: VehiclePose, code: VehicleCode, ignore?: DynamicCollider) {
  const rect = vehicleRect(pose, code);
  for (const [name, list] of groups) {
    for (const c of list) {
      if (c === ignore) continue;
      if (c.kind === "circle") {
        if (circleTouchesRect(rect, c.x, c.z, c.r)) return { collider: c, normal: null };
      } else {
        const contact = rectContact(rect, boxRect(c));
        if (contact) return { collider: c, normal: name === "ambient" ? contact : null };
      }
    }
  }
  return null;
}
