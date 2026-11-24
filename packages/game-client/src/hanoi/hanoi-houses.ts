import type {
  HanoiPolygon as Polygon,
  HanoiPoint as Point,
} from "@avoria/game-config";
import { BIKE_SHOP_LOT_ID } from "@avoria/game-config";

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
  // These snapshot footprints are rendered by the landmark GLBs instead; lô nhà đinh dựng bằng nha-ong.ts.
  return buildings.filter((h) => !h.hidden3d && !h.glb && !isNhaOngLot(h));
}

/** Lô mặt phố buôn bán rộng 3,4–6 m được thay bằng căn nhà đinh "nhà ống phố cổ" (~20% số lô hợp lệ, cố định theo id).
 * Mỗi căn ~11,7k tam giác vẽ instanced: 20% ≈ 70 căn, trong tầm HOUSE_DISTANCE còn vài chục căn. */
export const NHA_ONG_SHARE = 0.2;
export function isNhaOngLot(h: Polygon) {
  if (h.id === BIKE_SHOP_LOT_ID) return true;
  if (h.front === undefined || h.back || h.minHeight || h.glb || h.hidden3d || !isOldQuarterSample(h)) return false;
  const a = h.outline[h.front]!,
    b = h.outline[h.front + 1]!;
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  return len >= 3.4 && len <= 6 && houseHash(h, 9) < NHA_ONG_SHARE;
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

// Bảng màu dịu kiểu phố Việt: pastel cho nhà mặt phố, "cũ" (be/đất/rêu bạc) cho phố cổ và nhà nền phía sau
export const HOUSE_PALETTE = {
  pastel: ["#a9c9e8", "#f1e2b0", "#f2c4cc", "#a8dccb", "#f4f1ea", "#e9b99b", "#cfdcaa", "#e2b35d", "#e6cc9e"],
  old: ["#b9b3a6", "#cdbf9f", "#a9a79f", "#d8cdb2", "#b7c2b4", "#c9a98f", "#d9a24c"],
  sign: ["#c0392b", "#f2b01e", "#1f6fb2", "#1e8e5a", "#e2572b", "#7d3c98"],
} as const;

/** Băm ổn định theo id nhà + muối: mọi lựa chọn ngẫu nhiên của 1 căn giữ nguyên giữa các lần tải. */
export const houseHash = (h: Polygon, salt: number) => ((Math.imul(h.id + 1 + salt * 7919, 2654435761) >>> 0) % 10000) / 10000;

/** Phố cổ phía Bắc (khớp district() của scripts/hanoi-frontage.py) */
function oldDistrict(h: Polygon) {
  const p = h.outline[0];
  return !!p && (p.y < -330 || (p.x < -60 && p.y < -120));
}

/** Nhà buôn mở tầng trệt (lùi vào 2,2 m, cửa cuốn kéo nửa, quầy kệ + đèn tuýp bên trong). */
export function isOpenShop(h: Polygon) {
  return isOldQuarterSample(h) && houseHash(h, 1) < 0.62 && (h.height ?? 0) >= 6;
}
export const OPEN_SHOP = { recess: 2.2, groundHeight: 3.3 } as const;

/** Mái bằng có lan can + đồ sân thượng thay cho mái ngói 4 mặt. */
export function hasFlatRoof(h: Polygon) {
  return h.front !== undefined && houseHash(h, 2) < 0.45;
}

/** Cạnh mặt tiền + pháp tuyến ra phố (vòng CCW theo toạ độ bản đồ). */
export function frontFrame(h: Polygon) {
  const e = h.front ?? 0;
  const a = h.outline[e]!,
    b = h.outline[e + 1]!;
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const ux = (b.x - a.x) / len,
    uy = (b.y - a.y) / len;
  return { a, b, len, ux, uy, nx: uy, ny: -ux };
}

/** Nhà ống mặt phố mang biển hiệu cửa hàng: kiểu shophouse/gạch (phố buôn bán). */
export function isOldQuarterSample(house: Polygon) {
  return house.front !== undefined && (house.style === 1 || house.style === 2 || house.style === 4);
}

export function houseStyle(house: Polygon) {
  const hash = Math.imul(house.id + 1, 2654435761) >>> 0;
  if (house.style !== undefined) {
    const profile = profiles[house.style] ?? profiles[0]!;
    // nhà vàng/kem (stucco) đổi sắc theo căn; shophouse/gạch giữ màu kiểu để dãy hàng nhận ra
    const pal = oldDistrict(house) ? HOUSE_PALETTE.old : HOUSE_PALETTE.pastel;
    const wall = pal[(hash >>> 13) % pal.length]!;
    // dãy mặt phố cao thấp nhấp nhô: lệch -1…+2 tầng theo căn (chân trời răng cưa như phố thật)
    const jitter = house.front !== undefined ? [-1, 0, 0, 1, 1, 2][(hash >>> 5) % 6]! * 3.2 : 0;
    return { ...profile, wall, height: Math.max(5.8, (house.height ?? 7) + jitter) };
  }
  const style = (hash >>> 16) % profiles.length;
  const height = house.height && house.height !== 5 ? house.height : [4.6, 6.4, 7.4, 8.8][(hash >>> 23) % 4]!;
  // nhà nền phía sau dãy mặt phố thấp hẳn; khối công trình lớn không quá 22 m
  const base = profiles[style]!;
  const wall = house.back ? HOUSE_PALETTE.old[(hash >>> 13) % HOUSE_PALETTE.old.length]! : base.wall;
  return { ...base, wall, height: Math.min(height, house.back ? 8 : 22) };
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
