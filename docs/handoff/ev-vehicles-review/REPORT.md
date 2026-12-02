# Hai mẫu thử xe điện Avoria Life 2026

Hai mẫu thử [scooter_ev.glb](scooter_ev.glb) và [supercar_ev.glb](supercar_ev.glb) được lưu tại đây để đối chiếu. Chủ dự án yêu cầu chờ mẫu có chất lượng thẩm mỹ phù hợp showroom trước khi tích hợp. Các mục danh mục, slot showroom, va chạm và trình hiển thị thêm trong lúc thử đã được gỡ. Phần cập nhật danh mục thử nghiệm trên [Notion 27](https://app.notion.com/p/415c49753825815fba9cd72f8c7b6845) đã được hoàn nguyên.

## Kích thước và ngân sách GLB

| Mẫu | Dài × rộng × cao (m) | Nửa rộng / đuôi / đầu (m) | Bánh R (m) | Tam giác | Primitive | Dung lượng |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| Scooter | 1,981 × 0,690 × 1,150 | 0,345 / 0,995 / 0,987 | 0,285 | 7.590 | 13 | 52.628 B |
| Siêu xe | 4,755 × 1,990 × 1,220 | 0,995 / 2,378 / 2,377 | 0,330 | 8.970 | 15 | 66.544 B |

Cả hai có đầu +Z, đáy lốp tại y = 0 và nén Draco. Scooter dùng `Body`, `steer`, `wheel_front` là con của `steer` và `wheel_rear`. Tâm lái (0, 0,970, 0,361) được đặt theo pivot IK. Trục nghiêng khoảng 24° về sau. Đầu ngoài tay nắm cách tọa độ IK khoảng 21 mm ở góc lái 0° và quay quanh cùng trục. Yên ở z = −0,17 cao khoảng 0,77 m. Siêu xe có năm node `Body`, `wheel_f_l`, `wheel_f_r`, `wheel_r_l` và `wheel_r_r`.

Sơn ngọc trai `#eaf0f5` dùng metallic 0,11 / 0,12 và roughness 0,32 / 0,31. Kính `#4c6f85` dùng metallic 0,08 và roughness 0,16. Điểm nhấn `#35c2e8` nằm ở mép sàn và ốp hông. Projector và DRL hình V, LED matrix và dải đèn hậu dùng vật liệu phát sáng. Đồng hồ và biển số có bitmap nhúng. Biển số dùng hệ số phát sáng 0,18.

## Dựng hình và SolidCraft

Dựng bằng Blender 5.3.0 (commit `02f0899d78e3`) từ [script](../../../scripts/build-ev-vehicles.py). Dáng scooter dựa trên sàn bước thấp, hai vỏ trước sau sáng và đuôi gọn của ảnh tham chiếu. Dáng siêu xe lấy mui thấp, vòm bánh cao, khe gió hông, cánh gió sau và dải LED ngang. Các đường ghép vỏ, độ sâu hốc gió và độ cong bề mặt còn giản lược so với ảnh tham chiếu. Blender Bridge trả `subscription_required`, nên script chạy trong Blender 5.3 nền.

Hai chi tiết CAD là đĩa phanh Ø200 × 6 mm khoan 8 lỗ cho scooter và đĩa Ø346 × 12 mm khoan 10 lỗ cho siêu xe. Mỗi chi tiết dùng lệnh `solidcraft-cli run <script.json> --out part.obj --chord 2.5`. Blender nhập đỉnh/mặt OBJ, đổi mm sang m, hàn đỉnh và giảm các cạnh gần đồng phẳng trước khi ghép vào bánh. Sau khi tối giản còn 100 / 96 mặt CAD trước khi tam giác hóa. SolidCraft hữu ích cho việc giữ đường kính, chiều dày và bố trí lỗ đều. Lưới OBJ nguyên bản đẩy scooter qua ngân sách 9.500 tam giác, nên cần bước tối giản. Blender phù hợp hơn cho các tấm thân cong, UV và kiểm tra màu.

## Đối chiếu ảnh

| Mẫu | Tham chiếu | Trước 3/4 | Sau 3/4 | Ngang, bánh lái 45° |
| --- | --- | --- | --- | --- |
| Scooter | [Ảnh 3 góc](ref-scooter-ev-2026.jpg) | [Render](renders/scooter_ev-front-3q.png) | [Render](renders/scooter_ev-rear-3q.png) | [Render](renders/scooter_ev-side-steer-45.png) |
| Siêu xe | [Ảnh 3 góc](ref-supercar-ev-2026.jpg) | [Render](renders/supercar_ev-front-3q.png) | [Render](renders/supercar_ev-rear-3q.png) | [Render](renders/supercar_ev-side-steer-45.png) |

## Kiểm chứng

| Lệnh hoặc phép kiểm | Kết quả |
| --- | --- |
| Blender 5.3 `-b --python-exit-code 1 -P scripts/build-ev-vehicles.py -- --render` | Xuất 2 GLB và 6 render. Kiểm tra tên node, chân bánh, Draco, texcoord và ngân sách trong script. |
| `pnpm run typecheck` | Pass. |
| `pnpm --filter @avoria/game-config test` | Pass, 31 file và 188 test. |
| `pnpm --filter @avoria/game-client test` | Exit 0. Script trong package chỉ gọi `process.exit(0)`. |
| `pnpm exec vitest run packages/game-client/test --maxWorkers=4 --testTimeout=15000` | Pass, 29 file và 148 test. Lần chạy song song mặc định chạm timeout 5 giây ở hai test hiện có về Apricot Hotel và bố trí vỉa hè. |
| `pnpm --filter @avoria/game-client... build` | Pass cả trước và sau khi hoàn nguyên. Đã kiểm tra mã nguồn và `dist` sau cùng. |
| `pnpm --filter @avoria/web build` | Lượt đầu exit 0. Lượt sau bị `EBUSY` do máy chủ xem thử giữ thư mục `out`. Đã dừng máy chủ và gỡ hai bản sao GLB khỏi `out`. Cần build lại từ mã nguồn sau cùng trước khi dùng bản export web cục bộ. |
| `/lab/city`, ảnh đêm và showroom bốn xe | Dừng kiểm thử tích hợp theo phạm vi sau cùng. Bộ ảnh trong báo cáo là render studio Blender. |
