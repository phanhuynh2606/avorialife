import type {
  HanoiPolygon as Polygon,
  HanoiPoint as Point,
} from "@avoria/game-config";
import { HANOI_DISTRICT, hanoiDistrict, type HanoiDistrict, hasSimpleFacade, houseHash, isLandmarkReplacedBuilding, isOpenShop } from "@avoria/game-config";
export { OPEN_SHOP, frontFrame, groundFloorOutline, hasSimpleFacade, houseHash, isLabLot, isLandmarkReplacedBuilding, isNhaOngLot, isOldQuarterSample, isOpenShop, proceduralBuildings, TRANG_TIEN_PLAZA_BUILDING_ID, NHA_ONG_SHARE } from "@avoria/game-config";
export { HANOI_DISTRICT, hanoiDistrict, type HanoiDistrict } from "@avoria/game-config";

export function planHanoiFacade(height: number, width: number, kind: string) {
  const floors = Math.max(1, Math.round(height / 3.1));
  const bays = Math.max(1, Math.round(width / (kind === "stucco" ? 4.3 : 3.6)));
  return { floors, floorHeight: height / floors, bays, bayWidth: width / bays };
}

const FACADE_CELL_SIZE = 32;

/** Chỉ xét footprint có thể chạm dải lấy mẫu của cạnh. */
export function indexFacadeNeighbors(buildings: readonly Polygon[]) {
  const cells = new Map<string, Polygon[]>();
  function* cellKeys(west: number, north: number, east: number, south: number) {
    for (let x = Math.floor(west / FACADE_CELL_SIZE); x <= Math.floor(east / FACADE_CELL_SIZE); x++) {
      for (let y = Math.floor(north / FACADE_CELL_SIZE); y <= Math.floor(south / FACADE_CELL_SIZE); y++) {
        yield `${x}:${y}`;
      }
    }
  }
  for (const house of buildings) {
    const x = house.outline.map((point) => point.x);
    const y = house.outline.map((point) => point.y);
    for (const key of cellKeys(Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y))) {
      let bucket = cells.get(key);
      if (!bucket) cells.set(key, (bucket = []));
      bucket.push(house);
    }
  }
  return (a: Point, b: Point, padding: number) => {
    const result = new Set<Polygon>();
    for (const key of cellKeys(
      Math.min(a.x, b.x) - padding, Math.min(a.y, b.y) - padding,
      Math.max(a.x, b.x) + padding, Math.max(a.y, b.y) + padding,
    )) {
      for (const house of cells.get(key) ?? []) result.add(house);
    }
    return [...result];
  };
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

const DISTRICT_PALETTE: Record<HanoiDistrict, readonly string[]> = {
  old_quarter: HOUSE_PALETTE.oldQuarter,
  lakeside: HOUSE_PALETTE.lakeside,
  cathedral: HOUSE_PALETTE.cathedral,
  trang_tien: HOUSE_PALETTE.trangTien,
  french_east: HOUSE_PALETTE.frenchEast,
};

/** Mái bằng có lan can + đồ sân thượng thay cho mái ngói 4 mặt. */
export function hasFlatRoof(h: Polygon) {
  return !!h.mappedFacade || (h.front !== undefined && houseHash(h, 2) < 0.45);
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
  if (house.mappedFacade && house.height) {
    return { ...profiles[5]!, wall: "#ded8c9", roof: "#979790", height: house.height };
  }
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
    // Generator đã chọn số tầng theo khu. Cộng tầng lần nữa làm cả dãy cao quá tỷ lệ.
    const streetHeight = house.street && house.front !== undefined && !house.big && !house.glb
      && !isOpenShop(house) && !isLandmarkReplacedBuilding(house.id) ? house.height : undefined;
    const height = Math.max(5.8, streetHeight ?? (house.height ?? 7) + jitter + bonus);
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
  if (dist === HANOI_DISTRICT.TRANG_TIEN) {
    if (base.kind !== "modern")
      return { ...base, kind: "french" as const, trim: "#f4ecda", wall, height: Math.max(h, FRENCH_MIN_HEIGHT) };
  } else {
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
      if (!house.mappedFacade && ((floors === prevFloors && Math.abs(len - neighbor.len) < 0.3) || (floors <= 2 && prev.lowRun === 2))) {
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
      if (!house.mappedFacade && style.kind === prev.kind && prev.facadeRun === 3)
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

/** Biển hiệu tự nghĩ (không dùng thương hiệu thật). Mỗi mẫu chiếm 1 dải 112 px của atlas 512 px nên
 * `text.length ≤ 20` (vừa 476 px ở font bold 40px), `bg`/`fg` tương phản WCAG ≥ 4.5 và 112 × số mẫu ≤ 4096 px. */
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
  { text: "CHÈ BỐN MÙA", bg: "#aa541f", fg: "#fff5d6" },
  { text: "BÚN ĐẬU MẮM TÔM", bg: "#1f5557", fg: "#fdeccb" },
  { text: "ỐC LUỘC BÁNH ĐA", bg: "#3a3f8c", fg: "#ffffff" },
  { text: "BÁNH MÌ NÓNG GIÒN", bg: "#7d5a10", fg: "#fff3cf" },
  { text: "BÁNH CUỐN NHÀ LÀM", bg: "#4e6414", fg: "#fdf6d8" },
  { text: "BÁNH TRÔI BÁNH CHAY", bg: "#7b1e28", fg: "#ffe9a8" },
  { text: "PHỞ CUỐN TÔM THỊT", bg: "#0e5a72", fg: "#d6f4ff" },
  { text: "HOA QUẢ DẦM ĐÁ", bg: "#5b2a7a", fg: "#f0e6ff" },
  { text: "NƯỚC MÍA QUÁN CÓC", bg: "#1e6a3c", fg: "#e4ffe9" },
  { text: "TƠ LỤA DỆT TAY", bg: "#8a1f4a", fg: "#ffd9e6" },
  { text: "ĐỒ GỖ SƠN MÀI", bg: "#4d1a1a", fg: "#ffd98c" },
] as const;

/** Mép Nam khu Phố cổ (toạ độ bản đồ, y âm = Bắc): Bắc Hồ Gươm. Mặt đường/vỉa hè phía Bắc mốc này dùng texture lab.
 * ponytail: cắt theo một đường ngang, đổi sang đa giác khu nếu phố cổ cần ôm cả bờ Đông hồ (Hàng Dầu). */
export const OLD_QUARTER_SOUTH_Y = -340;
export function inOldQuarterArea(ring: readonly { y: number }[]) {
  return ring.reduce((s, p) => s + p.y, 0) / ring.length < OLD_QUARTER_SOUTH_Y;
}
