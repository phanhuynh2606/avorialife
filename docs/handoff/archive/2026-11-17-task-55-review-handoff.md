# Review Task 55 (Cửa hàng ngoài phố + Điện thoại) — giao Antigravity

> Kế hoạch gốc: [2026-11-17-task-55-city-shops-phone.md](../../superpowers/plans/2026-11-17-task-55-city-shops-phone.md). Claude đã review, PO đã chốt.
> Sửa kế hoạch gốc theo file này rồi mới code.

---

## 1. Phải sửa trong kế hoạch

1. **Presence hết hạn khi đứng yên.** Key `presence:*` có TTL 60 giây, nhưng realtime chỉ gia hạn khi có gói di chuyển (`PRESENCE_REFRESH_MS` 20 giây). Người chơi đứng yên ở quầy quá 1 phút thì bị `NOT_IN_RANGE`.
   → `apps/realtime` gia hạn presence bằng timer mỗi 20 giây cho mọi socket đang ở zone, kể cả khi không di chuyển. Thêm test "đứng yên 70 giây vẫn mua được".
2. **Không có Redis hoặc presence thì từ chối.** Không dùng `@Optional` để bỏ qua bước kiểm tra, vì như vậy production cấu hình sai sẽ bị mở toang.
   → `assertNearPoi` ném `NOT_IN_RANGE` khi thiếu Redis hoặc thiếu presence. Test cũ truyền Redis giả có presence hợp lệ.
3. **Ngồi nghỉ tính theo khối 10 phút, bỏ `rest/stop`.** Client tự tắt khi rời POI thì không chặn được gian lận.
   → `POST v1/city/rest/start`: kiểm vị trí, ghi `restUntil = now + 10'`, cộng vào phút đã nghỉ trong ngày, kiểm trần 60 phút/ngày.
   - Trà Đá: trừ 5 Xu qua `applyLedger` có idempotency.
   - Ghế đá Công Viên: miễn phí, yêu cầu Lv 13.
   - Rời chỗ vẫn hưởng hết khối đã bắt đầu. Muốn nghỉ tiếp thì bấm lại tại chỗ.

## 2. Đã chốt

4. **Xe đạp là cờ trên `Player`, không phải item.** Dùng `Player.bicycleAt DateTime?` và endpoint riêng `POST v1/city/bicycle/buy`. Trong một transaction: kiểm vị trí `tiem_xe_dap`, Lv 6, chưa có xe, trừ 800 Xu qua `applyLedger`. Không thêm `item_bicycle` vào `shop.offers`, vì item có thể bán ở chợ hoặc tặng nhau.
5. **Không có sự kiện `bicycle:toggle`.** Realtime đọc `bicycleAt` lúc `zone:join`. Đã có xe thì trần tốc độ là `bicycleSpeed`; client bật/tắt đạp xe bằng phím `B` và đi chậm hơn trần 10%.
6. **Cột nghỉ trên `Player`:** chỉ `restUntil DateTime?`, `restMinutesToday Int @default(0)`, `restDay DateTime?` (ngày game theo `getGameDayStart`). Bỏ `restResetAt`.
7. **Hồi ×2 trong `calculateLazyEnergyRecovery`:** chỉ nhân ×2 cho phần chồng lên nhau giữa `[lastEnergyAt, now]` và `[restUntil − 10', restUntil]`, vẫn kẹp ở mức thể lực tối đa. Viết test cho 3 trường hợp:
   - khoảng nghỉ nằm trọn trong đoạn đang tính;
   - khoảng nghỉ cắt ngang đoạn đang tính;
   - chốt thể lực nhiều lần trong lúc đang nghỉ (không được nhân hai lần).
8. **Ngoại hình xe đạp:** mesh xe đơn giản dựng bằng `makeKit`, gắn dưới chân người chơi và người khác. Khi đạp xe, nhân vật giữ tư thế `idle`; ghi `shortcut:` để thay khi có clip đạp xe.
9. **Tiệm May (`tiem_may`):** mở màn đổi trang phục miễn phí hiện có, kèm thông báo "hàng mới ở Task 57". Không tự đặt giá 30 món.
10. **Phòng khám Thú Y (`thu_y`)** — sửa câu "chưa có bảng `Dog`": thực tế đã có `GuardDog`, API `v1/dog` và config `steal.dog`.
    - Tạo `VetPanel` **chia theo mục**. Đợt này chỉ có mục "Chó canh vườn": nhận nuôi (Lv 9 / 300 Xu), mua cơm chó (20 Xu / 24 giờ), nâng bậc (Lv 19 / 3.000 Xu), đều gọi `v1/dog`.
    - Tách phần chó trong `FarmSocial.tsx` ra, dùng chung với `VetPanel`.
    - Nhận nuôi và nâng bậc kiểm `NOT_IN_RANGE` tại `thu_y`. Mua cơm chó làm được từ xa (vườn, điện thoại).
    - Không bán con giống gà/bò/heo ở Thú Y; phần đó vẫn ở `BarnPanel` trong vườn.
    - Không đổi `GuardDog`, không thêm trường thú cưng vào realtime. Thú cưng nhiều loài và dắt đi dạo làm ở task **PET-001**.
    - Vẽ con chó trong vườn (cạnh cổng) khi người chơi đã nhận nuôi.

## 3. Test và Definition of Done

- `NOT_IN_RANGE`: test 3 trường hợp: đang ở vườn (presence `zoneId: null`), ở phố nhưng ở xa, và đứng đúng chỗ.
- Test khóa hành vi: `POST v1/shop/buy` hạt giống/phân và `sellItem` vẫn dùng được từ xa.
- Chợ Trời: chặn mua và đăng bán khi ở xa, còn xem giá thì vẫn được. Xóa dòng `shortcut:` ở `market.service.ts:42`.
- Điện thoại: 7 app. Mục **Sự Kiện** chỉ hiện "sắp có" (chưa có EVENT-001).
- Migration chỉ thêm cột.
- Chạy `typecheck`, `test` (cả `apps/realtime`, giờ đã chạy `vitest run`), `build`.
- Cập nhật Notion **27**:
  - hồi ×2 (Trà Đá 5 Xu/10 phút, ghế đá Lv 13, trần 60 phút/ngày);
  - xe đạp (800 Xu, Lv 6, tốc độ);
  - điện thoại 7 app, việc nào phải đứng tại chỗ;
  - Thú Y (chó canh).
- Chỉ `git add` file của task này. Gửi diff cho Claude review.
