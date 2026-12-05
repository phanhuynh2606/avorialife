# Soát trồng cây và cây ăn quả

**Kết quả: 1 P0 · 3 P1 · 2 P2.** Bằng chứng dẫn theo commit trước sửa `11f096d`. Các thứ tự race dưới đây được suy ra từ lock và điều kiện ghi của Prisma/PostgreSQL.

## P0

### Gieo đồng thời dùng lại số dư cũ của chồng hạt

- **Bằng chứng** — `apps/api/src/modules/farming/repositories/prisma-farming.repository.ts:130–190`, `apps/api/src/common/player-state.ts:27–34,176–195`, `apps/api/src/common/inventory.ts:165–190`.
- **Tái hiện** — Hai tab gieo ở nhiều ô khác nhau trong lúc túi chỉ còn một chồng ít hạt. Thứ tự lỗi xảy ra khi các lần gieo đều đọc chồng cũ trước khi bất kỳ lần nào ghi.
- **Mong đợi** — Số cây gieo được tối đa bằng số hạt sở hữu. Khi hết hạt, ô và Thể lực giữ nguyên cho thao tác bị từ chối.
- **Thực tế** — Nhánh chồng nhiều hơn một hạt dùng `decrement` theo ID sau đọc không khóa. Nhiều lượt nối tiếp trên cùng chồng vẫn đi qua nhánh này khi chồng đã hết. Có thể sinh cây vượt số hạt, chồng âm hoặc transaction cạnh tranh khóa với luồng khác.
- **Đã sửa** — Dùng `removeInventoryItem` để khóa dòng người chơi trước khi đọc chồng, cùng thứ tự khóa với các luồng túi. Thiếu hạt rollback như các lần trừ vật phẩm khác.

## P1

### Nhổ từ thẻ cũ có thể mất cây vừa gieo

- **Bằng chứng** — `apps/web/src/components/PlotPanel.tsx:64–79,209–224`, `apps/api/src/modules/farming/farming.controller.ts:139–150`, `packages/domain/src/farming.ts:538–588`.
- **Tái hiện** — Tab A mở xác nhận nhổ. Tab B nhổ và gieo vụ khác ở cùng ô. Tab A xác nhận trên dữ liệu cũ.
- **Mong đợi** — Server từ chối vì vụ đã đổi.
- **Thực tế** — Client chỉ gửi số ô và `uproot`. Use case đọc và xác nhận vụ mới, rồi trừ Thể lực và xóa cây mới. CAS chỉ bảo vệ từ lúc server vừa đọc.
- **Đã sửa** — Request nhổ/cuốc gửi `plantedAt` đã hiển thị. Use case kiểm tra đúng vụ trước khi tính phí, repository tiếp tục CAS lúc ghi. Test domain mô phỏng cùng ô với vụ khác.

### Thu hoạch có thể áp sản lượng phạt dù sâu/cỏ vừa được xử lý hợp lệ

- **Bằng chứng** — `packages/domain/src/farming.ts:305–350,443–467`, `apps/api/src/modules/farming/repositories/prisma-farming.repository.ts:241–267,342–354`.
- **Tái hiện** — Một lượt chăm được xác thực ngay trước khi cây chín, lượt thu đọc trạng thái ngay sau khi chín, rồi lượt chăm commit trước khi lượt thu ghi.
- **Mong đợi** — Lượt thu dùng trạng thái đã xử lý sâu/cỏ, hoặc yêu cầu thử lại để tính lại sản lượng.
- **Thực tế** — Sản lượng tính theo sâu/cỏ đọc lúc đầu. CAS kiểm thời điểm gieo, hạn chín và số bị vặt nhưng chưa kiểm sâu/cỏ. Lượt thu có thể commit với mất sản lượng.
- **Đã sửa** — CAS thu kiểm cả hai cờ đã đọc. Khi một cờ đổi, rollback đợt thu để lần tiếp theo tính lại theo dữ liệu mới.

### Ô đã làm trong lô có thể mất tiến độ nhiệm vụ

- **Bằng chứng** — `packages/domain/src/farming/batch.ts:39–42,78–119`, `apps/api/src/modules/farming/farming.controller.ts:195–217`.
- **Tái hiện** — Một ô commit thành công, rồi công đoạn xử lý ô sau gặp lỗi hệ thống.
- **Mong đợi** — Ô đã thực hiện có tiến độ nhiệm vụ tương ứng, dù cả lô chưa xong.
- **Thực tế** — Controller chỉ ghi nhiệm vụ khi toàn bộ use case lô trả kết quả. Lỗi giữa lô bỏ qua bước đó cho cả các ô đã ghi.
- **Đã sửa** — Ghi nhiệm vụ cùng transaction của từng ô. Làm tay và chạy lô đi chung đường ghi, nên lỗi ở ô sau không làm mất tiến độ của ô trước.

## P2

### Thông báo lô có thể hiện số ô còn lại âm

- **Bằng chứng** — `apps/web/src/components/BatchBar.tsx:44–52,69–94`, `packages/domain/src/farming/batch.ts:52–77`.
- **Tái hiện** — Để một ô khác vừa chín, hoặc vừa giải phóng từ tab còn lại, sau khi UI chọn danh sách nhưng trước khi server bắt đầu lô.
- **Mong đợi** — Toast tóm tắt theo tập ô server thực sự xử lý hoặc xác nhận.
- **Thực tế** — Số hoàn thành nguồn là server, số mục tiêu nguồn là client cũ. Khi server đã làm nhiều ô hơn, `left` có thể âm và không mô tả kết quả đúng. Các mutation bên server vẫn xác thực từng ô.

### Báo thất bại khi một phần lô đã commit và công đoạn sau lỗi hệ thống

- **Bằng chứng** — `packages/domain/src/farming/batch.ts:39–42,78–119`, `apps/api/src/modules/farming/farming.controller.ts:185–219`, `apps/web/src/components/BatchBar.tsx:91–99`.
- **Tái hiện** — Một vài ô trong lô hoàn thành, sau đó DB gián đoạn trước khi xong ô tiếp theo.
- **Mong đợi** — Người chơi thấy các ô đã xử lý và trạng thái phần còn lại.
- **Thực tế** — Lỗi hệ thống trả lỗi chung dù một số ô đã commit. UI tải lại vườn nhưng không hiện biên nhận từng ô. Cần biên nhận bền vững theo lô nếu muốn khôi phục kết quả qua lỗi tiến trình hoặc sau TTL Redis.

## Đã kiểm, ổn

- Gieo dùng cấp mở, mùa, hạt, Thể lực và thời gian từ server/config. Thu bảo toàn version cây lúc gieo và giá NPC theo config hiện hành, giữ phần sản lượng tối thiểu theo luật.
- Tưới/bắt sâu/làm cỏ và bón phân kiểm cờ theo vụ, xử lý mưa/nắng qua version thời tiết. Khi CAS thất bại, không mất phân, Thể lực hoặc XP. Khai hoang kiểm trần theo cấp, thứ tự ô và ledger theo ID ô. Một transaction xử lý Xu, Thể lực và ô mới.
- Lô kiểm cấp bằng `care.batchUnlockLevel`, xử lý nhiều việc chăm theo thứ tự trên mỗi ô và dừng khi thiếu tài nguyên. Lỗi nghiệp vụ trả số ô đã thực hiện. Client đồng bộ lại vườn, ví/Thể lực và badge sau yêu cầu.
- Mua cây giống Táo/Cam kiểm cấp, ledger và slot duy nhất. Thu quả lấy khóa người chơi, chỉ ghi nếu mốc chín còn khớp, trừ Thể lực và thêm đồ trong một transaction. Đào Khế kiểm bốn trang, xác nhận một lần bằng tiến độ duy nhất và ledger theo nhiệm vụ.
- Kiểm tra logic từ PlotPanel, TreePanel và BatchBar qua API, domain, transaction, `useFarm` và `refreshAll`. Không đổi luật hoặc số đang publish.
