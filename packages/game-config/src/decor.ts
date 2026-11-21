// =============================================================
// Đặt đồ trang trí trong vườn (PD-41, PO chốt 21/11/2026: đặt tự do theo lưới 1 m, xoay 90°, thay 16 điểm cố định)
// Chỉ đặt trong các vùng cỏ trống bên dưới (né ruộng, nhà, ao, chuồng, lối đi); server kiểm trong vùng + không chồng.
// =============================================================

export interface DecorItem {
  name: string;
  /** Số ô chiếm theo trục x, z khi chưa xoay. */
  w: number;
  d: number;
  /** Màu khối giữ chỗ tới khi có mô hình 3D thật. */
  color: string;
}

export const DECOR_CONFIG = {
  cell: 1,
  /** Vùng được đặt [x0, z0, x1, z1] (m, toạ độ vườn, mép nguyên). */
  zones: [
    [2, -17, 6, -2], // giữa rào lối giữa và ruộng
    [18, -15, 21, -2], // bên phải ruộng
    [6, -17, 18, -14], // sau ruộng
    [-21, 5, -18, 17], // trái ao
    [-16, 15, -4, 17], // trước ao, sát rào ngoài
  ] as [number, number, number, number][],
  maxPlaced: 30,
  items: {
    decor_xe_phuong_hoang: { name: "Xe Đạp Phượng Hoàng", w: 2, d: 1, color: "#2f5d8a" },
    decor_chau_bo_ket: { name: "Chậu Bồ Kết", w: 1, d: 1, color: "#5c8a3a" },
    decor_ghe_cau_go: { name: "Ghế Câu Gỗ", w: 1, d: 1, color: "#8a5a32" },
    decor_bo_am_tra: { name: "Bộ Ấm Trà Đất", w: 1, d: 1, color: "#a0522d" },
    decor_den_long_giay: { name: "Đèn Lồng Giấy", w: 1, d: 1, color: "#d64541" },
    decor_nha_go_cho: { name: "Nhà Gỗ Cho Chó", w: 2, d: 1, color: "#9c6b3c" },
  } as Record<string, DecorItem>,
};

export type DecorRect = [number, number, number, number];

/** Hình chữ nhật món chiếm khi góc ô (x, z) và xoay rot (0–3, mỗi bậc 90°). */
export function decorRect(item: DecorItem, x: number, z: number, rot: number): DecorRect {
  const [w, d] = rot % 2 ? [item.d, item.w] : [item.w, item.d];
  return [x, z, x + w, z + d];
}

const overlap = (a: DecorRect, b: DecorRect) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/** null = đặt được; ngược lại là lý do. `others`: hình các món đã đặt (trừ chính món đang dời). */
export function decorPlaceError(rect: DecorRect, others: DecorRect[], cfg = DECOR_CONFIG): string | null {
  if (rect.some((v) => !Number.isInteger(v))) return "Vị trí phải nằm đúng ô lưới";
  const inZone = cfg.zones.some((z) => rect[0] >= z[0] && rect[1] >= z[1] && rect[2] <= z[2] && rect[3] <= z[3]);
  if (!inZone) return "Chỗ này không đặt được đồ trang trí";
  if (others.some((o) => overlap(rect, o))) return "Chỗ này đã có đồ khác";
  return null;
}
