# Hai mẫu thử xe điện Avoria Life 2026

## Hai mẫu đã duyệt đưa vào shop local

| Xe | Cửa hàng | Cấp | Xu | Kim cương | GLB dùng trong game |
|---|---|---:|---:|---:|---|
| Xe máy điện cao cấp | Tiệm xe Chú Bảy | 20 | 50.000 | 50 | [scooter_ev.glb](../../../../apps/web/public/models/vehicles/scooter_ev.glb) |
| Ô tô điện cao cấp | Showroom Anh Khoa | 40 | 700.000 | 700 | [supercar_ev.glb](../../../../apps/web/public/models/vehicles/supercar_ev.glb) |

Xe máy dùng bản finish. Ô tô dùng thân và texture 1K đã duyệt, với bốn bánh tách để lăn và đánh lái. [Hai mẫu khi đi thẳng và đánh lái](renders/ev-shop-approved.jpg).


## Đối chiếu tổng thể ô tô với GLB Meshy gốc

[So sánh góc trước, ngang và sau](renders/oto_dien_cao_cap-overall.jpg), dùng cùng camera, kích thước và ánh sáng cho cả ba bản. Bản đã sửa cabin và đánh lái làm đường viền kính dày hơn, mất nét mép cửa, đồng thời để lộ mảng gãy quanh cản trước và bậc hông. Đây là thay đổi nhìn thấy trên toàn xe.

GLB giữ tổng thể gốc được tối ưu lại trực tiếp từ nguồn Meshy. SimplifyWithAttributes giữ UV và normal khi giảm mesh. Bản thử 48.000 tam giác vẫn hơi rạn ở kính, bậc hông và một số chi tiết đuôi, nên bản duyệt giữ 92.997 tam giác. Xuất Blender bằng Draco và WebP 1536 px. Dung lượng 116,21 MB → 1,79 MB. Chrome WebGL2 đã tải và vẽ được bằng một draw call trong cảnh thử. Đây là mẫu duyệt tạo hình, vẫn dùng mesh liền và material atlas từ nguồn, cần xử lý riêng pivot và đổi màu khi tích hợp.

## Ô tô sửa bánh trước khi đánh lái

GLB duyệt giữ dáng vòng bánh, mâm nan kép và kẹp phanh vàng theo bản Meshy gốc. Blender thay hai bánh trước và dọn mặt lốp còn dính vào thân. Lòng vòm là mesh cố định riêng. SolidCraft làm đĩa phanh Ø314 × 9 mm có 10 lỗ. Khi tích hợp, quay hai `knuckle_f_*` quanh Y để đánh lái cùng kẹp phanh, rồi quay `wheel_f_*` quanh X để lăn mâm và đĩa.

[Đối chiếu bản gốc và ba tư thế](renders/oto_dien_cao_cap-steering.jpg). Kiểm tra giao nhau giữa lốp, mép vòm sơn và lòng vòm trong Blender với 13 góc lái từ −28,65° đến +28,65°, ba pha quay, kết quả không giao ở các mẫu đã kiểm. WebGL2 kiểm tra lại thứ bậc pivot và `BodyPaint`. GLB nặng 0,79 MB, có 28.789 tam giác và 24 primitive. Chưa nối pivot mới vào bộ điều khiển xe trong game.

## Ô tô dựng lại bề mặt cabin

GLB mới thay vùng kính gồ ghề của mesh Meshy bằng bề mặt cabin dựng lại từ tiết diện. Kính lái, kính hông, kính sau, trụ và mui dùng chung bề mặt với các mép liền. Gờ ở chân cabin khớp xuống mép thân để che khe tiếp giáp. [Ảnh cận so với bản viền trước](renders/oto_dien_cao_cap-cabin.jpg).

Bản mới nặng 0,78 MB, có 24.586 tam giác và 12 primitive. Đã kiểm tra trên WebGL2 rằng `BodyPaint` đổi màu độc lập và pivot bốn bánh giữ nguyên. Kính vẫn màu khói đục. Đây là bản duyệt, chưa gắn vào game.

## Ô tô tách kính và mui

GLB duyệt tách đường viền kính lái, kính hông, ô kính sau và mui. Trụ A, trụ B và gioăng dùng `WindowTrim`; mui dùng `CabinRoof` để tránh nhìn toàn bộ cabin như một tấm kính. Kính dùng màu khói và phản xạ PBR, ở chế độ opaque để che phần khoang chưa có nội thất.

[Ảnh trước và sau](renders/oto_dien_cao_cap-glass.jpg). Kiểm tra trên WebGL2 xác nhận pivot bốn bánh hoạt động và `BodyPaint` vẫn đổi màu độc lập. Bản này nặng 0,81 MB, có 24.564 tam giác và chín primitive. Chưa gắn vào game.

## Hiệu chỉnh vật liệu showroom

| Xe | Thay đổi vật liệu | So sánh cùng ánh sáng |
| --- | --- | --- |
| [Xe máy vỏ graphite](xe_may_dien_cao_cap_finish.glb) | Tách phản xạ theo các vùng sơn, chi tiết kim loại và ốp tối trong texture metallic/roughness. Giảm cường độ normal map xuống 0,42 và tăng roughness lốp lên 0,83 để bớt bóng. | [Trước và sau](renders/xe_may_dien_cao_cap-finish.jpg) |
| Ô tô sơn titanium | `BodyPaint` có metallic 0,49, roughness 0,31 và clearcoat 0,22. Kính tối hơn với roughness 0,29. `BodyPaint` vẫn đổi màu độc lập. | [Trước và sau](renders/oto_dien_cao_cap-finish.jpg) |

Chạy Blender 5.3 với cùng camera và ánh sáng studio cho mỗi cặp so sánh. Giữ nguyên 13.137 / 22.802 tam giác và cấu trúc pivot. Kiểm tra lại trong WebGL2, gồm hai hướng đánh lái, quay bánh, đĩa SolidCraft đi cùng bánh và đổi màu thân ô tô. Một số đường viền và chỗ lượn trên thân vẫn mềm do hình học Meshy. Hai bản này dùng để duyệt vật liệu.

## Hai bản showroom với pivot bánh và cụm lái

| Mẫu | GLB | Tam giác / primitive | Ảnh duyệt |
| --- | --- | ---: | --- |
| Xe máy điện cao cấp | [0,56 MB](xe_may_dien_cao_cap_showroom.glb) | 13.137 / 9 | [Trước, sau và đánh lái](renders/xe_may_dien_cao_cap-showroom.jpg) |
| Ô tô điện cao cấp | 0,79 MB | 22.802 / 7 | [Trước, sau và đánh lái](renders/oto_dien_cao_cap-showroom.jpg) |

- Xe máy giữ thân xe từ Meshy. Blender làm lại lốp, mâm và moay-ơ theo kích thước của mẫu để các mảnh phuộc không bị kéo quay với bánh. SolidCraft tạo đĩa phanh trước Ø208 × 5 mm với 10 lỗ. Đĩa là con của `wheel_front`, còn bánh trước nằm dưới `steer` cùng cụm tay lái và phuộc.
- Ô tô giữ `BodyPaint` để sau này đổi màu riêng phần sơn. Bốn bánh giữ mâm từ mẫu Meshy và có pivot độc lập. Hai bánh trước có thể quay lăn và đánh lái cùng lúc.
- Blender render ba góc mỗi xe. WebGL2 local tải hai GLB và kiểm tra quay bánh, đánh lái hai hướng, pivot trục bánh, đáy lốp `y = 0` và đổi `BodyPaint` độc lập. Cảnh thử vẽ 35.939 tam giác trong 16 draw call. Chưa tích hợp xe vào catalogue, thiết lập va chạm, rà IK hay chạy thử trên đường trong game.

## Hai model Meshy tối ưu ngày 04/12/2026

Hai bản dưới đây dùng trực tiếp mẫu Meshy của chủ dự án trong `Assest/xe_co`. Chúng được xuất riêng để giữ nguyên các bản gốc và hai mẫu thử trước đó.

| Mẫu | Dung lượng gốc → tối ưu | Tam giác gốc → tối ưu | Dài × rộng × cao | Ảnh đối chiếu |
| --- | ---: | ---: | ---: | --- |
| [Xe máy điện cao cấp](xe_may_dien_cao_cap_optimized.glb) | 72,72 → 0,62 MB | 2.111.026 → 18.000 | 1,98 × 0,71 × 1,23 m | [Góc ngang và góc chéo](renders/xe_may_dien_cao_cap-compare.png) |
| Ô tô điện cao cấp | 116,21 → 0,75 MB | 3.626.186 → 22.000 | 4,75 × 2,17 × 1,24 m | [Góc ngang và góc chéo](renders/oto_dien_cao_cap-compare.png) |

Blender 5.3 hàn các đỉnh trùng trước khi giảm mesh để hạn chế khe ở chỗ nối. Hai bản giữ bộ texture màu, metallic/roughness và normal, giảm xuống WebP 1024 px và nén geometry bằng Draco. Đầu xe hướng +Z và đáy lốp ở y = 0. Bản ô tô 42.000 tam giác và lần thử tăng texture lên 2048 px vẫn còn vệt quanh mép kính, nên chọn bản 22.000 tam giác để duyệt. Mép kính và vài chi tiết sát bánh vẫn cần chỉnh nếu dùng cho góc showroom cận.

Chrome local tải và vẽ được cả hai file trên WebGL2. Cảnh thử riêng trên RTX 3060 vẽ 40.000 tam giác trong hai draw call, p95 đạt 7,1 ms qua 100 frame sau khi tải. Đây là số đo của cảnh thử hai xe. Hai GLB vẫn dùng một mesh liền mỗi xe. Bánh và tay lái cần được tách riêng trước khi thử chạy trong game.

## Ô tô đổi màu thân xe

GLB đổi màu cắt geometry theo mép kính để viền vẫn liền khi đổi màu. Sơn thân xe dùng material PBR `BodyPaint` không có base color texture. Kính dùng màu và normal riêng. `Fixed_Detail` giữ texture cho bánh, đèn và các chi tiết tối. Khi tích hợp đổi màu, cập nhật `BodyPaint.color` trên bản material sao chép của từng xe để lựa chọn của một xe không làm đổi các xe khác.

[So sánh sơn bạc và đỏ](renders/oto_dien_cao_cap-recolor.png). Đã thử đổi `BodyPaint.color` ở WebGL2 local, xác nhận hình render thay đổi và giá trị màu của kính cùng material chi tiết được giữ nguyên. Bản này nặng 0,78 MB, có 22.802 tam giác và ba draw call trong cảnh thử. Giữ bản 22.000 tam giác ban đầu để đối chiếu. Chưa tích hợp đổi màu hoặc tách bánh trong game.

## Các mẫu thử trước

Hai mẫu thử [scooter_ev.glb](scooter_ev.glb) và [supercar_ev.glb](supercar_ev.glb) được lưu tại đây để đối chiếu. Chủ dự án yêu cầu chờ mẫu có chất lượng thẩm mỹ phù hợp showroom trước khi tích hợp. Các mục danh mục, slot showroom, va chạm và trình hiển thị thêm trong lúc thử đã được gỡ. Phần cập nhật danh mục thử nghiệm trên [Notion 27](https://app.notion.com/p/415c49753825815fba9cd72f8c7b6845) đã được hoàn nguyên.

## Kích thước và ngân sách GLB

| Mẫu | Dài × rộng × cao (m) | Nửa rộng / đuôi / đầu (m) | Bánh R (m) | Tam giác | Primitive | Dung lượng |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| Scooter | 1,981 × 0,690 × 1,150 | 0,345 / 0,995 / 0,987 | 0,285 | 7.590 | 13 | 52.628 B |
| Siêu xe | 4,755 × 1,990 × 1,220 | 0,995 / 2,378 / 2,377 | 0,330 | 8.970 | 15 | 66.544 B |

Cả hai có đầu +Z, đáy lốp tại y = 0 và nén Draco. Scooter dùng `Body`, `steer`, `wheel_front` là con của `steer` và `wheel_rear`. Tâm lái (0, 0,970, 0,361) được đặt theo pivot IK. Trục nghiêng khoảng 24° về sau. Đầu ngoài tay nắm cách tọa độ IK khoảng 21 mm ở góc lái 0° và quay quanh cùng trục. Yên ở z = −0,17 cao khoảng 0,77 m. Siêu xe có năm node `Body`, `wheel_f_l`, `wheel_f_r`, `wheel_r_l` và `wheel_r_r`.

Sơn ngọc trai `#eaf0f5` dùng metallic 0,11 / 0,12 và roughness 0,32 / 0,31. Kính `#4c6f85` dùng metallic 0,08 và roughness 0,16. Điểm nhấn `#35c2e8` nằm ở mép sàn và ốp hông. Projector và DRL hình V, LED matrix và dải đèn hậu dùng vật liệu phát sáng. Đồng hồ và biển số có bitmap nhúng. Biển số dùng hệ số phát sáng 0,18.

## Dựng hình và SolidCraft

Dựng bằng Blender 5.3.0 (commit `02f0899d78e3`) từ [script](../../../../scripts/build-ev-vehicles.py). Dáng scooter dựa trên sàn bước thấp, hai vỏ trước sau sáng và đuôi gọn của ảnh tham chiếu. Dáng siêu xe lấy mui thấp, vòm bánh cao, khe gió hông, cánh gió sau và dải LED ngang. Các đường ghép vỏ, độ sâu hốc gió và độ cong bề mặt còn giản lược so với ảnh tham chiếu. Blender Bridge trả `subscription_required`, nên script chạy trong Blender 5.3 nền.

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
