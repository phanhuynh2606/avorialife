# Ví và lịch sử giao dịch

Chrome 1440 × 900, Playwright giả lập API bằng 13 hồ sơ thử. Không dùng cơ sở dữ liệu hoặc gửi lệnh xác nhận điều chỉnh.

- [Trước](before.png) và [sau](after.png). Bảng rộng 747 px trong khung 747 px, cột thời gian nằm trong khung. Mã giao dịch hiển thị tám ký tự, nút sao chép trả đủ mã. Mở chi tiết để xem mã loại giao dịch hoặc ID người chơi.
- [Tìm người chơi](search.png). Một ký tự không gửi truy vấn. Gõ “mai” thấy tối đa 10 gợi ý. Thử liên kết từ hồ sơ người chơi với quyền chỉ đọc, không thấy biểu mẫu điều chỉnh.
- [Xem lại](review.png). Máy chủ giả lập trả về số dư 850 Xu. Cộng 100 dự kiến thành 950 Xu sau khi nhận thư. Trừ 100 còn 750 Xu, trừ 999 bị chặn. Chưa xác nhận giao dịch.
