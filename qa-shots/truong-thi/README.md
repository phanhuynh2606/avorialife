# Nghiệm thu cục bộ Trung tâm sát hạch Hoa Sữa

Cổng chính dẫn qua sân trước lát gạch vào nhà điều hành, tới quầy check-in và phòng thi có bàn máy tính. Cửa phía sau mở ra hành lang có mái và ghế, từ đó người chơi chuyển sang sân A1 hoặc B. A1 có bốn bài trên sân bê tông sáng. B có 11 bài quanh vành đai và ngã tư giữa bốn cụm đảo cỏ. Sau đích A1 có vạch dẫn tới ô trả xe. Nhánh đích B vòng về đoạn vành đai trước vạch xuất phát. Ô trả xe tách khỏi ô nhận xe, có lối lát cho người đi bộ về cổng. Lượt đang dùng tuyến trước đây tiếp tục chấm theo snapshot tại sân tương thích.

## Ảnh và số đo

| Map | Trên cao | Tầm mắt | Đối chiếu | Draw call trên cao | Tam giác trên cao |
| --- | --- | --- | --- | ---: | ---: |
| Sảnh | [Mặt bằng cắt mái](sau-sanh.png) | [Cổng](sau-cong.png) · [Trong sảnh](sanh-goc-nguoi-choi.png) · [Phòng lý thuyết](phong-ly-thuyet-goc-nguoi-choi.png) | [Ảnh ghép](doi-chieu-sanh.jpg) | 16 | 84.879 |
| A1 | [Mặt bằng](sau-a1-mat-bang.png) | [Góc lái](lai-a1.png) | [Ảnh ghép](doi-chieu-a1.jpg) | 21 | 58.998 |
| B | [Mặt bằng](sau-b-mat-bang.png) | [Góc lái](lai-b.png) | [Ảnh ghép](doi-chieu-b.jpg) | 45 | 87.516 |

Ảnh từ Playwright, Chromium WebGL2, 1440 × 1000, DPR 1, trên /lab/driving-ground. Ảnh đối chiếu ghép trực tiếp bản vẽ và ảnh chụp trong lab. Ba góc toàn cảnh nằm dưới ngân sách 90.000 tam giác mỗi map. [WebGL2](metrics-rooms.json) · [WebGPU Edge, cùng draw call và tam giác](metrics-rooms-webgpu.json) · [Số đo lịch sử](metrics.json) · [Ba map](sau-toan-canh.png)

- Từng bài A1. [1](a1-bai-1.png) · [2](a1-bai-2.png) · [3](a1-bai-3.png) · [4](a1-bai-4.png)
- Từng bài B. [1](b-bai-1.png) · [2](b-bai-2.png) · [3](b-bai-3.png) · [4](b-bai-4.png) · [5](b-bai-5.png) · [6](b-bai-6.png) · [7](b-bai-7.png) · [8](b-bai-8.png) · [9](b-bai-9.png) · [10](b-bai-10.png) · [11](b-bai-11.png)
- Chuyển cảnh Playwright trong lab dùng lớp fade của game và đúng renderer của từng map. Test Socket.IO kiểm quyền qua cổng và định tuyến riêng. [Fade A1](chuyen-sanh-a1.png) · [Tới A1](den-san-a1.png) · [Fade B](chuyen-sanh-b.png) · [Tới B](den-san-b.png)

## Mã, asset và dữ liệu

- Three.js dùng StreetTrees, dốc, mái che và ghế sẵn có. Blender 5.3 headless xác nhận nhập lại dốc, mái che và ghế, với dốc dài 15 m và mái rộng 6,68 m. Cả năm GLB trong thư mục trung tâm tổng 69.484 byte. Bản này thêm 0 byte GLB. [Script Blender](../../scripts/build-bai-sat-hach.py) · [Kết quả kiểm tra GLB](asset-qa.json)
- Ô ghép xe tính từ chiều dài và rộng Hatchback. Dốc dài 15 m với vạch trước chân dốc cách 6 m. Các biển trên đoạn đường bằng cách nhau 8 m, bằng 32% khoảng cách 25 m trong ảnh do tuyến game ngắn hơn. Mặt đường vành đai rộng 7,1 m cho hai chiều. Các đoạn bài thi dùng bề rộng mặt nhựa 6,7 m. [Sơ đồ B](ref/sa-hinh-b-11-bai.png)
- API kiểm quầy/bàn, realtime kiểm quyền đi qua cửa và vị trí nhận/trả xe. Bộ chấm theo snapshot xác thực cọc, làn, xe và thời hạn. Biển, tín hiệu và bài ghép xe hướng dẫn tuyến hiện hành. [Cấu hình](../../packages/game-config/src/driving-exam.ts) · [Gateway](../../apps/realtime/src/interior/gateway.ts)
- Published trùng tuyến mặc định cũ được đọc thành tuyến mới khi tạo lượt. Tuyến Published chỉnh tay được bảo toàn. Lượt B cũ tiếp tục dùng mặt bằng và collision trước đây. Admin có thể chỉnh thời gian B trong Shipper → Thi bằng lái. Không cần migration database. [Bản thảo Notion 27](../../notion27-sat-hach.md)
- Hồ sơ thực hiện theo bố cục của quy trình Build 3D Game Rooms, mỗi map một room brief và bộ ảnh. Phiên hiện tại không tìm thấy plugin hoặc validator trong catalog và cache. Tư liệu Function ở bản gộp giữ làm lịch sử, ba hồ sơ hiện tại chưa có kết quả chạy validator. [Sảnh](rooms/bai_sat_hach/room-brief.json) · [A1](rooms/bai_sat_hach_a1/room-brief.json) · [B](rooms/bai_sat_hach_b/room-brief.json) · [Function cũ](function/README.md)

## Kiểm tra

- Vitest chạy từ gốc repo, 149/149 test trong 9 file thuộc driving-exam, driving-course-sim, interior-room, license-runtime, shipper-runtime, gateway, license và shipper. Mô phỏng hoàn thành A1 trong 64,6/120 giây, còn 46,2% thời gian, và B trong 94,5/180 giây, còn 47,5%. Test kiểm tra cả lượt B cũ, đường đi qua sảnh, nhánh trả xe B và lỗi cắt vạch cản A1. [Test mô phỏng](../../packages/domain/test/driving-course-sim.spec.ts)
- Typecheck chạy cho game-config, contracts, game-client, API, realtime, web và admin. Build API, realtime và web đều qua. Script lint sẵn có của bảy workspace trả mã 0 và hiện là no-op. Web build báo warning metadataBase và localStorage từ quá trình static export.
- Playwright chụp lab trên Chromium WebGL2, đo lại ba map bằng Edge WebGPU. Bản này chưa chạy một lượt đã đăng nhập trong /play, license.db hoặc Production. Notion 27 chờ coordinator đồng bộ bản thảo.
