# Nhiệm vụ và điểm danh — Đợt 2 (05/12/2026)

Mốc audit `80b3ab2`. Phát hiện **0 P0 · 5 P1 · 3 P2**. Các dẫn chứng lỗi dùng dòng ở mốc audit. Các mục đã tái hiện bằng test được ghi rõ bên dưới.

## P1

### Nhận thưởng còn dùng kết quả kiểm tra trước khi đổi nhiệm vụ

- **Bằng chứng** `apps/api/src/modules/quest/quest.service.ts:515–559` dựng bảng trước `lockPlayer`. Nhánh đổi ở dòng `455–504` có thể xóa nhiệm vụ rồi nhả khóa. Nhánh nhận dùng `upsert`, nên còn có thể tạo lại hàng vừa bị thay. `ensureDaily` ở dòng `139–174` và `ensureWeekly` ở dòng `663–710` cũng có caller tạo bộ ngoài khóa người chơi.
- **Tái hiện** Cho request nhận thưởng đọc hàng đã hoàn thành, rồi để request đổi nhiệm vụ đang giữ khóa commit trước lúc nhận tiếp tục. Với thưởng tổng, hàng thay thế chưa xong cũng làm điều kiện cũ mất hiệu lực.
- **Mong đợi** Chỉ thưởng nhiệm vụ đang thuộc bộ hiện hành và đủ điều kiện khi ghi. Lượt tạo bộ, đổi và nhận thưởng của cùng người chơi phải xếp hàng.
- **Thực tế** Request nhận có thể khôi phục mã đã đổi ở tiến độ 0 và vẫn cộng Xu. Tranh chấp lúc khởi tạo cùng lúc lên cấp cũng có thể để lại nhiều mã hơn cấu hình.
- **Đã sửa và kiểm tra** Khóa người chơi trước khi đọc/tạo bộ ngày hoặc tuần. `claim` kiểm tra điều kiện và ghi thưởng trong cùng transaction. Test `quest.spec.ts` mô phỏng lượt đổi commit đúng lúc khóa được cấp và kiểm ledger không ghi thưởng.

### Thưởng tổng hiện sẵn dù bộ nhiệm vụ ngày chưa đủ

- **Bằng chứng** `apps/api/src/modules/quest/quest.service.ts:330–334` dùng `every` trên bộ được chọn. `packages/game-config/src/quest.ts:893–913` có thể trả bộ ngắn khi thiếu nhiệm vụ phù hợp cấp hoặc các mục bị tắt.
- **Tái hiện** Dùng config Published có `dailyPerDay = 4` nhưng cấp hiện tại chưa có mục đủ điều kiện. Mở bảng hoặc gửi yêu cầu nhận thưởng tổng.
- **Mong đợi** Chỉ nhận thưởng tổng khi đủ số nhiệm vụ theo config và tất cả đã hoàn thành, cùng cách tính điểm Chuyên Cần.
- **Thực tế** `every` trả đúng cho mảng rỗng, nên người chơi có thể nhận Xu dù chưa làm nhiệm vụ nào.
- **Đã sửa và kiểm tra** Dùng cả số nhiệm vụ cần có và tiến độ. `quest.spec.ts` kiểm tra cấu hình không có nhiệm vụ đủ điều kiện.

### Ván hoàn tất trước nửa đêm bị ghi sang ngày hoặc tuần sau

- **Bằng chứng** `apps/realtime/src/index.ts:114–117` chỉ đẩy ID người chơi. `apps/api/src/modules/quest/minigame-played.worker.ts:26–29` gọi `track` theo thời điểm đọc hàng đợi.
- **Tái hiện** Hoàn tất ván lúc 23:59:59 Chủ Nhật giờ Việt Nam và để worker xử lý sau 00:00 thứ Hai.
- **Mong đợi** Ván tính vào ngày Chủ Nhật và tuần ISO cũ, kể cả khi xử lý hàng đợi chậm.
- **Thực tế** Tiến độ đi vào ngày thứ Hai và tuần mới. Người chơi có thể hụt lượt cuối của bộ cũ.
- **Đã sửa và kiểm tra** Gửi thêm thời điểm kết thúc qua hàng đợi mới. Worker đọc cả hai hàng đợi để bản API và realtime có thể lên phiên bản lệch nhau. `minigame-played.quest.spec.ts` kiểm tra mốc Chủ Nhật, thứ Hai và bản ghi cũ. Bản ghi cũ thiếu thời điểm kết thúc vẫn dùng thời điểm đọc.

### Request điểm danh của ngày cũ có thể lùi ngày đã nhận

- **Bằng chứng** `apps/api/src/modules/retention/retention.service.ts:193–230` chỉ chặn ngày bằng `lastClaimDay`. Quà không có Xu bỏ qua ledger, nên khóa ledger không bảo vệ các bước đó.
- **Tái hiện** Khởi tạo một request trước 00:00 Việt Nam, để nó chờ. Cho request của ngày mới nhận trước rồi xử lý request cũ khi đang ở bước thưởng không có Xu.
- **Mong đợi** Ngày đã nhận tăng dần, mỗi ngày chỉ chốt một lần và request đến muộn không làm lùi tiến độ.
- **Thực tế** Request cũ tiến thêm một bước và ghi đè ngày mới bằng ngày cũ. Sau đó ngày mới có thể được nhận lại ở một bước không có Xu.
- **Đã sửa và kiểm tra** Từ chối ngày bằng hoặc cũ hơn ngày đã nhận. `retention.spec.ts` kiểm tra ngày cũ bị chặn và không ghi đè bản ghi.

### Phiếu Giải Trí từ Chuyên Cần nằm trong túi nhưng không chi được

- **Bằng chứng** `packages/game-config/src/quest.ts:383–389` định nghĩa 10 Phiếu Giải Trí với mã `fun_ticket`. `apps/api/src/modules/quest/quest.service.ts:890–937` xử lý như vật phẩm. `apps/api/src/modules/city/ticket.service.ts:102–143` thanh toán bằng số Phiếu trong ví.
- **Tái hiện** Có đủ 3 điểm Chuyên Cần, nhận mốc rồi kiểm tra số dư Phiếu tại Quầy Đổi Quà.
- **Mong đợi** Phiếu dùng được tại quầy. Trần Phiếu theo ngày vẫn áp dụng cho ca làm và mini-game theo quy tắc hiện hành.
- **Thực tế** Người chơi nhận vật phẩm hoặc thư nhưng `wallet.tickets` không tăng.
- **Đã sửa và kiểm tra** Thưởng vào ví qua ledger `QUEST_REWARD` trong cùng transaction đánh dấu đã nhận. Test `quest.spec.ts` kiểm đường ledger. `quest-weekly.db.spec.ts` xác nhận ví tăng 10, túi không có vật phẩm dư và lượt nhận lại bị chặn. Đã đồng bộ mô tả nhận thưởng tại [Notion 27, mục C.12](https://app.notion.com/p/415c49753825815fba9cd72f8c7b6845).
- **Còn mở** Cần PO chốt khôi phục cho các lượt cũ có `fun_ticket` trong túi hoặc thư. Việc đối soát phải dựa trên mốc đã nhận từng tuần để tránh cấp bù hai lần.
- **Đã đối soát 21/12/2026** Điều phối viên chốt (thay PO): đổi 1:1 sang tiền tệ `TICKET` trong ví, tự động, không sửa tay DB. `convertLegacyFunTickets` (`apps/api/src/common/inventory.ts`) xoá vật phẩm và cộng ví trong cùng giao dịch, `InventoryService.list` gọi mỗi lần tải túi; thư còn `fun_ticket` thì cộng ví lúc bấm Nhận. Sau 05/12 mốc Chuyên Cần không còn phát vật phẩm nên mỗi người chỉ đổi một lần, không cần đối soát theo tuần. Chi tiết ở [báo cáo ngày 21/12/2026](../../../reports/2026-12-21.md).

## P2

### Một bảng lỗi làm mất dữ liệu của cả hai tab

- **Bằng chứng** `apps/web/src/components/QuestPanel.tsx:90–106` gom GET ngày và tuần vào `Promise.all` rồi mới cập nhật state.
- **Tái hiện** Mở Nhiệm vụ khi GET tuần lỗi nhưng GET ngày trả thành công.
- **Mong đợi** Tab ngày vẫn hiển thị. Tab tuần báo lỗi và cho thử lại phần lỗi.
- **Thực tế** Kết quả thành công không được ghi vào state. Lỗi tải lần đầu khiến cả hai tab thiếu dữ liệu.

### POST thành công nhưng bảng chưa cập nhật nếu refresh lỗi

- **Bằng chứng** `apps/web/src/components/QuestPanel.tsx:115–129` chờ tải lại cả hai tab rồi mới gọi `onChanged`. `apps/web/src/components/StoryDialog.tsx:113–126` chờ `onChanged()` trước khi đóng.
- **Tái hiện** Nhận thưởng hoặc trả cốt truyện thành công, rồi làm lỗi lần tải lại.
- **Mong đợi** Bảng xác nhận kết quả đã ghi và báo riêng lỗi đồng bộ.
- **Thực tế** Bảng giữ nút hoặc trạng thái cũ và đưa lỗi tải lại vào cùng nhánh xử lý với lỗi POST. Server vẫn chặn cấp thưởng lặp.

### Đổi thứ tự mục tiêu Published có thể làm tiến độ hiển thị lệch

- **Bằng chứng** `packages/database/src/story-quest.ts:23–38` và `apps/api/src/modules/quest/quest.service.ts:66–74` dùng chỉ số `steps[i]`. Migration `20261205160000_early_game_jobs_shipper_story/migration.sql:27–44` đã chủ động thêm mục mới ở cuối.
- **Tái hiện** Đang làm cốt truyện có hai mục với tiến độ khác nhau. Admin publish bản đổi thứ tự hai mục hoặc chèn mục giữa danh sách.
- **Mong đợi** Tiến độ bám đúng mục tiêu cũ hoặc lần publish cảnh báo cấu trúc không tương thích.
- **Thực tế** Dữ liệu vị trí cũ được ghép với mục mới. Cách publish hiện hành phải giữ vị trí các mục đang có người làm. Việc chuyển lịch sử sang định danh ổn định cần chốt cách tương thích dữ liệu trước.

## Đã kiểm, ổn

- Ngày game dùng UTC+7 và tuần ISO bắt đầu 00:00 thứ Hai. Giữ chủ đích: config nhiệm vụ ngày/tuần ghim tại 00:00 và tân thủ, cốt truyện, mốc khai hoang đọc Published live.
- Tân thủ chỉ nhận thưởng khi đủ tiến độ. Ledger và `claimedAt` ngăn cấp hai lần. Trả truyện và nhiệm vụ riêng xác thực vật phẩm giao, trừ đồ, cộng thưởng trong một transaction. Side quest chỉ mở đúng bước kế tiếp và đủ Độ thân.
- Chuyên Cần chỉ dùng Phiếu Nghỉ cho ngày cũ tính từ ngày tạo tài khoản. Lượt xem lại không trừ phiếu lần nữa. Rương Tuần và quà vật phẩm dùng cơ chế túi hoặc Hộp thư hiện có. Kiểm tra trên PostgreSQL local bằng `quest-weekly.db.spec.ts`.

### Lệnh kiểm chứng

- Vitest mục tiêu từ gốc repo đạt **96 test trong 16 file**. `RUN_DB_TESTS=1` dùng PostgreSQL 17 tạm tại `127.0.0.1:55481`, đã áp dụng 61 migration có sẵn.

  ```sh
  npx vitest run --maxWorkers=1 apps/api/test/quest.spec.ts apps/api/test/quest-affinity.db.spec.ts apps/api/test/quest-weekly.db.spec.ts apps/api/test/retention.spec.ts apps/api/test/minigame-played.quest.spec.ts apps/api/test/city.spec.ts apps/api/test/shop.spec.ts apps/api/test/farm-npc.spec.ts apps/api/test/guild.db.spec.ts apps/realtime/test/jobs.spec.ts packages/game-config/test/quest.spec.ts packages/game-config/test/game-week.spec.ts packages/game-config/test/affinity.spec.ts apps/web/test/story-steps.spec.ts apps/web/test/idempotent-api.spec.ts apps/web/test/realtime-chat.spec.ts
  ```

- `npx vitest run --maxWorkers=4 apps/realtime/test packages/game-config/test apps/web/test` đạt 394 test, 9 skip theo cờ DB/Redis.
- `npx vitest run apps/realtime/test/minigame-wallet.db.spec.ts` với PostgreSQL local và `RUN_DB_TESTS=1` đạt 8 test, gồm kiểm sổ cái và các trần thưởng.
- Typecheck và lint chạy ở API, realtime, contracts, database, game-config và web. Cả sáu workspace đạt. Lint hiện là script trả mã 0. Build contracts, database, game-config, API, realtime và web đều đạt. Build web báo cảnh báo `metadataBase` và `localStorage` của Node.
- `git diff --check` và Prettier cho các file test mới và báo cáo này đạt. Các lỗi P2 được rà bằng code. Chưa chạy E2E trình duyệt hoặc Production.
