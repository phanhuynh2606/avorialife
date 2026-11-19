import type {
  HanoiPolygon as Polygon,
  HanoiPoint as Point,
} from "@avoria/game-config";

export function planHanoiFacade(height: number, width: number, kind: string) {
  const floors = Math.max(1, Math.round(height / 3.1));
  const bays = Math.max(1, Math.round(width / (kind === "stucco" ? 4.3 : 3.6)));
  return { floors, floorHeight: height / floors, bays, bayWidth: width / bays };
}

/** An ornament belongs to an exposed wall, never to a shared party wall. */
export function facadeIsExposed(
  house: Polygon,
  edge: number,
  neighbors: readonly Polygon[],
  clearance = 0.2,
) {
  const a = house.outline[edge]!,
    b = house.outline[edge + 1]!;
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (!length) return false;
  const sign = Math.sign(
    house.outline
      .slice(1)
      .reduce(
        (sum, p, i) =>
          sum + house.outline[i]!.x * p.y - p.x * house.outline[i]!.y,
        0,
      ),
  );
  const points = [0.2, 0.5, 0.8].map((t) => ({
    x: a.x + (b.x - a.x) * t + ((sign * (b.y - a.y)) / length) * clearance,
    y: a.y + (b.y - a.y) * t - ((sign * (b.x - a.x)) / length) * clearance,
  }));
  const inside = (p: Point, ring: Point[]) => {
    let hit = false;
    for (let i = 1; i < ring.length; i++) {
      const v = ring[i - 1]!,
        w = ring[i]!;
      if (
        v.y > p.y !== w.y > p.y &&
        p.x < ((w.x - v.x) * (p.y - v.y)) / (w.y - v.y) + v.x
      )
        hit = !hit;
    }
    return hit;
  };
  return !neighbors.some(
    (n) =>
      n.id !== house.id &&
      !n.hidden3d &&
      points.some(
        (p) =>
          inside(p, n.outline) && !(n.holes ?? []).some((r) => inside(p, r)),
      ),
  );
}

export function proceduralBuildings(buildings: readonly Polygon[]) {
  // These snapshot footprints are rendered by the landmark GLBs instead.
  return buildings.filter(({ hidden3d, glb }) => !hidden3d && !glb);
}

const profiles = [
  {
    kind: "stucco",
    wall: "#deb86e",
    roof: "#9c4330",
    frames: "#2d5841",
    trim: "#f0e2c2",
  },
  {
    kind: "shophouse",
    wall: "#d6a75a",
    roof: "#8f3f2d",
    frames: "#2f5744",
    trim: "#ebd9b4",
  },
  {
    kind: "brick",
    wall: "#c28666",
    roof: "#8f3426",
    frames: "#4d352e",
    trim: "#e5c19e",
  },
  {
    kind: "stucco",
    wall: "#b7c2a4",
    roof: "#944230",
    frames: "#2b4f41",
    trim: "#ebe3cc",
  },
  {
    kind: "shophouse",
    wall: "#d8b48e",
    roof: "#8c4635",
    frames: "#3c5446",
    trim: "#f2e5cb",
  },
  {
    kind: "modern",
    wall: "#cfc9bc",
    roof: "#757c7a",
    frames: "#364b50",
    trim: "#e2ddd1",
  },
] as const;

// Sắc tường lệch nhẹ theo từng căn để dãy phố không đều tăm tắp (vàng Pháp, kem, gạch, xanh cốm…)
const WALL_TINTS = ["#e2b35d", "#d9a24c", "#e6cc9e", "#cf8f63", "#c9b990", "#dfc07c", "#b6c2a2", "#e3cba0"] as const;

/** Nhà ống mặt phố mang biển hiệu cửa hàng: kiểu shophouse/gạch (phố buôn bán). */
export function isOldQuarterSample(house: Polygon) {
  return house.front !== undefined && (house.style === 1 || house.style === 2 || house.style === 4);
}

export function houseStyle(house: Polygon) {
  const hash = Math.imul(house.id + 1, 2654435761) >>> 0;
  if (house.style !== undefined) {
    const profile = profiles[house.style] ?? profiles[0]!;
    // nhà vàng/kem (stucco) đổi sắc theo căn; shophouse/gạch giữ màu kiểu để dãy hàng nhận ra
    const wall = profile.kind === "stucco" ? WALL_TINTS[(hash >>> 13) % WALL_TINTS.length]! : profile.wall;
    return { ...profile, wall, height: house.height ?? 7 };
  }
  const style = (hash >>> 16) % profiles.length;
  const height = house.height && house.height !== 5 ? house.height : [4.6, 6.4, 7.4, 8.8][(hash >>> 23) % 4]!;
  // nhà nền phía sau dãy mặt phố thấp hẳn; khối công trình lớn không quá 22 m
  return { ...profiles[style]!, height: Math.min(height, house.back ? 8 : 22) };
}

/** Bản v1 sơn theo id nhà; bản v2 sinh màu theo từng căn nên không cần bảng cố định. */
export const frontagePaint: Readonly<Record<number, readonly string[]>> = {};

export const HANOI_SHOP_SIGNS = [
  { text: "PHỞ BÒ GIA TRUYỀN", bg: "#9c2b24", fg: "#ffe699" },
  { text: "CÀ PHÊ PHỐ CỔ", bg: "#2e4f3a", fg: "#f7ebd2" },
  { text: "BÚN CHẢ HÀ NỘI", bg: "#a63a28", fg: "#fff0c2" },
  { text: "BÁNH CỐM HÀNG THAN", bg: "#2c6142", fg: "#fff2c6" },
  { text: "TẠP HÓA PHỐ CỔ", bg: "#2b4b75", fg: "#ffffff" },
  { text: "HIỆU SÁCH CŨ", bg: "#5c3d28", fg: "#f7e2b5" },
  { text: "TRÀ CHANH VỈA HÈ", bg: "#3a6b3e", fg: "#fff4cc" },
  { text: "GỐM SỨ BÁT TRÀNG", bg: "#27476e", fg: "#f5e6c4" },
  { text: "ÁO DÀI HÀ NỘI", bg: "#872936", fg: "#ffe8b0" },
  { text: "CHÈ BỐN MÙA", bg: "#b55c24", fg: "#fff5d6" },
] as const;
