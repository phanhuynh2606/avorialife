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

## Đợt 2 (05/12)

**Kết quả mới: 1 P0 · 5 P1 · 4 P2.** Dòng tham chiếu theo HEAD `main` trước sửa `ec2eda0`. Đã đối chiếu Cẩm Nang 27 về thể lực, danh hiệu, thông báo và sự kiện.

### P0 — Yêu cầu của tab cũ có thể tiếp tục dưới tài khoản khác

- **Bằng chứng** — `apps/web/src/lib/api.ts:39–70,96–138`. Retry dùng access token từ lần refresh mà không đối chiếu tài khoản đã phát lệnh. Nhánh `SESSION_REPLACED` vẫn có thể gọi refresh trước khi trang chuyển.
- **Tái hiện** — Trong trình duyệt dùng chung cookie, đổi tài khoản ở tab khác trong lúc một tab vẫn đang mở hồ sơ cũ. Kiểm kết quả của thao tác đang chờ refresh khi phiên cũ hết hạn.
- **Mong đợi** — Tab dừng thao tác khi tài khoản đã đổi và giữ phân cách dữ liệu giữa hai tài khoản.
- **Thực tế** — Tab cũ có thể lấy access token mới từ cookie và gửi tiếp thao tác dưới ngữ cảnh khác với lúc người chơi xác nhận.
- **Đã sửa** — Dừng ngay khi server báo phiên thay thế. Trước khi dùng access token mới, client so tài khoản trong tab với dữ liệu trả về. Server vẫn xác thực JWT và phiên như trước. Test kiểm tra không có lần gửi lại khi tài khoản đổi.

### P1 — Hai tab có thể quay cùng cookie phiên

- **Bằng chứng** — `apps/web/src/lib/api.ts:87–117`, `apps/api/src/modules/auth/auth.service.ts:249–298,338–348`, `apps/api/src/modules/auth/services/redis-token.service.ts:71–95`.
- **Tái hiện** — Hai tab đặt yêu cầu làm mới cùng lúc khi đang dùng chung phiên.
- **Mong đợi** — Làm mới lần lượt với cookie mới nhất, không đưa một tab ra trạng thái mất phiên vì tab kia vừa gia hạn.
- **Thực tế** — Promise dùng chung chỉ có trong một tab. Redis giữ một bản cookie hiện hành nên lượt chạy sau có thể bị 401.
- **Đã sửa** — Dùng Web Locks cho các tab cùng origin để tuần tự hóa việc gọi refresh. Vẫn giữ Promise chung trong mỗi tab. Trình duyệt thiếu Web Locks dùng đường cũ. [Đặc tả Web Locks](https://w3c.github.io/web-locks/)

### P1 — Đăng nhập thành công vẫn giữ số lượt sai theo email

- **Bằng chứng** — `apps/api/src/modules/auth/auth.service.ts:102–163`, `apps/api/src/common/constants.ts:16–18`.
- **Tái hiện** — Trong cửa sổ giới hạn, đăng nhập đúng nhiều lần hoặc có các lần gõ nhầm xen giữa những lượt đăng nhập thành công.
- **Mong đợi** — Sau lượt xác thực thành công, bộ đếm lỗi của email và IP đang dùng đều được xóa.
- **Thực tế** — Chỉ xóa khóa email + IP. Khóa cấp email vẫn tăng kể cả khi đăng nhập đúng, có thể khiến tài khoản hợp lệ nhận 429.
- **Đã sửa** — Xóa cả hai khóa sau khi đã kiểm trạng thái, xác thực và cấp phiên thành công. Kiểm riêng hai khóa trong test.

### P1 — Điện thoại có mục tiêu chung nhưng không có thao tác đóng góp

- **Bằng chứng** — `apps/web/src/components/PhoneEventsCard.tsx:13–64`, `apps/api/src/modules/events/events.controller.ts:62–79`, `apps/api/src/modules/events/events.service.ts:343–399`.
- **Tái hiện** — Mở Điện thoại → Sự Kiện trong pha mở đóng góp, có nông sản trong túi và đủ cấp.
- **Mong đợi** — Chọn nông sản, số lượng và gửi vào mục tiêu chung. Túi và tổng đóng góp cập nhật theo server.
- **Thực tế** — Card chỉ in tiến độ. Không có form gọi route đóng góp.
- **Đã sửa** — Card dùng giới hạn và điều kiện cấp của server, gộp các chồng cùng nông sản trong túi, gửi theo Idempotency-Key và làm mới HUD. API tiếp tục kiểm trạng thái, cấp, túi và hạn mức trong transaction.

### P1 — Thử lại trang phục có thể ghi đè màu đã lưu

- **Bằng chứng** — `apps/web/src/app/create/page.tsx:77–86,107–110,130–133`, `apps/web/src/components/TailorPanel.tsx:82–94,106–114`, `apps/api/src/modules/character/character.service.ts:23–29,114–124,167–173`.
- **Tái hiện** — Lưu màu tùy chỉnh cho một preset hỗ trợ đổi màu, chọn sang bộ khác rồi chọn lại và bấm mặc.
- **Mong đợi** — Gương thử hiện màu đã lưu của đúng preset, chỉ ghi đè khi chọn màu mới.
- **Thực tế** — Hai nơi thử đồ luôn thay màu bằng bảng mặc định khi bấm thẻ, dù DB giữ màu cũ. Nút mặc ghi lại bảng mặc định.
- **Đã sửa** — Hồ sơ trả thêm màu đã lưu theo preset. Hai màn ưu tiên bảng màu đó và không thay bản nháp khi bấm lại thẻ đang chọn. Bộ không hỗ trợ đổi màu tiếp tục lấy màu gốc.

### P1 — Đánh dấu thông báo vận hành có thể làm hỏng HUD nếu trình duyệt chặn lưu trữ

- **Bằng chứng** — `apps/web/src/hooks/use-ops-announcements.ts:10–15,43–51`, `apps/web/src/app/play/page.tsx:588–592,909–918`.
- **Tái hiện** — Mở chuông hoặc bấm «Đã xem» ở một trình duyệt có quyền đọc nhưng chặn ghi localStorage.
- **Mong đợi** — Thông báo vẫn được đánh dấu trong phiên đang mở, trang tiếp tục hoạt động.
- **Thực tế** — Lệnh ghi đồng bộ ném lỗi trong cập nhật state của HUD.
- **Đã sửa** — Bắt lỗi riêng khi ghi. State trong phiên vẫn cập nhật, ID được lưu qua lần mở lại nếu trình duyệt cho phép.

### P2 — Banner tồn tại lâu hơn thời lượng ghi trong nhật ký cập nhật

- **Bằng chứng** — `apps/web/src/app/play/page.tsx:909–920`, `apps/web/src/hooks/use-ops-announcements.ts:55–56`, mục 05/12 trong `apps/web/src/lib/whats-new.ts`.
- **Tái hiện** — Để một thông báo vận hành có thời hạn nhiều phút chưa đọc và mở game quá một phút.
- **Mong đợi** — Banner ẩn sau khoảng một phút và thông báo vẫn ở trong chuông nếu chưa đọc, theo mô tả cập nhật.
- **Thực tế** — Banner dựa vào thông báo đang hiệu lực chưa đọc, nên có thể hiện suốt thời hạn công bố.

### P2 — Bảng Web Push lấy trạng thái của thiết bị thay vì của tài khoản

- **Bằng chứng** — `apps/web/src/components/notifications/NotificationSettings.tsx:62–80,118–150`.
- **Tái hiện** — Dùng cùng một trình duyệt đã đăng ký Web Push, chuyển tài khoản và mở cài đặt.
- **Mong đợi** — Nút phản ánh đăng ký của tài khoản đang xem.
- **Thực tế** — Sự tồn tại của subscription trong trình duyệt được dùng làm trạng thái «đã bật». Cần xác nhận quy tắc chuyển hoặc giữ đăng ký giữa tài khoản và thiết bị trước khi sửa thiết lập Push.

### P2 — Diễn giải trần ăn khi chỉ hồi No bụng chưa thống nhất

- **Bằng chứng** — Cẩm Nang 27, mục «Cơ chế Ăn Uống & Hồi Phục». `packages/game-config/src/food.ts:53–72`, `apps/api/src/common/food.ts:54–65`.
- **Tái hiện** — Đối chiếu một bữa khi Thể lực đầy và No bụng còn thiếu với phần trần hằng ngày trên HUD.
- **Mong đợi** — Wiki nói rõ trần đếm Thể lực thực hồi hay tính thêm bữa chỉ hồi No bụng.
- **Thực tế** — Server áp cooldown và từ chối nếu trần đã hết, nhưng bộ đếm chỉ tăng khi thực hồi Thể lực. Wiki cũng có đoạn ghi bữa chỉ hồi No bụng vẫn tính vào trần. Giữ công thức hiện tại để chờ quyết định nội dung.

### P2 — Tên danh hiệu chưa có catalog có thể mất ở hồ sơ

- **Bằng chứng** — `apps/api/src/modules/retention/retention.service.ts:305–317`, `apps/api/src/modules/character/character.service.ts:71–75`, `apps/api/src/modules/account/account.service.ts:142–149`.
- **Tái hiện** — Chọn một danh hiệu đã sở hữu có mã chưa được đưa vào bảng tên chung.
- **Mong đợi** — Bộ chọn, hồ sơ và HUD nhất quán khi hiển thị danh hiệu.
- **Thực tế** — Bộ chọn có tên thay thế dựa trên mã. Hồ sơ chỉ lấy tên trong cấu hình hoặc bộ mặc định, nên ô danh hiệu có thể trống. Tên «Cư Dân Đầu Tiên» đã có trong catalog mặc định.

### Đã kiểm, ổn

- Login dùng `CF-Connecting-IP` với fallback `req.ip`. Zod pipe của ba POST có DTO gắn tại `@Body`, không chạy qua tham số IP. Bộ đếm sai được tăng trước kiểm tra mật khẩu. Chưa kiểm cấu hình ingress ngoài repo.
- Đổi mật khẩu kiểm mật khẩu cũ, khóa ghi bằng điều kiện hash hiện tại và tạo SID mới. JWT và refresh từ phiên cũ bị từ chối. Cookie refresh vẫn httpOnly, access token giữ trong bộ nhớ.
- Khởi tạo chỉ chấp nhận preset gốc phù hợp. Mua preset kiểm cấp, tương thích, sở hữu và ledger. Đổi bộ dùng transaction và cooldown theo config.
- Bộ chọn danh hiệu đã nối với danh sách sở hữu. Feed cá nhân đã có retry, mark-read giới hạn theo người chơi, ID hoặc thời điểm, lấy dữ liệu cùng snapshot với số chưa đọc.
- Sự kiện kiểm thời gian, config và điều kiện ở server. Nhận, đóng góp, đổi quà có biên nhận DB theo thao tác và Idempotency-Key. Worker quyết toán vé và gửi thưởng đạt mốc theo khóa riêng từng lịch.
- Hồ sơ và HUD dùng Thể lực đã hồi, trần và cooldown ngày game. Nhu cầu trừ theo việc làm, có sàn, nguồn Tâm trạng có cấp mở và giới hạn. Không đổi công thức hoặc số đã chốt.
