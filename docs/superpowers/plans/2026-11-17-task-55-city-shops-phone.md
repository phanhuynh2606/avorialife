# Kế hoạch triển khai Task 55: Cửa hàng ngoài phố + Điện thoại trong game, kiểm khoảng cách (SHOP-002, ADR-033)

> Trạng thái: **Đã chốt theo review** ([2026-11-17-task-55-review-handoff.md](file:///D:/Projects/avorialife/docs/handoff/2026-11-17-task-55-review-handoff.md)). Sẵn sàng triển khai.
> Nguồn: Notion Task `55`, `28.6` (§3–§4), `28.1`, [shop.service.ts](file:///D:/Projects/avorialife/apps/api/src/modules/shop/shop.service.ts), [world.ts](file:///D:/Projects/avorialife/packages/game-config/src/world.ts).
> Phạm vi: `packages/game-config`, `packages/contracts`, `packages/database`, `apps/api`, `apps/realtime`, `apps/web`, `packages/game-client`.

---

## 1. Mục tiêu & Hiện trạng

- **Đã có sẵn trong code:**
  - `ShopService`: `getAvailableItems`, `buyItem` (`shop.offers` + `perPlayerLimit`), `sellItem`, `eatMeal` (`POST v1/shop/eat` với `SHOP_MEALS` 15/30 Xu và `SHOP_MEALS_DAILY_LIMIT = 3`).
  - `GuardDog` + API `v1/dog` + config `steal.dog` + UI trong `FarmSocial.tsx`.
  - `apps/realtime` ghi `presence:${playerId}` (`{ zoneId, x, y }`, TTL `60s`) vào Redis; `RedisTokenService.get()` đã có trong `apps/api`.
  - `isNearPoi(p, poiCode)` trong `packages/game-config/src/world.ts`.
  - `Hud.tsx` có `NpcShopPanel`, `OrdersPanel`, `FriendsPanel`, `MailPanel`, `MarketPanel`, `CityPoiNav`.

---

## 2. Thiết kế kỹ thuật đã chốt

### A. Gia hạn presence khi đứng yên (`apps/realtime/src/server.ts`)
- Thêm timer mỗi **20 giây** (`PRESENCE_REFRESH_MS`) gia hạn `presence:${playerId}` cho mọi socket đang ở trong zone (kể cả khi không gửi gói di chuyển), tránh hết hạn TTL 60 giây khi đứng yên ở quầy.

### B. Kiểm khoảng cách qua Redis (`apps/api/src/common/poi-range.ts`)
- Helper `assertNearPoi(redis: RedisTokenService | undefined, playerId: string, poiCode: string)`:
  - **Không** bỏ qua khi thiếu Redis hoặc thiếu presence: thiếu Redis, thiếu key `presence:*`, `zoneId == null`, hoặc `!isNearPoi({ x, y }, poiCode)` đều ném `BadRequestException({ code: "NOT_IN_RANGE", message: ... })`.
  - Test cũ truyền Redis giả có presence hợp lệ.
- Áp dụng tại:
  - `ShopService.eatMeal` (`POST v1/shop/eat`) → kiểm `tiem_tien_loi`.
  - `MarketService` → kiểm `cho_troi` khi **mua** và **đăng bán**; xem giá (`GET`) vẫn dùng được từ xa. Xóa `// shortcut:` dòng 42.
  - `DogService` (`v1/dog`) → **nhận nuôi** và **nâng bậc** kiểm `thu_y`; **mua cơm chó** làm được từ xa (vườn, điện thoại).
  - `CityService` (`POST v1/city/rest/start`, `POST v1/city/bicycle/buy`) → kiểm `tra_da_ba_tu` / `cong_vien` và `tiem_xe_dap`.
- **Không** chặn `NOT_IN_RANGE` ở `ShopService.buyItem` (hạt giống/phân) & `sellItem` (nông sản).

### C. Ngồi nghỉ khối 10 phút & Hồi ×2 (`packages/database`, `packages/game-config`, `apps/api`)
- Migration **chỉ thêm cột** trên `Player`:
  - `restUntil DateTime?`
  - `restMinutesToday Int @default(0)`
  - `restDay DateTime?` (ngày game theo `getGameDayStart`)
  - `bicycleAt DateTime?`
- `REST_CONFIG` trong `packages/game-config`:
  - `teaPriceXu: 5`, `blockMinutes: 10`, `parkUnlockLevel: 13`, `multiplier: 2`, `maxMinutesPerDay: 60`.
- **Bỏ `rest/stop`.** `POST v1/city/rest/start` (`{ poiCode: "tra_da_ba_tu" | "cong_vien" }`):
  - Kiểm `assertNearPoi`, kiểm `level >= 13` nếu là `cong_vien`, kiểm chưa hết trần `60 phút/ngày` (theo `restDay`).
  - Tính khối `10 phút`: đặt `restUntil = now + 10'`, cộng `10` vào `restMinutesToday`. Nếu `tra_da_ba_tu`, trừ `5 Xu` qua `applyLedger` với idempotency.
  - Rời chỗ vẫn hưởng hết khối đã bắt đầu; muốn nghỉ tiếp thì bấm lại tại chỗ.
- `calculateLazyEnergyRecovery`:
  - Nhân ×2 **chỉ cho phần thời gian giao nhau** giữa `[lastEnergyAt, now]` và `[restUntil − 10', restUntil]`, kẹp ở `maxEnergy`.

### D. Xe đạp (`Player.bicycleAt`, `apps/api`, `apps/realtime`, `packages/game-client`)
- `POST v1/city/bicycle/buy`: trong 1 transaction kiểm `assertNearPoi(..., "tiem_xe_dap")`, `level >= 6`, `bicycleAt == null`, trừ `800 Xu` qua `applyLedger`, đặt `bicycleAt = now`. (Không thêm `item_bicycle` vào `shop.offers`).
- `apps/realtime`: không có sự kiện `bicycle:toggle`. Đọc `bicycleAt` lúc `zone:join`: có xe + `level >= 6` thì `d.speed = WORLD_CONFIG.bicycleSpeed`.
- `packages/game-client`:
  - `player.tsx`: phím `B` (hoặc nút trên HUD) bật/tắt đạp xe, đi bằng `bicycleSpeed * 0.9` khi đang đạp.
  - Mesh xe đạp đơn giản dựng bằng `makeKit`, gắn dưới chân nhân vật (và `RemotePlayers` nếu có trạng thái hoặc người chơi chính); khi đạp xe nhân vật giữ tư thế `idle` (ghi `// shortcut:` thay khi có clip đạp xe).

### E. Điện thoại, Cửa hàng & Thú Y (`apps/web`, `packages/game-client`)
1. **`PhonePanel.tsx`:** Nút **📱 Điện thoại** trên HUD mở 7 app: `Hạt Giống`, `Thu Mua`, `Đơn Hàng`, `Bạn Bè`, `Hộp Thư`, `Bản Đồ`, `Sự Kiện` (mục Sự Kiện hiện "sắp có").
2. **Bấm / phím `E` ngoài phố (`openCityPoi`):**
   - `tiem_tien_loi`: modal **Tiệm Tiện Lợi Cô Mai** (`SHOP_MEALS` → `POST v1/shop/eat`).
   - `tra_da_ba_tu`: modal **Quán Trà Đá Bà Tư** (nghỉ 10' 5 Xu + thoại/nhiệm vụ Bà Tư).
   - `cong_vien`: nút **Ngồi ghế đá hồi ×2** (10' miễn phí, Lv 13).
   - `tiem_xe_dap`: modal **Tiệm Xe Đạp Chú Bảy** (800 Xu, Lv 6).
   - `cho_troi`: mở `MarketPanel`.
   - `tiem_may`: mở màn đổi trang phục miễn phí hiện có, kèm thông báo "hàng mới ở Task 57".
   - `thu_y`: **`VetPanel.tsx`** chia theo mục (đợt này chỉ có mục **Chó canh vườn** tách từ `FarmSocial.tsx` dùng chung với `VetPanel`: nhận nuôi Lv 9 / 300 Xu, mua cơm chó 20 Xu / 24h, nâng bậc Lv 19 / 3.000 Xu qua `v1/dog`; không bán con giống gà/bò/heo ở Thú Y).
3. **Vẽ con chó trong vườn:** khi người chơi đã nhận nuôi chó, vẽ chú chó đơn giản bằng code đứng cạnh cổng vườn.

---

## 3. Test & Definition of Done

- `NOT_IN_RANGE`: test 3 trường hợp (đang ở vườn `zoneId: null`, ở phố nhưng đứng xa, đứng đúng chỗ).
- Realtime: test đứng yên 70 giây vẫn còn presence / mua được.
- Shop: `POST v1/shop/buy` (hạt/phân) & `sellItem` vẫn dùng được từ xa.
- Chợ Trời: chặn mua & đăng bán khi ở xa, xem giá vẫn được.
- `calculateLazyEnergyRecovery`: test 3 trường hợp (trọn khoảng nghỉ, cắt ngang, chốt nhiều lần không nhân đôi).
- Nghỉ: test khối 10 phút, trần 60 phút/ngày, Trà Đá 5 Xu idempotency, Công Viên Lv 13.
- Xe đạp: test mua 1 lần 800 Xu tại `tiem_xe_dap` Lv 6.
- Thú Y: nhận nuôi & nâng bậc kiểm `thu_y`; mua cơm chó từ xa được.
- `pnpm run typecheck`, `pnpm run test` (gồm `apps/realtime`), `pnpm run build`.
- Cập nhật Notion trang **27**.
