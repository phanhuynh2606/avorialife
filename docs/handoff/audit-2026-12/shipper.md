# Shipper và đơn hàng

Kết quả soát code: **1 P0 · 3 P1 · 1 P2**. Bước tái hiện dưới đây được suy ra từ code.

## Giao nhầm đơn khi ô đã đổi nội dung

- **Mức:** P0.
- **Bằng chứng:** `apps/web/src/components/OrdersPanel.tsx:63`–`86` chỉ cập nhật đồng hồ sau khi tải bảng. Dòng 103–107 gửi `{ slot: order.slot }`. `apps/api/src/modules/orders/orders.controller.ts:27`–`37` chuyển slot vào service. `apps/api/src/modules/orders/orders.service.ts:210`–`219` tìm theo `playerId_day_slot` với ngày hiện tại, còn dòng 66–89 trừ vật phẩm của bản ghi vừa tìm. Reroll ghi đè tại cùng slot (dòng 129–143).
- **Tái hiện:** Mở bảng qua 00:00 giờ Việt Nam hoặc để bảng mở ở tab A rồi đổi cùng slot ở tab B. Nếu túi đủ hàng cho đơn mới, bấm **Giao** trên thẻ cũ ở tab A.
- **Mong đợi:** Giao đúng đơn hiển thị hoặc yêu cầu tải lại khi đơn đã đổi.
- **Thực tế:** Server có thể lấy hàng của đơn mới mà người chơi chưa thấy. Toast lấy Xu/XP của đơn cũ ở dòng 108.
- **Hướng sửa:** Gửi định danh đơn và phiên bản (hoặc lượt đổi) từ board, kiểm trong transaction rồi yêu cầu tải lại nếu lệch. Tải lại board khi ngày game đổi.

## Tải lại thất bại làm HUD hoàn thưởng của đơn đã giao

- **Mức:** P1.
- **Bằng chứng:** `apps/api/src/modules/orders/orders.service.ts:76`–`105` ghi hàng, Xu và XP trong transaction rồi trả biên nhận. `apps/web/src/components/OrdersPanel.tsx:101`–`113` cộng Xu trước, đưa cả POST và `await load()` vào cùng `try`. Nếu GET board hoặc inventory ở dòng 70–73 lỗi, `catch` gọi `onBalancePatch?.(-order.rewardXu)`. `onChanged()` nằm sau GET.
- **Tái hiện:** Giao đơn thành công, để lần tải lại bảng hoặc túi sau POST gặp lỗi.
- **Mong đợi:** Giữ biên nhận giao thành công và cho tải lại dữ liệu hiện tại.
- **Thực tế:** HUD trừ lại Xu hiển thị, panel có thể tiếp tục hiện đơn cũ. Xu đã ghi trong ledger.
- **Hướng sửa:** Dùng biên nhận server để cập nhật HUD và tách lỗi đồng bộ khỏi lỗi POST.

## Thử lại đổi đơn có thể mất thêm một lượt

- **Mức:** P1.
- **Bằng chứng:** `apps/web/src/components/OrdersPanel.tsx:120`–`140` tạo `crypto.randomUUID()` mỗi lần bấm. `apps/api/src/modules/orders/orders.service.ts:117`–`143` chống lặp theo key rồi tăng `rerolls` tại slot, khóa theo người chơi. `apps/api/src/common/idempotency.ts:31`–`42` chỉ replay khi key giống nhau.
- **Tái hiện:** Khi còn ít nhất hai lượt, để lần đổi đầu tiên được ghi nhưng phản hồi mất hoặc GET tải lại thất bại. Bấm lại nút đổi trên thẻ vẫn đang hiện.
- **Mong đợi:** Xác nhận lại lần đổi trước hoặc tải đơn mới trước khi cho xác nhận đổi tiếp.
- **Thực tế:** Yêu cầu mới có thể đổi tiếp và tốn lượt thứ hai.
- **Hướng sửa:** Giữ key trong thời gian kết quả POST chưa rõ. Cập nhật thẻ và số lượt từ biên nhận hoặc buộc tải lại trước khi đổi tiếp.

## Hồ sơ Shipper có API nâng hạng nhưng thiếu nút

- **Mức:** P1.
- **Bằng chứng:** `apps/web/src/components/ShipperPanel.tsx:165`–`172` hướng dẫn đến POI nâng hạng. Các action thực tế tại dòng 173–222 chỉ có đăng ký, nhận đồ và quay lại. `apps/web/src/components/play/CityPoiSheet.tsx:63`–`168` thiếu mục nâng hạng theo hồ sơ Shipper. API nhận `vehicleClass` ở `apps/api/src/modules/shipper/shipper.controller.ts:39`–`54`, kiểm bằng và phí trong `shipper.service.ts:526`–`527`, `:578`–`599`. Cấu hình mặc định là 500 Xu hạng Máy, 1.500 Xu hạng Ô tô tại `packages/game-config/src/shipper.ts:139`–`144`.
- **Tái hiện:** Với hồ sơ hạng Đạp và xe máy đã chọn, mở Shipper, đọc hướng dẫn và đến Văn phòng Phường để tìm chỗ nâng hạng.
- **Mong đợi:** Có thao tác nâng hạng, hiển thị điều kiện và phí tương ứng.
- **Thực tế:** Panel chỉ có hướng dẫn. Luồng nhận đơn bằng xe đó bị server chặn theo hạng.
- **Hướng sửa:** Nối action nâng hạng từ bảng Shipper hoặc đúng POI, lấy điều kiện và phí từ board/API.

## Thẻ đơn giữ số Xu niêm yết sau khi cước giảm

- **Mức:** P2.
- **Bằng chứng:** `apps/web/src/components/ShipperPanel.tsx:118`–`121` hiện tỷ lệ ở chân bảng, nhưng dòng 405–411 vẫn in `offer.rewardXu` và `offer.fastRewardXu` nguyên giá. `apps/api/src/modules/shipper/shipper.service.ts:375`–`382` áp tỷ lệ vào cước sau khi tách giá hàng. `packages/game-config/src/shipper.ts:141` đặt tỷ lệ 50% từ đơn 16 và 20% từ đơn 31.
- **Tái hiện:** Đã giao 15 đơn trong ngày, mở thẻ đơn thứ 16, so số Xu ở thẻ với biên nhận sau khi giao trong cùng ngày.
- **Mong đợi:** Thẻ hiện số Xu dự kiến sau giảm hoặc ghi rõ con số đang hiển thị là giá gốc.
- **Thực tế:** Số Xu trên thẻ cao hơn biên nhận. Tỷ lệ ở chân bảng cũng chưa đủ để tự tính nếu đơn có giá vốn hàng.
- **Hướng sửa:** Trả số Xu ước tính đã áp tỷ lệ từ API và ghi rõ số có thể đổi khi qua ngày.

## Đã kiểm, ổn

- Shipper kiểm xe, hạng và hạn trên server. Xác nhận đón/giao kiểm đúng cơ sở POI, khóa người chơi và chặn giao trước khi đón. Đơn hết hạn được cập nhật khi tải board, hook đặt lịch tải lại theo deadline.
- Giao Shipper trừ hàng, cộng Xu/XP/uy tín và lưu biên nhận theo key trong một transaction. Giao đơn ngày dùng ledger theo ID bản ghi và chặn bản ghi đã giao.
- Vitest từ gốc repo đã chạy `shipper.spec`, `shipper-content.spec`, `orders.spec`. Các case PostgreSQL và trình duyệt nằm ngoài lượt kiểm.
