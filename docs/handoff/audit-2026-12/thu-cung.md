# Thú cưng

Kết quả soát code: **0 P0 · 2 P1 · 1 P2**. Bước tái hiện dưới đây được suy ra từ code.

## Vuốt ve lên bậc, người khác vẫn thấy thú cưng ở giai đoạn cũ

- **Mức:** P1.
- **Bằng chứng:** `apps/api/src/modules/pets/pets.service.ts:280`–`339` tăng `affection` rồi trả kết quả, thiếu `notify(ownerId)` mà luồng cho ăn gọi ở dòng 425. `apps/web/src/components/VetPanel.tsx:77`–`89` tải lại hình dáng cho chủ. `apps/realtime/src/index.ts:163`–`180` đọc `scale` và `bestie` vào state socket, dòng 218–220 chỉ tải lại khi nhận `PET_CHANGED_CHANNEL`. `apps/realtime/src/server.ts:271`–`274` phát hình dáng từ state socket đó.
- **Tái hiện:** Dắt thú cưng theo ngoài phố, đứng gần một người chơi khác, vuốt ve để vừa chạm bậc thân 3 hoặc 5. Mốc tương ứng là 100 và 500 điểm theo `packages/game-config/src/pets.ts:155`–`163`.
- **Mong đợi:** Hai người cùng thấy kích thước và nhãn sau khi thú cưng lên bậc.
- **Thực tế:** Chủ thấy dữ liệu mới sau REST, còn socket tiếp tục phát kích thước hoặc nhãn cũ cho người bên cạnh cho đến khi thú được tải lại, ví dụ sau khi cho ăn.
- **Hướng sửa:** Phát `PET_CHANGED_CHANNEL` sau khi transaction vuốt ve thành công, dùng cùng đường đồng bộ hiện có của cho ăn.

## Mèo cộng hồi Thể lực cho thời gian trước khi mở buff

- **Mức:** P1.
- **Bằng chứng:** `packages/game-config/src/pets.ts:21`–`33`, `:149`–`158` đặt buff Mèo Mướp +10% từ bậc 2 (30 điểm). `apps/api/src/common/player-state.ts:153`–`168` lấy `affection` hiện tại để tính bonus từ `fedSince`. `apps/api/src/modules/pets/pets.service.ts:328`–`335` tăng điểm thân khi vuốt ve mà không chốt hồi Thể lực ngay trước khi vượt mốc. `apps/api/src/modules/character/character.service.ts:65`–`67` dùng kết quả này cho hồ sơ.
- **Tái hiện:** Cho Mèo Mướp 25 điểm thân ăn. Khi Thể lực còn thiếu, đợi một khoảng đủ dài trong kỳ no rồi vuốt ve thêm 5 điểm, không thực hiện thao tác chốt Thể lực trong khoảng đó. Xem Thể lực sau khi hồ sơ tải lại.
- **Mong đợi:** +10% bắt đầu từ mốc đạt 30 điểm.
- **Thực tế:** Phép tính áp mức +10% cả vào phần giao giữa kỳ no và khoảng hồi chưa chốt trước khi đạt 30 điểm.
- **Hướng sửa:** Chốt hồi Thể lực theo snapshot cũ khi điểm thân sắp vượt ngưỡng, đồng thời lưu mốc hiệu lực buff để tính hồi từ đúng thời điểm.

## Đổi tên thất bại làm mất tên vừa nhập

- **Mức:** P2.
- **Bằng chứng:** `apps/web/src/components/VetPanel.tsx:285`–`301` gọi `act(...).then(... delete next[pet.id])`. `apps/web/src/hooks/use-panel-action.ts:17`–`32` bắt lỗi API và kết thúc Promise bình thường. API có thể từ chối tên tại `apps/api/src/modules/pets/pets.service.ts:67`–`83`, hoặc thiếu vé ở dòng 229–233.
- **Tái hiện:** Nhập tên qua được kiểm tra định dạng ở client nhưng bị bộ lọc server từ chối, xác nhận dùng vé.
- **Mong đợi:** Giữ tên nháp để sửa sau khi đọc lỗi.
- **Thực tế:** Tên nháp bị xóa ngay cả khi server từ chối. Ô nhập trở về tên đã lưu.
- **Hướng sửa:** Xóa draft khi nhận phản hồi thành công từ mutation.

## Đã kiểm, ổn

- Nhận nuôi kiểm tra vị trí phòng khám, cấp, giới hạn nuôi, và chỉ định chó canh trước khi tạo pet. Ledger và pet được ghi trong cùng transaction.
- Cho ăn kiểm tra thức ăn được phép hoặc lấy giá theo config, khóa người chơi trước khi trừ vật phẩm/Xu và cập nhật kỳ no. Mặc định một bữa thêm 24 giờ, tối đa 7 ngày. Quà ngày kiểm tra mốc thân, trạng thái no và ngày nhận ngay trong transaction.
- Chọn thú đi theo xác minh quyền sở hữu và phát sự kiện realtime. Client và server đều kiểm tra `fedUntil` khi áp tốc độ.
- Vitest từ gốc repo đã chạy `pets.spec`, `city.spec`, `city-player-sync.spec` trong lượt kiểm chung. Các case PostgreSQL và trình duyệt nằm ngoài lượt kiểm.

## Đợt 2 (05/12)

**Kết quả mới: 0 P0 · 2 P1 · 2 P2.** Bằng chứng theo HEAD `main` trước sửa `5f51b65`. Hai lỗi P1 cũ và lỗi nháp đổi tên đã được xử lý trên main trước đợt này.

### P1 — Thú đang đi dạo biến mất khi tải lại gặp lỗi tạm thời

- **Bằng chứng** — `apps/realtime/src/index.ts:218–223`, `apps/realtime/src/server.ts:304–313,812–823`. Sau `PET_CHANGED`, một lần đọc lỗi bị đổi thành cùng giá trị với thao tác bỏ dắt.
- **Tái hiện** — Dắt thú khi đứng gần người khác, rồi đổi tên hoặc cho ăn. Để lượt đọc DB từ handler cập nhật gặp lỗi tạm thời.
- **Mong đợi** — Thử lại lần đọc và tiếp tục dùng snapshot cuối đã xác nhận nếu DB vẫn chưa trả lời.
- **Thực tế** — Gateway ghi thú thành `null` và phát cho những người bên cạnh. Trạng thái có thể khác REST đến khi có lần tải tiếp theo.
- **Đã sửa** — Thử đọc lại một lần. Chỉ xóa thú khi DB trả `null` hợp lệ, và giữ kiểm tra phiên bản để bản đọc cũ không ghi đè bản mới. Test Socket.IO kiểm lỗi một lần, lỗi liên tiếp và bỏ dắt thật.

### P1 — Thử lại mua cơm chó giữa hai bảng có thể dùng key mới

- **Bằng chứng** — `apps/web/src/components/FarmSocial.tsx:49–55`, `apps/web/src/components/VetPanel.tsx:334–342`, `apps/web/src/hooks/use-panel-action.ts:12–18`, `apps/web/src/lib/api.ts:140–153`.
- **Tái hiện** — Mua một bữa cho chó từ tab Vườn, phản hồi bị mất sau khi đã trừ Xu. Mở bảng Thú y ngay trong cùng trang để thử lại bữa vừa mua.
- **Mong đợi** — Cùng đường dẫn, cùng bữa mua và cùng thú cưng dùng lại key chưa rõ kết quả.
- **Thực tế** — Một bảng gửi POST không body, bảng kia gửi `{}`. Helper coi đó là hai lần mua khác nhau.
- **Đã sửa** — Hai bảng dùng cùng payload `{}` cho bữa mua bằng Xu, giữ phân biệt với bữa dùng vật phẩm.

### P2 — Khôi phục phép hồi còn một phần điểm khi vừa mở buff mèo

- **Bằng chứng** — `apps/api/src/modules/pets/pets.service.ts:314–322,408–427`, `packages/game-config/src/index.ts:408–429`.
- **Tái hiện** — Lên bậc bật buff khi Thể lực đang thiếu và vừa hồi được một phần thời gian của điểm tiếp theo.
- **Mong đợi** — Phần thời gian trước mốc được giữ theo tốc độ cũ, phần từ mốc tiếp tục theo tốc độ mới.
- **Thực tế** — Việc chốt mốc hiện giữ Thể lực nguyên đã hồi và đặt lại timestamp để tránh áp buff hồi tố. Phần chưa thành một điểm bị bỏ ở đúng mốc chuyển bậc.

### P2 — Một lần phát thông báo Redis thất bại có thể giữ hình cũ đến lần đồng bộ tiếp theo

- **Bằng chứng** — `apps/api/src/modules/pets/pets.service.ts:94–98`, `apps/realtime/src/index.ts:203–223`.
- **Tái hiện** — Mất Pub/Sub lúc một thay đổi thú cưng được lưu trong DB. Người chơi tiếp tục đứng trong cùng zone.
- **Mong đợi** — Socket tự đồng bộ sau khi Redis nối lại.
- **Thực tế** — Các thành phần xem thú vẫn giữ bản cuối cùng cho đến khi có sự kiện thành công hoặc join lại. Dữ liệu DB và hồ sơ REST đã đúng.

### Đã kiểm, ổn

- Kiểm lại bản sửa cũ trên main. Vuốt ve phát `PET_CHANGED` sau commit, chốt hồi trước khi vượt ngưỡng buff, đổi tên chỉ xóa bản nháp khi thành công.
- API kiểm cấp, vị trí thú y, giới hạn nuôi và chó canh. Vé đổi tên, giá thức ăn, thời hạn no, bậc thân, chi phí nâng bậc và quà lấy từ config. Khóa chủ trước khi trừ vé, Xu hoặc thức ăn.
- Cooldown vuốt ve, số bữa cộng điểm thân, điều kiện quà và ngày nhận được kiểm dưới khóa. Túi đầy làm rollback lượt nhận. Chó đói không bắt trộm, đời cũ `/v1/dog` vẫn dùng cùng service.
- API REST, realtime và cảnh khách dùng cùng quy tắc stage/kích thước/nhãn. Không đổi công thức gameplay hoặc dữ liệu đã publish.
