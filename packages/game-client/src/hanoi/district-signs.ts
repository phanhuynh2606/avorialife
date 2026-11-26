// Ảnh mặt phố để đối chiếu bố cục, kích thước và màu biển:
// Hàng Bạc — https://vietnam-travelguide.com/hanoi/old-quarter/hang-bac/
// Hàng Gai — https://commons.wikimedia.org/wiki/File:H%C3%A0ng_Gai.jpg
// Hàng Mã — https://vnanet.vn/en/anh/vna-photos-1027/hang-ma-shopping-mall-turns-red-ahead-of-lunar-new-year-7180043.html
// Ven hồ — https://e.vnexpress.net/news/places/hoan-kiem-walking-street-where-hanoi-comes-alive-during-weekends-4641597.html
// Tràng Tiền, Ngô Quyền — https://www.jpvn.org/pictures/2025/202512-Hanoi/index.html
import {
  BIKE_SHOP_LOT_ID,
  HANOI_MAP,
  HANOI_SURFACE,
  ROAD_MARKING,
  SALON_LOT_ID,
  hanoiSurfaceAt,
  indexHanoiStreets,
  isPedestrianPath,
  roadWidth,
  type HanoiMap,
  type HanoiPoint,
} from "@avoria/game-config";
import {
  HANOI_DISTRICT,
  frontFrame,
  hanoiDistrict,
  houseHash,
  houseStyle,
  proceduralBuildings,
  type HanoiDistrict,
} from "./hanoi-houses";

export interface DistrictSign {
  text: string;
  x: number;
  z: number;
  y: number;
  yaw: number;
  w: number;
  h: number;
  vertical: boolean;
  bg: string;
  fg: string;
}

// Mặt tiền sinh lùi khoảng 0,15 m sau vỉa hè. Chừa hành lang sát phía phố và tránh phần đầu hồi cạnh giao lộ.
const PLACEMENT = {
  minFrontage: 2.2,
  wallOffset: 0.44,
  edgeInset: 0.2,
  roadClearance: 0.4,
  walkWidth: 1.2,
  minBottom: 2.6,
  maxTop: 6,
  sampleStep: 0.15,
};

// Phố cổ có thêm biển vẫy và cao độ lệch giữa các nhà. Ven hồ và khu Pháp dùng bảng ngang gọn hơn.
const DISTRICT_STYLE = {
  [HANOI_DISTRICT.OLD_QUARTER]: {
    names: [
      "PHỞ BÒ AN GIA",
      "BÚN RIÊU BÀ HÀ",
      "TẠP HÓA NGỌC LAN",
      "CÀ PHÊ THU HIÊN",
      "HIỆU MAY AN NHIÊN",
      "Ô MAI GIA TRUYỀN",
    ],
    colors: [
      ["#9d2926", "#ffe396"],
      ["#1f5662", "#fff5db"],
      ["#eed47b", "#7d251f"],
      ["#325844", "#fff0ce"],
    ],
    share: 0.86,
    w: 3.9,
    h: 0.62,
    y: 3.1,
    variation: 0.32,
  },
  [HANOI_DISTRICT.LAKESIDE]: {
    names: [
      "CÀ PHÊ BỜ HỒ",
      "HỒ GƯƠM COFFEE",
      "TRÀ HIÊN HỒ",
      "TIỆM BÁNH BÊN HỒ",
    ],
    colors: [
      ["#1f3432", "#f8edda"],
      ["#f2eadb", "#364845"],
    ],
    share: 0.65,
    w: 2.7,
    h: 0.52,
    y: 3.32,
    variation: 0.1,
  },
  [HANOI_DISTRICT.CATHEDRAL]: {
    names: [
      "CÀ PHÊ HIÊN NHÀ",
      "PHỞ GIA TRUYỀN",
      "BÁNH MÌ LÒ GẠCH",
      "TIỆM HOA NHÀ THỜ",
    ],
    colors: [
      ["#473028", "#efd6a7"],
      ["#39463a", "#f4e7c9"],
    ],
    share: 0.54,
    w: 2.2,
    h: 0.46,
    y: 3.18,
    variation: 0.15,
  },
  [HANOI_DISTRICT.TRANG_TIEN]: {
    names: [
      "TRÀNG TIỀN GALLERY",
      "HIỆU SÁCH ĐINH LỄ",
      "KIM HOÀN AN THỊNH",
      "ATELIER TRÀNG TIỀN",
    ],
    colors: [
      ["#674a33", "#f1d49b"],
      ["#332b23", "#dcb77d"],
    ],
    share: 0.61,
    w: 2.9,
    h: 0.49,
    y: 3.64,
    variation: 0.16,
  },
  [HANOI_DISTRICT.FRENCH_EAST]: {
    names: ["MAISON DE THÉ", "ATELIER HÀ NỘI", "PETIT CAFÉ", "TIỆM HOA AN VY"],
    colors: [
      ["#292b29", "#e8cf9a"],
      ["#eee4cf", "#463b2e"],
    ],
    share: 0.38,
    w: 1.65,
    h: 0.36,
    y: 3.42,
    variation: 0.08,
  },
} as const satisfies Record<
  HanoiDistrict,
  {
    names: readonly string[];
    colors: readonly (readonly [string, string])[];
    share: number;
    w: number;
    h: number;
    y: number;
    variation: number;
  }
>;

// Nhãn nghề theo tên phố OSM. Giữ Hàng Bạc và Hàng Mã trong danh mục cho bản đồ có nhà mặt phố tương ứng.
const STREET_TRADES: Readonly<Record<string, readonly string[]>> = {
  "Hàng Bạc": [
    "VÀNG BẠC KIM AN",
    "VÀNG BẠC MINH TÂM",
    "BẠC KHẮC TÂN LONG",
    "KIM HOÀN PHƯƠNG LINH",
  ],
  "Hàng Gai": [
    "TƠ LỤA HẠNH AN",
    "TƠ LỤA HÀ THÀNH",
    "TƠ LỤA THU VÂN",
    "TƠ LỤA NGỌC MINH",
  ],
  "Hàng Mã": [
    "ĐỒ MÃ PHÚC AN",
    "ĐÈN LỒNG HỒNG VÂN",
    "VÀNG MÃ GIA HƯNG",
    "ĐỒ LỄ MINH PHÚC",
  ],
  "Hàng Đào": [
    "VẢI SỢI MINH HÀ",
    "VẢI ÁO DÀI NAM PHƯƠNG",
    "VẢI THU LAN",
    "VẢI GẤM TÂN AN",
  ],
};
const BLADE = {
  share: 0.42,
  w: 0.75,
  h: 1.22,
  y: 4.63,
  variation: 0.48,
  wallGap: 0.19,
  edgeInset: 0.48,
};

function roadClearanceChecks(roads: HanoiMap["roads"]) {
  const nodes = new Map<string, { point: HanoiPoint; degree: number }>();
  const segments = roads.flatMap(({ line, kind }) => {
    if (isPedestrianPath(kind) || line.length < 2) return [];
    if (kind !== "service") {
      // Cùng cách nhận nút có ít nhất ba nhánh với planner vạch sơn, kể cả nhánh chữ T.
      for (const [i, point] of line.entries()) {
        const key = `${Math.round(point.x)}:${Math.round(point.y)}`;
        const degree = i === 0 || i === line.length - 1 ? 1 : 2;
        nodes.set(key, {
          point,
          degree: (nodes.get(key)?.degree ?? 0) + degree,
        });
      }
    }
    const reach =
      roadWidth(kind) / 2 + PLACEMENT.roadClearance + PLACEMENT.sampleStep / 2;
    return line.slice(1).map((b, i) => {
      const a = line[i]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      return {
        a,
        dx,
        dy,
        reach,
        lengthSq: dx * dx + dy * dy || 1,
        west: Math.min(a.x, b.x) - reach,
        east: Math.max(a.x, b.x) + reach,
        north: Math.min(a.y, b.y) - reach,
        south: Math.max(a.y, b.y) + reach,
      };
    });
  });
  return {
    junctions: [...nodes.values()]
      .filter(({ degree }) => degree >= 3)
      .map(({ point }) => point),
    nearRoad: ({ x, y }: HanoiPoint) =>
      segments.some(
        ({ a, dx, dy, lengthSq, reach, west, east, north, south }) => {
          if (x < west || x > east || y < north || y > south) return false;
          const t = Math.max(
            0,
            Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / lengthSq),
          );
          return Math.hypot(x - a.x - dx * t, y - a.y - dy * t) < reach;
        },
      ),
  };
}

/** Dữ liệu mặt biển (+Z nhìn ra ngoài). LOD xa chỉ cần giữ các biển ngang trong atlas gộp. */
export function planDistrictSigns(map: HanoiMap = HANOI_MAP): DistrictSign[] {
  const out: DistrictSign[] = [];
  const surfaceAt = map === HANOI_MAP ? hanoiSurfaceAt : indexHanoiStreets(map.roads);
  const { junctions, nearRoad } = roadClearanceChecks(map.roads);
  for (const house of proceduralBuildings(map.buildings)) {
    if (
      house.front === undefined ||
      house.back ||
      house.minHeight ||
      house.fill ||
      house.big ||
      house.id === SALON_LOT_ID ||
      house.id === BIKE_SHOP_LOT_ID
    )
      continue;
    const { a, b, len, ux, uy } = frontFrame(house);
    if (len < PLACEMENT.minFrontage) continue;
    const trade = STREET_TRADES[house.street?.replace(/^Phố /, "") ?? ""];
    const district = trade ? HANOI_DISTRICT.OLD_QUARTER : hanoiDistrict(house);
    const style = DISTRICT_STYLE[district];
    if (houseHash(house, 71) >= style.share) continue;
    const names = trade ?? style.names;
    const text = names[Math.floor(houseHash(house, 77) * names.length)]!;
    const [bg, fg] =
      style.colors[Math.floor(houseHash(house, 83) * style.colors.length)]!;
    const mx = (a.x + b.x) / 2;
    const mz = (a.y + b.y) / 2;
    const area = house.outline.slice(1).reduce((sum, p, i) => {
      const prev = house.outline[i]!;
      return sum + prev.x * p.y - p.x * prev.y;
    }, 0);
    const nx = area < 0 ? -uy : uy;
    const nz = area < 0 ? ux : -ux;
    const yaw = Math.atan2(nx, nz);
    const top = Math.min(PLACEMENT.maxTop, houseStyle(house).height - 0.22);

    const add = (
      along: number,
      depth: number,
      y: number,
      w: number,
      h: number,
      vertical: boolean,
    ) => {
      const x = mx + ux * along + nx * depth;
      const z = mz + uy * along + nz * depth;
      if (y - h / 2 < PLACEMENT.minBottom || y + h / 2 > top) return false;
      if (
        junctions.some(
          (p) =>
            Math.hypot(x - p.x, z - p.y) < ROAD_MARKING.junctionClear + w / 2,
        )
      )
        return false;
      if (
        HANOI_MAP.lots?.some(
          ({ entrance }) =>
            Math.hypot(x - entrance.x, z - entrance.y) <
            PLACEMENT.walkWidth + w / 2,
        )
      )
        return false;

      const signYaw = vertical ? yaw + Math.PI / 2 : yaw;
      const samples = Math.ceil(w / (4 * PLACEMENT.sampleStep)) * 4;
      const walkSamples = Math.ceil(PLACEMENT.walkWidth / PLACEMENT.sampleStep);
      for (let i = 0; i <= samples; i++) {
        const offset = (i / samples - 0.5) * w;
        const p = {
          x: x + Math.cos(signYaw) * offset,
          y: z - Math.sin(signYaw) * offset,
        };
        if (nearRoad(p)) return false;
        // Kiểm tra cả hình chiếu biển và dải vỉa hè 1,2 m liên tục về phía lòng đường.
        for (let j = 0; j <= walkSamples; j++) {
          const walk = (j * PLACEMENT.walkWidth) / walkSamples;
          if (
            surfaceAt({ x: p.x + nx * walk, y: p.y + nz * walk }) !==
            "sidewalk"
          )
            return false;
        }
      }
      out.push({
        text,
        x,
        z,
        y: HANOI_SURFACE.sidewalk + y,
        yaw: signYaw,
        w,
        h,
        vertical,
        bg,
        fg,
      });
      return true;
    };

    const variedHeight =
      style.y + (houseHash(house, 89) - 0.5) * style.variation;
    const y = Math.max(PLACEMENT.minBottom + style.h / 2 + 0.01, variedHeight);
    if (
      !add(
        0,
        PLACEMENT.wallOffset,
        y,
        Math.min(style.w, len - 2 * PLACEMENT.edgeInset),
        style.h,
        false,
      )
    )
      continue;
    if (
      district === HANOI_DISTRICT.OLD_QUARTER &&
      houseHash(house, 97) < BLADE.share
    ) {
      const side = houseHash(house, 101) < 0.5 ? -1 : 1;
      add(
        side * (len / 2 - BLADE.edgeInset),
        BLADE.wallGap + BLADE.w / 2,
        BLADE.y + (houseHash(house, 103) - 0.5) * BLADE.variation,
        BLADE.w,
        BLADE.h,
        true,
      );
    }
  }
  return out;
}
