# Highvale T3 và T5 · 20/12/2026

## T3 · Bóng và màu

Chrome có cửa sổ, Intel UHD D3D11 (ANGLE), tắt rasterizer phần mềm. Lab tại `/lab/city?at=508.75,290` và `&gl=1`, Trung, 1200×720. Cố định đồng hồ trang, ẩn bảng điều khiển. Mở từng số đo để xem ảnh gốc.

| Backend | Giờ VN | Cảnh | Trước | Sau |
|---|---|---|---|---|
| WebGPU | 10h | default | [430 draws](base-0-10-default.jpg) | [413 draws](after-0-10-default.jpg) |
| WebGPU | 10h | sunny | [430 draws](base-0-10-sunny.jpg) | [412 draws](after-0-10-sunny.jpg) |
| WebGPU | 10h | film | [413 draws](base-0-10-film.jpg) | [431 draws](after-0-10-film.jpg) |
| WebGPU | 21h | default | [412 draws](base-0-21-default.jpg) | [427 draws](after-0-21-default.jpg) |
| WebGPU | 21h | sunny | [427 draws](base-0-21-sunny.jpg) | [427 draws](after-0-21-sunny.jpg) |
| WebGPU | 21h | film | [427 draws](base-0-21-film.jpg) | [426 draws](after-0-21-film.jpg) |
| WebGL2 | 10h | default | [412 draws](base-1-10-default.jpg) | [430 draws](after-1-10-default.jpg) |
| WebGL2 | 10h | sunny | [409 draws](base-1-10-sunny.jpg) | [411 draws](after-1-10-sunny.jpg) |
| WebGL2 | 10h | film | [428 draws](base-1-10-film.jpg) | [411 draws](after-1-10-film.jpg) |
| WebGL2 | 21h | default | [411 draws](base-1-21-default.jpg) | [427 draws](after-1-21-default.jpg) |
| WebGL2 | 21h | sunny | [427 draws](base-1-21-sunny.jpg) | [411 draws](after-1-21-sunny.jpg) |
| WebGL2 | 21h | film | [411 draws](base-1-21-film.jpg) | [427 draws](after-1-21-film.jpg) |

Số đo HUD ngay trước ảnh, có xe và người di chuyển, bóng cập nhật cách khung nên tổng draws dao động. Không suy ra chi phí từ hiệu hai khung bất kỳ. T3 chỉ dời đèn và đích cùng nhau, thêm phép tính trong graph hậu kỳ hiện có, không thêm lệnh vẽ hay pass. Bước 40/1024 m ở Trung, 40/512 m khi dùng shadow 512. Split-tone chỉ áp dụng mặc định. Nhiễu tĩnh ±0,5/255 trước chặn RGB âm. Kiểm thử đo trung bình nhiễu trước chặn.

Kiểm tra thêm sau T5 ở cùng điểm lúc 10h. Chọn Jeep, giữ W 1,1 giây rồi W+A 5,6 giây. Trong bản build đo tạm, mỗi lần cập nhật bóng chiếu tâm lên hai trục camera bóng, chia cho bước texel và so với số nguyên gần nhất. Sai số lớn nhất 9,1 × 10⁻¹² texel trên cả WebGPU (131 mẫu) và WebGL2 (100 mẫu). Đây là phép đo vị trí, chưa đánh giá rung bằng mắt qua video. Chờ PO duyệt trước khi gộp.

## T5 · Hàng Đào

Cùng thiết lập, preset mặc định, `/lab/city?at=40,-460`. Đặt camera tạm trong bản build local ngay trước khi vẽ cảnh, theo tọa độ tương đối với nhân vật. Mặt tiền (facade) từ (-8, 6, -26) nhìn về (-8, 6, -40), tán lá (canopy) từ (-8, 7, 12) nhìn về (-10, 9, 20). Mốc trước đã có T3.

| Backend | Giờ VN | Cảnh | Trước | Sau |
|---|---|---|---|---|
| WebGPU | 10h | facade | [110 draws](t5base-0-10-facade.jpg) | [110 draws](t5after-0-10-facade.jpg) |
| WebGPU | 10h | canopy | [310 draws](t5base-0-10-canopy.jpg) | [311 draws](t5after-0-10-canopy.jpg) |
| WebGL2 | 10h | facade | [109 draws](t5base-1-10-facade.jpg) | [133 draws](t5after-1-10-facade.jpg) |
| WebGL2 | 10h | canopy | [337 draws](t5base-1-10-canopy.jpg) | [312 draws](t5after-1-10-canopy.jpg) |

AO giảm tối đa 22% màu đỉnh ở lõi ellipsoid, giữ nguyên vành ngoài, không thêm thuộc tính hay phép tính GPU. Kiểm tra rèm ở phần trên ô kính và hai vệt mờ ngay dưới góc bậu. Hiệu ứng dùng chung vật liệu, không thêm tam giác hay draw call. Giữ mẫu plaster atlas và bóng ban công. Tổng draws gồm khung cập nhật bóng và đối tượng động nên có chênh lệch như T3. Chờ PO duyệt ảnh.
