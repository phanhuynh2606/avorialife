# Chơi thử Dọn rác và Phát báo ngoài phố

Ảnh chụp bằng Playwright trên bản build tĩnh, API và realtime local.

## Những gì đã thay đổi

- Dọn rác hiện chai và thùng giấy bằng một instanced mesh không đổ bóng. Khi máy chủ xác nhận nhặt hoặc giao, người chơi nghe chuông và thấy lời nhắn ngắn.
- Bảng ca báo số điểm, điểm giao tiếp theo và lời cảm ơn luân phiên. Trên màn hình hẹp, mẹo xe đạp ẩn để bảng ca gọn hơn.
- Kết ca Dọn rác và Phát báo dùng WorkResult. Ba, hai hoặc một sao lần lượt cần còn ít nhất 40%, 20% hoặc dưới 20% thời gian.
- VoiceDock chuyển sang trái khi rảnh. Nút lọc Việc làm hiện dấu chọn. Túi đồ dùng công thức thể lực từ config đã tải cho thức ăn thô và món nấu.

## Ảnh

- Trước: [1366×768](before-1366.jpg) và [375×812](before-375.jpg).
- Sau: [bảng kết ca, 1366×800](after-1366.jpg) và [375×812](after-375.jpg).

## Kiểm tra

- Chơi trọn một ca Dọn rác trên server và PostgreSQL local, máy GTX 1650 Ti: nhặt 6/6 món trong 58 giây, 3 sao, +40 Xu, +10 Phiếu, +1 Phố Sạch.
- Phát báo: nhận ca, bảng ca và chỉ đường hiện đúng. Kịch bản tự đi bộ bị kẹt vào tường nên chưa giao hết 8 điểm.
- Ở 1366×800 và 375×812, nút Bật nghe không che Quà, Nhiệm vụ hay bảng ca.
- `job-panel.spec.tsx` 10/10, `inventory-food.spec.tsx` 1/1, 43 test bản đồ, chỉ đường và realtime đạt. Chưa đo trên Intel UHD.
