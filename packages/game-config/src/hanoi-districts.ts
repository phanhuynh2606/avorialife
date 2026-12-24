import type { HanoiPolygon as Polygon } from "./hanoi-map";

// 5 phân khu kiến trúc chuẩn Hà Nội theo tên phố thật trong HANOI_MAP
export const HANOI_DISTRICT = {
  OLD_QUARTER: "old_quarter",
  LAKESIDE: "lakeside",
  CATHEDRAL: "cathedral",
  TRANG_TIEN: "trang_tien",
  FRENCH_EAST: "french_east",
} as const;
export type HanoiDistrict =
  (typeof HANOI_DISTRICT)[keyof typeof HANOI_DISTRICT];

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
  return hanoiDistrictAt(p);
}

export function hanoiDistrictAt(p: { x: number; y: number }): HanoiDistrict {
  if (p.y > 260) return HANOI_DISTRICT.TRANG_TIEN;
  if (p.x > 250 && p.y > -220) return HANOI_DISTRICT.FRENCH_EAST;
  if (p.x < -75 && p.y > -120 && p.y <= 240) return HANOI_DISTRICT.CATHEDRAL;
  if (p.x >= 20 && p.x <= 250 && p.y >= -320 && p.y <= 260)
    return HANOI_DISTRICT.LAKESIDE;
  return HANOI_DISTRICT.OLD_QUARTER;
}
