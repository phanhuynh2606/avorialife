# Nghiệm thu cục bộ Trung tâm sát hạch Hoa Sữa

Một map nhà dùng chung cho cổng chính, quầy check-in và bàn lý thuyết. Hai sân thực hành là hai interior riêng, A1 có 4 bài và B có 11 bài. Người chơi dùng Lối ra sân trong sảnh để chuyển cảnh. Các lượt dùng tọa độ cũ có sân tương thích để tiếp tục chấm theo snapshot.

## Ảnh và số đo

| Map | Trên cao | Tầm mắt | Đối chiếu | Draw call trên cao | Tam giác trên cao |
| --- | --- | --- | --- | ---: | ---: |
| Sảnh | [Mặt bằng](sau-sanh.png) | [Cổng](sau-cong.png) · [Trong sảnh](sanh-goc-nguoi-choi.png) | [Ảnh ghép](doi-chieu-sanh.jpg) | 42 | 52.587 |
| A1 | [Mặt bằng](sau-a1-mat-bang.png) | [Góc lái](lai-a1.png) | [Ảnh ghép](doi-chieu-a1.jpg) | 22 | 24.751 |
| B | [Mặt bằng](sau-b-mat-bang.png) | [Góc lái](lai-b.png) | [Ảnh ghép](doi-chieu-b.jpg) | 45 | 35.961 |

Ảnh từ Playwright, Chromium WebGL2, 1440 × 1000, DPR 1, trên /lab/driving-ground. Cảnh gộp của bản trước đo 58 draw call và 89.232 tam giác ở góc toàn cảnh. Các camera theo phạm vi từng map trong bản mới. [WebGL2](metrics-rooms.json) · [WebGPU Edge, cùng draw call và tam giác](metrics-rooms-webgpu.json) · [Số đo lịch sử](metrics.json) · [Ba map](sau-toan-canh.png)

- Từng bài A1. [1](a1-bai-1.png) · [2](a1-bai-2.png) · [3](a1-bai-3.png) · [4](a1-bai-4.png)
- Từng bài B. [1](b-bai-1.png) · [2](b-bai-2.png) · [3](b-bai-3.png) · [4](b-bai-4.png) · [5](b-bai-5.png) · [6](b-bai-6.png) · [7](b-bai-7.png) · [8](b-bai-8.png) · [9](b-bai-9.png) · [10](b-bai-10.png) · [11](b-bai-11.png)
- Chuyển cảnh Playwright trong lab dùng lớp fade của game và đúng renderer của từng map. Test Socket.IO kiểm quyền qua cổng và định tuyến riêng. [Fade A1](chuyen-sanh-a1.png) · [Tới A1](den-san-a1.png) · [Fade B](chuyen-sanh-b.png) · [Tới B](den-san-b.png)

## Mã, asset và dữ liệu

- Three.js dùng StreetTrees, xe và ghế sẵn có. Dốc 10% và mái dùng GLB Meshopt từ Blender 5.3 headless. Hai file mới tổng 9.464 byte. Cả năm GLB của trung tâm tổng 69.484 byte, dưới 1,5 MB. Blender QA nhập lại xác nhận 0 lỗi cho hai GLB mới. Đáy dốc nằm dưới cốt nền khoảng 5,6 cm để phần chân không nổi khỏi mặt nhựa. [Script Blender](../../scripts/build-bai-sat-hach.py) · [Kết quả kiểm tra GLB](asset-qa.json)
- Ô ghép xe tính từ chiều dài và rộng Hatchback. Dốc dài 15 m với vạch trước chân dốc cách 6 m. Các biển trên đoạn đường bằng cách nhau 8 m, bằng 32% khoảng cách 25 m trong ảnh do tuyến game ngắn hơn. Mặt đường chữ S rộng 5,6 m để có biên khi dùng cách lái trong game. [Sơ đồ B](ref/sa-hinh-b-11-bai.png)
- API kiểm quầy/bàn, realtime kiểm quyền đi qua cửa và vị trí nhận/trả xe. Bộ chấm theo snapshot xác thực cọc, làn, xe và thời hạn. Biển, tín hiệu và bài ghép xe hướng dẫn tuyến hiện hành. [Cấu hình](../../packages/game-config/src/driving-exam.ts) · [Gateway](../../apps/realtime/src/interior/gateway.ts)
- Published trùng tuyến mặc định cũ được đọc thành tuyến mới khi tạo lượt. Tuyến Published chỉnh tay được bảo toàn. Admin có thể chỉnh thời gian B trong Shipper → Thi bằng lái. Không cần migration database. [Bản thảo Notion 27](../../notion27-sat-hach.md)
- Hồ sơ thực hiện theo bố cục của quy trình Build 3D Game Rooms, mỗi map một room brief và bộ ảnh. Phiên hiện tại không tìm thấy plugin hoặc validator trong catalog và cache. Tư liệu Function ở bản gộp giữ làm lịch sử, ba hồ sơ hiện tại chưa có kết quả chạy validator. [Sảnh](rooms/bai_sat_hach/room-brief.json) · [A1](rooms/bai_sat_hach_a1/room-brief.json) · [B](rooms/bai_sat_hach_b/room-brief.json) · [Function cũ](function/README.md)

## Kiểm tra

- Mô phỏng với giới hạn quay/tốc độ trong game hoàn thành A1 57,8/120 giây, biên 51,8%, và B 120,3/180 giây, biên 33,2%. [Test mô phỏng](../../packages/domain/test/driving-course-sim.spec.ts)
- Vitest từ gốc repo đạt 149/149 test trong 10 file. Bộ chạy gồm nhóm driving-exam, driving-course-sim, interior-room, license-runtime, shipper-runtime, gateway, license, license.db và shipper. Typecheck game-config, game-client, API, realtime, web, admin. Build API, realtime, web. Các script lint của sáu workspace trả về thành công. Repo hiện dùng script lint no-op cho các workspace này.
- Ảnh lấy từ lab. Auto-review từ chối lệnh khởi động API và realtime local với cấu hình DB/Redis cho phiên này, nên chưa chạy trọn một lượt đã đăng nhập trong /play. Các test tích hợp Socket.IO và PostgreSQL dùng hạ tầng QA cục bộ.
