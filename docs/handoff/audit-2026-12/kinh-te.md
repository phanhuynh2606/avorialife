# Soát kinh tế

**Kết quả: 1 P0 · 7 P1 · 3 P2.** P0/P1 có bản sửa và test hồi quy. Bằng chứng dẫn theo commit trước sửa `11f096d`. Kịch bản song song dựa trên đọc code và test không cần PostgreSQL.

## P0

### Hủy quầy trong lúc bán một phần có thể hoàn dư hàng

- **Bằng chứng** — `apps/api/src/modules/market/market.service.ts:68–112,232–242,283–315`. Mua lấy khóa người bán, nhưng hủy và quét hết hạn đọc số dư quầy trước khi có khóa đó. Điều kiện đóng chỉ kiểm tra `ACTIVE`, trạng thái vẫn giữ nguyên khi vừa bán một phần.
- **Tái hiện** — Người mua mua một phần đúng lúc người bán hủy quầy. Trong thứ tự DB lỗi, lần hủy đọc trước khi lượt mua commit và ghi sau khi lượt mua commit.
- **Mong đợi** — Người mua nhận phần mua, người bán nhận thư đúng phần tồn.
- **Thực tế** — Thư dùng số lượng đã đọc trước lúc bán, nên tổng vật phẩm sau giao dịch tăng.
- **Đã sửa** — Cả hủy lẫn quét hết hạn lấy khóa dòng người bán trước khi đọc, giống lượt mua. Test kiểm thứ tự khóa và đọc số hàng hoàn.

## P1

### Hàng trao tay ở Chợ Trời ghi đè giá bán NPC

- **Bằng chứng** — `apps/api/src/modules/market/market.service.ts:212–220,343–352`, `apps/api/src/common/inventory.ts:29–44`.
- **Tái hiện** — Treo quầy, giá NPC đổi theo config và định nghĩa vật phẩm được cập nhật, rồi người khác mua từ quầy cũ.
- **Mong đợi** — Giao dịch theo giá đã treo. Giá bán NPC của vật phẩm tiếp tục theo bảng giá hiện hành.
- **Thực tế** — Giá NPC tại thời điểm treo được ghi lại vào định nghĩa toàn server khi người mua nhận hàng.
- **Đã sửa** — Luồng trao tay không cập nhật giá NPC. Helper giữ giá hiện có khi caller không truyền giá, chỉ mặc định 0 cho vật phẩm mới.

### Tab Bếp cũ có thể nhận hoặc hủy nhầm món

- **Bằng chứng** — `apps/web/src/components/KitchenPanel.tsx:81–99`, `apps/api/src/modules/kitchen/kitchen.service.ts:169–248,263–269`, `packages/contracts/src/index.ts:433`.
- **Tái hiện** — Mở Bếp ở hai tab. Dùng tab B thu hoặc hủy món cũ rồi bắt đầu món khác ở cùng lò. Bấm nhận hoặc hủy trên thẻ cũ trong tab A khi món mới đủ điều kiện của nút đó.
- **Mong đợi** — Server chỉ xử lý công việc nấu đang hiển thị trên thẻ đã bấm.
- **Thực tế** — Số lò xác định món mới. Khóa dòng chỉ tuần tự hóa các request, không xác nhận món người chơi chọn.
- **Đã sửa** — GET kèm `jobId`, POST nhận/hủy xác minh cả số lò và `jobId` dưới khóa. Bảng tải lại khi nhận 409.

### Tab túi cũ có thể cất hoặc lấy nhầm chồng

- **Bằng chứng** — `apps/web/src/components/InventoryPanel.tsx:127–146`, `apps/api/src/modules/inventory/inventory.service.ts:178–234`.
- **Tái hiện** — Mở túi đồ ở hai tab, chuyển đồ trong tab B làm kết quả ở ô nguồn hoặc ô đích khác đi, rồi bấm cất/lấy trên thẻ ở tab A.
- **Mong đợi** — Hiện lỗi dữ liệu đã đổi, giữ nguyên túi và rương.
- **Thực tế** — API chỉ có hai số ô nên có thể lấy đồ thay thế từ ô nguồn hoặc vô tình đổi chỗ với đồ mới ở ô đích.
- **Đã sửa** — Đối chiếu ID chồng nguồn và đích dưới khóa người chơi. UI tải lại cả khi server từ chối.

### Gộp vào chồng cũ vượt maxStack chuyển đồ theo chiều ngược

- **Bằng chứng** — `apps/api/src/common/inventory.ts:39–43`, `apps/api/src/modules/inventory/inventory.service.ts:206–224`.
- **Tái hiện** — Dùng chồng đích còn số lượng lớn hơn maxStack mới sau khi Admin hạ trần. Thử chuyển một chồng cùng loại sang đó.
- **Mong đợi** — Chồng đích hết chỗ, không chuyển đơn vị nào.
- **Thực tế** — Phép trừ sức chứa trả số âm. Hai phép ghi số lượng chuyển hàng từ đích về nguồn và có thể làm nguồn vượt trần.
- **Đã sửa** — Chặn số lượng chuyển âm và bỏ cả hai lần ghi khi chồng đích không còn chỗ.

### Phiếu Nghỉ trong rương không được tính vào giới hạn sở hữu

- **Bằng chứng** — `apps/api/src/modules/mail/mail.service.ts:184–199`, `apps/api/src/modules/quest/quest.service.ts:893–904`, `apps/api/src/common/inventory.ts:148–162`. Notion 27 quy định giữ tối đa 3 Phiếu Nghỉ, cả qua Hộp thư.
- **Tái hiện** — Người chơi đã có đủ Phiếu Nghỉ gồm số để trong túi và rương, sau đó nhận phần thưởng có thêm phiếu.
- **Mong đợi** — Tổng phiếu giữ nguyên ở mức trần, phần vượt từ thư vẫn chờ.
- **Thực tế** — Hai luồng cấp phiếu chỉ đếm kho `INVENTORY`.
- **Đã sửa** — Hai nơi kiểm tra sức chứa phiếu tính cả rương trong transaction. Tự dùng phiếu vẫn lấy từ túi.

### Đổi mã có thể phát quà sau khi Admin đã tắt mã

- **Bằng chứng** — `apps/api/src/modules/giftcode/giftcode.service.ts:103–146`, `apps/api/src/modules/admin/admin.service.ts:852–874`.
- **Tái hiện** — Admin tắt giftcode khi yêu cầu đổi đang xử lý. Lần tắt commit xen giữa lần đọc trạng thái mã và lần lấy lượt.
- **Mong đợi** — Nếu lần tắt thắng ở lần ghi DB, yêu cầu đổi không tạo thư.
- **Thực tế** — Ghi lấy lượt chỉ phụ thuộc vào ID và lượt còn lại. Khóa người chơi không khóa dòng giftcode.
- **Đã sửa** — Ghi tăng lượt đòi hỏi mã còn bật. Nhánh từ chối đọc lại trạng thái để báo đúng lý do.

### Mất biên nhận sau commit có thể khiến giao dịch được thử lại với key mới

- **Bằng chứng** — `apps/api/src/common/idempotency.ts:31–47`, `apps/web/src/hooks/use-panel-action.ts:13–28`, `apps/web/src/lib/api.ts:58–72,137–149`.
- **Tái hiện** — Sau một lượt mua/nấu thành công, kết nối lỗi khi ghi biên nhận Redis hoặc trình duyệt chỉ nhận header 200, thiếu phần thân. Thử lại trước khi trạng thái lần đầu hiện rõ.
- **Mong đợi** — Trả biên nhận đã commit nếu có, đồng thời giữ cùng key trong lúc kết quả chưa chắc chắn.
- **Thực tế** — Lỗi ghi biên nhận xóa giữ chỗ. Hook bỏ key khi gặp 5xx/409. Phản hồi 200 bị đứt có thể bị hiểu nhầm là kết quả đã nhận.
- **Đã sửa** — Trả kết quả đã commit dù ghi cache lỗi, giữ chỗ còn lại. Helper giữ key với lỗi 5xx, phản hồi bị đứt và mã 409 đang xử lý riêng.

## P2

### Sau mất phản hồi, giftcode đã đổi trông như một lần đổi lỗi

- **Bằng chứng** — `apps/web/src/components/GiftPanel.tsx:109–122`, `apps/api/src/modules/giftcode/giftcode.service.ts:113–148`.
- **Tái hiện** — Đổi mã thành công ở server nhưng mất phản hồi, rồi nhập lại mã.
- **Mong đợi** — Thông báo mã đã đổi và chỉ rõ kiểm tra Hộp thư.
- **Thực tế** — UI báo đã dùng mã và chỉ gọi đồng bộ HUD/chấm đỏ ở nhánh thành công. Thư đã được tạo một lần, vật phẩm nằm trong thư.

### Notion còn mô tả bậc nhà và giá món theo nhiều thời điểm

- **Bằng chứng** — Notion 27, đoạn «Bếp (ADR-038)» và phần config Published. `packages/game-config/src/cooking.ts:11–14`, `apps/api/src/modules/kitchen/kitchen.service.ts:186–198,251–260`.
- **Tái hiện** — So phần Bếp trong Wiki với catalog hiện hành và thử đối chiếu một món đã nấu trước khi giá bán được cập nhật.
- **Mong đợi** — Tài liệu hiện hành phân biệt rõ hướng mở rộng nhà cấp 4 và giá bán hiện hành với XP đã chốt khi nấu.
- **Thực tế** — Notion ghi nhà cấp 4 có 3 lò nhưng cũng ghi chưa mở. Bảng giá món hiện hành dùng config Published, trong khi đoạn cũ có ghi món giữ giá lúc bắt đầu nấu. Không đổi số gameplay.

### Quầy Bác Ba chưa ghi tiến độ «Mua hoặc bán ở Chợ Trời»

- **Bằng chứng** — `packages/game-config/src/quest.ts:257–263`, `apps/api/src/modules/market/market.service.ts:371–382,483–492`.
- **Tái hiện** — Mở nhiệm vụ ngày tương ứng và mua một món ở quầy NPC Bác Ba.
- **Mong đợi** — Nếu nhiệm vụ bao gồm cả quầy NPC, tiến độ tăng như nhãn trên bảng.
- **Thực tế** — Chỉ lượt mua quầy người chơi ghi `market_buy`. Cần PO xác nhận quầy NPC có tính hay cần ghi rõ «mua bán với người chơi» trong nhãn.

## Đã kiểm, ổn

- Shop kiểm cấp, mùa, khoảng mở và giới hạn suất. Ví, hạn mức và túi nằm trong transaction. Bữa ăn có điều kiện vị trí, ví và giới hạn dùng chung. Bán đọc đúng ID stack của người chơi trong túi.
- Chợ khóa hai người theo thứ tự ID khi mua. Kiểm số còn lại và hạn quầy trong ghi có điều kiện, trần lượt mua trong khóa, tiền và hàng cùng transaction.
- Bếp kiểm cấp, số lò, nguyên liệu và thời điểm chín. Khi túi đầy, transaction nhận món rollback và món vẫn chờ trong lò.
- Nhận một thư và nhận cả hộp đều giữ khóa người chơi. Ledger theo ID thư, đồ còn dư lưu lại, thư đã nhận dở giữ đến khi nhận hết. Khi tải thành công, HUD lấy Xu theo biên nhận và cập nhật chấm đỏ qua `refreshAll`.
- Giftcode khóa người chơi, ràng buộc một lần mỗi mã và cập nhật lượt còn lại có điều kiện trong cùng transaction gửi thư. Điều kiện cập nhật cũng kiểm tra mã còn bật để đồng bộ với thao tác tắt của Admin.
- Retry sau mất phản hồi hoặc 5xx giữ key ở các UI dùng helper. Redis không xóa giữ chỗ sau khi DB đã commit chỉ vì ghi cache lỗi. Biên nhận Redis giữ trong 60 giây. Sau TTL, các route có ledger vẫn có khóa bền vững cho cùng key, nhưng chưa có biên nhận PostgreSQL dùng chung cho thao tác chỉ đổi vật phẩm.
