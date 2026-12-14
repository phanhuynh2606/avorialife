# MOB-05 — Ứng dụng trong Điện thoại

Mobile mở các app HUD từ Điện thoại. Dấu + giữ tài nguyên, Cài đặt và các thao tác theo cảnh. Badge ngoài Điện thoại tổng hợp các badge hiện có của app. Nhiệm vụ đang theo hiển thị một dòng ở góc trên trái, chạm để vào app Nhiệm vụ và đọc tên đầy đủ. Desktop tiếp tục dùng các lối mở hiện có. [MOB-05](https://app.notion.com/p/431c497538258161b8d5eca6e678fe0a) · [MOB-04](https://app.notion.com/p/431c4975382581c68469ebdf93757206)

## File chính

- `app/play/page.tsx` nối các app và badge với Điện thoại. `components/Hud.tsx` và `app/hud-responsive.css` thu gọn HUD và thêm lối mở nhanh Nhiệm vụ.
- `components/PhonePanel.tsx`, `components/PhonePanel.module.css`, `components/play/PlayPhone.tsx` hiển thị lưới app theo bố cục desktop hoặc mobile. `components/play/HudChat.tsx` dùng chung lịch sử, soạn tin và biểu cảm.
- `InventoryPanel`, `QuestPanel`, `FriendsPanel`, `KitchenPanel`, `OrdersPanel`, `GiftPanel`, `NpcShopPanel`, `MailPanel` và `NotificationFeedPanel` dùng chế độ embedded của `GamePanel` khi mở trong Điện thoại.
- `lib/whats-new.ts` ghi thay đổi cho người chơi và `test/phone-panel.spec.ts` kiểm tra hồi quy launcher và badge.

## Ảnh Local

Chrome qua Playwright, giả lập cảm ứng với DPR 1. Fixture dựng cảnh 3D thật bằng WebGL2 và dùng dữ liệu mẫu cho hồ sơ, nhiệm vụ, chat và badge.

| Cảnh                | 375 × 812                 | 812 × 375                   | Dải giữa trống dọc / ngang |
| ------------------- | ------------------------- | --------------------------- | -------------------------- |
| Phố                 | [PNG](pho-doc.png)        | [PNG](pho-ngang.png)        | 78,3% / 72,3%              |
| Điện thoại có badge | [PNG](dien-thoai-doc.png) | [PNG](dien-thoai-ngang.png) | —                          |
| Vườn                | [PNG](vuon-doc.png)       | [PNG](vuon-ngang.png)       | 87,2% / 72,3%              |

Dải giữa tính trên HUD mặc định, từ mép dưới cụm trên thấp nhất đến mép trên cụm dưới cao nhất hoặc mép viewport nếu phía dưới trống.

## Kiểm chứng

- `pnpm typecheck` pass 13 workspace. `pnpm exec vitest run apps/web` pass 28 file, 161 test. `pnpm --filter @avoria/web build` export 31 trang tĩnh.
- Chạm tên nhiệm vụ để mở app Nhiệm vụ. Kiểm tra dấu +, badge trên Điện thoại và từng app, mở Túi và Crab, gửi tin nhắn mẫu rồi kiểm tra badge Chat biến mất.
- Kiểm tra desktop 1440 × 900 còn cột app và Chat trên HUD. Test Điện thoại kiểm tra danh sách app desktop và badge mobile.
- QA giới hạn ở trình duyệt giả lập và dữ liệu Local. Thiết bị thật, Production và thao tác ghi qua server nằm ngoài lần kiểm chứng này.
