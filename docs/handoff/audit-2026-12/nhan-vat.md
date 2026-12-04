# Nhân vật, tài khoản, thư, thông báo và sự kiện

Kết quả soát code: **1 P0 · 1 P1 · 2 P2**. Bước tái hiện dưới đây được suy ra từ code.

## Điện thoại luôn báo chưa có sự kiện dù server có lịch mở

- **Mức:** P0.
- **Bằng chứng:** `apps/web/src/components/PhonePanel.tsx:171`–`176` chỉ đổi trang khi bấm Sự Kiện. Dòng 461–471 luôn in câu “Hiện chưa có sự kiện nào đang diễn ra”. `apps/api/src/modules/events/events.controller.ts:31`–`90` có endpoint lịch đang mở, nhận nhiệm vụ, đóng góp và đổi quà. `apps/api/src/modules/events/events.service.ts:112`–`135` lấy lịch đang mở hoặc còn hạn nhận thưởng từ DB. Tìm `ApiRoutes.EVENTS` và `v1/events` trong `apps/web/src` không có caller.
- **Tái hiện:** Ở môi trường có lịch sự kiện đã mở, đăng nhập và vào Điện thoại → Sự Kiện trong thời gian nhận thưởng.
- **Mong đợi:** Thấy lịch và các thao tác sự kiện mà API trả về.
- **Thực tế:** Trang vẫn báo chưa mở, không có nút nhận nhiệm vụ, đóng góp hoặc đổi quà qua UI.
- **Hướng sửa:** Nối trang Sự Kiện với board và các action hiện có, hiển thị theo pha/thời hạn từ server.

## Danh hiệu sự kiện nhận qua thư không có chỗ trang bị

- **Mức:** P1.
- **Bằng chứng:** `packages/game-config/src/events.ts:246`–`254` định nghĩa mốc thưởng `OPENING_TITLE`. `apps/worker/src/event-close.worker.ts:222`–`246` gửi `titleCode`, `apps/api/src/modules/mail/mail.service.ts:156`–`161` ghi quyền sở hữu. GET danh hiệu ở `apps/api/src/modules/retention/retention.service.ts:291`–`310` trả danh hiệu Opening, nhưng tìm `RETENTION.TITLES` trong `apps/web/src` không có caller. `apps/web/src/components/TicketShopPanel.tsx:129`–`142` chỉ cho dùng `it.owned ? it.titleCode : undefined` từ danh sách món của quầy.
- **Tái hiện:** Nhận thư mốc cộng đồng có danh hiệu. Vào quầy đổi quà, HUD và hồ sơ tài khoản để tìm danh hiệu vừa nhận.
- **Mong đợi:** Danh hiệu đã nhận xuất hiện trong danh sách sở hữu và dùng được.
- **Thực tế:** Quyền sở hữu đã ghi, nhưng không có lựa chọn công khai để trang bị danh hiệu sự kiện. MailPanel cũng chỉ hiển thị đính kèm Xu/vật phẩm ở `apps/web/src/components/MailPanel.tsx:46`–`48`, `:242`–`259`.
- **Hướng sửa:** Nối bộ chọn danh hiệu từ endpoint danh hiệu sở hữu và hiển thị phần thưởng danh hiệu ở thư.

## Nhận thư xong nhưng tải lại lỗi khiến chấm đỏ và thẻ thư vẫn cũ

- **Mức:** P2.
- **Bằng chứng:** `apps/api/src/modules/mail/mail.service.ts:110`–`145`, `:215`–`233` chốt nhận một thư/nhận tất cả và trả biên nhận. `apps/web/src/components/MailPanel.tsx:115`–`127`, `:148`–`160` hiện toast nhận rồi đợi `load()` trước `onChanged()`. Nếu GET lỗi, `catch` báo lỗi; `apps/web/src/app/play/page.tsx:802`–`806` do đó chưa gọi `refreshAll()`. Badge đọc từ kết quả GET ở `apps/web/src/hooks/use-badges.ts:67`–`73`.
- **Tái hiện:** Nhận thư có quà trong lúc POST thành công và GET danh sách sau đó gặp lỗi.
- **Mong đợi:** Báo đã nhận và cập nhật trạng thái/badge theo biên nhận, kèm lựa chọn đồng bộ lại.
- **Thực tế:** Toast thành công đi kèm thông báo lỗi. Thẻ thư vẫn có thể hiện nút nhận và badge chưa giảm cho tới lần refresh sau.
- **Hướng sửa:** Áp biên nhận cho thẻ thư và kích hoạt refresh HUD ngay sau POST. Báo lỗi tải lại dữ liệu riêng.

## Bảng thông báo có thể kẹt ở “Đang tải”

- **Mức:** P2.
- **Bằng chứng:** `apps/web/src/hooks/use-badges.ts:39`, `:44`–`51` đổi lỗi GET feed thành `null` rồi bỏ qua cập nhật. `apps/web/src/components/notifications/NotificationFeedPanel.tsx:52`–`80` chỉ tự tải thông báo chung; nếu thiếu feed cá nhân thì chỉ hiện “Đang tải thông báo…”. Trang mở bảng bằng `setNotificationsOpen(true)` ở `apps/web/src/app/play/page.tsx:556`.
- **Tái hiện:** Đăng nhập khi GET feed cá nhân lỗi, sau đó bấm chuông. Giữ API feed lỗi hoặc chờ tới poll kế tiếp.
- **Mong đợi:** Thấy lỗi feed cá nhân và có thể bấm thử lại ngay.
- **Thực tế:** Bảng chỉ hiển thị trạng thái đang tải đối với feed cá nhân. Khi API tiếp tục lỗi, trạng thái này kéo dài.
- **Hướng sửa:** Đưa trạng thái lỗi feed cá nhân và hành động tải lại đến panel, cập nhật badge từ kết quả thành công.

## Đã kiểm, ổn

- Hồ sơ tải từ API xác thực, dẫn về tạo ngoại hình khi cần và lấy số dư/Thể lực từ dữ liệu server. AccountPage có hiển thị lỗi tải và chuyển hướng khi phiên không còn hợp lệ.
- Mail claim khóa theo người chơi, ghi Xu theo ID thư, giữ phần đồ vượt sức chứa trong thư. Feed lấy số chưa đọc và danh sách trong một snapshot, đánh dấu theo người chơi và giới hạn thời gian hoặc ID.
- Vitest từ gốc repo đã chạy `account.spec`, `auth.spec`, `character-look.spec`, `events.spec`, `notifications.spec`, `notification.spec`, `mail-broadcast.spec` trong lượt kiểm chung. Các case PostgreSQL/worker tích hợp và trình duyệt nằm ngoài lượt kiểm.
