/** Nhật ký cập nhật dùng trên trang chủ và trong Cài đặt → Có gì mới; thêm bản mới lên ĐẦU danh sách. */
export const WHATS_NEW: { version: string; date: string; items: string[] }[] = [
  {
    version: "2026.11.22",
    date: "22/11/2026",
    items: [
      "Bản đồ: bấm ghim mở thẻ có nút Chỉ đường; danh sách địa điểm bên phải, ghim gom nhóm khi thu nhỏ",
      "Bản đồ: dấu ❗ có việc, ★ cốt truyện, ✔ xong việc chờ nhận thưởng trên từng địa điểm",
      "Hướng dẫn đầu game: bước 2 đổi thành gieo kín 3 ô (lúa mì chín nhanh, không cần tưới)",
      "Thẻ mở khóa chuồng gà/bò/heo chỉ rõ: bấm vào chuồng trong vườn để mua con giống",
      "Cài đặt: độ nhạy camera, đảo trục dọc, bảng phím tắt, mục Có gì mới",
    ],
  },
  {
    version: "2026.11.21",
    date: "21/11/2026",
    items: [
      'Chương 2 "Sổ tay ông Hai": 4 NPC mỗi người 3 bước, gom đủ 4 trang sổ',
      "Đặt đồ trang trí tự do trong vườn theo lưới 1 m",
      "Độ thân NPC và nhiệm vụ riêng của từng NPC",
      "Câu cá ở Khu Câu Cá (Lv 17)",
      "Phố mới: Tiệm Xe Đạp, Khu Câu Cá, Bến Tàu, Khu Trò Chơi, Phòng khám Thú y",
    ],
  },
];
export const LATEST_NEWS = WHATS_NEW[0]!.version;
