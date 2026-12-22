// Ảnh và ghi chép dùng để phân loài theo phố và chọn dáng tán:
// https://hanoionline.vn/ha-noi-mua-sau-246251112.htm
// https://vov.gov.vn/cay-hoa-sua-tren-pho-nguyen-du-quang-trungkhong-nhieu-den-muc-phai-thay-the-dtnew-1170494?keyDevice=true
// https://vannghequandoi.com.vn/vnqd-ket-noi/cu-ve-ha-noi-mot-vai-nam-anh-se-nhan-ra-kich-thuoc-that-cua-minh_11634.html
// https://tienphong.vn/can-canh-hang-cay-xanh-tram-tuoi-rop-bong-mat-ben-ho-guom-post962085.tpo
// https://dantri.com.vn/thoi-su/ho-guom-dong-nghit-nguoi-vui-choi-tan-bo-trong-chieu-thu-nang-dep-20211024195754067.htm
import {
  HANOI_MAP,
  HANOI_WALK,
  HANOI_WELCOME_ARCHES,
  hanoiSurfaceAt,
  isPedestrianPath,
  roadWidth,
  type HanoiPoint as Point,
} from "@avoria/game-config";

import type { TreeKind } from "../trees";
import { FRENCH_FACADE } from "./facade-french";
import {
  frontFrame,
  houseStyle,
  isOpenShop,
  planHanoiFacade,
} from "./hanoi-houses";

// Ô gốc vuông 0,84 m đặt theo hướng bó vỉa, dành phần hè còn lại cho người đi bộ.
export const DISTRICT_TREE_PIT_WIDTH = 0.84;
const PIT_HALF = DISTRICT_TREE_PIT_WIDTH / 2;
const CURB_OFFSET = 0.85;
const ROAD_CLEAR = 0.4;
const WALK_WIDTH = 1.2;
const JUNCTION_CLEAR = 8;
const JUNCTION_SNAP = 0.75;
const SAMPLE_STEP = 2;
const ENTRANCE_DEPTH = 6;
const LOT_ENTRANCE_CLEAR = 2;
const ROW_SEPARATION = 5;
const LAKE_STREET_REACH = 90;
const LOC_VUNG_SEARCH = 32;

interface TreeRow {
  kind: TreeKind;
  spacing: number;
  scale: number;
}

// Nhịp là khoảng cách mục tiêu theo cỡ tán, ô nào vướng thì chừa trống.
const SAU: TreeRow = { kind: "sau", spacing: 13, scale: 1.55 };
const HOA_SUA: TreeRow = { kind: "hoasua", spacing: 15, scale: 1.4 };
const BANG: TreeRow = { kind: "bang", spacing: 12, scale: 1.35 };
// shortcut: xà cừ dùng sấu thân cao tán tròn, thay khi TreeKind có mẫu xà cừ.
const XA_CU: TreeRow = { kind: "sau", spacing: 15, scale: 1.82 };
const WILLOW: TreeRow = { kind: "willow", spacing: 12, scale: 1.35 };
const LOC_VUNG: TreeRow = { kind: "locvung", spacing: 15, scale: 1.25 };
const STREET_ROWS = new Map<string, TreeRow>([
  ["Hàng Đào", BANG],
  ["Hàng Gai", SAU],
  ["Cầu Gỗ", BANG],
  ["Tràng Tiền", HOA_SUA],
  ["Hàng Trống", SAU],
  ["Hàng Bài", BANG],
  ["Hàng Dầu", SAU],
  ["Hàng Tre", BANG],
  ["Lý Quốc Sư", SAU],
  ["Nhà Chung", HOA_SUA],
  ["Đinh Lễ", SAU],
  ["Lê Lai", SAU],
  ["Trần Nguyên Hãn", HOA_SUA],
  ["Phan Đình Phùng", SAU],
  ["Lý Thái Tổ", SAU],
  ["Ngô Quyền", SAU],
  ["Lê Phụng Hiểu", SAU],
  ["Lê Thánh Tông", SAU],
  ["Hai Bà Trưng", SAU],
  ["Bà Triệu", SAU],
  ["Đinh Tiên Hoàng", SAU],
  ["Lê Thái Tổ", XA_CU],
  ["Nguyễn Du", HOA_SUA],
  ["Quang Trung", HOA_SUA],
  ["Tràng Thi", BANG],
]);

interface DistrictTree {
  kind: TreeKind;
  x: number;
  z: number;
  scale: number;
  yaw: number;
}

interface Segment {
  a: Point;
  b: Point;
  length: number;
  ux: number;
  uy: number;
  halfRoad: number;
  street: string;
  plantable: boolean;
}

interface Candidate {
  p: Point;
  segment: Segment;
  nx: number;
  ny: number;
  row: TreeRow;
}

const streetName = (name?: string) =>
  name?.normalize("NFC").replace(/^(Phố|Đường) /u, "") ?? "";
const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
const along = (p: Point, s: Segment) =>
  (p.x - s.a.x) * s.ux + (p.y - s.a.y) * s.uy;
const cross = (ax: number, ay: number, bx: number, by: number) =>
  ax * by - ay * bx;

function roadEdgeDistance(p: Point, s: Segment) {
  const t = Math.max(0, Math.min(s.length, along(p, s)));
  return (
    Math.hypot(p.x - s.a.x - s.ux * t, p.y - s.a.y - s.uy * t) - s.halfRoad
  );
}

function roadSegments() {
  const segments: Segment[] = [];
  for (const road of HANOI_MAP.roads) {
    if (isPedestrianPath(road.kind)) continue;
    for (let i = 1; i < road.line.length; i++) {
      const a = road.line[i - 1]!,
        b = road.line[i]!;
      const length = distance(a, b);
      if (!length) continue;
      segments.push({
        a,
        b,
        length,
        ux: (b.x - a.x) / length,
        uy: (b.y - a.y) / length,
        halfRoad: roadWidth(road.kind) / 2,
        street: streetName(road.name),
        plantable: road.kind !== "service",
      });
    }
  }
  return segments;
}

function roadJunctions(segments: readonly Segment[]) {
  const nodes = new Map<string, { p: Point; degree: number }>();
  for (const { a, b } of segments) {
    for (const p of [a, b]) {
      const key = `${Math.round(p.x)}:${Math.round(p.y)}`;
      const node = nodes.get(key) ?? { p, degree: 0 };
      node.degree++;
      nodes.set(key, node);
    }
  }
  const junctions = [...nodes.values()]
    .filter(({ degree }) => degree >= 3)
    .map(({ p }) => p);
  // Tuyến OSM giản lược đôi khi cắt nhau hoặc dừng sát tim phố mà không có đỉnh chung.
  for (const [i, a] of segments.entries()) {
    for (let j = i + 1; j < segments.length; j++) {
      const b = segments[j]!;
      const divisor = cross(a.ux, a.uy, b.ux, b.uy);
      if (Math.abs(divisor) < 0.1) continue;
      const dx = b.a.x - a.a.x,
        dy = b.a.y - a.a.y;
      const u = cross(dx, dy, b.ux, b.uy) / divisor;
      const v = cross(dx, dy, a.ux, a.uy) / divisor;
      if (
        u < -JUNCTION_SNAP ||
        u > a.length + JUNCTION_SNAP ||
        v < -JUNCTION_SNAP ||
        v > b.length + JUNCTION_SNAP
      )
        continue;
      if (
        (u < JUNCTION_SNAP || u > a.length - JUNCTION_SNAP) &&
        (v < JUNCTION_SNAP || v > b.length - JUNCTION_SNAP)
      )
        continue;
      junctions.push({ x: a.a.x + a.ux * u, y: a.a.y + a.uy * u });
    }
  }
  return junctions;
}

function frontDoors() {
  return HANOI_MAP.buildings.flatMap((house) => {
    if (house.front === undefined || (house.hidden3d && !house.ngo)) return [];
    const frame = frontFrame(house);
    if (!frame.len) return [];
    if (house.ngo || isOpenShop(house))
      return [{ ...frame, offset: frame.len / 2, half: frame.len / 2 }];
    const { height, kind } = houseStyle(house);
    const width = frame.len - 0.42;
    if (width <= 0) return [];
    // Các ô cửa liền kề chỉ ngăn bằng trụ hẹp, nên chừa cả dãy mặt tiền.
    if (kind === "tube" || kind === "lakeside" || kind === "cathedral")
      return [{ ...frame, offset: frame.len / 2, half: width / 2 }];
    if (kind === "french") {
      const bays = Math.max(1, Math.round(width / FRENCH_FACADE.bay));
      const bayWidth = width / bays;
      const half = Math.max(0, Math.min(bayWidth - 0.9, 2.3)) / 2;
      return Array.from({ length: bays }, (_, i) => ({
        ...frame,
        offset: 0.21 + bayWidth * (i + 0.5),
        half,
      }));
    }
    if (kind === "modern" || kind === "shophouse" || kind === "stucco") {
      const { bays, bayWidth } = planHanoiFacade(height, width, kind);
      const half = (bayWidth * (kind === "stucco" ? 0.43 : 0.71) + 0.16) / 2;
      return Array.from({ length: bays }, (_, i) => ({
        ...frame,
        offset: 0.21 + bayWidth * (i + 0.5),
        half,
      }));
    }
    // shortcut: cửa chính theo tim cạnh mặt tiền, dùng vị trí cửa thật khi map lưu từng cửa.
    return [{ ...frame, offset: frame.len / 2, half: 1.35 }];
  });
}

function clearPitAndWalk(
  { p, segment: { ux, uy }, nx, ny, row }: Candidate,
  segments: readonly Segment[],
  junctions: readonly Point[],
  doors: ReturnType<typeof frontDoors>,
) {
  if (segments.some((s) => roadEdgeDistance(p, s) < ROAD_CLEAR + PIT_HALF))
    return false;
  // Chừa cả rễ cây lớn nhất trong hàng dưới cổng chào.
  const root = Math.max(0.8, row.scale * 1.04 * (row.kind === "willow" ? 1.05 : 0.75));
  if (HANOI_WELCOME_ARCHES.some(({ x, y, rotY, span }) => {
    const dx = p.x - x, dy = p.y - y;
    return Math.abs(dx * Math.sin(rotY) + dy * Math.cos(rotY)) < 2 + root &&
      Math.abs(dx * Math.cos(rotY) - dy * Math.sin(rotY)) < span / 2 + root;
  })) return false;
  if (
    junctions.some(
      (j) => distance(j, p) < JUNCTION_CLEAR + Math.SQRT2 * PIT_HALF,
    )
  )
    return false;
  if (
    doors.some(({ a, ux, uy, nx, ny, offset, half }) => {
      const dx = p.x - a.x,
        dy = p.y - a.y;
      const depth = dx * nx + dy * ny;
      return (
        depth > -PIT_HALF &&
        depth < ENTRANCE_DEPTH &&
        Math.abs(dx * ux + dy * uy - offset) < half + Math.SQRT2 * PIT_HALF
      );
    })
  )
    return false;
  if (
    HANOI_MAP.lots?.some(
      ({ entrance }) =>
        distance(entrance, p) < LOT_ENTRANCE_CLEAR + Math.SQRT2 * PIT_HALF,
    )
  )
    return false;

  const at = (u: number, v: number): Point => ({
    x: p.x + ux * u + nx * v,
    y: p.y + uy * u + ny * v,
  });
  // Kiểm cả ô gốc và dải đi bộ phía trong hè, qua cả hai đầu ô gốc.
  for (let i = -2; i <= 2; i++) {
    const u = (i * PIT_HALF) / 2;
    if (!HANOI_WALK.clear(at(u, -PIT_HALF), at(u, PIT_HALF + WALK_WIDTH)))
      return false;
    for (let j = 0; j <= 12; j++) {
      if (
        hanoiSurfaceAt(
          at(u, -PIT_HALF + ((DISTRICT_TREE_PIT_WIDTH + WALK_WIDTH) * j) / 12),
        ) !== "sidewalk"
      )
        return false;
    }
  }
  // Bốn góc ô gốc có thể gần một phố chéo hơn tâm ô.
  return [-PIT_HALF, PIT_HALF].every((u) =>
    [-PIT_HALF, PIT_HALF].every((v) =>
      segments.every((s) => roadEdgeDistance(at(u, v), s) >= ROAD_CLEAR),
    ),
  );
}

// Kế hoạch cây cố định theo bản đồ: tính 1 lần, dùng chung cho dựng cây và va chạm thân cây
let planned: DistrictTree[] | undefined;
export const planDistrictTrees = (): DistrictTree[] => (planned ??= planTrees());

function planTrees(): DistrictTree[] {
  const segments = roadSegments();
  const junctions = roadJunctions(segments);
  const doors = frontDoors();
  const shore = HANOI_MAP.water[0]?.outline ?? [];
  const locVungJunction = HANOI_MAP.roads
    .find(
      (road) =>
        streetName(road.name) === "Trần Nguyên Hãn" &&
        !isPedestrianPath(road.kind),
    )
    ?.line.reduce((west, p) => (p.x < west.x ? p : west));
  const candidates: Candidate[] = [];
  const locVung: Candidate[] = [];
  for (const segment of segments) {
    const { a, b, ux, uy, length, halfRoad, street, plantable } = segment;
    if (!plantable) continue;
    const streetRow = STREET_ROWS.get(street);
    // OSM gộp phần Hàng Khay vào đoạn đầu Tràng Tiền sát bờ Nam.
    const hangKhay =
      street === "Hàng Khay" ||
      (street === "Tràng Tiền" && Math.min(a.x, b.x) < 100);
    if (!streetRow && !hangKhay) continue;
    for (const side of [-1, 1]) {
      const nx = -uy * side,
        ny = ux * side;
      for (let t = SAMPLE_STEP / 2; t < length; t += SAMPLE_STEP) {
        const p = {
          x: a.x + ux * t + nx * (halfRoad + CURB_OFFSET),
          y: a.y + uy * t + ny * (halfRoad + CURB_OFFSET),
        };
        const lakeSide =
          (hangKhay || street === "Đinh Tiên Hoàng") &&
          shore.some(
            (bank) =>
              distance(bank, p) < LAKE_STREET_REACH &&
              (bank.x - p.x) * nx + (bank.y - p.y) * ny > 0,
          );
        const row = hangKhay && lakeSide ? WILLOW : streetRow;
        if (!row) continue;
        const candidate = { p, segment, nx, ny, row };
        candidates.push(candidate);
        // Dời ô lộc vừng về điểm hè hợp lệ gần ngã ba đối diện gốc thật.
        if (
          street === "Đinh Tiên Hoàng" &&
          lakeSide &&
          locVungJunction &&
          distance(p, locVungJunction) < LOC_VUNG_SEARCH
        )
          locVung.push({ ...candidate, row: LOC_VUNG });
      }
    }
  }

  const planted: Candidate[] = [];
  if (locVungJunction) {
    const landmark = locVung
      .sort(
        (a, b) =>
          distance(a.p, locVungJunction) - distance(b.p, locVungJunction),
      )
      .find((c) => clearPitAndWalk(c, segments, junctions, doors));
    if (landmark) planted.push(landmark);
  }
  for (const c of candidates) {
    if (
      planted.some((other) => {
        const sameRow =
          c.segment.street === other.segment.street &&
          c.nx * other.nx + c.ny * other.ny > 0.5;
        return (
          distance(c.p, other.p) <
          (sameRow
            ? Math.min(c.row.spacing, other.row.spacing)
            : ROW_SEPARATION)
        );
      })
    )
      continue;
    if (clearPitAndWalk(c, segments, junctions, doors)) planted.push(c);
  }
  return planted.map(({ p, nx, ny, row }) => {
    const noise = (Math.sin(p.x * 1.77 + p.y * 2.69) + 1) / 2;
    return {
      kind: row.kind,
      x: p.x,
      z: p.y,
      scale: row.scale * (0.95 + noise * 0.09),
      yaw:
        Math.atan2(nx, ny) +
        (row.kind === "willow" || row.kind === "locvung"
          ? 0
          : (Math.floor(noise * 4) * Math.PI) / 2),
    };
  });
}
