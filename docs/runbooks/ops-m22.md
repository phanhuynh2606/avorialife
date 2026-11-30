# Vận hành lịch và tham số M22

Áp dụng `20261130140000_ops_parameters` trước khi cập nhật API và worker. Migration tạo ba bảng vận hành, bổ sung kiểm tra từ cấm cho các lần ghi mới và giữ `event_schedules` (M20), `chat_banned_words` (M17) cùng dữ liệu hiện có. Cột `added_by` của M17 tiếp tục lưu Admin tạo từ cấm.

Sao lưu PostgreSQL theo quy trình triển khai hiện tại. Chạy `pnpm --filter @avoria/database exec prisma migrate deploy` trên đúng môi trường, sau đó triển khai API, realtime, worker và Admin. M22 dùng một transaction, thêm index trên bảng mới và lấy lock DDL ngắn trên bảng từ cấm. Nếu phải quay lại phiên bản ứng dụng trước, giữ các bảng M22 để bảo toàn dữ liệu và dùng migration mới để sửa schema khi cần.

- Tạo nháp, sửa và lên lịch tại `/ops`. Worker chuyển trạng thái theo giờ server. Giữ mã tiền vé ổn định giữa các phiên bản config của cùng sự kiện. Mỗi lần kéo dài được tối đa 7 ngày tính từ `endsAt` hiện tại.
- API xóa cache Redis sau khi commit. Lần đọc tiếp theo lấy PostgreSQL khi Redis gián đoạn. Nếu không thể xóa key khi ghi, một key Redis còn tồn tại sẽ tự hết hạn trong tối đa 60 giây. Bảo trì `BLOCK_LOGIN` chỉ áp dụng cho đăng nhập và đăng ký người chơi.
- Từ cấm Admin được gộp với bộ lọc tĩnh. Gỡ từ trong Admin xóa mục khỏi PostgreSQL, các từ thuộc bộ lọc tĩnh vẫn được che.
- Worker tìm đợt gửi mới mỗi 30 giây. Mỗi batch chọn tối đa 100 người chơi đã tồn tại lúc tạo đợt, đối chiếu cấp và hoạt động khi gửi, rồi ghi thư và bộ đếm trong một transaction. Trần 5 ngăn vật phẩm tính theo `inventory.MAX_STACK` đang công bố và được kiểm lại khi gửi. Lỗi tạm thời được thử lại tối đa 5 lần trong job. Nếu đợt chuyển sang `FAILED` sau khi gửi một phần, kiểm tra `sent_count` và thư thực tế trước khi tạo đợt mới để tránh gửi lại cho người đã nhận.
