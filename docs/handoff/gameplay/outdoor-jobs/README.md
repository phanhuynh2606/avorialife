# Chơi thử Dọn rác và Phát báo ngoài phố

Ảnh trước và sau được chụp bằng Playwright ở 1366×768 và 375×812 trong bản build tĩnh `out-outdoor1`, với API và realtime cục bộ trên dữ liệu thử nghiệm.

## Những gì đã thay đổi

- Dọn rác hiện chai và thùng giấy bằng một instanced mesh không đổ bóng. Khi máy chủ xác nhận nhặt hoặc giao, người chơi nghe chuông và thấy lời nhắn ngắn.
- Bảng ca báo số điểm, điểm giao tiếp theo và lời cảm ơn luân phiên. Trên màn hình hẹp, mẹo xe đạp ẩn để bảng ca gọn hơn.
- Kết ca Dọn rác và Phát báo dùng WorkResult. Ba, hai hoặc một sao lần lượt cần còn ít nhất 40%, 20% hoặc dưới 20% thời gian.
- VoiceDock chuyển sang trái khi rảnh. Nút lọc Việc làm hiện dấu chọn. Túi đồ dùng công thức thể lực từ config đã tải cho thức ăn thô và món nấu.

## Ảnh

- Trước: [1366×768](before-1366.jpg) và [375×812](before-375.jpg).
- Sau: [1366×768](after-1366.jpg) và [375×812](after-375.jpg).

## Kiểm tra

Typecheck Web và game-client đạt. 43 test map, route và realtime đạt. Test tập trung InventoryPanel và JobTracker đạt 5 test. Một test riêng về đồng hồ Phụ quán thất bại khi ghép chạy với bộ này, còn các test của nó do người phụ trách ca tự rà soát. Build production đạt. Máy thử là GTX 1650 Ti, nên chưa đo Intel UHD.
