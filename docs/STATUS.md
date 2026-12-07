# Trạng thái làm dở (cập nhật 2026-11-13)

## Đã xong (commit này)

- Đăng ký: bỏ ô tên đăng nhập; tên nhân vật duy nhất (không phân biệt hoa thường), ID tự sinh `tenbodau_1234` hiện trên HUD. API `GET v1/auth/display-name-available?name=`.
- Giao diện Liquid Glass tông xanh lá (`globals.css`, `components/ui.tsx`): đăng nhập/đăng ký thống nhất, HUD có TabBar, Sheet cài đặt, hộp xác nhận đăng xuất. Logo ở `apps/web/public/brand/`.
- `/play` vào thẳng chế độ khách (shortcut, chưa cần đăng nhập).
- Nông trại 44 × 36 m (`packages/game-client/src/farm.tsx`): 4 khu, lối chữ thập, cổng, rào, ao sen, khu gà, bụi tre; ruộng lưới 8 × 6 ô riêng (1 ô 1 cây), ô kế tiếp cắm biển MUA (`<Yard unlocked houseLevel>`).
- Nhà 3 cấp (`house.tsx`) theo bảng thiết kế, mái 32° + mái hiên gãy 16°; chuồng gà 3 bậc (`coop.tsx`); bộ dựng chung `kit.ts`.
- `/lab/style`: nút đổi cấp nhà / bậc chuồng, 30 ô đã mở để xem.
- Mức đồ họa Cao: AO nửa độ phân giải, dpr tối đa 1,75 (trước đó WebGPU Cao chỉ ~14 FPS trên GTX 1650 Ti).

## Chờ quyết định / chưa làm

- (2026-11-14) Đã chạy migration `unique_display_name` trên DB dev; tên chốt 3–16 ký tự theo trang 27.
- (2026-11-14) Realtime task 20/21 (Review), 22/53 (Doing): gateway `apps/realtime/src/server.ts`, bản đồ `game-config/src/world.ts`, migration M16 `character_location_checkpoints` đã áp DB dev. Còn: xe đạp (chờ task 55), bản đồ Tiled + cảnh 3D phố.
- Nhà: chưa so lại ảnh sau khi sửa mái; bảng mẫu cấp 2–3 là mái 4 mặt dốc (mình đang 2 mái + đầu hồi); nẹp ngói ở chỗ gãy mái hiên.
- Đo lại FPS mức Cao sau khi giảm AO; xem ngõ đá cấp 3 đã hết đè sân gạch chưa.
- Sau đó: va chạm, cửa "Vào nhà" → cảnh nội thất; gà, khói động.

## Backlog sau PET-001

- Thú cưng lớn dần: đã gộp vào thang bậc thân, làm trong task Notion **PET2-11** (3 giai đoạn ×0,7/×1,0/×1,4, nhãn tên 3D, vé đổi tên, quà ×2 bậc 4). Migration `20261203170000_pet_gift` (thêm `feed_bond_day`, `feed_bond_count`, ledger `PET_TICKET`) chưa chạy DB dev.

## Lưu ý máy mới

- Asset Cozy Farm (Fab license) ở `apps/web/public/vendor` không commit — chép tay sang.
- Sửa `packages/game-client` xong phải `npm run build` trong package đó thì web mới thấy.
- Cảnh 3D không chụp được bằng trình duyệt headless — xem trực tiếp.

## Cần đồng bộ Notion 27/28.6

- Trang phục khởi đầu: mọi kiểu trong `OUTFIT_CATALOG` đều miễn phí, mọi người chơi có thể dùng; màu hợp lệ lấy từ danh mục. Giá và cấp mở cho các món tương lai chờ PO.
- Migration `20261114020000_character_outfit` chỉ thêm cột nullable và bảng mới, không backfill; chạy migration trước API. Nếu rollback API, giữ nguyên bảng và cột để bảo toàn dữ liệu; khôi phục tiến bằng migration tương thích.
- NPC vườn: Chú Sáu bán hạt, phân và thức ăn theo config cửa hàng/chăn nuôi; Anh Tín thu mua loại CROP theo giá cửa hàng hiện có. Mồi câu chưa có giá cửa hàng: chờ PO.

       Email       │ Tên nhân vật │ Cấp │     Xu      │    KC     │

├───────────────────┼──────────────┼─────┼─────────────┼───────────┤

│ [tester1@avoria.vn](mailto:tester1@avoria.vn) │ Tester Một   │ 50  │ 100.000.000 │ 1.000.000 │

├───────────────────┼──────────────┼─────┼─────────────┼───────────┤

│ [tester2@avoria.vn](mailto:tester2@avoria.vn) │ Tester Hai   │ 50  │ 100.000.000 │ 1.000.000 │

└───────────────────┴──────────────┴─────┴─────────────┴───────────┘

Mật khẩu chung cho cả hai: RLHfjfb4kRKq.
