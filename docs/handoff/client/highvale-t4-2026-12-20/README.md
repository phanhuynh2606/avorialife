# Highvale T4 · Mặt đường mưa Hà Nội

## T4 sau review · Phản chiếu trời trên vũng nước

Mốc trước là `e7683c6f`. Cả hai backend dùng Chrome có cửa sổ trên Intel UHD, 1280×720, Trung, cùng vị trí `/lab/city?at=508.75,249`, thêm `&gl=1` cho WebGL2. Bật Mưa và cố định đồng hồ trang ở 12h hoặc 21h VN. Xe và hạt mưa di chuyển độc lập.

| Backend | Giờ | Trước | Sau |
|---|---|---|---|
| WebGPU | 12h | [Ảnh](original-0-12.jpg) | [Ảnh](schlick-0-12.jpg) |
| WebGPU | 21h | [Ảnh](original-0-21.jpg) | [Ảnh](schlick-0-21.jpg) |
| WebGL2 | 12h | [Ảnh](original-1-12.jpg) | [Ảnh](schlick-1-12.jpg) |
| WebGL2 | 21h | [Ảnh](original-1-21.jpg) | [Ảnh](schlick-1-21.jpg) |

Quan sát vùng từ vạch vàng giữa giao lộ sang làn phải, phía trước mũi tên trắng. Ban ngày có mảng phản sáng mềm trên nền ẩm. Lúc 21h, sắc xanh đậm nhẹ hơn, đèn đường vẫn tạo điểm sáng vàng.

Kiểm tra trực tiếp ở bốn cảnh xác nhận `scene.environment` trống, vật liệu đường không có envMap. Màu sương từ `GameCanvas` là `#d8ecf7` lúc 12h và `#141c2c` lúc 21h. Shader dùng Fresnel Schlick 5–45% cho phần đọng nước, giảm màu nền lõi 30% và mở rộng vùng chuyển tiếp. Khi trời tối, phần phản chiếu chuyển dần từ colorNode sang emissiveNode với tông tối được nâng nhẹ để ánh sáng môi trường không làm tối màu trời thêm lần nữa. Phản chiếu chỉ mô phỏng sắc trời, không phản chiếu hình xe hay nhà.

Vẫn dùng cùng mesh, vật liệu và pass, không thêm draw call hoặc render target. Số đo P95 bên dưới thuộc bản trước khi thêm Fresnel. Chưa đo lại P95 cho lần sửa này.

## T4 ban đầu · Ảnh đối chiếu

Chrome có cửa sổ, Intel UHD qua ANGLE D3D11, tắt rasterizer phần mềm. Next dev trên cổng 3100, `/lab/city?at=508.75,249`, thêm `&gl=1` cho WebGL2. Cùng góc giao lộ lúc 12h VN, 1280×720, Trung, preset mặc định. Ẩn HUD rồi bật ô Mưa sau lượt khô. Mốc trước là 4b4ef8e8. Bấm số ms để mở số liệu của lượt chụp.

| Cảnh | Trước | Sau |
|---|---|---|
| WebGPU khô | [Ảnh](before-0-0.jpg) · [42 ms](before-0-0.json) | [Ảnh](after-0-0.jpg) · [54 ms](after-0-0.json) |
| WebGPU mưa | [Ảnh](before-0-1.jpg) · [30 ms](before-0-1.json) | [Ảnh](after-0-1.jpg) · [47 ms](after-0-1.json) |
| WebGL2 khô | [Ảnh](before-1-0.jpg) · [34 ms](before-1-0.json) | [Ảnh](after-1-0.jpg) · [52 ms](after-1-0.json) |
| WebGL2 mưa | [Ảnh](before-1-1.jpg) · [35 ms](before-1-1.json) | [Ảnh](after-1-1.jpg) · [63 ms](after-1-1.json) |

Các lượt chụp độc lập chậm hơn sau thay đổi, vượt 5%. DPR tự điều chỉnh và thời gian khung hình biến động giữa các phiên. Để kiểm tra riêng vật liệu, đo lại cả hai phiên bản trong cùng trang bên dưới. [Mốc e183ff80](../highvale-comparison/measure-isolated-e183ff80/summary.md) dùng headless ở tọa độ khác, không so trực tiếp thời gian tuyệt đối.

## Đo xen kẽ trong cùng cảnh

Trong bản build đo tạm, thay qua lại hai vật liệu trên chính hai mesh đường, giữ nguyên texture, camera, thời tiết và các đối tượng khác. Làm nóng mỗi vật liệu 75 khung. Mỗi lượt có 10 nhóm luân phiên, bỏ 6 khung khi chuyển rồi đo 50 khoảng requestAnimationFrame. Đảo thứ tự ở lượt giữa. P95 là giá trị thứ 238 trên 250 khoảng đã sắp xếp của từng vật liệu. So trung vị ba lượt. Tệp JSON ghi cả DPR và draw call từng khung từ renderer. Không tính mẫu 0 khi thống kê draw call.

| Cảnh và dữ liệu | P95 trước (ms) | P95 sau (ms) | Trung vị (ms) | Thay đổi | Draw trung vị | Khoảng draw |
|---|---|---|---|---|---|---|
| [WebGPU khô](paired-0-0.json) | 53 / 57 / 47 | 54 / 56 / 51 | 53 → 54 | 1.9% | 423 → 423 | 412–434 → 412–434 |
| [WebGPU mưa](paired-0-1.json) | 61 / 62 / 64 | 65 / 64 / 64 | 62 → 64 | 3.2% | 427,5 → 427,5 | 416–439 → 416–439 |
| [WebGL2 khô](paired-1-0.json) | 63 / 62 / 63 | 60 / 59 / 61 | 63 → 60 | -4.8% | 422,5 → 422,5 | 411–434 → 411–434 |
| [WebGL2 mưa](paired-1-1.json) | 51 / 67 / 70 | 53 / 65 / 59 | 67 → 59 | -11.9% | [437 → 435](direct-1-1.json) | 417–437 → 415–437 |

Riêng WebGL2 mưa, bộ đếm renderer luôn trả 0. Đo lại trực tiếp các lệnh draw của WebGL2, gồm cả instanced, trong bốn nhóm xen kẽ 50 khung. Mẫu đầu mỗi nhóm cộng dồn hai khung (854), bỏ mẫu này ở cả hai phiên bản. Còn 98 mẫu mỗi bản. Chênh lệch nhỏ của toàn cảnh không chứng minh vật liệu tiết kiệm lệnh vẽ.

Cả hai finish dùng chung uniform mưa, mặt nạ vũng theo X/Z và đồ thị TSL. Không thêm mesh, lượt vẽ hay render target. Tổng draw toàn cảnh dao động do bóng cập nhật cách khung và đối tượng di chuyển. Mảng mòn cũ vẫn hiện khi khô. `surfaceUV` trong `hanoi-surfaces.ts` chiếu tọa độ X/Z theo mét, không có hướng dọc làn nên bỏ vệt lốp theo spec. Không sửa vỉa hè hay WeatherRain.

Chờ điều phối viên duyệt ảnh.
