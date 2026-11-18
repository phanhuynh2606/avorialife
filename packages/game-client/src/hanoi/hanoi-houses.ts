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
    wall: "#c9b28b",
    roof: "#844638",
    frames: "#314c43",
    trim: "#ebd7ac",
  },
  {
    kind: "shophouse",
    wall: "#9aaba0",
    roof: "#635c55",
    frames: "#2c3f45",
    trim: "#b8c2b1",
  },
  {
    kind: "brick",
    wall: "#b08067",
    roof: "#862f25",
    frames: "#523934",
    trim: "#dca986",
  },
  {
    kind: "modern",
    wall: "#c7cbc5",
    roof: "#778385",
    frames: "#314850",
    trim: "#a7acaa",
  },
  {
    kind: "stucco",
    wall: "#c69887",
    roof: "#795144",
    frames: "#55413c",
    trim: "#ebd7bb",
  },
  {
    kind: "shophouse",
    wall: "#a0a879",
    roof: "#565d4e",
    frames: "#385045",
    trim: "#d4c7a5",
  },
] as const;

// Mặt đứng dựng theo loại nhà tham chiếu. Chiều cao 5 m lặp lại trong ô dữ liệu là mặc định nguồn.
const streetHeights: Record<number, readonly [style: number, height: number]> =
  {
    405: [0, 7.3],
    406: [1, 10.4],
    452: [3, 8.5],
    453: [2, 4.4],
    454: [4, 10.1],
  };

export function houseStyle(house: Polygon) {
  const hash = Math.imul(house.id, 2654435761) >>> 0;
  const [style, height] = streetHeights[house.id] ?? [
    (hash >>> 16) % profiles.length,
    house.height && house.height !== 5
      ? house.height
      : [4.4, 6.5, 7.6, 8.8, 10.1][(hash >>> 23) % 5]!,
  ];
  return { ...profiles[style]!, height: Math.min(height, 55) };
}

// Hai đường bao dài là cả dãy mặt phố trong ô dữ liệu, chia nhịp sơn theo từng cụm cửa.
export const frontagePaint: Readonly<Record<number, readonly string[]>> = {
  405: ["#dba650", "#dba650", "#cc8c63", "#e1c6a0", "#e1c6a0", "#b48165"],
  406: ["#8b9f97", "#b4b2a0", "#b4b2a0", "#748c82", "#748c82", "#9faaa4"],
};
