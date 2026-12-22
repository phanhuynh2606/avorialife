# Biểu mẫu cấu hình Admin

Chrome 1440 × 900, dữ liệu mặc định của game-config, API giả lập trong Playwright. Không kết nối cơ sở dữ liệu, không gửi yêu cầu phát hành.

- [Trước](before.png) và [sau](after.png) khi thu gọn bộ chọn và nhóm công việc. Đã chuyển lần lượt qua Shipper, Nhiệm vụ và Việc làm thêm, gập/mở nhóm mặc định.
- [Tìm theo cấp](search.png). Gõ giá thấy 4 ô, cấp thấy 10 ô trong Shipper. Sửa bản nháp ở kết quả tìm kiếm rồi quay lại vẫn giữ giá trị.
- [Lỗi tại ô](error.png). Đặt cấp xe máy bằng 0, kiểm tra bằng schema thật, nhảy tới ô lỗi, đổi thành 12 và kiểm tra lại. Đã mở hộp khác biệt và phát hành, dừng trước xác nhận.
- Đã thử quyền chỉ đọc và phản hồi 403. Lỗi không có đường dẫn trường từ quy tắc liên phân hệ vẫn hiện ở thanh thao tác.
