# AUDIT-GH — Cung Giải Trí

**Kết quả: 0 P0 · 5 P1 · 7 P2.** P1 ảnh hưởng đến Xu/Phiếu hoặc chặn luồng chơi. P2 ảnh hưởng đến luật, hiển thị hoặc thao tác trong một tình huống cụ thể. Dòng tham chiếu theo worktree đang dùng ở HEAD `a450383`, gồm các thay đổi sẵn có trong `/play`.

## P1

### 1. Rời bàn xong bị kéo trở lại bàn

- **Bằng chứng** — `apps/web/src/components/minigame/MinigamePanel.tsx:83–98,393–395`, `apps/web/src/app/play/page.tsx:203–206,235–251,785–788`, `apps/realtime/src/minigame/hub.ts:57–60,243–269,575–602`, `packages/game-config/src/minigame.ts:232–235`.
- **Tái hiện** — Mở bàn tại Cung Giải Trí, bấm **Rời bàn** khi chờ hoặc **Bỏ cuộc & rời bàn** khi đang chơi, giữ kết nối. Đã gọi trực tiếp `leave` rồi `lobby` trên Hub và kiểm tra ghế trở lại `connected: true`.
- **Mong đợi** — Rời sảnh bàn thành công, ghế chờ được giải phóng hoặc ván xử lý bỏ cuộc theo luật.
- **Thực tế** — `leave` chỉ đánh dấu ngắt kết nối. Client xóa bàn rồi đọc sảnh ngay, làm Hub hủy timer giữ ghế/bỏ cuộc, phát lại bàn và mở UI. Poll nền của Cung cũng làm vậy ngay cả khi đã đóng panel.
- **Hướng sửa** — Tách rời bàn chủ động khỏi ngắt mạng. Giữ ghế theo grace period khi ngắt mạng và chỉ resume qua luồng khôi phục phiên rõ ràng.

### 2. Bàn từ ba ghế kẹt vô hạn khi tới lượt người rớt mạng

- **Bằng chứng** — `apps/realtime/src/minigame/hub.ts:605–612,698–725,729–772`, `apps/realtime/src/index.ts:113`, `apps/realtime/src/server.ts:164–170`.
- **Tái hiện** — Bắt đầu Cá Ngựa 3 người, ngắt mạng ghế đang tới lượt quá 8 giây. Harness gọi Hub thật với timer giả và bot runner trả một nước hợp lệ. Sau 120 giây vẫn đứng ở lượt cũ.
- **Mong đợi** — Sau thời gian chờ, server nhận nước bot đi thay hoặc áp dụng nhánh bỏ cuộc hợp lệ để ván tiếp tục.
- **Thực tế** — Scheduler xếp ghế người thật vắng vào mode `bot`. Khi worker trả nước, Hub chỉ chấp nhận nếu ghế là `kind === "bot"`, nên bỏ kết quả và timer đã chạy cũng hết. Các trò nhiều người dùng chung nhánh này.
- **Hướng sửa** — Khi nhận kết quả worker, kiểm tra cả bot thật lẫn ghế người thật vẫn vắng sau grace period. Giữ điều kiện hủy nước khi thế ghế, reconnect hoặc lượt đã đổi.

### 3. Quyết toán lỗi một lần có thể treo cọc Xu hoặc mất Phiếu

- **Bằng chứng** — `apps/realtime/src/minigame/wallet-store.ts:128–161,174–190,243–268,271–296`, `apps/realtime/src/minigame/hub.ts:643–695`, `apps/realtime/src/index.ts:66–71`.
- **Tái hiện** — Kết thúc bàn cược sau khi đã trừ cọc, để transaction `settle` lỗi tại thời điểm chốt. Với Phiếu, để kết nối DB lỗi khi bước phát thưởng cho một ghế chưa chạy xong.
- **Mong đợi** — Quyết toán lỗi tạm thời được thử lại theo ID ván và người chơi thấy trạng thái đang xử lý.
- **Thực tế** — Hub chuyển sang `ended` trước khi quyết toán. Cả hai nhánh thất bại chỉ ghi log rồi bàn hết hạn. Nếu `settle` rollback, cọc nằm trong match `PLAYING` cho đến khi lần khởi động sau hoàn cọc, người thắng không nhận payout của kết quả đã công bố. Phiếu ghi từng ghế theo transaction riêng và không có recovery tương ứng, nên có thể chỉ một phần ghế được trả.
- **Hướng sửa** — Lưu kết quả và trạng thái quyết toán bền vững, retry theo ID đã có idempotency, và đưa trạng thái đang xử lý vào phản hồi bàn.

### 4. Thưởng Xu vượt trần với ván kết thúc sau nửa đêm

- **Bằng chứng** — `apps/realtime/src/minigame/wallet-store.ts:128–146,174–185,215–235`, `packages/domain/src/minigame/economy.ts:28–36`, `packages/game-config/src/game-day.ts:7–10`.
- **Tái hiện** — Trên PostgreSQL tạm, đặt trần bằng một phần thưởng thắng (30 Xu). Quyết toán một ván mở 23:59 và một ván mở sau 00:00, cả hai trả thưởng sau 00:00 giờ Việt Nam cho cùng người thắng. Ví nhận 60 Xu.
- **Mong đợi** — Cả hai khoản được xét vào cùng ngày chi thưởng và tổng trả tối đa 30 Xu.
- **Thực tế** — Ngày dùng để áp trần lấy từ lúc quyết toán nhưng truy vấn khoản đã trả lọc theo `startedAt`. Khoản của ván mở hôm trước bị bỏ sót trong lần tính tiếp theo.
- **Hướng sửa** — Dùng cùng mốc `endedAt` hoặc timestamp ledger cho cả cửa sổ tính trần và các khoản đã trả. Thêm regression test qua 00:00 UTC+7.

### 5. Kết nối lại ở bàn đá Công Viên không tự khôi phục ghế

- **Bằng chứng** — `apps/web/src/lib/realtime.ts:84–100`, `apps/web/src/components/minigame/MinigamePanel.tsx:83–98`, `apps/web/src/app/play/page.tsx:235–251`, `apps/realtime/src/server.ts:719–729`, `apps/realtime/src/minigame/hub.ts:57–59,215–218,365–373,575–612`.
- **Tái hiện** — Đang đánh Caro tại Công Viên, mất mạng ngắn rồi tự reconnect trước hạn giữ ghế. Giữ nguyên bảng trận đang mở.
- **Mong đợi** — Client nhận state bàn mới và chơi tiếp nếu reconnect trong thời hạn giữ ghế.
- **Thực tế** — Socket chỉ khôi phục zone và ca làm. Panel ngừng hỏi sảnh khi đang có `TableView` và poll nền chỉ chạy ở Cung Giải Trí. Hub vẫn giữ `connected: false`, nên từ chối nước đi rồi xử bỏ cuộc khi timer hết.
- **Hướng sửa** — Sau khi socket/zone sẵn sàng, chủ động đồng bộ membership minigame. Nhận view hiện hành hoặc xóa view cũ nếu bàn đã hết hạn.

## P2

### 6. Chơi lại sinh hai bàn tại cùng một vị trí 3D

- **Bằng chứng** — `apps/realtime/src/minigame/hub.ts:120–129,297–307,431–439,652–654`.
- **Tái hiện** — Kết thúc Caro tại một bàn 3D. Để người khác mở bàn mới ở chỗ đó, rồi chủ bàn cũ bấm **Chơi lại**. Harness kiểm tra sảnh có hai bàn `waiting` cùng tầng và slot.
- **Mong đợi** — Một vị trí 3D có tối đa một bàn hoạt động.
- **Thực tế** — Bàn `ended` được bỏ qua khi tìm vị trí trống, còn rematch đưa bàn cũ về `waiting` mà không kiểm tra chỗ đã được dùng. Bấm bàn 3D chỉ tìm thấy kết quả đầu tiên.
- **Hướng sửa** — Xác thực quyền sử dụng vị trí khi rematch. Nếu vị trí đã có bàn, thông báo và chuyển bàn cũ sang vị trí trống qua luồng mở bàn hiện có.

### 7. Bầu Cua gia hạn đồng hồ cả bàn mỗi lần thêm chip

- **Bằng chứng** — `packages/game-config/src/minigame.ts:369–377`, `packages/domain/src/minigame/games/baucua.ts:86–112,141`, `apps/realtime/src/minigame/hub.ts:631–651,694–725`.
- **Tái hiện** — Mở bàn Bầu Cua hai người và đặt một chip ở giây 19. Với timer giả và game thật, hạn cả hai ghế đổi từ giây 20 sang giây 39, tại giây 20 ghế còn lại vẫn chưa được tự chốt.
- **Mong đợi** — Mỗi vòng có một hạn chốt duy nhất, thao tác đặt chip giữ nguyên hạn của các ghế.
- **Thực tế** — `bet`, `clear` và lần chốt chưa đủ người đều chạy `updateMatch`, hủy timer cũ rồi cấp lại trọn 20 giây.
- **Hướng sửa** — Chỉ cấp lại hạn khi đổi vòng lắc. Đồng bộ danh sách ghế đã chốt với các timer còn lại của cùng vòng.

### 8. Cờ Vua bỏ sót lần lặp đầu khi không có nước bắt tốt qua đường

- **Bằng chứng** — `packages/domain/src/minigame/games/covua.ts:182–188,204–231`. [Luật FIDE 9.2.3.1](https://handbook.fide.com/chapter/E012023).
- **Tái hiện** — Đánh `1.e4`, sau đó hai lần lặp `...Nf6, Nf3, ...Ng8, Ng1`. Đã chạy chuỗi qua `covuaGame.apply`, sau khi về thế cũ lần thứ ba thì `over` vẫn `null`.
- **Mong đợi** — Giữ ngưỡng ba lần theo config Avoria, và đếm thế ngay sau `e4` vì Đen không thể bắt qua đường ở thế đó.
- **Thực tế** — Khóa lặp thế luôn nối `ep`. Lần đầu sau `e4` có ô `e3` dù không tồn tại nước bắt hợp lệ, các lần sau có `ep = -1`.
- **Hướng sửa** — Chỉ đưa ô bắt qua đường vào khóa khi bên tới lượt thật sự có nước bắt qua đường hợp lệ.

### 9. Cờ Tỷ Phú trả phạt tù bằng bán tài sản rồi mất bước xúc xắc

- **Bằng chứng** — `packages/domain/src/minigame/games/typhu.ts:283–291,409–428,752–765`.
- **Tái hiện** — Đến lượt cuối trong tù, đổ không đôi khi thiếu tiền nộp phạt, sau đó gom đủ tiền và bấm **Trả nợ**. Với fixture ở ô 10, xúc xắc 1 và 2, quyết toán xong vẫn ở ô 10.
- **Mong đợi** — Sau khi trả phạt, đi ba ô theo lượt đổ đã thực hiện và xử lý ô đích, đúng như nhánh có tiền nộp ngay.
- **Thực tế** — Khi phát sinh nợ, `roll` thoát trước `moveTo`. Pha nợ chỉ giữ bước quay về `roll/manage`, nên `payDebt` khôi phục phase mà không chạy bước di chuyển đã bị hoãn.
- **Hướng sửa** — Lưu thông tin di chuyển bị hoãn theo khoản phạt tù và tiếp tục đúng một lần khi tất toán, dùng chung nhánh cho tự bán và trả thủ công.

### 10. Người không phải chủ bàn vẫn thấy nút Chơi lại

- **Bằng chứng** — `apps/web/src/components/minigame/MinigamePanel.tsx:67–70,288–289,382–395`, `apps/realtime/src/minigame/hub.ts:294–299`.
- **Tái hiện** — Vào ghế khách, đánh hết ván rồi bấm **Chơi lại** từ ghế khách.
- **Mong đợi** — Chỉ chủ bàn thấy nút có thể dùng. Khách thấy trạng thái chờ chủ bàn mở ván mới.
- **Thực tế** — UI bật nút cho mọi người có ghế, còn Hub trả `NOT_HOST`. Người chơi chỉ nhận toast lỗi sau khi bấm.
- **Hướng sửa** — Dùng `isHost` để điều khiển nút và hiện trạng thái chờ cho khách. Giữ kiểm tra quyền tại Hub.

### 11. Ô Caro ở 375 px quá nhỏ, bàn 19×19 phải cuộn ngang

- **Bằng chứng** — `packages/game-config/src/minigame.ts:264,278`, `apps/web/src/components/minigame/boards/caro.tsx:47–67,84–107,114–127`.
- **Tái hiện** — Chọn kích thước 19, mở bàn ở viewport 375 px và chọn ô ngoài cùng bên phải. Kiểm qua phép tính CSS.
- **Mong đợi** — Có cách phóng hoặc điều hướng để đặt quân chính xác trên mọi cột ở màn hình hẹp.
- **Thực tế** — Chiều rộng tối thiểu của một cột là 21,75 px ở viewport này. Riêng 19 cột đã cần 413,25 px, chưa kể padding và border. Cuộn ngang giúp tới cột cuối nhưng không có cách tăng kích thước ô.
- **Hướng sửa** — Giữ đầy đủ kích thước bàn và cung cấp zoom/pan hoặc một chế độ ô lớn cho màn hình cảm ứng.

### 12. Bắn Tàu vẽ nhầm ranh giới tàu khi các tàu chạm đầu

- **Bằng chứng** — `packages/game-config/src/minigame.ts:325–329`, `packages/domain/src/minigame/games/bantau.ts:129–141,186–198,372–401`, `apps/web/src/components/minigame/boards/bantau.tsx:45–69,152–155,208–218`.
- **Tái hiện** — Đặt ba tàu đầu nằm ngang ở C1, E1 và G1, hai tàu cuối ở A1–A3 và A4–A5. Đã đưa view từ server thật qua `decodeFleet` của client và xác nhận hàm trả một tàu 5 ô ở A1–A5.
- **Mong đợi** — Biển của mình thể hiện đúng từng tàu đã đặt để đọc được hướng, chiều dài và tàu nào chìm.
- **Thực tế** — View chỉ gửi nhãn từng ô. Client dựng lại một cách phân nhóm hợp lệ nhưng khác đội tàu server lưu. Server vẫn tính chìm theo đúng hai tàu tại hàng A.
- **Hướng sửa** — Gửi danh sách đoạn tàu đã đặt trong view riêng của chủ tàu. Tiếp tục che vị trí/chia nhóm tàu chưa lộ ở view đối thủ và khán giả.

## Đã kiểm, ổn

- **258/258 test trên 19 file** từ gốc repo với `pnpm exec vitest run packages/domain/test/minigame packages/game-config/test/minigame.spec.ts packages/game-config/test/minigame-rules.spec.ts apps/realtime/test/minigame-hub.spec.ts apps/api/test/mole.spec.ts`. Bao phủ plugin của 12 trò theo bàn, replay Đuổi Chuột Đồng, preset, schema, bàn 3D, ghế Bot, nước Bot cũ, khôi phục ghế khi Hub nhận yêu cầu và từ chối nước sai lượt/turn cũ.
- **7/7 test DB** từ gốc repo với `RUN_DB_TESTS=1` và `pnpm exec vitest run --maxWorkers=1 apps/realtime/test/minigame-wallet.db.spec.ts`. Dựng PostgreSQL riêng ở `127.0.0.1:55483` và apply migrations của repo. Chốt song song cùng match trả Xu đúng một lần, recovery hoàn cược, bỏ cuộc sớm hoàn cọc, chặn cược theo cặp/cấp/IP/số dư, thưởng Xu không thu cọc, và trần Phiếu chung được giữ khi trả thưởng song song.
- Đã đọc `apps/api/src/modules/city/mole.service.ts` và `ticket.service.ts`. Các nhánh Mole yêu cầu round thuộc về người chơi, chấm lại từ input và khóa player row trước khi cấp Phiếu. Đổi quà trừ Phiếu cùng transaction với cấp vật phẩm/danh hiệu/biểu cảm.

**Giới hạn** — Tái hiện bổ sung chạy trên code Hub/domain thật bằng fixture và trên PostgreSQL tạm khi có ghi ví. Kiểm mobile ở mức CSS, chưa chạy browser/WebGPU ở 375 px, Socket.IO E2E hoặc Production. Suite ví dùng PostgreSQL trực tiếp và suite Mole mock Redis.
## Đợt 2 (05/12)

Mốc audit `234a103`. Phần còn lại có **0 P0 · 6 P1 · 2 P2**. Dòng bằng chứng lấy từ mốc audit. Kết quả sửa #1–#12 của đợt trước được giữ nguyên.

### P1 — Lượt kéo cũ xóa lượt quăng mới

- **Bằng chứng** `apps/api/src/modules/city/fishing.service.ts:69–93` đọc lượt đang giữ, tăng bộ đếm theo `castId`, rồi xóa key chung theo người chơi trước khi ghi cá và XP.
- **Tái hiện** Cho một lượt kéo đọc lượt A, quăng lượt B trong lúc lượt A đang xử lý, rồi tiếp tục lượt A. Test đã mô phỏng lần đọc trả A nhưng key đã mang giá trị B.
- **Mong đợi** Lượt A giữ biên nhận riêng, lượt B còn nguyên. Sau lỗi ghi cá, lượt A có thể thử lại trong thời hạn nếu vẫn là lượt hiện hành.
- **Thực tế** Xóa key chung làm mất B. Khi ghi cá lỗi, lượt A cũng đã mất dù transaction rollback.
- **Đã sửa và kiểm tra** Giữ chỗ theo `castId`, ghi kết quả trước rồi kết thúc có điều kiện đúng phiên đọc. `fishing.spec.ts` xác nhận B không bị xóa và thử lại A vẫn trả cùng kết quả.

### P1 — Giờ chờ câu cá bị chạy trước khi trừ mồi xong

- **Bằng chứng** `apps/api/src/modules/city/fishing.service.ts:50–66` lấy mốc lúc nhận request, còn `apps/web/src/components/FishingPanel.tsx:35–42` bắt đầu đếm toàn bộ thời gian chờ khi nhận response.
- **Tái hiện** Để transaction quăng câu chậm 10 giây rồi bấm kéo theo tiếng phao trong UI.
- **Mong đợi** Thời điểm cá cắn bắt đầu tính từ khi quăng thành công và response cho biết thời gian thực còn lại.
- **Thực tế** Client đợi thêm một khoảng đã trôi qua trên server, nên có thể bị xử kéo trễ dù bấm đúng tín hiệu.
- **Đã sửa và kiểm tra** Tạo mốc sau khi trừ mồi và Thể lực. `fishing.spec.ts` mô phỏng transaction chậm và kiểm thời điểm lưu khớp với thời gian trả về.

### P1 — Hai ván thưởng Xu khác nhau chốt cùng lúc vượt trần

- **Bằng chứng** `apps/realtime/src/minigame/wallet-store.ts:174–244` chốt theo khóa ván. Hai transaction khác `matchId` vẫn có thể đọc cùng tổng `rewardXu` của một người trước khi ghi.
- **Tái hiện** Chốt đồng thời nhiều ván thưởng có cùng người thắng khi chỉ còn chỗ cho một khoản thưởng. PostgreSQL local tái hiện 150 Xu với trần test 30 Xu.
- **Mong đợi** Tổng thưởng của người đó thuộc cùng ngày không vượt config.
- **Thực tế** Mỗi ván thấy phần trần còn lại giống nhau và có thể cộng đủ khoản thắng.
- **Đã sửa và kiểm tra** Khóa theo người chơi theo thứ tự ID trước khi đọc và ghi khoản thưởng. `minigame-wallet.db.spec.ts` kiểm tổng của năm ván quyết toán song song.

### P1 — Bàn cược chỉ chặn khi đã chạm trần lãi

- **Bằng chứng** `apps/realtime/src/minigame/wallet-store.ts:108–145` lọc lãi theo ngày mở ván và chỉ từ chối khi lãi đã đạt trần. Bước mở ván không kiểm lại trần hoặc số ván của cặp trong transaction trừ cọc.
- **Tái hiện** Còn ít hơn mức lãi có thể thắng của bàn sắp mở. Ví dụ test dùng cược 100 Xu, lãi tối đa 90 Xu, trần còn 89 Xu. Hai mở ván đồng thời cũng có thể vượt qua cùng lần kiểm ban đầu.
- **Mong đợi** Mức cược chỉ được chấp nhận nếu kết quả có lãi cao nhất vẫn dưới hoặc bằng trần. Chia pot giữ đúng luật. Ván mở trước và kết thúc sau nửa đêm tính lãi vào ngày kết thúc.
- **Thực tế** Server có thể nhận cọc rồi trả lãi vượt trần. Một khoản lãi qua ngày có thể bị bỏ sót khi vào bàn tiếp theo.
- **Đã sửa và kiểm tra** Đọc lãi theo ngày chốt, dùng công thức chia pot hiện có để kiểm mức thắng trước khi mở. Kiểm lại trần, giới hạn cặp và ván đang chơi dưới khóa người chơi khi trừ cọc. `minigame-wallet.db.spec.ts` kiểm gác mức cược và hai lượt mở đồng thời. Đã cập nhật mô tả cược tại [Notion 27](https://app.notion.com/p/415c49753825815fba9cd72f8c7b6845).

### P1 — Ván cược quá ngắn vẫn có thể trả lãi hoặc Phiếu

- **Bằng chứng** `apps/realtime/src/minigame/wallet-store.ts:179–192` chỉ gắn cờ ván ngắn nếu `forfeited`. `apps/realtime/src/minigame/hub.ts:695–706` phát Phiếu PvP theo kết quả mà không xét thời lượng ván cược.
- **Tái hiện** Hoàn tất một ván cược hợp lệ theo plugin nhưng ngắn hơn `minMatchSec`. Kiểm ví và kết quả phát Phiếu.
- **Mong đợi** Ván cược ngắn được hoàn cọc. Luật chia pot và thưởng Phiếu chỉ chạy cho ván cược đủ thời lượng.
- **Thực tế** Ván kết thúc bằng nước đi thường có thể chuyển Xu dù quá ngắn. Cả ván bị gắn cờ cũng có thể phát Phiếu.
- **Đã sửa và kiểm tra** Dùng cùng điều kiện thời lượng cho quyết toán Xu và phát Phiếu. `minigame-wallet.db.spec.ts` kiểm hoàn cọc, `minigame-hub.spec.ts` kiểm ván ngắn không phát Phiếu.

### P1 — Phiếu có thể tính sang ngày sau khi gửi hoặc thử lại sát 00:00

- **Bằng chứng** `apps/api/src/modules/city/mole.service.ts:134–154` dùng đồng hồ lúc quyết toán cho trần Phiếu. `apps/realtime/src/minigame/hub.ts:683–706` thử lại PvP mà không truyền mốc kết thúc và `wallet-store.ts:276–301` ghi ledger bằng thời điểm mặc định.
- **Tái hiện** Hoàn thành trước 00:00 giờ Việt Nam, nộp Đuổi Chuột Đồng trong thời gian bù hoặc để settlement của PvP chạy sau 00:00.
- **Mong đợi** Xét trần và ghi Phiếu vào cùng ngày ván kết thúc. Thử lại cùng ván không phát thêm Phiếu.
- **Thực tế** Phiếu có thể ăn vào trần của ngày mới. Thời điểm đọc trần và ghi sổ cũng có thể lệch ngày.
- **Đã sửa và kiểm tra** Dùng mốc kết thúc một lần cho trần và timestamp ledger. `mole.spec.ts` kiểm ngày và timestamp ledger. `minigame-hub.spec.ts` kiểm thời điểm truyền sang PvP dù bất đồng bộ qua ngày mới.

### P2 — Mất lượt quăng khi Redis gặp sự cố sau commit

- **Bằng chứng** `apps/api/src/modules/city/fishing.service.ts:55–65` ghi chi phí vào PostgreSQL trước khi ghi lượt vào Redis.
- **Tái hiện** Cho transaction quăng câu commit rồi làm lỗi đúng lần Redis ghi lượt.
- **Mong đợi** Cùng request có thể khôi phục lượt đã trả chi phí, hoặc chi phí được khôi phục một lần có biên nhận.
- **Thực tế** Ca lỗi hạ tầng này làm mất mồi và Thể lực của một lượt. Khi Redis phục hồi, các lượt quăng sau vẫn hoạt động. Xử lý đầy đủ cần chỗ giữ biên nhận bền qua hai hệ lưu trữ.

### P2 — Quầy Đổi Quà có thể báo lỗi khi nhắc lại lượt đã hoàn tất

- **Bằng chứng** `apps/api/src/modules/city/ticket.service.ts:90–145` đọc cache idempotency và ghi ledger. `apps/api/src/common/idempotency.ts:21–52` không giữ biên nhận sau khi TTL hết.
- **Tái hiện** Đổi đồ trang trí thành công nhưng mất response. Gửi lại với cùng key sau khi biên nhận Redis hết hạn.
- **Mong đợi** Trả biên nhận cũ và số Phiếu hiện hành.
- **Thực tế** Unique ledger vẫn giữ số dư và vật phẩm đúng một lần, nhưng API không trả lại biên nhận của lượt đổi. Người chơi phải mở lại quầy hoặc túi để đối chiếu.

### Đã kiểm, ổn — Đợt 2

- Bait và quầy đổi quà kiểm vị trí, mức tiêu do server tính, và ghi tiền cùng vật phẩm trong transaction. Quà Phố Sạch yêu cầu có đóng góp và mốc điểm đã đạt. `claimedAt` chặn nhận lặp trong cùng tuần.
- Đuổi Chuột Đồng kiểm chủ lượt, hạn nộp và tự tính điểm từ thao tác. Ca làm, PvP và đập chuột dùng cùng khóa người chơi cho trần Phiếu. Chuyên Cần và Phố Sạch đi qua các luồng thưởng riêng theo quy tắc hiện hành.

Lượt mục tiêu đạt **77 test trong 10 file**, gồm kiểm chứng HTX, hôn nhân và ví minigame trên PostgreSQL 17 và Redis local. Cơ sở dữ liệu test đã áp dụng 63 migration có sẵn. Các lệnh chạy từ gốc repo với `RUN_DB_TESTS=1` và kết nối local.

```sh
npx vitest run --maxWorkers=1 apps/api/test/fishing.spec.ts apps/api/test/mole.spec.ts apps/api/test/city.spec.ts apps/api/test/guild.db.spec.ts apps/api/test/marriage.db.spec.ts apps/realtime/test/minigame-wallet.db.spec.ts apps/realtime/test/minigame-hub.spec.ts packages/game-config/test/fishing.spec.ts packages/domain/test/guild.test.ts packages/domain/test/marriage.spec.ts
```

Lượt rộng `npx vitest run --maxWorkers=2 apps/realtime/test packages/game-config/test apps/web/test` đạt **408 test trong 57 file**, bật thêm `RUN_OPS_DB_TESTS=1` để dùng Redis local trong test vận hành.

Typecheck, lint và build đạt ở API, realtime và web. Lint hiện trả mã 0. Build web có cảnh báo `metadataBase` và `localStorage` của Node. Hai báo cáo dựa trên code và kiểm tra local, chưa có lượt E2E trình duyệt hoặc Production.
