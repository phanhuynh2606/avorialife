# Bang hội và hôn nhân

Kết quả soát code: **0 P0 · 1 P1 · 2 P2**. Bước tái hiện dưới đây được suy ra từ code.

## Nhận lời cầu hôn hết hạn trả về thành công

- **Mức:** P1.
- **Bằng chứng:** `apps/api/src/modules/marriage/marriage.service.ts:135`–`147` cho `accept` hết hạn đi chung nhánh `refundMarriageProposal(...); return;` với hủy/từ chối. `command()` trả `ok` sau callback ở dòng 445–453. `apps/web/src/components/MarriagePanel.tsx:96`–`111` xử lý như mutation thành công, tải lại, còn `marriage-state.ts:40`–`43` lọc lời hết hạn. Mặc định lời cầu hôn có hạn 72 giờ ở `packages/game-config/src/marriage.ts:52`.
- **Tái hiện:** Mở tab Hôn nhân của người nhận trước khi lời cầu hôn hết hạn. Bấm **Nhận lời** ngay sau mốc hết hạn, trước lần cập nhật 15 giây và trước khi worker kịp đóng lời đó.
- **Mong đợi:** Báo lời đã hết hạn và việc hoàn phí cho người gửi.
- **Thực tế:** API báo thành công, lời cầu hôn biến mất, hôn nhân chưa được xác nhận. Người nhận không biết lý do.
- **Hướng sửa:** Trả trạng thái hết hạn từ transaction đã hoàn tiền rồi hiển thị rõ; tránh ném lỗi bên trong transaction đã xử lý hoàn phí.

## Đơn vào Hợp tác xã đã duyệt nhưng bảng vẫn ghi “Đã gửi đơn”

- **Mức:** P2.
- **Bằng chứng:** `apps/api/src/modules/guild/guild.service.ts:411`–`433` tạo membership và xóa đơn khi duyệt. `apps/web/src/components/GuildPanel.tsx:105`–`149` chỉ tải khi tab, câu tìm hoặc kỳ đổi, hoặc khi tự thao tác; timer hiện tại chỉ cập nhật giờ ở tab Vườn. Dòng 212–214 dùng `setQuery(search.trim())`, nên bấm lại cùng từ khóa không tải. Dòng 243–254 vẫn đọc `row.applied` cũ. Tương tự, cờ khóa vào/lập HTX kiểm `!!status.leaveAvailableAt` ở dòng 155–156 và không tự mở khi hết hạn chờ.
- **Tái hiện:** Người A xin vào, giữ nguyên bảng và câu tìm. Người B duyệt từ tài khoản chủ nhiệm. Người A bấm **Tìm HTX** với từ khóa vừa dùng hoặc ô tìm trống. Trường hợp cùng nguyên nhân là để bảng mở qua mốc hết hạn chờ rời.
- **Mong đợi:** Tìm lại đọc trạng thái mới. Nút lập/vào HTX mở lại khi hạn chờ qua.
- **Thực tế:** Bảng tiếp tục báo “Đã gửi đơn” hoặc khóa sau hạn chờ. Đổi tab hoặc mở lại bảng khôi phục được trạng thái.
- **Hướng sửa:** Tải lại khi người chơi gửi form tìm, kể cả query không đổi. Thêm focus hoặc lịch tải lại theo hạn và trạng thái đang chờ.

## Lỗi tải túi đồ che luôn bảng hôn nhân

- **Mức:** P2.
- **Bằng chứng:** `apps/web/src/components/MarriagePanel.tsx:47`–`63` lấy hôn nhân rồi chờ API inventory trước khi `setData(state)`. Dòng 114–125 chỉ hiện lỗi/thử lại nếu chưa có `data`. Các thao tác ly hôn và tổ chức đời sống chung dùng API hôn nhân riêng; ly hôn không cần đọc inventory client, xử lý vật phẩm rương trong `apps/api/src/modules/marriage/marriage.service.ts:205`–`255`.
- **Tái hiện:** Đã kết hôn. Mở tab Hôn nhân trong lúc GET hôn nhân trả được nhưng GET inventory lỗi.
- **Mong đợi:** Vẫn xem được thông tin hôn nhân và thực hiện tác vụ độc lập. Báo lỗi riêng ở phần cần túi.
- **Thực tế:** Toàn bộ bảng dừng ở lỗi/thử lại, kể cả tác vụ không phụ thuộc túi.
- **Hướng sửa:** Cập nhật state hôn nhân ngay khi GET thành công; quản lý lỗi và retry inventory riêng trong phần nạp rương.

## Đã kiểm, ổn

- Lập HTX trừ phí cùng transaction tạo bang. API khóa bang khi duyệt và kiểm sức chứa, cấp, thời gian chờ. Chủ nhiệm có thành viên khác phải chuyển quyền trước khi rời.
- Cầu hôn đọc phí nhẫn từ config và khóa theo cặp. Đám cưới yêu cầu lời còn hạn đã nhận và cả hai có mặt ở công viên, rồi cập nhật hai người cùng transaction. Ly hôn trả vật phẩm rương theo người đã nạp qua thư và xóa liên kết của cả hai.
- Vitest từ gốc repo đã chạy `guild.test`, `marriage.spec`. Các case PostgreSQL, Redis và trình duyệt nằm ngoài lượt kiểm.

## Đợt 2 (05/12)

Mốc audit `234a103`. Phát hiện mới **0 P0 · 0 P1 · 3 P2**. Đã chạy lại các luồng giao dịch HTX và hôn nhân trên PostgreSQL, Redis local.

### P2 — HTX đã ngừng hoạt động vẫn có thể đứng trong Top 3

- **Bằng chứng** `apps/api/src/modules/guild/guild.service.ts:380–393,476–483` cho Chủ nhiệm cuối rời, giữ hàng HTX và điểm kỳ. `apps/api/src/modules/guild/guild-leaderboard.ts:28–36,90–99` xếp hạng theo điểm, không xét hội còn thành viên. `guild.service.ts:307–314` yêu cầu có membership mới nhận thưởng.
- **Tái hiện** Đưa một HTX vào Top 3, để thành viên cuối rời trước lúc nhận thưởng, rồi mở BXH và dùng HTX hạng kế tiếp thử nhận thưởng.
- **Mong đợi** Có quy tắc rõ ràng cho vị trí và thưởng của HTX đã ngừng hoạt động, kèm trạng thái tương ứng trên BXH.
- **Thực tế** Hội cũ vẫn chiếm vị trí. Hạng kế tiếp không thể nhận thay và hội cũ không có ai đủ quyền nhận. Chưa chốt việc có chuyển hạng hay giữ nguyên lịch sử kỳ.

### P2 — Người mới vào sau kỳ có thể nhận vinh danh của kỳ đã qua

- **Bằng chứng** `apps/api/src/modules/guild/guild-leaderboard.ts:100–115` lấy người nhận từ danh sách thành viên khi Chủ nhiệm bấm nhận. `apps/api/src/modules/guild/guild.service.ts:100–127` hiển thị bản ghi vinh danh theo danh sách đó.
- **Tái hiện** Kết thúc kỳ khi A là thành viên. A rời, B vào sau khi kết thúc kỳ, rồi Chủ nhiệm mới bấm nhận.
- **Mong đợi** Danh sách vinh danh dùng cùng một mốc rõ ràng, dù Chủ nhiệm nhận sớm hay muộn.
- **Thực tế** B được vinh danh và A không có bản ghi. Thời điểm bấm nhận thay đổi người được ghi nhận. Cần chốt tiêu chí theo thành viên tại lúc kết kỳ hay lúc nhận trước khi lưu lịch sử đủ điều kiện.

### P2 — Lời cầu hôn còn hạn vẫn hiện nút cưới sau khi đối phương đã cưới người khác

- **Bằng chứng** `apps/api/src/modules/marriage/marriage-state.ts:40–42,84–97` hiển thị đề nghị mở và còn hạn. `apps/web/src/components/MarriagePanel.tsx:498–522` dùng trạng thái đã nhận để hiện nút cưới. `apps/api/src/modules/marriage/marriage.service.ts:398–419` kiểm lại tình trạng của cả hai khi thực hiện.
- **Tái hiện** B nhận lời cầu hôn của A và C, rồi cưới A trước. C mở lại bảng Hôn nhân khi lời cầu hôn còn hạn.
- **Mong đợi** C thấy lễ cưới không thực hiện được, kèm trạng thái hoặc thao tác phù hợp với quy tắc hoàn nhẫn.
- **Thực tế** C vẫn thấy hướng dẫn ra công viên và nút tổ chức. API từ chối nên không phát sinh hôn nhân thứ hai. Lời còn lại có thể hủy hoặc chờ hết hạn để hoàn phí.

### Đã kiểm, ổn — Đợt 2

- Ba điểm đợt trước đã sửa. Nhận lời hết hạn trả trạng thái đã hoàn phí. Tìm cùng từ khóa tải lại HTX và hết hạn chờ tự mở nút. Lỗi túi chỉ ảnh hưởng phần gửi đồ vào Rương Tân Hôn.
- HTX khóa hội và kiểm membership lại khi duyệt, chuyển quyền, góp quỹ, chăm và thu hoạch. Thử nhận lặp được chặn theo kỳ. Phiên bản config lúc gieo giữ nguyên giá trị vụ, các phần chia được ghi Hộp thư cùng transaction.
- Cầu hôn và đám cưới khóa hai người theo thứ tự. Các luồng tranh nhau cưới chỉ tạo được một hôn nhân. Ngày game và lượt thưởng đôi đi qua transaction và ledger. Khi ly hôn, mỗi ô còn lại về đúng người gửi, giữ thư đến khi nhận. `guild.db.spec.ts`, `marriage.db.spec.ts`, `guild.test.ts` và `marriage.spec.ts` đã chạy qua. Chi tiết lệnh nằm trong [báo cáo Giải trí](cung-giai-tri.md#đợt-2-0512).
