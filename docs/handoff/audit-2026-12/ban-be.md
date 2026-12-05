# Bạn bè và xã hội

**Kết quả đợt 2: 0 P0 · 5 P1 · 2 P2.** Dòng tham chiếu theo HEAD `main` trước sửa `5f51b65`. Đối chiếu Cẩm Nang 27, mục C.6 và C.9, với config trong repo. Các thứ tự song song dựa trên đọc code và test không cần PostgreSQL.

## P1

### Thử lại khi mất phản hồi có thể tặng quà lần hai

- **Bằng chứng** — `apps/web/src/components/FriendsPanel.tsx:162–185`, `apps/api/src/modules/social/social.controller.ts:115–122`, `apps/api/src/modules/social/social.service.ts:439–504`.
- **Tái hiện** — Tặng nông sản khi còn hạn mức. Lượt gửi đã commit nhưng kết nối mất trước khi nhận kết quả. Giữ nguyên món, số lượng và người nhận rồi thử lại.
- **Mong đợi** — Một lần xác nhận gửi chỉ trừ một phần quà và tạo một thư.
- **Thực tế** — Mỗi POST hợp lệ đều trừ túi, tạo thư và cộng tiến độ. Khóa hai người bảo vệ hạn mức, nhưng không phân biệt được lần gửi và lần thử lại.
- **Đã sửa** — UI gửi lại Idempotency-Key cho cùng thao tác. API dùng dedupe key của thư làm biên nhận bền vững, kiểm tra dưới khóa trước khi trừ đồ. Tab bản cũ vẫn gửi được nếu thiếu header.

### Cảnh thăm vườn bỏ cây Táo/Cam và hiện sai lứa Khế

- **Bằng chứng** — `apps/api/src/modules/social/social.service.ts:273–332`, `apps/web/src/hooks/use-farm.ts:26–29`, `packages/game-client/src/farm/FarmLayer.tsx:69–112`.
- **Tái hiện** — Thăm vườn đã mua Táo hoặc Cam, hoặc vườn có Khế vừa thu xong.
- **Mong đợi** — Khách thấy cây của chủ vườn, với lứa quả đang chín hoặc đang lớn. Cây đang có quả dùng đường vặt trong cảnh.
- **Thực tế** — Visit không trả cây và client gửi mảng rỗng vào cảnh. Táo/Cam không xuất hiện, Khế rơi về hình mặc định có quả.
- **Đã sửa** — Dùng cùng phép đọc cây với vườn nhà để lấy trạng thái. Lượt thăm chỉ đọc các slot của chủ, không khởi tạo cây thay họ.

### Thẻ vườn cũ có thể chăm hoặc vặt nhầm vụ mới

- **Bằng chứng** — `apps/web/src/components/PlotPanel.tsx:50–56,64–87,166–168`, `apps/web/src/app/play/page.tsx:356–366`, `apps/api/src/modules/social/social.service.ts:336–388`, `apps/api/src/modules/social/steal.service.ts:112–144,165–252`.
- **Tái hiện** — Giữ thẻ hoặc cảnh vườn cũ trong một tab. Trong lúc đó, chủ đổi vụ ở cùng ô hoặc thu rồi để cây quả sang lứa mới. Sau đó thực hiện thao tác từ dữ liệu cũ.
- **Mong đợi** — Server xác nhận đúng vụ đã chọn trước khi trừ Thể lực và xét thưởng/phạt.
- **Thực tế** — Request chỉ định vị trí. Server đọc vụ hiện hành và vẫn có thể xử lý vụ khác khi đủ điều kiện.
- **Đã sửa** — Client mới gửi mốc gieo hoặc mốc lứa quả. Server so mốc trong transaction và từ chối khi dữ liệu lệch. Các trường bổ sung vẫn là tùy chọn để tương thích với tab cũ.

### Thao tác chờ qua nửa đêm có thể tính lệch hạn mức

- **Bằng chứng** — `apps/api/src/modules/social/steal.service.ts:58–66,87–110,145–151,282–296`, `apps/api/src/modules/social/social.service.ts:104–119,420–433,459–494`. `FarmInteraction.createdAt` mặc định theo thời điểm bắt đầu transaction PostgreSQL.
- **Tái hiện** — Một lượt tim, tặng hay vặt bắt đầu ngay trước 00:00 giờ Việt Nam và chờ khóa hai người cho tới sau 00:00.
- **Mong đợi** — Đếm giới hạn, ghi log và tính chặn/XP theo cùng ngày xử lý đã chốt sau khi có khóa.
- **Thực tế** — Vặt lấy ngày trước lúc chờ khóa. Tim và quà có thể đếm theo JavaScript sau khóa nhưng DB mặc định ghi log ngày cũ. Một số lượt hoặc phần phạt/XP có thể không được tính đúng ngày.
- **Đã sửa** — Chốt một `now` sau khóa và dùng cho giới hạn, log, tiến độ hoặc phần thưởng liên quan. Test đưa đồng hồ qua nửa đêm lúc lấy khóa.

### Chia tiền phạt làm tròn tỉ lệ trước khi chia

- **Bằng chứng** — `apps/api/src/modules/social/steal.service.ts:272–321`, `packages/game-config/src/config.ts:577–581`.
- **Tái hiện** — Kiểm tra một lượt chó bắt với ví đủ 200 Xu và tỉ lệ trả chủ vườn đã publish là 0,335.
- **Mong đợi** — Chủ nhận 67 Xu, đốt 133 Xu, tổng trừ 200 Xu.
- **Thực tế** — Tỉ lệ bị làm tròn thành 0,34 trước khi nhân. Chủ nhận 68 Xu và đốt 132 Xu.
- **Đã sửa** — Nhân theo tỉ lệ Published bằng Decimal và chỉ làm tròn xuống ở số Xu của chủ vườn. Phần còn lại được đốt như trước.

## P2

### Toast thả tim báo đủ điểm thân khi cặp đã chạm trần

- **Bằng chứng** — `apps/web/src/components/FriendsPanel.tsx:146–158`, `apps/api/src/modules/marriage/marriage-progress.ts:30–49`.
- **Tái hiện** — Tích gần đủ hoặc đủ điểm thân mật của cặp trong ngày, rồi thả tim lần đầu cho vườn đó.
- **Mong đợi** — Toast báo số điểm thực cộng hoặc chỉ báo đã thả tim nếu không biết số.
- **Thực tế** — UI luôn lấy giá trị tim trong config mặc định. Thanh thân mật tải lại theo dữ liệu đúng.

### Cảnh đang thăm vẫn giữ ảnh chụp cũ khi bị chặn

- **Bằng chứng** — `apps/web/src/hooks/use-farm.ts:73–77`, `apps/api/src/modules/social/social.service.ts:79–92,273–285`.
- **Tái hiện** — Chủ chặn khách khi khách vẫn đang ở trong cảnh vườn, rồi lần tải nền nhận 403.
- **Mong đợi** — Khách thấy thông báo và cảnh rời khỏi vườn đã mất quyền xem.
- **Thực tế** — Hook bỏ lỗi và giữ ảnh chụp đã tải. Server từ chối các lần đọc hoặc tương tác tiếp theo.

## Đã kiểm, ổn

- Kết bạn chéo, chấp nhận và chặn lấy khóa hai người theo thứ tự ổn định. Hạn bạn áp cho cả hai phía trước khi chấp nhận. Hủy hoặc chặn xóa đúng quan hệ.
- Thăm kiểm cấp và chặn, ghi một lượt theo cặp và ngày. Ảnh chụp trả cấp nhà và cây trồng, không trả ví hoặc Thể lực của chủ. Giúp vườn kiểm quan hệ, cấp và giới hạn, trừ Thể lực người giúp. Trường hợp bạn đời dùng quy tắc riêng đã có.
- Tim, giúp, tặng và thăm ghi thân mật theo trần cặp/ngày. Quà kiểm nông sản, lượng trong túi, giới hạn gửi/nhận và ghi thư trong transaction trừ đồ.
- Vặt kiểm hai người đủ cấp, cây đã chín, block, bạn đời, trần theo mùa vụ, ngày và vườn. Chó còn no mới bắt. Phạt không vượt ví, XP chủ có giới hạn, nhật ký thấy lượt vặt hoặc bị bắt.
- Giao diện làm mới dữ liệu túi/HUD sau gửi quà thành công ngay cả khi lần tải lại danh sách bạn lỗi. Dữ liệu phía khách đọc qua `useFarm` và cập nhật cảnh qua bridge.
