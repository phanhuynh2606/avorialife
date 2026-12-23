/** Bà con đến phường làm giấy tờ: chính là hàng xóm trong phố để người chơi quen mặt. */
export const WARD_RESIDENTS = [
  { npc: "npc_ba_tu", name: "Trần Thị Tư", born: 1958 },
  { npc: "npc_bac_ba", name: "Lê Văn Ba", born: 1964 },
  { npc: "npc_di_ut", name: "Phạm Thị Út", born: 1975 },
  { npc: "npc_co_mai", name: "Nguyễn Thị Mai", born: 1984 },
  { npc: "npc_chi_lan", name: "Vũ Ngọc Lan", born: 1992 },
  { npc: "npc_anh_tin", name: "Đỗ Trung Tín", born: 1990 },
  { npc: "npc_chu_bay", name: "Hoàng Văn Bảy", born: 1970 },
  { npc: "npc_ong_nam", name: "Bùi Văn Năm", born: 1951 },
] as const;

export const WARD_PURPOSES = [
  "Đăng ký tạm trú",
  "Xác nhận cư trú",
  "Đăng ký bán hàng",
  "Cấp lại khai sinh",
] as const;

/** Lỗi hồ sơ theo độ khó: đủ số lượt đạt mới gặp nhóm sau. */
export const WARD_FAULTS = [
  { from: 0, kinds: ["no_form", "no_card", "unsigned"] },
  { from: 2, kinds: ["expired", "name"] },
  { from: 5, kinds: ["born", "photo"] },
] as const;
export type WardFault = (typeof WARD_FAULTS)[number]["kinds"][number];

export const WARD_FAULT_TEXT: Record<WardFault, string> = {
  no_form: "Thiếu tờ đơn.",
  no_card: "Thiếu căn cước.",
  unsigned: "Đơn chưa ký tên.",
  expired: "Căn cước đã hết hạn.",
  name: "Tên trên đơn khác tên trên căn cước.",
  born: "Năm sinh trên hai giấy không khớp.",
  photo: "Ảnh căn cước là người khác.",
};
