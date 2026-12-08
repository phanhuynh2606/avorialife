# Nghiệm thu cục bộ bãi sát hạch Hoa Sữa

Bãi riêng rộng 90 × 110 m. A1 có hai đảo tròn trong vòng số 8 và ba làn bố trí song song cho đường thẳng hẹp, vạch cản xen kẽ và gờ nổi. B có chín bài, với đảo cỏ viền vỉa đỏ–trắng, zebra, ngã tư có đèn chạy chu kỳ, chữ S, ô lùi dọc và barie đường sắt. Bài ngang dốc dùng vạch và biển vì xe trong bãi di chuyển trên mặt phẳng.

## Ảnh và số đo

| Góc | Trước | Sau |
| --- | --- | --- |
| Toàn cảnh A1/B | [A1](truoc-toan-canh-a1.png), [B](truoc-toan-canh-b.png) | [WebGL2](sau-toan-canh.png), [WebGPU](sau-webgpu.png) |
| Cổng | [Trước](truoc-cong.png) | [Sau](sau-cong.png) |
| Góc người lái | | [A1](lai-a1.png), [B](lai-b.png) |
| Bài A1 | | [1](a1-bai-1.png), [2](a1-bai-2.png), [3](a1-bai-3.png), [4](a1-bai-4.png) |
| Bài B | | [1](b-bai-1.png), [2](b-bai-2.png), [3](b-bai-3.png), [4](b-bai-4.png), [5](b-bai-5.png), [6](b-bai-6.png), [7](b-bai-7.png), [8](b-bai-8.png), [9](b-bai-9.png) |
| Đối chiếu ảnh người dùng gửi | [A1](doi-chieu-a1.jpg), [B](doi-chieu-b.jpg) | [Mặt bằng A1](sau-a1-mat-bang.png), [mặt bằng B](sau-b-mat-bang.png) |

Playwright chụp ở 1440 × 1050 và DPR 1 qua `/lab/driving-ground`. Ảnh trước dùng scene từ `4f7caf8` với tuyến cũ đúng hạng. Ảnh sau dùng scene trong game và course mặc định đưa vào qua bridge. Toàn cảnh tăng từ 11 lên 58 draw call. Toàn cảnh WebGPU cấp Trung có 89.232 tam giác. Cấp Thấp dùng ít cây hơn và bỏ texture mặt đường. [Số đo WebGL2 và các góc](metrics.json), [số đo WebGPU trên Edge](metrics-webgpu.json), [ảnh cấp Thấp](sau-do-hoa-thap.png)

## Mã và dữ liệu

- [Cấu hình sa hình](../../packages/game-config/src/driving-exam.ts) định nghĩa cọc, bán kính làn, bài thi và vật cản. [Renderer sa hình](../../packages/game-client/src/interior/DrivingCourseMarks.tsx) vẽ từ snapshot đã trả về qua API, kể cả lượt cũ. Realtime và client dùng cùng vùng lái. Bộ chấm vẫn đọc trace đã xác thực trên server.
- Bản Published chứa đúng tuyến mặc định cũ tự dùng tuyến mới khi API đọc để tạo lượt. Bản Published đã chỉnh tay và snapshot của lượt đang mở giữ tọa độ đã lưu. Admin có thể kiểm tra tab Shipper → Thi bằng lái → Sa hình theo hạng bằng và publish khi muốn ghi lại payload mới. Không cần migration schema hay backfill.
- [Scene bãi](../../packages/game-client/src/interior/DrivingGround.tsx) dùng GLB Hatchback và Xe cub cổ sẵn có. Ba GLB mới dùng `EXT_meshopt_compression`, tổng **60.020 byte**. Nhà, chòi, cabin và cổng gộp thành một mesh màu đỉnh. Cọc, vạch, tán cây và hàng rào dùng instancing. Ghế chờ dùng bản sao của cùng một GLB. [Kiểm tra GLB sau khi nhập lại](asset-qa.json)
- [Bản thảo Cẩm nang Notion 27](../../notion27-sat-hach.md) đã bàn giao để coordinator cập nhật khi merge. [Notion 27](https://app.notion.com/p/415c49753825815fba9cd72f8c7b6845)

## Quy trình và kiểm tra

- **Build 3D Game Rooms** dùng để duyệt mặt bằng, khẩu độ và danh mục prop. `validate_room.py qa-shots/truong-thi/function --gate function` đạt. Sân ngoài trời có mái cục bộ. Hồ sơ ghi 1 credit làm số dương tối thiểu của validator và 0 credit được phép sử dụng. Không gửi tác vụ Meshy. [Hồ sơ Function](function/README.md)
- **Blender Agent Skills** cùng các skill `environment-artist`, `prop-artist`, `asset-optimization` và `export-pipeline` dùng để dựng, kiểm tra và nén GLB. Blender Bridge chưa kết nối trong worker này. Coordinator duyệt Blender 5.3 headless. Blender QA báo 0 lỗi khi nhập lại ba GLB và ghép lại các đường chia đỉnh glTF để kiểm tra topology. Mười tám cặp mặt ngược trong các khớp lắp được chấp nhận vì bị che. Chân bậc hiên chôn dưới cốt sân khoảng 17 mm để tránh mặt đồng phẳng.
- **Polyfork** dùng để chọn ghế chờ đúng kích thước và đối chiếu cọc tiêu. Đã ghi nguồn CC BY 4.0 cho GLB ghế. **CanvasTexture** tạo biển chữ Việt trực tiếp theo phương án coordinator duyệt thay cho `gpt-image-bridge`.
- **`avoria-game-client`, `threejs-skill-router` và các skill Three.js về geometry, material, texture, lighting, performance, visual validation và QA** dùng cho scene R3F, batch và đo draw call. Cây sấu và bàng dùng lại `StreetTrees`, geometry, texture và instancing chung với phố. Browser plugin thiếu công cụ điều khiển trong worker, nên coordinator duyệt Playwright với Chromium WebGL2 và Edge WebGPU.
- Từ gốc repo, `pnpm exec vitest run` với 10 test file sát hạch/Shipper đạt **111/111**, gồm `license.db.spec.ts` trên PostgreSQL 17 cục bộ riêng. [Test mô phỏng](../../packages/domain/test/driving-course-sim.spec.ts) đi đủ cọc A1 trong **58,3 giây** và B trong **66,4 giây**, dưới ngưỡng **84 giây**.
- Typecheck `game-config`, `game-client`, `web`, `api`, `realtime` và `pnpm --filter @avoria/web build` đạt. Các package dùng chung đã build. Các script lint của năm package trả về thành công.

Các ảnh người lái dùng camera của lab và snapshot mô phỏng. Chưa lái nguyên lượt bằng tài khoản trong `/play`. Chưa phát hành. Form và Runtime còn chờ PO duyệt bằng chứng.
