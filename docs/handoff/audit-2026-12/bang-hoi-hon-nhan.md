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
