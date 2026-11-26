import type {
  HanoiPolygon as Polygon,
  HanoiPoint as Point,
} from "@avoria/game-config";
import { BIKE_SHOP_LOT_ID, SALON_LOT_ID } from "@avoria/game-config";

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
  wholeWall = false,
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
  const ux = (b.x - a.x) / length, uy = (b.y - a.y) / length;
  const nx = sign * uy, ny = -sign * ux;
  const sample = (t: number, distance: number) => ({
    x: a.x + (b.x - a.x) * t + nx * distance,
    y: a.y + (b.y - a.y) * t + ny * distance,
  });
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
  const points = [0.2, 0.5, 0.8].map((t) => sample(t, clearance));
  return !neighbors.some((n) => {
    if (n.id === house.id || n.hidden3d) return false;
    const contains = (p: Point) => inside(p, n.outline) && !(n.holes ?? []).some((r) => inside(p, r));
    if (!wholeWall) return points.some(contains);
    // shortcut: thử ba lát song song, dùng khoảng phủ liên tục nếu cần gộp nhiều nhà che cùng tường.
    return [0.0001, clearance / 2, clearance + 0.0001].some((d) => {
      if (!contains(sample(0.0001, d)) || !contains(sample(0.9999, d))) return false;
      // Một sân trong hoặc góc lõm cắt qua lát thì tường vẫn lộ ra.
      return ![n.outline, ...(n.holes ?? [])].some((ring) => {
        for (let i = 1; i < ring.length; i++) {
          const p = ring[i - 1]!, q = ring[i]!;
          const pd = (p.x - a.x) * nx + (p.y - a.y) * ny - d;
          const qd = (q.x - a.x) * nx + (q.y - a.y) * ny - d;
          if ((pd > 0) === (qd > 0)) continue;
          const t = pd / (pd - qd);
          const along = (p.x + (q.x - p.x) * t - a.x) * ux + (p.y + (q.y - p.y) * t - a.y) * uy;
          if (along > length * 0.0001 && along < length * 0.9999) return true;
        }
        return false;
      });
    });
  });
}

/** ID khối OSM của Tràng Tiền Plaza (góc Hàng Bài × Tràng Tiền): ẩn khối thô để dựng landmark riêng, giữ nguyên va chạm. */
export const TRANG_TIEN_PLAZA_BUILDING_ID = 535;
/** Các khối OSM phẳng đã được thay bằng công trình trọng điểm dựng riêng trong landmarks-extended.ts (ẩn khối thô, giữ va chạm). */
const EXTRA_LANDMARK_BUILDING_IDS = new Set([232, 237, 509, 510, 514, 532, 534, 541, 1047]);
export const isLandmarkReplacedBuilding = (id: number) =>
  id === TRANG_TIEN_PLAZA_BUILDING_ID || EXTRA_LANDMARK_BUILDING_IDS.has(id);

export function proceduralBuildings(buildings: readonly Polygon[]) {
  // These snapshot footprints are rendered by the landmark GLBs/builders instead; lô nhà đinh dựng bằng nha-ong.ts.
  return buildings.filter(
    (h) => !h.hidden3d && !h.glb && !isLandmarkReplacedBuilding(h.id) && !isNhaOngLot(h) && !isLabLot(h),
  );
}

/** Tắt: Phố cổ dựng bằng mặt tiền nhà ống facade-tube.ts (theo ảnh thật); bật: dùng lại bộ nhà lab Hàng Hành. */
const OLD_QUARTER_LAB_HOUSES = false;

/** Nhà mặt phố khu Phố cổ dựng bằng bộ nhà của lab Hàng Hành (old-quarter-lab.tsx) thay cho khối đùn + mặt tiền chung.
 * Giữ lô tiệm gội/tiệm xe vì có kiosk img2threejs riêng. */
export function isLabLot(h: Polygon) {
  return (
    OLD_QUARTER_LAB_HOUSES &&
    h.front !== undefined && !h.back && !h.minHeight && !h.glb && !h.hidden3d &&
    h.id !== SALON_LOT_ID && h.id !== BIKE_SHOP_LOT_ID && h.id !== TRANG_TIEN_PLAZA_BUILDING_ID &&
    hanoiDistrict(h) === HANOI_DISTRICT.OLD_QUARTER
  );
}

/** Lô mặt phố buôn bán rộng 3,4–6 m được thay bằng căn nhà đinh "nhà ống phố cổ" (~20% số lô hợp lệ, cố định theo id).
 * Mỗi căn ~11,7k tam giác vẽ instanced: 20% ≈ 70 căn, trong tầm HOUSE_DISTANCE còn vài chục căn. */
export const NHA_ONG_SHARE = 0.2;
export function isNhaOngLot(h: Polygon) {
  if (h.id === BIKE_SHOP_LOT_ID) return true;
  if (h.fill || h.inner || isLabLot(h)) return false;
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

// 5 phân khu kiến trúc chuẩn Hà Nội theo tên phố thật trong HANOI_MAP
export const HANOI_DISTRICT = {
  OLD_QUARTER: "old_quarter",
  LAKESIDE: "lakeside",
  CATHEDRAL: "cathedral",
  TRANG_TIEN: "trang_tien",
  FRENCH_EAST: "french_east",
} as const;
export type HanoiDistrict = (typeof HANOI_DISTRICT)[keyof typeof HANOI_DISTRICT];

// Bảng màu tường theo từng phân khu: Phố Cổ giàu vàng mù tạt/ochre (học từ Phố Có Hẹn), Tràng Tiền & Đông Hồ thiên kem Pháp & hiện đại
export const HOUSE_PALETTE = {
  oldQuarter: ["#e3b750", "#deaf56", "#dea645", "#d8953d", "#d18e45", "#ecddb9", "#e9d1a8", "#b0cea9", "#e2afaf", "#ca7b57", "#dad7cf"],
  lakeside: ["#e3ba5c", "#e6c982", "#ebdcb8", "#d8a852", "#dfd4bd", "#c9c4b5"],
  cathedral: ["#e5c988", "#dfd4be", "#c9c2b2", "#d8b46a", "#b8c0ae", "#d4b098"],
  trangTien: ["#ede5d4", "#e3d9c3", "#d4cec2", "#c8d2d8", "#e5c882", "#dfd7c7"],
  frenchEast: ["#e2b858", "#e8d49c", "#ddd6c5", "#cfd6dc", "#d6ad58", "#c8c5bc"],
  old: ["#c7ba9d", "#d4be8c", "#b7b2a4", "#d9c9a2", "#b7c2ad", "#c9a482", "#d89e48"],
  pastel: ["#e3b750", "#e9d1a8", "#e5c882", "#b0cea9", "#e2afaf", "#dad7cf", "#c8d2d8", "#d8953d", "#ecddb9"],
  sign: ["#c0392b", "#f2b01e", "#1f6fb2", "#1e8e5a", "#e2572b", "#7d3c98"],
} as const;

/** Băm ổn định theo id nhà + muối: mọi lựa chọn ngẫu nhiên của 1 căn giữ nguyên giữa các lần tải. */
export const houseHash = (h: Polygon, salt: number) => ((Math.imul(h.id + 1 + salt * 7919, 2654435761) >>> 0) % 10000) / 10000;

const STREET_DISTRICT: Record<string, HanoiDistrict> = {
  "Phố Hàng Gai": HANOI_DISTRICT.OLD_QUARTER,
  "Phố Cầu Gỗ": HANOI_DISTRICT.OLD_QUARTER,
  "Phố Hàng Đào": HANOI_DISTRICT.OLD_QUARTER,
  "Phố Đinh Liệt": HANOI_DISTRICT.OLD_QUARTER,
  "Phố Lương Văn Can": HANOI_DISTRICT.OLD_QUARTER,
  "Phố Hàng Bè": HANOI_DISTRICT.OLD_QUARTER,
  "Phố Hàng Dầu": HANOI_DISTRICT.OLD_QUARTER,
  "Phố Hàng Trống": HANOI_DISTRICT.OLD_QUARTER,
  "Phố Báo Khánh": HANOI_DISTRICT.OLD_QUARTER,
  "Ngõ Báo Khánh": HANOI_DISTRICT.OLD_QUARTER,
  "Phố Tố Tịch": HANOI_DISTRICT.OLD_QUARTER,
  "Phố Hàng Hòm": HANOI_DISTRICT.OLD_QUARTER,
  "Phố Hàng Quạt": HANOI_DISTRICT.OLD_QUARTER,
  "Phố Hàng Bông": HANOI_DISTRICT.OLD_QUARTER,
  "Phố Hàng Tre": HANOI_DISTRICT.OLD_QUARTER,
  "Phố Hàng Thùng": HANOI_DISTRICT.OLD_QUARTER,
  "Phố Lò Sũ": HANOI_DISTRICT.OLD_QUARTER,
  "Phố Nguyễn Hữu Huân": HANOI_DISTRICT.OLD_QUARTER,
  "Phố Đinh Tiên Hoàng": HANOI_DISTRICT.LAKESIDE,
  "Phố Lê Thái Tổ": HANOI_DISTRICT.LAKESIDE,
  "Phố Hàng Khay": HANOI_DISTRICT.LAKESIDE,
  "Phố Hồ Hoàn Kiếm": HANOI_DISTRICT.LAKESIDE,
  "Phố Nhà Thờ": HANOI_DISTRICT.CATHEDRAL,
  "Phố Nhà Chung": HANOI_DISTRICT.CATHEDRAL,
  "Ngõ Nhà Chung": HANOI_DISTRICT.CATHEDRAL,
  "Phố Lý Quốc Sư": HANOI_DISTRICT.CATHEDRAL,
  "Phố Ấu Triệu": HANOI_DISTRICT.CATHEDRAL,
  "Phố Tràng Tiền": HANOI_DISTRICT.TRANG_TIEN,
  "Phố Tràng Thi": HANOI_DISTRICT.TRANG_TIEN,
  "Phố Hàng Bài": HANOI_DISTRICT.TRANG_TIEN,
  "Phố Đinh Lễ": HANOI_DISTRICT.TRANG_TIEN,
  "Phố Nguyễn Xí": HANOI_DISTRICT.TRANG_TIEN,
  "Phố Bà Triệu": HANOI_DISTRICT.TRANG_TIEN,
  "Phố Hai Bà Trưng": HANOI_DISTRICT.TRANG_TIEN,
  "Phố Quang Trung": HANOI_DISTRICT.TRANG_TIEN,
  "Phố Lý Thái Tổ": HANOI_DISTRICT.FRENCH_EAST,
  "Phố Ngô Quyền": HANOI_DISTRICT.FRENCH_EAST,
  "Phố Lê Lai": HANOI_DISTRICT.FRENCH_EAST,
  "Phố Lê Thạch": HANOI_DISTRICT.FRENCH_EAST,
  "Phố Lê Phụng Hiểu": HANOI_DISTRICT.FRENCH_EAST,
  "Phố Trần Nguyên Hãn": HANOI_DISTRICT.FRENCH_EAST,
  "Phố Nguyễn Khắc Cần": HANOI_DISTRICT.FRENCH_EAST,
  "Đường Trần Quang Khải": HANOI_DISTRICT.FRENCH_EAST,
};

/** Xác định phân khu kiến trúc theo tên phố OSM (rơi về toạ độ nếu là nhà nền/không ghi tên phố). */
export function hanoiDistrict(h: Polygon): HanoiDistrict {
  if (h.street && STREET_DISTRICT[h.street]) return STREET_DISTRICT[h.street]!;
  const p = h.outline[0];
  if (!p) return HANOI_DISTRICT.OLD_QUARTER;
  if (p.y > 260) return HANOI_DISTRICT.TRANG_TIEN;
  if (p.x > 250 && p.y > -220) return HANOI_DISTRICT.FRENCH_EAST;
  if (p.x < -75 && p.y > -120 && p.y <= 240) return HANOI_DISTRICT.CATHEDRAL;
  if (p.x >= 20 && p.x <= 250 && p.y >= -320 && p.y <= 260) return HANOI_DISTRICT.LAKESIDE;
  return HANOI_DISTRICT.OLD_QUARTER;
}

const DISTRICT_PALETTE: Record<HanoiDistrict, readonly string[]> = {
  old_quarter: HOUSE_PALETTE.oldQuarter,
  lakeside: HOUSE_PALETTE.lakeside,
  cathedral: HOUSE_PALETTE.cathedral,
  trang_tien: HOUSE_PALETTE.trangTien,
  french_east: HOUSE_PALETTE.frenchEast,
};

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
  return !house.inner && house.front !== undefined && (house.style === 1 || house.style === 2 || house.style === 4);
}

export function hasSimpleFacade({ inner, fill, street }: Polygon, alleyNames?: ReadonlySet<string>) {
  return Boolean(inner || (fill && (!street || alleyNames?.has(street))));
}

/** Bộ mặt tiền riêng của từng khu (Tràng Tiền "french" xử lý riêng vì cần nâng chiều cao tối thiểu). */
const DISTRICT_FACADE: Partial<Record<HanoiDistrict, "villa" | "cathedral" | "lakeside" | "tube">> = {
  [HANOI_DISTRICT.FRENCH_EAST]: "villa",
  [HANOI_DISTRICT.CATHEDRAL]: "cathedral",
  [HANOI_DISTRICT.LAKESIDE]: "lakeside",
  [HANOI_DISTRICT.OLD_QUARTER]: "tube",
};

// trệt 4,2 m + 1 tầng 3,6 m + phào: thấp hơn thì không đủ chỗ cho cửa vòm và ban công sắt
const FRENCH_MIN_HEIGHT = 8.8;

export function houseStyle(house: Polygon) {
  const hash = Math.imul(house.id + 1, 2654435761) >>> 0;
  const dist = hanoiDistrict(house);
  const pal = DISTRICT_PALETTE[dist];
  if (house.fill || house.inner) {
    const profile = profiles[house.style ?? (hash >>> 16) % profiles.length] ?? profiles[0]!;
    return { ...profile, wall: pal[(hash >>> 13) % pal.length]!, height: house.height ?? 7 };
  }
  if (house.style !== undefined) {
    // Khu Tràng Tiền & phía Đông thiên về mặt tiền thương mại/hiện đại; Phố Cổ giữ tỷ lệ nhà ống Pháp + buôn bán
    const profile =
      dist === HANOI_DISTRICT.TRANG_TIEN && (hash >>> 3) % 3 === 0
        ? profiles[5]!
        : (profiles[house.style] ?? profiles[0]!);
    const wall = pal[(hash >>> 13) % pal.length]!;
    const jitter = house.front !== undefined ? [-1, 0, 0, 1, 1, 2][(hash >>> 5) % 6]! * 3.1 : 0;
    const bonus = dist === HANOI_DISTRICT.TRANG_TIEN || dist === HANOI_DISTRICT.FRENCH_EAST ? 3.2 : 0;
    const height = Math.max(5.8, (house.height ?? 7) + jitter + bonus);
    // Tràng Tiền: nhà mặt phố không hiện đại dựng mặt tiền tân cổ điển Pháp (facade-french.ts), mái bằng có lan can
    if (dist === HANOI_DISTRICT.TRANG_TIEN && profile.kind !== "modern")
      return { ...profile, kind: "french" as const, trim: "#f4ecda", wall, height: Math.max(height, FRENCH_MIN_HEIGHT) };
    // các khu còn lại: mỗi khu một bộ mặt tiền riêng (facade-*.ts) theo ảnh phố thật; nhà hiện đại giữ kiểu kính
    const own = DISTRICT_FACADE[dist];
    if (own && profile.kind !== "modern") return { ...profile, kind: own, wall, height };
    return { ...profile, wall, height };
  }
  const style = (hash >>> 16) % profiles.length;
  const height = house.height && house.height !== 5 ? house.height : [4.6, 6.4, 7.4, 8.8][(hash >>> 23) % 4]!;
  const base = profiles[style]!;
  const wall = house.back ? HOUSE_PALETTE.old[(hash >>> 13) % HOUSE_PALETTE.old.length]! : pal[(hash >>> 13) % pal.length]!;
  const h = Math.min(height, house.back ? 8 : 24);
  // nhà OSM gốc (kể cả nhà sau) có cạnh lộ ra phố cũng mang mặt tiền của khu, không lẫn kiểu chung cũ giữa dãy
  if (base.kind !== "modern") {
    if (dist === HANOI_DISTRICT.TRANG_TIEN)
      return { ...base, kind: "french" as const, trim: "#f4ecda", wall, height: Math.max(h, FRENCH_MIN_HEIGHT) };
    const own = DISTRICT_FACADE[dist];
    if (own) return { ...base, kind: own, wall, height: h };
  }
  return { ...base, wall, height: h };
}

export function planHouseStyles(houses: readonly Polygon[], inferredFronts?: ReadonlyMap<number, number>, alleyNames?: ReadonlySet<string>) {
  const styles = new Map(houses.map((house) => [house.id, {
    ...houseStyle(house),
    floors: 0,
    door: Math.floor(houseHash(house, 12) * 3),
    windows: Math.floor(houseHash(house, 13) * 3),
    balcony: !hasSimpleFacade(house, alleyNames) && houseHash(house, 40) < 0.65,
    lowRun: 0,
    facadeRun: 0,
  }]));
  const rows = houses.flatMap((house) => {
    const edge = house.front ?? inferredFronts?.get(house.id);
    if (edge === undefined || house.hidden3d || house.glb || house.inner || house.minHeight) return [];
    const a = house.outline[edge], b = house.outline[edge + 1];
    if (!a || !b) return [];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    return len >= 2.3 ? [{ house, a, b, len, ux: (b.x - a.x) / len, uy: (b.y - a.y) / len }] : [];
  }).sort((a, b) => a.house.id - b.house.id);
  const previous = rows.map(({ house, a, ux, uy }) => {
    let closest = 3;
    let prev = -1;
    for (const [j, other] of rows.entries()) {
      if (other.house === house || (house.street && other.house.street && house.street !== other.house.street)) continue;
      if (ux * other.ux + uy * other.uy < 0.94) continue;
      const dx = a.x - other.b.x, dy = a.y - other.b.y;
      const gap = Math.hypot(dx, dy);
      if (gap >= closest || dx * ux + dy * uy < -0.3) continue;
      closest = gap;
      prev = j;
    }
    return prev;
  });
  const visiting = new Set<number>();
  const apply = (i: number) => {
    if (i === -1 || visiting.has(i)) return;
    const { house, len } = rows[i]!;
    const style = styles.get(house.id)!;
    if (style.floors) return;
    visiting.add(i);
    const j = previous[i]!;
    apply(j);
    visiting.delete(i);
    const neighbor = rows[j];
    const prev = neighbor && styles.get(neighbor.house.id);
    let floors = planHanoiFacade(style.height, len, style.kind).floors;
    if (prev?.floors && neighbor) {
      const prevFloors = prev.floors;
      if ((floors === prevFloors && Math.abs(len - neighbor.len) < 0.3) || (floors <= 2 && prev.lowRun === 2)) {
        const target = hasSimpleFacade(house, alleyNames) && floors === 3 ? 2 : floors + 1;
        style.height += (target - floors) * 3.1;
        floors = target;
      }
      if (style.wall === prev.wall) {
        const palette = house.back && house.style === undefined && !house.fill ? HOUSE_PALETTE.old : DISTRICT_PALETTE[hanoiDistrict(house)];
        style.wall = palette[(palette.indexOf(style.wall) + 1) % palette.length]!;
      }
      if (style.door === prev.door) style.door = (style.door + 1) % 3;
      if (floors === prevFloors && style.windows === prev.windows && style.balcony === prev.balcony)
        style.windows = (style.windows + 1) % 3;
      if (style.kind === prev.kind && prev.facadeRun === 3)
        style.kind = style.kind === "stucco" ? "shophouse" : "stucco";
    }
    style.floors = floors;
    style.lowRun = floors <= 2 ? (prev?.lowRun ?? 0) + 1 : 0;
    style.facadeRun = prev?.kind === style.kind ? prev.facadeRun + 1 : 1;
  };
  rows.forEach((_, i) => apply(i));
  return styles;
}

export function houseWallColor(house: Polygon, base: string) {
  const shade = (houseHash(house, 73) - 0.5) * 13;
  const value = Number.parseInt(base.slice(1), 16);
  const rgb = [16, 8, 0].map((shift) => Math.min(255, Math.max(0, Math.round(((value >> shift) & 255) + shade))));
  return `#${rgb.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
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

/** Mép Nam khu Phố cổ (toạ độ bản đồ, y âm = Bắc): Bắc Hồ Gươm. Mặt đường/vỉa hè phía Bắc mốc này dùng texture lab.
 * ponytail: cắt theo một đường ngang, đổi sang đa giác khu nếu phố cổ cần ôm cả bờ Đông hồ (Hàng Dầu). */
export const OLD_QUARTER_SOUTH_Y = -340;
export function inOldQuarterArea(ring: readonly { y: number }[]) {
  return ring.reduce((s, p) => s + p.y, 0) / ring.length < OLD_QUARTER_SOUTH_Y;
}
