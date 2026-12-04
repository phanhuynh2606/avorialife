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
