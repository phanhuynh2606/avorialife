import {
  DECOR_CONFIG,
  decorRect,
  decorPlaceError,
  type DecorRect,
} from "./decor";

function item(
  code: string,
  name: string,
  level: number,
  xu: number,
  w: number,
  d: number,
  surface = "floor",
) {
  return { code, name, level, xu, w, d, surface };
}
export const FURNITURE = [
  item("bed", "Giường gỗ", 1, 0, 4, 5),
  item("table", "Bàn gỗ", 1, 0, 3, 2),
  item("chair", "Ghế tựa", 1, 0, 2, 2),
  item("mat", "Chiếu cói và mâm cơm", 21, 4400, 4, 3),
  item("books", "Kệ sách", 22, 5400, 3, 1),
  item("lamp", "Đèn bàn", 23, 6600, 1, 1),
  item("cabinet", "Tủ chè", 24, 7800, 4, 2),
  item("platform", "Sập gụ", 26, 9000, 4, 3),
  item("tv", "Tivi cổ", 27, 10000, 3, 2),
  item("print", "Tranh Đông Hồ", 29, 11400, 3, 1, "wall"),
  item("fish", "Bể cá", 31, 12800, 3, 1),
  item("tea", "Bàn trà gỗ", 32, 14400, 3, 2),
  item("record", "Máy hát đĩa", 34, 16000, 2, 2),
  item("screen", "Bình phong", 36, 17200, 4, 1),
  item("clock", "Đồng hồ quả lắc", 37, 20000, 2, 1),
  item("light", "Đèn chùm", 39, 23200, 2, 2, "ceiling"),
];
export type RoomPiece = { code: string; x: number; z: number; rot: number };
export const START_ROOM: RoomPiece[] = [
  { code: "bed", x: 1, z: 1, rot: 0 },
  { code: "table", x: 8, z: 4, rot: 0 },
  { code: "chair", x: 8, z: 6, rot: 0 },
];
export const roomSize = (level: number) => 12 + 4 * (Math.min(3, level) - 1);
export const furniture = (code: string) =>
  FURNITURE.find((i) => i.code === code);
export function roomError(level: number, p: RoomPiece, placed: RoomPiece[]) {
  const i = furniture(p.code);
  if (!i || !Number.isInteger(p.rot) || p.rot < 0 || p.rot > 3)
    return "Món đồ hoặc hướng không hợp lệ";
  if (i.surface === "wall" && (p.z !== 0 || p.rot !== 0))
    return "Treo tranh trên tường sau";
  const n = roomSize(level);
  const others: DecorRect[] =
    i.surface === "floor" ? [[n / 2 - 2, n - 3, n / 2 + 2, n]] : [];
  for (const q of placed) {
    const j = furniture(q.code);
    if (j && q.code !== p.code && j.surface === i.surface)
      others.push(decorRect(j, q.x, q.z, q.rot));
  }
  return decorPlaceError(decorRect(i, p.x, p.z, p.rot), others, {
    ...DECOR_CONFIG,
    zones: [[0, 0, n, n]],
  });
}
