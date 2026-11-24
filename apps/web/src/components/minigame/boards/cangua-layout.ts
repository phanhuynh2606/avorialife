// Bố cục bàn Cá Ngựa chữ thập 15×15 cho bản 3D: đường đua 56 ô, bậc đích, chuồng 4 góc.
// Chỉ số ô "toàn cục" giống domain/bàn 2D: màu c xuất quân ở ô 14c, đi 55 ô rồi vào bậc đích.
export type RC = readonly [number, number];

// Đi vòng chữ thập theo chiều kim đồng hồ, mỗi cánh 14 ô: góc trong → 6 ô ra → ô mũi → 6 ô về
const ARMS: RC[][] = [
  [[6, 6], [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6], [0, 7], [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8]],
  [[6, 8], [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14], [7, 14], [8, 14], [8, 13], [8, 12], [8, 11], [8, 10], [8, 9]],
  [[8, 8], [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8], [14, 7], [14, 6], [13, 6], [12, 6], [11, 6], [10, 6], [9, 6]],
  [[8, 6], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0], [7, 0], [6, 0], [6, 1], [6, 2], [6, 3], [6, 4], [6, 5]],
];
const PATH: RC[] = ARMS.flat();
// Ô xuất quân của Đỏ (ô toàn cục 0) là (6,0) cạnh chuồng góc trên trái = vị trí 50 trên PATH;
// nhờ vậy Xanh dương ra ở (0,8), Xanh lá (8,14), Vàng (14,6) — đều sát chuồng màu mình
const OFFSET = 50;

/** Ô toàn cục 0..55 → hàng/cột trên lưới 15×15. */
export const trackRC = (sq: number): RC => PATH[(((sq + OFFSET) % 56) + 56) % 56]!;

// Bậc đích 1..6 của từng màu: hàng/cột giữa cánh, đi từ ô mũi vào tâm
const HOME: ((n: number) => RC)[] = [
  (n) => [7, n], // Đỏ: vào từ mũi trái (7,0)
  (n) => [n, 7], // Xanh dương: vào từ mũi trên (0,7)
  (n) => [7, 14 - n], // Xanh lá: vào từ mũi phải (7,14)
  (n) => [14 - n, 7], // Vàng: vào từ mũi dưới (14,7)
];
export const homeRC = (color: number, step: number): RC => HOME[color]!(step);
/** Bậc cao dần về tâm như cầu thang. */
export const stepHeight = (n: number) => 0.1 + n * 0.075;

// Tâm chuồng 4 góc (khối 6×6 ngoài chữ thập) theo màu: Đỏ trên trái, Xanh dương trên phải, Xanh lá dưới phải, Vàng dưới trái
const STABLE: RC[] = [[2.5, 2.5], [2.5, 11.5], [11.5, 11.5], [11.5, 2.5]];
export const stableRC = (color: number, horse: number): RC => {
  const [r, c] = STABLE[color]!;
  return [r + (horse < 2 ? -0.9 : 0.9), c + (horse % 2 ? 0.9 : -0.9)];
};
export const stableCenter = (color: number): RC => STABLE[color]!;

/** Hàng/cột → toạ độ thế giới (1 ô = 1 đơn vị, tâm bàn ở gốc). */
export const world = ([r, c]: RC): [number, number] => [c - 7, r - 7];

/** Vị trí ngựa theo p của domain: -1 chuồng, 0..55 đường đua (tương đối màu), 56..61 bậc đích. */
export function horseRC(color: number, horse: number, p: number): { rc: RC; h: number } {
  if (p < 0) return { rc: stableRC(color, horse), h: 0.15 };
  if (p <= 55) return { rc: trackRC((color * 14 + p) % 56), h: 0.12 };
  return { rc: homeRC(color, p - 55), h: stepHeight(p - 55) };
}

/** Hướng chạy tại ô đường đua (để ngựa quay mặt theo chiều đi). */
export function heading(sq: number): number {
  const [r0, c0] = trackRC(sq);
  const [r1, c1] = trackRC(sq + 1);
  return Math.atan2(c1 - c0, r1 - r0);
}

export const TRACK_COUNT = 56;
