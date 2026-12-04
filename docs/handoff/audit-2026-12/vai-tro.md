# Vai trò, việc làm thêm và NPC

Kết quả soát code: **1 P0 · 1 P1 · 1 P2**. Bước tái hiện dưới đây được suy ra từ code. Phạm vi vai trò người chơi được đối chiếu theo hồ sơ nghề Shipper, việc làm thêm và NPC trong phố. Kết quả riêng của Shipper nằm ở `shipper.md`.

## Thử lại giao dịch ở cửa hàng NPC có thể trừ tiền lần hai

- **Mức:** P0.
- **Bằng chứng:** `apps/web/src/components/NpcShopPanel.tsx:190`–`221` giữ lựa chọn khi lỗi, hoàn số dư lạc quan rồi tạo `crypto.randomUUID()` mới mỗi lần gửi. `apps/api/src/modules/shop/farm-npc.controller.ts:45`–`58` chuyển key vào ShopService. `apps/api/src/modules/shop/shop.service.ts:166`–`171`, `:210`–`226` dùng key cho ledger và thêm hàng cùng transaction. `apps/api/src/common/idempotency.ts:31`–`42` cache theo key.
- **Tái hiện:** Mua một gói hạt ở Chú Sáu khi đủ tiền cho hai lượt và đủ chỗ túi. Để server xử lý lần đầu nhưng client mất phản hồi. Bấm lại với lựa chọn cũ sau thông báo lỗi.
- **Mong đợi:** Xác nhận hoặc replay lần mua đầu bằng cùng khóa.
- **Thực tế:** Server coi lần thử lại là giao dịch mới, có thể trừ thêm Xu và thêm gói hạt thứ hai. UI hoàn Xu lạc quan ở lỗi mạng làm lần đầu trông như chưa xảy ra.
- **Hướng sửa:** Giữ key theo giao dịch khi trạng thái chưa biết, chỉ tạo key mới cho giao dịch mới. Dùng số dư/biên nhận server để đồng bộ.

## Rớt kết nối giữa ca làm, thanh tiến độ bị kẹt

- **Mức:** P1.
- **Bằng chứng:** `apps/realtime/src/server.ts:719`–`720` gọi `jobs?.dispose()`. `apps/realtime/src/jobs/gateway.ts:139`–`142` xóa session và timer; handler `JOB_QUIT` dòng 128 gọi `end`, hàm này thoát ngay nếu không có session (dòng 51–54). `apps/web/src/lib/realtime.ts:92`–`98` chỉ nối lại zone và cờ kết nối. `apps/web/src/hooks/use-city.ts:157`–`178` chỉ cập nhật job khi có `JOB_STATE`. `apps/web/src/components/JobPanel.tsx:75`–`94`, `:132`–`139` vẫn vẽ ca cũ và gửi Bỏ ca.
- **Tái hiện:** Nhận ca Phát báo hoặc Dọn rác, mất kết nối đủ để socket đóng rồi trở lại trước khi hết giờ. Tiếp tục làm hoặc bấm **Bỏ ca** trên tracker.
- **Mong đợi:** Khôi phục được ca hoặc dọn tracker và báo rõ ca đã kết thúc do mất kết nối.
- **Thực tế:** Server đã quên ca nhưng tracker cũ vẫn hiện, có thể đứng ở 0:00. Bỏ ca không phản hồi vì session mới rỗng. Mở lại panel việc làm gọi `jobInfo()` và có thể dọn state.
- **Hướng sửa:** Khi nối lại và vào zone, lấy lại `JOB_STATE` và báo khi ca cũ không còn. Nếu cần giữ công đã làm, lưu và khôi phục phiên theo player.

## Độ thân NPC có thể hiển thị điểm trước cuộc nói chuyện

- **Mức:** P2.
- **Bằng chứng:** `apps/web/src/app/play/page.tsx:303`–`310` gửi POST nói chuyện và chỉ gọi refresh badge khi thành công. `apps/web/src/components/NpcAffinity.tsx:13`–`20` đọc điểm sau trễ cố định 600 ms, chỉ chạy theo NPC. `apps/api/src/modules/city/city.service.ts:31`–`48` ghi nhiệm vụ và độ thân trước khi trả POST, còn GET độ thân đọc dòng đã ghi trong DB.
- **Tái hiện:** Lần đầu nói chuyện với NPC tại POI đúng giờ, để POST mất hơn 600 ms trong khi GET độ thân trả trước.
- **Mong đợi:** Bảng hiện điểm sau khi cuộc nói chuyện được ghi.
- **Thực tế:** Bảng có thể hiện 0 hoặc mốc cũ suốt lần mở đó, dù nhiệm vụ và điểm đã được server cập nhật.
- **Hướng sửa:** Đọc hoặc cập nhật điểm từ kết quả POST, dùng API báo trạng thái lỗi khi cuộc nói chuyện không ghi được.

## Đã kiểm, ổn

- Việc làm thêm đi qua Socket.IO. Server kiểm khu vực, cấp và deadline, dùng cấu hình cấp 10, tối đa 3 ca/ngày, trần 240 Xu tại `packages/game-config/src/jobs.ts:33`–`38`. Payout có khóa theo người chơi, ghi ledger và retry cùng key trong lượt chốt.
- Nói chuyện kiểm vị trí và lịch giờ Việt Nam. Shop dùng catalog phía server, kiểm cấp/mùa/túi trong luồng giao dịch và không nhận giá client gửi.
- Vitest từ gốc repo đã chạy `jobs.spec`, `city.spec`, `shop.spec`, `farm-npc.spec`, `affinity.spec`, `npc-animation.spec`, `npc-seat-routine.spec` và `inventory-prices.spec`. Các case PostgreSQL và trình duyệt nằm ngoài lượt kiểm.
