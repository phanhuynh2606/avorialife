# Hướng dẫn review bảo mật

Đọc kèm `docs/threat-model.md`. Khi review, ưu tiên báo các lỗi sau:

## Bắt buộc

- **Server quyết định**: không tin `ownerId`, giá, số thưởng, XP, thời gian, tốc độ do client gửi. Danh tính lấy từ JWT/socket đã xác thực.
- **Tiền và kho**: mọi thay đổi Xu, Kim Cương, vật phẩm phải nằm trong transaction, chống trùng (idempotency) và không để số dư âm khi chạy song song.
- **Admin**: mọi endpoint Admin kiểm tra quyền phía server (RBAC); thao tác nhạy cảm ghi audit log (người làm, hành động, đối tượng, thời điểm, lý do). Ẩn nút trên UI không phải là phân quyền.
- **Validate đầu vào** ở API, Socket.IO, worker và cấu hình: kiểu, độ dài, kích thước payload, tần suất.
- **Realtime**: xác thực khi kết nối, kiểm quyền từng lệnh, giới hạn tần suất, kiểm tra di chuyển hợp lệ.
- **Không lộ bí mật**: không commit secrets, không log mật khẩu/token, không trả stack trace cho client.

## Mức độ gợi ý

- **Cao**: tạo tiền/vật phẩm, chiếm tài khoản, leo thang quyền Admin, SQL injection, lộ secrets.
- **Vừa**: thiếu rate limit, XSS, lộ dữ liệu người chơi khác, thiếu audit log.
- **Thấp**: header bảo mật, thông báo lỗi lộ chi tiết nội bộ.
