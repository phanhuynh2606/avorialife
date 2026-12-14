# Báo cáo Avoria Life ngày 26/11/2026

Hôm nay nhánh `main` ghi nhận các thay đổi ở bản đồ Hoàn Kiếm, nông trại, luồng tải game và giao diện. Đợt cập nhật icon và chân dung NPC được lưu trong commit `07a0f65`.

## Công việc trong ngày

- **Hoàn Kiếm** — cập nhật mặt tiền và công trình nổi bật trên bản đồ 3D. Chỉnh mạng ngõ, giữ lối vào nhà, bỏ đoạn ngõ thừa, đưa tên ngõ lên bản đồ, HUD và biển đường. Chỉnh vạch đường và mũi tên giao lộ, giữ atlas biển chung dưới 4K. Các commit `233a3ae`, `3cab6f9`, `b66e625`, `53b8f41`, `b01cf04`, `343e6c5`, `55d82ac`, `a4792b7`, `1ed2a21`.
- **Nông trại và tải game** — thay hộp trang trí tạm bằng mô hình 3D, thêm lán xe, bảng gara và mục gara trên điện thoại. Phân mức đồ họa nông trại, chuẩn bị tài nguyên khi tải và hỗ trợ vào thành phố trực tiếp. Các commit `3d87c52`, `3597b7a`, `d6b144c`.
- **Icon và bản đồ 2D** — cập nhật icon HUD, tiền tệ, thao tác và trạng thái ruộng. Thêm ghim Nhà Thờ Lớn, Nhà hát Múa rối và Bưu Điện, icon Hàng Hành, điểm đến, dấu chấm than nhiệm vụ và mũi tên người chơi theo hướng nhìn. Bộ asset có thêm icon bạn bè và ảnh biển cửa hàng, hiện chưa nối vào giao diện. Commit `07a0f65`.
- **NPC** — thêm 13 chân dung WebP và dùng trong hội thoại, hướng dẫn, độ thân, cửa hàng Chú Sáu, sạp Anh Tín và tab Bác Ba. Cập nhật sơ đồ thư mục để chỉ rõ vị trí asset và bảng ảnh thiết kế. Commit `07a0f65`.
- **Codex trong Orca** — xác nhận cấu hình Auto-compact đã có ngưỡng 545.000 token trên cửa sổ cấu hình 1.050.000 token. Kiểm tra nơi lưu Memories cục bộ và thấy file SQLite trong `CODEX_HOME`, chưa thấy các thư mục tóm tắt. Đây là kết quả kiểm tra môi trường cá nhân.

## Kiểm tra đợt cập nhật giao diện

- `pnpm --filter '@avoria/web...' build` và `pnpm --filter '@avoria/web' --filter '@avoria/game-client' typecheck` đều đạt.
- Kiểm tra 11 đường dẫn ảnh mới tham chiếu trực tiếp trong mã và chữ ký WebP của 50 asset công khai mới. `git diff --cached --check` đạt.
- Lệnh lint chạy thành công. Script lint của cả hai workspace chỉ trả mã 0. Prettier báo 11 file CSS/TypeScript cần định dạng, và cả 11 file đã có sai khác định dạng ở commit trước.
- Lần chạy `pnpm test` có 700 test đạt, 34 bỏ qua, 3 quá thời gian ở kiểm tra mặt bằng Hà Nội và mô phỏng bot Cờ Caro, Cờ Thú.
- Chạy lại ba bộ test trên với `pnpm exec vitest run --maxWorkers=1 apps/web/test/hanoi-building-overlap.spec.ts packages/domain/test/minigame/caro.spec.ts packages/domain/test/minigame/cothu.spec.ts` cho kết quả 42/42 đạt.
- Chạy lại toàn bộ suite với `pnpm exec vitest run --maxWorkers=1` có 703 test đạt, 34 bỏ qua.
- Orca mở bản build tại `/lab/city`, chọn Quán Trà Đá Bà Tư và xác nhận tuyến đường, ghim điểm đến, ghim người chơi và ba ghim công trình. Bản đồ hiện ở viewport 390 × 844, với bảng điều khiển của lab che một phần nút Trạm Thu Mua. `/lab/asset?m=shopui` tải được ảnh chân dung 256 px của Chú Sáu và Anh Tín. Luồng `/play` dừng ở bước tải hồ sơ vì API cục bộ chưa chạy.

## Phạm vi bàn giao

Đợt cập nhật giao diện chỉ thay đổi trình bày và asset. Không cần migration, thay cấu hình runtime hay cập nhật wiki cơ chế gameplay cho commit `07a0f65`. Commit `9cc9446` lưu thêm ảnh nguồn, ảnh kiểm tra và script xử lý. Các log và năm tệp chỉ chứa đường dẫn tuyệt đối được giữ cục bộ. [Ảnh hội thoại, cửa hàng NPC và tab Bác Ba](../../../design/icon-redesign/screens/).
