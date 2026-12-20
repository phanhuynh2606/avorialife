# Highvale T8 phần B · Mưa ngày và đêm

So sánh với main 9f6d508f tại `/lab/city?at=508.75,249`, thêm `&gl=1` cho WebGL2. Chrome trên Intel UHD, cửa sổ 1280 × 720, máy chủ dev, giờ Việt Nam cố định, đồ họa Cao và bật Mưa. Mỗi lượt có 1.000 hạt. Giữ nguyên 320 và 640 ở Thấp và Trung.

| Backend | Giờ | Trước | Sau | CPU trung bình (ms) | Giảm | FPS | DPR trên HUD | Vòng trung bình |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| WebGPU | 12h | [Ảnh](before-0-12.jpg) · [Đo](before-0-12.json) | [Ảnh](after-0-12.jpg) · [Đo](after-0-12.json) | 0.710 → 0.397 | 44.1% | 26.0 → 26.2 | 1.186 → 1.054 | 227 → 228 |
| WebGPU | 21h | [Ảnh](before-0-21.jpg) · [Đo](before-0-21.json) | [Ảnh](after-0-21.jpg) · [Đo](after-0-21.json) | 0.673 → 0.397 | 41.1% | 26.2 → 24.0 | 1.186 → 1.054 | 224 → 229 |
| WebGL2 | 12h | [Ảnh](before-1-12.jpg) · [Đo](before-1-12.json) | [Ảnh](after-1-12.jpg) · [Đo](after-1-12.json) | 1.127 → 0.260 | 76.9% | 24.1 → 28.2 | 1.318 → 1.186 | 228 → 228 |
| WebGL2 | 21h | [Ảnh](before-1-21.jpg) · [Đo](before-1-21.json) | [Ảnh](after-1-21.jpg) · [Đo](after-1-21.json) | 1.433 → 0.463 | 67.7% | 20.9 → 31.0 | 1.318 → 1.318 | 223 → 229 |

Đo riêng callback useFrame của WeatherRain bằng performance.now trong bản build tạm, tính cả khung trả về sớm. Mỗi dòng trace gồm thời gian CPU (ms), thời điểm kết thúc (ms), số hạt và số vòng nước. FPS bằng 299.000 chia cho khoảng thời gian từ mẫu đầu đến mẫu cuối của 300 khung. HUD là ảnh chụp số liệu cuối lượt. Ảnh WebGL2 chụp riêng sau khi cảnh tải xong.

CPU giảm ở cả bốn lượt. FPS toàn cảnh còn phụ thuộc DPR tự điều chỉnh và tải máy. WebGPU ban đêm giảm từ 26,2 xuống 24,0 FPS. Phép đo ngắn và đồng hồ làm tròn nên chưa thể kết luận FPS tăng. Số vòng dao động theo hạt ngẫu nhiên.

Vertex shader TSL tính vị trí từ hạt giống cố định và thời gian. CPU cập nhật vòng nước cách một khung, giữ độ cao mặt đường và các tầng đài phun. Không đổi điều kiện bật mưa hoặc âm thanh. Chưa kiểm tra trực quan trong nhà và cabin.
