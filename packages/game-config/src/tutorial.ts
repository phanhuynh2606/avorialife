// Kịch bản FTUE theo Notion 28.2 §3; mỗi phần tử là một lượt thoại tối đa hai câu.
export const TUTORIAL_DIALOG = {
  letter: ["Con à, ông nội để lại cho con căn nhà với mảnh vườn. Cây khế vẫn còn đó.", "Về đi con. — Bà Tư"],
  gate: ["Trời đất, lớn quá bà nhận không ra! Vườn ông con bỏ lâu rồi, mà đất còn tốt lắm."],
  tut_plant: ["Bà để sẵn mấy hạt lúa mì trong túi con đó. Bấm vào ô đất, chọn hạt mà gieo."],
  tut_care: ["Một ô thì ăn thua gì con. Gieo kín mấy ô kia đi, lúa mì chín nhanh lắm, khỏi tưới.", "Cây trồng lâu ngày mới khô đất, lúc đó bấm vào ô mà tưới."],
  wait: ["Hồi đó ông con trồng gì cũng chia cho cả xóm. Thôi, gieo nốt mấy ô kia đi, đứng chờ chi cho mỏi."],
  tut_harvest: ["Chín rồi đó! Gặt đi con.", "Mỗi lần gặt là thêm kinh nghiệm."],
  tut_sell: ["Alo, Tín thu mua đây. Có lúa hả?", "Bán bao nhiêu anh lấy bấy nhiêu, trả tiền liền."],
  levelup: ["Lên cấp 2! Mở khóa tiếp theo ở cấp 3: Bảng đơn hàng, thêm 2 ô đất."],
  tut_eat_city: ["Làm nãy giờ đói rồi phải không? Lên cấp rồi đó, ghé Chú Sáu mua hạt cà rốt trồng, chín thì mở túi ăn sống một củ cho lại sức.", "Còn khỏe re thì làm thêm việc vườn cho mỏi đã, no quá ăn không vô đâu con."],
} as const;

// Gợi ý ngắn 1 dòng hiện trên thẻ ghim Tân thủ khi người chơi đã đóng hộp thoại
export const TUTORIAL_HINTS: Record<string, string> = {
  tut_plant: "Bấm ô đất có mũi tên vàng → chọn Hạt Lúa Mì",
  tut_care: "Bấm thêm các ô đất trống để gieo đủ 3 ô",
  tut_harvest: "Chờ lúa chín rồi bấm vào ô có mũi tên để gặt",
  tut_sell: "Gặp Anh Tín (mũi tên vàng) hoặc bấm dấu + cạnh Xu để bán",
  tut_eat_city: "Mua hạt Cà Rốt ở Chú Sáu → trồng chín → mở Túi ăn 1 củ",
};

// Lời chào & hướng dẫn nhanh khi người chơi lần đầu đi ra phố
export const CITY_INTRO_DIALOG = [
  "Chào mừng con ra Phố Hoa Sữa! Dùng W A S D hoặc chạm mặt đất để đi lại quanh phố.",
  "Bấm phím M (hoặc Bản đồ góc phải) để tìm đường tới Tiệm Cô Mai ăn hồi sức, Quán Trà Đá Bà Tư nghỉ chân hay Khu Trò Chơi.",
  "Khi nào muốn về lại nông trại, con đi qua Cổng Xóm hoặc bấm nút Về vườn trên bản đồ nhé!",
] as const;
