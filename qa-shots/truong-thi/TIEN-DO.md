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
