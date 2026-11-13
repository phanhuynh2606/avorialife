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
- **Migration `20261113150000_unique_display_name` CHƯA chạy**: DB dev có 3 người tên "Chủ Vườn"; migration tự đổi tên trùng (thêm ` #` + 4 số cuối ID) rồi tạo unique index. Cần đồng ý rồi `prisma migrate deploy`.
- Độ dài tên: Notion trang 27 ghi 3–16 ký tự, code đang 2–32 → chọn một.
- Nhà: chưa so lại ảnh sau khi sửa mái; bảng mẫu cấp 2–3 là mái 4 mặt dốc (mình đang 2 mái + đầu hồi); nẹp ngói ở chỗ gãy mái hiên.
- Đo lại FPS mức Cao sau khi giảm AO; xem ngõ đá cấp 3 đã hết đè sân gạch chưa.
- Sau đó: va chạm, cửa "Vào nhà" → cảnh nội thất; gà, khói động.

## Lưu ý máy mới
- Asset Cozy Farm (Fab license) ở `apps/web/public/vendor` không commit — chép tay sang.
- Sửa `packages/game-client` xong phải `npm run build` trong package đó thì web mới thấy.
- Cảnh 3D không chụp được bằng trình duyệt headless — xem trực tiếp.
