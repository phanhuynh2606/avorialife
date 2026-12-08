# Tiến độ tách map sát hạch

## Mốc 1 · Check-in, ba map và tuyến B 11 bài

- Giữ một sảnh chung để dùng chung quầy và phòng thi. Snapshot cũ dùng sân tương thích với nguyên tọa độ cọc gốc.
- Đã nối cổng sảnh với hai interior sân qua enterInterior và màn fade dùng chung. Máy chủ kiểm tra vị trí quầy, bàn lý thuyết, lối ra sân, hạng, pha thi và điểm nhận/trả xe.
- Vitest từ gốc: 48/48 test sát hạch qua. Mô phỏng A1 57,8/120 giây và B 120,3/180 giây.
- Mốc kế tiếp gồm dốc 10%, hình ảnh từng room và số đo Playwright.

## Mốc 2 · Kiến trúc, dốc và ảnh từng phòng

- Blender 5.3 headless xuất hai GLB Meshopt cho dốc B và mái nhà chờ/phòng lý thuyết. Dốc 15 m có hai đoạn 10% và đỉnh bằng 3 m. Sửa topology của dải sơn và kiểm lại GLB sau khi nhập.
- WebGL2 đã hiện đủ ba map. Loại cây nằm trên nhựa theo ảnh Playwright và chụp lại từ trên cao, từ tầm mắt và tại từng bài.
- Vitest 10 file, gồm PostgreSQL QA cục bộ, đạt 148/148 tại mốc này. Bộ typecheck sáu workspace đã đạt trước lần cập nhật cuối hình học ô ghép xe; đang xác minh lại toàn bộ.

## Mốc 3 · Bằng chứng và kiểm tra cuối

- Vitest 149/149 trong 10 file từ gốc repo, có license.db trên PostgreSQL QA riêng. Typecheck sáu workspace và build API, realtime, web đều đạt.
- Playwright chụp ba map, 15 bài, góc lái, contact sheet và fade A1/B trong lab. Draw call trên cao sảnh/A1/B là 42/22/45 trên cả Chromium WebGL2 và Edge WebGPU.
- Bàn giao bản thảo Notion 27 để coordinator đồng bộ. Ba room brief dựa trên quy trình Build 3D Game Rooms sẵn có. Plugin và validator không có trong phiên này.
- Auto-review từ chối khởi động API/realtime local đã cấu hình cho phiên, vì vậy phạm vi QA gồm lab, Socket.IO integration và PostgreSQL QA. Luồng đã đăng nhập trong /play vẫn cần xác minh.


## Mốc 4 · Sửa mặt bằng theo đối chiếu

- A1 có hai vòng tròn chung trục dọc, ba làn ngang với cung quay đầu ngắn và đích ô cờ. Bộ chấm dùng cùng vị trí vạch cản như renderer để bắt lỗi chạy thẳng.
- B dùng vành đai bo góc, ngã tư giữa sân, các đảo cỏ có bó vỉa và 11 bài theo sơ đồ. Lượt B đã trả phí theo tuyến cũ dùng interior tương thích giữ nguyên collision. Lượt mới mặc định 180 giây.
- Nhà điều hành có sân trước lát gạch, quầy check-in, hai dãy máy thi theo hạng và cửa sau sang hành lang mái che, ghế chờ. Có ảnh riêng từ tầm mắt trong phòng thi.
- Vitest 149/149 trong 9 file. Sim A1 64,6/120 giây và B 94,5/180 giây. Typecheck 7 workspace, build API/realtime/web. Blender 5.3 xác nhận nhập lại 3 GLB tái sử dụng. Playwright chụp lại 3 ảnh đối chiếu trên WebGL2 và đo WebGPU.
- Nhánh B sau đích vòng sang trái và nhập vành đai trước vạch xuất phát, rồi rẽ vào ô trả xe tách khỏi ô nhận xe. A1 có vạch dẫn riêng từ đích tới ô trả xe. Test xác nhận xe đi được xuyên suốt nhánh quay về và hai vòng nhận/trả xe B không giao nhau.
- Chờ coordinator đồng bộ bản thảo Notion 27 và xác nhận thẩm mỹ. Chưa chạy full flow đăng nhập hoặc license.db ở mốc này. Catalog phiên này thiếu Build 3D Game Rooms, hồ sơ room brief đã cập nhật.
