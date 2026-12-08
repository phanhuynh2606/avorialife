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
