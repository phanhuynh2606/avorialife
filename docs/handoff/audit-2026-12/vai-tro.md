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

## Đợt 2 (05/12)

Mốc audit `80b3ab2`. Phát hiện mới **0 P0 · 3 P1 · 1 P2**. Ba điểm đợt trước được đối chiếu lại bên dưới.

### P1 — Độ thân từ dịch vụ có thể vượt trần mỗi ngày

- **Bằng chứng** `apps/api/src/common/affinity.ts:7–19` đọc `day` kiểu `DATE` trong `packages/database/prisma/schema.prisma:452–459` nhưng so với mốc 17:00 UTC. Đọc số lượt và cộng điểm là hai thao tác riêng.
- **Tái hiện** Nói chuyện với cùng NPC hơn số lượt tối đa trong một ngày, hoặc để hai request đồng thời chạy khi còn đúng một lượt.
- **Mong đợi** Sau trần, chỉ tiến độ mục tiêu nói chuyện còn tính theo quy tắc của nhiệm vụ. Độ thân từ ghé thăm hoặc dùng dịch vụ chỉ làm mới vào 00:00 Việt Nam.
- **Thực tế** Prisma đọc `DATE` ở 00:00 UTC, nên so sánh lệch và bộ đếm bị đọc thành 0. Hai lượt đồng thời cũng có thể cùng thấy chỗ còn lại và cộng vượt.
- **Đã sửa và kiểm tra** Dùng cùng ngày `DATE` như dữ liệu cũ và kiểm trần ngay trong câu ghi PostgreSQL. `quest-affinity.db.spec.ts` dùng dữ liệu cũ, chạy đồng thời, qua mốc 00:00 và gửi lại lượt của ngày cũ.

### P1 — Nói chuyện có thể cộng Độ thân mà hụt tiến độ

- **Bằng chứng** `apps/api/src/modules/city/city.service.ts:32–42` gọi `quest.track` ngoài transaction rồi mới cộng Độ thân. `apps/api/src/modules/quest/quest.service.ts:245–252` ghi log và bỏ qua lỗi ghi tiến độ của caller ngoài transaction.
- **Tái hiện** Khi đang làm mục tiêu nói chuyện với NPC, để lần ghi tiến độ lỗi nhưng lần ghi Độ thân thành công.
- **Mong đợi** Hai phần của lượt nói chuyện cùng commit hoặc cùng hủy để client biết cần thử lại.
- **Thực tế** POST có thể báo thành công và Độ thân tăng dù mục tiêu không tiến triển.
- **Đã sửa và kiểm tra** Dùng chung transaction cho tiến độ và Độ thân. `city.spec.ts` kiểm cả hai bước dùng cùng transaction của POST.

### P1 — Ca kết thúc trước 00:00 có thể bị tính vào hạn mức ngày mới

- **Bằng chứng** `apps/realtime/src/jobs/gateway.ts:51–70` tính lại `now` mỗi lần thanh toán. `apps/realtime/src/jobs/store.ts:31–42,59–90` đếm ca bằng `ledgerTransaction.createdAt` nhưng ghi ledger bằng thời điểm mặc định của PostgreSQL.
- **Tái hiện** Kết thúc ca sát 00:00 Việt Nam. Cho lần thanh toán đầu bị lỗi tạm thời hoặc chờ mở transaction đến sau 00:00.
- **Mong đợi** Cùng mã ca và cùng thời điểm kết thúc được dùng xuyên suốt khi kiểm trần, ghi ledger và tính Phố Sạch.
- **Thực tế** Ca có thể tiêu lượt, Xu hoặc Phiếu của ngày mới, hoặc sang tuần Phố Sạch mới sau 00:00 thứ Hai.
- **Đã sửa và kiểm tra** Giữ mốc hoàn tất qua retry. Dùng cùng thời điểm để ghi ledger và lọc trong khoảng ngày game. `jobs.spec.ts` giả lập retry qua 00:00, kiểm thời điểm lưu và giới hạn cả đầu lẫn cuối khoảng ngày.

### P2 — Độ thân hiển thị cũ sau khi dùng dịch vụ trong cùng bảng

- **Bằng chứng** `apps/web/src/components/NpcAffinity.tsx:19–38` tải lúc mở bảng và sau `NPC_TALK_COMPLETED`. `apps/web/src/components/FishingPanel.tsx:48–65` xử lý kết quả câu và làm mới hồ sơ mà vẫn giữ bảng mở. `apps/api/src/modules/city/fishing.service.ts:89–93` cộng Độ thân với Ông Năm khi câu được cá.
- **Tái hiện** Ở chòi có bảng Ông Năm, mở bảng khi còn lượt Độ thân, đợi điểm tải xong rồi câu được cá. Đọc lại số điểm trên cùng bảng.
- **Mong đợi** Điểm cập nhật sau POST kéo cần thành công nếu lượt câu còn trong trần Độ thân.
- **Thực tế** Điểm có thể giữ giá trị cũ đến khi mở lại. Lượt trò chuyện vẫn làm mới đúng như bản sửa đợt trước.

## Đã kiểm, ổn — Đợt 2

- **Cửa hàng NPC đã sửa sẵn lỗi phát lại giao dịch.** `NpcShopPanel.tsx:204–215` dùng `idempotentApi`. `apps/web/src/lib/api.ts:138–149` giữ key qua lỗi mạng. Đã chạy lại `idempotent-api.spec.ts`, `shop.spec.ts` và `farm-npc.spec.ts`.
- **Tracker khi nối lại đã sửa sẵn.** `apps/web/src/lib/realtime.ts:91–98` gọi `JOB_INFO`. `apps/web/src/hooks/use-city.ts:157–162` bỏ ca cũ và báo khi server không còn ca.
- **Độ thân sau khi nói chuyện đã sửa sẵn.** `apps/web/src/app/play/page.tsx:321–327` phát tín hiệu sau POST. `NpcAffinity.tsx:19–38` đọc lại đúng POI và hủy GET cũ.
- **Việc làm thêm và side quest** kiểm cấp riêng của từng việc, vị trí, trình tự, deadline, trần ca/Xu và trần Phiếu chung. Hai lần thanh toán cùng mã dùng cùng biên nhận và không đếm thêm tiến độ cốt truyện hay Phố Sạch. Mục tiêu NPC cần các đối tượng khác nhau có khóa theo chi tiết để mỗi đối tượng chỉ tính một lần.
- Lệnh kiểm chứng của cả hai mảng được ghi trong [báo cáo Nhiệm vụ](nhiem-vu.md#đã-kiểm-ổn).
