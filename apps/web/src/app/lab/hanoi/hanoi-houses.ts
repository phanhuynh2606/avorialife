import type { Polygon } from "./hanoi-walk";

const profiles = [
  {
    kind: "stucco",
    wall: "#dba650",
    roof: "#844638",
    frames: "#314c43",
    trim: "#ebd7ac",
  },
  {
    kind: "shophouse",
    wall: "#748c82",
    roof: "#635c55",
    frames: "#2c3f45",
    trim: "#b8c2b1",
  },
  {
    kind: "brick",
    wall: "#a65a43",
    roof: "#862f25",
    frames: "#523934",
    trim: "#dca986",
  },
  {
    kind: "modern",
    wall: "#d4d0c4",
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
