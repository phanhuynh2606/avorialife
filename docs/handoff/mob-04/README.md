# MOB-04 — HUD mobile

## Hiện trạng

HUD ở `/play` đặt tài nguyên, bản đồ, bảng xe và chat quanh cùng vùng nhìn. Ở 812 × 375, cột nút chạy xuống mép dưới và bảng xe chồng lên chat. Tiêu chí triển khai lấy từ brief Orca vì phiên này chưa mở được trang Notion. [MOB-04](https://app.notion.com/p/431c4975382581c68469ebdf93757206)

## Cách xử lý

- `Hud.tsx` và `hud-responsive.css` đặt Cấp, Thể lực, tên nhiệm vụ ở góc trên trái và Xu ở góc trên phải. Trên phố, `CityMinimap.tsx` hiển thị bản đồ tròn có thể chạm để mở bản đồ lớn. Trong vườn, góc phải hiển thị Xu. Bản đồ nhỏ dùng dữ liệu Hà Nội.
- Dấu + mở lại tài nguyên, hệ thống, phím tắt, bảng xe khi đi bộ và thao tác vườn. Nút chat mở lại lịch sử, ô nhập và biểu cảm. Tin nhắn trên đầu nhân vật dùng luồng hiện có.
- Khi lên xe, HUD thu về tốc độ, minimap và thẻ chặng Crab nếu có đơn. Chạm tốc độ để mở lại bảng xe trong `VehiclePanel.tsx` và thẻ tương tác Crab. `city-map-hud.module.css` nhường vị trí thẻ chặng cho bố cục mobile. `mobile-drive.module.css` neo cụm lái theo safe-area ở hai góc dưới.
- `/play` dùng `PlayToast.tsx` để tự dọn thông báo sau 3 giây trên mobile. `use-compact-hud.ts` đồng bộ breakpoint với mặc định của chat, minimap và toast. Khung ô đất cuộn được ở màn hình ngang để giữ nút Thu hoạch trong vùng chạm. `whats-new.ts` ghi chú cho người chơi và `STRUCTURE.md` ghi vị trí của hook dùng chung.

## Ảnh và phép đo

Ảnh trước lấy từ bố cục ở commit `46ff2eb6`. Cùng fixture local dựng cảnh 3D thật và mount các component HUD của `/play`, với dữ liệu hồ sơ, nhiệm vụ và đơn Crab mẫu. Chrome giả lập cảm ứng, DPR 1, WebGL2, mức đồ họa Thấp.

| Cảnh | Viewport | Trước | Sau | Dải giữa trống sau sửa |
| --- | --- | --- | --- | --- |
| Đi bộ | 375 × 812 | [PNG](before/di-bo-doc.png) | [PNG](after/di-bo-doc.png) | 78,3% |
| Đi bộ | 812 × 375 | [PNG](before/di-bo-ngang.png) | [PNG](after/di-bo-ngang.png) | 72,3% |
| Lái xe | 375 × 812 | [PNG](before/lai-xe-doc.png) | [PNG](after/lai-xe-doc.png) | 80,3% |
| Lái xe | 812 × 375 | [PNG](before/lai-xe-ngang.png) | [PNG](after/lai-xe-ngang.png) | 63,7% |
| Vườn | 375 × 812 | [PNG](before/vuon-doc.png) | [PNG](after/vuon-doc.png) | 87,2% |
| Vườn | 812 × 375 | [PNG](before/vuon-ngang.png) | [PNG](after/vuon-ngang.png) | 72,3% |

Dải giữa là hình chữ nhật toàn chiều rộng, tính từ đáy cụm HUD trên thấp nhất đến đỉnh nút lái cao nhất. Với cảnh có vùng dưới trống, phép đo lấy mép viewport làm giới hạn dưới.

## Kiểm chứng

- `pnpm typecheck` từ gốc repo pass 13 workspace. Đã generate Prisma Client và build dependency nội bộ trong worktree để có đủ khai báo kiểu.
- `pnpm exec vitest run apps/web` từ gốc repo pass 27 file, 159 test.
- `pnpm --filter @avoria/web build` pass, export 31 trang tĩnh. Build local báo cảnh báo `metadataBase` và `localStorage`.
- `pnpm --filter @avoria/web lint` chạy thành công theo script hiện có của package. Script hiện là lệnh no-op. Prettier pass hai file CSS đã chỉnh, `PlayToast.tsx` và `use-compact-hud.ts`.
- Chrome kiểm tra safe-area mô phỏng, mở bản đồ lớn từ minimap, mở lại chat và lối vào Điện thoại, thao tác xe và Crab qua đồng hồ tốc độ, toast tự ẩn, cùng nút Thu hoạch ở màn ngang. Kiểm tra thêm HUD desktop ở 1440 × 900.
- Phạm vi kiểm chứng là layout trong fixture local. Safe-area thực tế, luồng server và thiết bị thật cần kiểm tra cùng MOB-02 khi tích hợp. Công việc này áp dụng ở web, không cần migration hay thay đổi config.
