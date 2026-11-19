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
  return buildings.filter(
    ({ id, hidden3d }) =>
      !hidden3d && ![0, 7, 9, 10, 515, 571, 572, 573, 581].includes(id),
  );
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

// Mặt đứng dựng theo loại nhà phố cổ tham chiếu. Chiều cao 5 m lặp lại trong ô dữ liệu là mặc định nguồn.
const streetHeights: Record<number, readonly [style: number, height: number]> =
  {
    261: [0, 7.2],
    337: [1, 9.6],
    338: [4, 7.0],
    340: [2, 6.4],
    400: [0, 9.4],
    401: [1, 7.4],
    405: [0, 7.3],
    406: [1, 10.2],
    452: [4, 8.2],
    453: [2, 5.2],
    454: [3, 9.8],
  };

/** Khu vực tuyến phố mẫu Hàng Trống & ven bờ Tây: giữ nhà ống thấp tầng 2–3 tầng, không dựng khối cao ốc. */
export function isOldQuarterSample(house: Polygon) {
  if (house.id in streetHeights) return true;
  const p = house.outline[0];
  return Boolean(p && p.x >= -165 && p.x <= -20 && p.y >= 60 && p.y <= 155);
}

export function houseStyle(house: Polygon) {
  const hash = Math.imul(house.id, 2654435761) >>> 0;
  const oldQuarter = isOldQuarterSample(house);
  const defaultStyle = (hash >>> 16) % (oldQuarter ? 5 : profiles.length);
  const rawHeight =
    house.height && house.height !== 5
      ? house.height
      : [4.6, 6.4, 7.4, 8.8, 10.2][(hash >>> 23) % 5]!;
  const [style, height] = streetHeights[house.id] ?? [defaultStyle, rawHeight];
  // Giới hạn chiều cao theo khu: phố cổ giữ nhà ống thấp tầng (≤ 11.5 m), ngoài rìa không quá 22 m.
  const maxH = oldQuarter ? 11.5 : 22;
  return { ...profiles[style]!, height: Math.min(height, maxH) };
}

// Hai đường bao dài là cả dãy mặt phố trong ô dữ liệu, chia nhịp sơn theo từng cụm cửa.
export const frontagePaint: Readonly<Record<number, readonly string[]>> = {
  405: ["#e2b35d", "#d9a24c", "#cf8f63", "#e6cc9e", "#c9b990", "#be8462"],
  406: ["#b6c2a2", "#dfc07c", "#d6a85a", "#9fb39f", "#e3cba0", "#c79772"],
};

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
