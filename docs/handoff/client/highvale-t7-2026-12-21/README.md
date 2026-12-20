# Highvale T7 phần 1 · Chuyển động thân xe

## Jeep khi tăng tốc, phanh và cua

Chrome có cửa sổ trên Intel UHD D3D11, tắt rasterizer phần mềm. Lab `/lab/city?at=508.75,290`, thêm `&gl=1` cho WebGL2, đồ họa Trung, 1200×720, 10h VN. Chọn Jeep, giữ W, phanh bằng S sau khi vượt 10 m/s rồi giữ W+A để cua trái.

Bản đo tạm dừng xe ở mỗi trạng thái. Ảnh trước tái hiện công thức cũ trên chính khung đó, xoay cả xe theo góc lái đã làm mượt, không nhún. Ảnh sau dùng chuyển động của thân xe. Camera đo cố định theo hướng xe, nhìn ngang khi ga/phanh và từ phía sau khi cua. Giao thông xung quanh vẫn chạy. Trong ảnh ngang, đầu xe ở bên phải. Đối chiếu mép nóc với đường cửa sổ và độ hở hốc bánh. Góc X âm là ngửa, dương là chúi. Khi cua trái, thân xe nghiêng về bên phải.

| Backend | Trạng thái | Mốc cũ | Thân xe tách bánh | km/h | Góc X / Z sau | Draw toàn cảnh | Lượt vẽ nhóm xe |
|---|---|---|---|---:|---|---|---|
| WebGPU | Tăng tốc | [Trước](gpu-power-before.jpg) | [Sau](gpu-power-after.jpg) | 14.6 | -1.33° / 0.00° | 424 → 431 | 72 → 72 |
| WebGPU | Phanh gấp | [Trước](gpu-brake-before.jpg) | [Sau](gpu-brake-after.jpg) | 21.1 | 2.25° / 0.00° | 442 → 445 | 72 → 72 |
| WebGPU | Cua trái | [Trước](gpu-turn-before.jpg) | [Sau](gpu-turn-after.jpg) | 34.3 | -1.32° / 2.01° | 507 → 560 | 37 → 72 |
| WebGL2 | Tăng tốc | [Trước](gl-power-before.jpg) | [Sau](gl-power-after.jpg) | 14.6 | -1.33° / 0.00° | 416 → 364 | 72 → 37 |
| WebGL2 | Phanh gấp | [Trước](gl-brake-before.jpg) | [Sau](gl-brake-after.jpg) | 20.4 | 2.26° / 0.00° | 428 → 374 | 72 → 37 |
| WebGL2 | Cua trái | [Trước](gl-turn-before.jpg) | [Sau](gl-turn-after.jpg) | 32.4 | -1.32° / 1.99° | 499 → 501 | 37 → 37 |

[Số đo từng khung](samples.json) gồm tốc độ m/s, gia tốc m/s², góc radian, vị trí bánh và camera. Draw toàn cảnh đọc từ renderer. Cột cuối đếm onBeforeRender của mesh dưới nhóm nhân vật và xe. Mức Trung cập nhật bóng cách khung nên có hai mức 37 và 72, cộng thêm biến động xe cộ của toàn cảnh. Hai trạng thái dùng cùng mesh, chỉ thêm nhóm biến đổi, không thêm lượt vẽ.

## Kiểm tra

- Bốn tâm bánh khi cua đều ở Y = 0,508 m trên cả hai backend. Dựng lại cây biến đổi từ JSON của 11 GLB ô tô và thử xoay thân gần giới hạn, sai lệch tâm bánh lớn nhất bằng 0, kể cả hai mẫu có nút cha lồng nhau.
- Sau khi bật Giảm rung ngay lúc giữ W+A, góc X và Z đều về 0 trên cả hai backend. Mảng `reduced` lưu tốc độ, góc lái chuẩn hóa, pitch và roll theo thứ tự WebGPU, WebGL2.
- Camera ghế lái và gương nằm ngoài nhóm nghiêng. Không đổi vị trí vật lý, điều khiển, va chạm hoặc đồng bộ mạng. Ảnh chụp ngoại thất, chưa kiểm tra trực quan từ trong cabin.
- Không sửa CarDetails. Phần 2 về lửa pô và kẹp phanh do nhánh khác phụ trách.
