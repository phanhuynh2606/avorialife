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


## Đợt 2 (05/12, sau S2-05)

**Kết quả đợt 2: 1 P0 · 4 P1 · 1 P2.** Mốc kiểm là main `5f51b65`. Dòng dưới đây trỏ tới bản có sửa.

### P0

#### 1. Giao hoặc đổi nhầm đơn khi request thiếu phiên bản thẻ

- **Bằng chứng** — `packages/contracts/src/index.ts:441`, `apps/api/src/modules/orders/orders.controller.ts:27–55`, `apps/api/src/modules/orders/orders.service.ts:215–227`.
- **Tái hiện** — Gửi yêu cầu từ client cũ chỉ mang slot sau khi cùng ô đã đổi ở tab khác hoặc sang ngày mới. Bản kiểm tra hợp đồng cũ cho body thiếu phiên bản đi qua.
- **Mong đợi** — Server yêu cầu phiên bản thẻ đã xem trước khi giao hoặc đổi đơn.
- **Thực tế** — Client hiện hành gửi phiên bản, nhưng API cũ coi trường này là tùy chọn. Nếu thiếu, server xử lý bản ghi hiện tại ở slot, có thể trừ vật phẩm của đơn khác.
- **Đã sửa** — Bắt buộc phiên bản có nội dung ở hợp đồng chung của hai route. Client cũ phải tải lại trước khi thao tác. Test `orders-version.spec.ts`.

### P1

#### 2. Vừa chạy lại vẫn có thể xác nhận đã dừng

- **Bằng chứng** — `apps/api/src/modules/shipper/shipper-shift.ts:39–80`, `apps/realtime/src/server.ts:740–749`, `apps/realtime/src/shipper/runtime.ts:61–68`.
- **Tái hiện** — Dừng đủ 2 giây, chạy lại ngay sau mẫu định kỳ rồi xác nhận trước mẫu kế tiếp. Test dùng buffer đứng yên và sự kiện chuyển động cách mẫu cuối 100 ms.
- **Mong đợi** — Tốc độ đã tăng trở lại làm server từ chối chặng.
- **Thực tế** — API chỉ thấy buffer cũ và chấp nhận quãng đường đứng yên của cửa sổ trước.
- **Đã sửa** — Dùng mẫu chuyển động đã được gateway chấp nhận sau mẫu định kỳ. Redis giữ một mẫu bổ sung cho đơn đang chạy, dọn cùng buffer. Test `shipper.spec.ts` và `shipper-runtime.spec.ts`.

#### 3. Retry lệnh kết ca có thể kết ca mới

- **Bằng chứng** — `apps/api/src/modules/shipper/shipper.controller.ts:57–65`, `apps/api/src/modules/shipper/shipper.service.ts:94–106`, `apps/web/src/hooks/use-panel-action.ts:17–45`.
- **Tái hiện** — Kết ca A, mất phản hồi, mở ca B ở phiên khác rồi gửi lại lệnh kết ca A với cùng key.
- **Mong đợi** — Nhận lại biên nhận ca A và ca B tiếp tục.
- **Thực tế** — Endpoint bỏ qua key do panel gửi, nên retry tác động lên ca đang mở tại thời điểm nhận lần hai.
- **Đã sửa** — Dùng idempotency chung, tách thao tác bật và tắt. Test xác nhận retry ca A chỉ gọi cập nhật một lần.

#### 4. Đơn đã hết hạn vẫn có thể hiện dưới dạng đơn nhận được

- **Bằng chứng** — `apps/realtime/src/shipper/runtime.ts:100–128`, `apps/api/src/modules/shipper/shipper.service.ts:138–171,377–388,435–445`.
- **Tái hiện** — Nhận đơn từ bảng, đợi realtime chuyển đơn sang `EXPIRED`, mở bảng khi cache còn hạn.
- **Mong đợi** — Board sinh mã đơn mới vì mã cũ đã kết thúc.
- **Thực tế** — Realtime kết thúc đơn trước khi API đọc board, nên API không đi qua nhánh thấy đơn đang chạy đã hết hạn. Cache còn thẻ với mã đã dùng, bấm nhận bị từ chối.
- **Đã sửa** — Hủy hạn cache board trong cùng transaction kết thúc đơn ở realtime và khi API kết thúc theo deadline. Test `shipper-runtime.spec.ts` kiểm cả mã lý do và trường cache.

#### 5. Một bản ghi cũ không hợp lệ có thể cản phát lời mời cho các ca sau

- **Bằng chứng** — `apps/realtime/src/shipper/runtime.ts:33–41,164–194`.
- **Tái hiện** — Sau restart, bộ quét đọc presence không phải JSON của ca cũ đứng trước ca đang hoạt động. Tình trạng tương tự xảy ra nếu JSON của lời mời còn hạn không đúng schema.
- **Mong đợi** — Ca cũ được thu hồi nếu không có presence hợp lệ, các ca sau tiếp tục nhận lời mời.
- **Thực tế** — Lỗi parse thoát khỏi vòng lặp. Timer chạy lại nhưng đụng cùng bản ghi cho đến lần hết hạn hoặc hết TTL kế tiếp.
- **Đã sửa** — Coi presence hỏng là mất presence, bỏ phát payload hỏng và để bộ hết hạn xử lý theo deadline. Test restart bằng presence hợp lệ rồi chuyển sang dữ liệu hỏng.

### P2

#### 6. Restart đột ngột giữ báo cáo ca mở tới khi presence cũ hết TTL

- **Bằng chứng** — `apps/realtime/src/server.ts:66–68,410–425`, `apps/realtime/src/shipper/runtime.ts:164–180`.
- **Tái hiện** — Dừng tiến trình realtime đột ngột khi đang bật ca, khởi động lại khi người chơi chưa reconnect và Redis còn khóa presence.
- **Mong đợi** — Ca mồ côi được thu hồi ngay khi biết socket cũ đã mất.
- **Thực tế** — Presence cũ còn hợp lệ tới 60 giây. Tiến trình mới giữ ca trong khoảng này để tránh đóng nhầm ca do tiến trình khác quản lý. Ca không phát lời mời khi thiếu driver cục bộ. Sau TTL, quét thu hồi ca.
- **Hướng sửa** — Nếu cần kết ca ngay khi process chết, gắn heartbeat của tiến trình vào lượt vào phố. Test hiện tại xác nhận không kẹt vô hạn sau khi mất presence.

## Đã kiểm, ổn

- Đối chiếu cả board và lời mời khi hai yêu cầu nhận chạy song song. Hai đường cùng khóa Player, kiểm đơn đang chạy, và partial unique index là lớp bảo vệ cuối trong PostgreSQL. Test không DB mô phỏng ranh giới transaction. Đường timeout đổi đúng `EXPIRED/OFFER_TIMEOUT`, dùng cùng backoff với bỏ qua.
- Tắt ca và rời phố thu hồi lời mời, giữ đơn đã nhận. `RETURNING` kiểm điểm lấy và kết thúc `FAILED`; hủy ở nhánh này giữ nguyên lý do khách và không đặt cooldown. Server có đường chuyển cho khách/quán, còn nguồn tình huống NPC nằm ngoài lượt soát. Hủy khi bảo trì vẫn theo cấu hình đã publish.
- Fare tiers giữ tiền hoàn hàng và thưởng chuyến đầu, giảm phần cước và boa. Giao lại cùng `deliveryKey` đọc biên nhận đã lưu. Với đơn ngày, version đổi ở lần reroll và ngày mới, số lượt được kiểm trong lock của Player, GET tải lại lỗi không hoàn tiền HUD của POST đã thành công.
- Giới hạn kiểm tra: PostgreSQL thật và thao tác trình duyệt chưa chạy trong lượt này.
