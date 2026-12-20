# Câu cá 3D ngày 20/12/2026

**Chờ duyệt bố cục F-10.** Ảnh Chrome qua Playwright, 1280 × 720. Mỗi ô mở hai ảnh của cùng góc máy ở hai phiên bản. Tên tệp `busy` là lúc chờ máy chủ trả kết quả, sau sửa dùng pha `REELING`.

| Chòi | Bộ dựng hình | Chờ cá | Chờ kết quả | Cầm cá |
| --- | --- | --- | --- | --- |
| Bến Sen | WebGPU | [Trước](before-gpu-west-waiting.jpg) · [Sau](after-gpu-west-waiting.jpg) | [Trước](before-gpu-west-busy.jpg) · [Sau](after-gpu-west-busy.jpg) | [Trước](before-gpu-west-result.jpg) · [Sau](after-gpu-west-result.jpg) |
| Bến Sen | WebGL2 | [Trước](before-gl-west-waiting.jpg) · [Sau](after-gl-west-waiting.jpg) | [Trước](before-gl-west-busy.jpg) · [Sau](after-gl-west-busy.jpg) | [Trước](before-gl-west-result.jpg) · [Sau](after-gl-west-result.jpg) |
| Bờ Đông | WebGPU | [Trước](before-gpu-east-waiting.jpg) · [Sau](after-gpu-east-waiting.jpg) | [Trước](before-gpu-east-busy.jpg) · [Sau](after-gpu-east-busy.jpg) | [Trước](before-gpu-east-result.jpg) · [Sau](after-gpu-east-result.jpg) |
| Bờ Đông | WebGL2 | [Trước](before-gl-east-waiting.jpg) · [Sau](after-gl-east-waiting.jpg) | [Trước](before-gl-east-busy.jpg) · [Sau](after-gl-east-busy.jpg) | [Trước](before-gl-east-result.jpg) · [Sau](after-gl-east-result.jpg) |

## Cách chụp và giới hạn

- Dùng `/lab/city?at=59.6368864799316,-29.627883536463443` tại điểm đứng thứ ba ở Bến Sen và `/lab/city?at=254.30221417351243,-35.717677481928696` tại ghế thứ hai ở Bờ Đông. Thêm `&gl=1` cho WebGL2. Kiểm tra backend qua sự kiện ready.
- Playwright dùng bridge tạm trong lab để gửi trạng thái hiển thị với lực 0,5, độ căng 0,45, tiến độ 0,8 và cá Chạch Vàng 1,6 kg. Bản trước dùng view mới lúc cầm cá, bản sau cập nhật trên cùng view. Lab không chạy giao dịch câu cá. Khối lượng mô phỏng dùng để thử kích thước hiển thị, vượt dải cân nặng thật của loài. Không cố định ánh sáng theo giờ. Cảnh nền có thay đổi song song ở HanoiSkyline.
- Kiểm tra đường dây, phao khi chờ kết quả và khoảng hở giữa cá với vật cản. Ảnh cũ trên WebGL2 bắt được khối tạm khi đang tải. Ảnh tĩnh không đo được thời gian biên dịch shader hoặc cú xoay lúc thoát. Chưa kiểm tra hết mọi điểm đứng và màn hình dọc.
