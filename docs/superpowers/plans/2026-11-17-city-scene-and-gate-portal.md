# Kế hoạch thiết kế & triển khai: Khung cảnh ngoài phố (Task 53 + 23) & Luồng sáng cổng

> Trạng thái: **Đã chốt theo handoff** ([2026-11-17-city-scene-handoff-antigravity.md](file:///D:/Projects/avorialife/docs/handoff/2026-11-17-city-scene-handoff-antigravity.md)). Đang hoàn thiện từ bản nháp trong working tree.
> Nguồn: Notion `28.6` (PD-35), `08` (World Spec), `Driver World (Đà Nẵng)`, `Xóm Nông Trại (xom.farm)`, `Avatar (Teamobi)`, Task `53` & `23`, [world.ts](file:///D:/Projects/avorialife/packages/game-config/src/world.ts).
> Phạm vi: `packages/game-config`, `packages/game-client`, `apps/web`. **Không sửa luật kinh tế, không làm thanh toán/nghề P3–P4.**

---

## 1. Mục tiêu

1. **Chuyển cảnh Vườn ↔ Phố mượt mà bằng luồng sáng cổng:**
   - Người chơi đi bộ tới **luồng sáng** ở cuối ngõ vườn → bật `LoadingScreen` (`"Đang ra phố…"`) → kết nối Socket.IO (`apps/realtime`) gửi `zone:join` → xuất hiện ngoài phố tại `SPAWN_POINT` (`z1_xom_cho`, `x: 200, y: 140`) ngay trước **Cổng Xóm Vườn**.
   - Chiều ngược lại: bước vào **luồng sáng** tại `cong_xom_vuon` (`x: 200, y: 150`) → server lưu checkpoint (M16) & thoát presence → bật `LoadingScreen` (`"Đang về vườn…"`) → quay lại nông trại.
2. **Dựng cảnh 3D 2 zone ngoài phố (`600 × 160 m`) có hồn đô thị Việt Nam, không lặp, nhẹ FPS:**
   - **`z1_xom_cho` (Xóm Chợ, `x: 0..300`):** khu dân sinh gần cổng + chợ trời + nhà văn hóa + thú y.
   - **Đường Hoa Sữa (`x: 240..360`, đổi zone tại `x = 300 ± 2 m`):** trục đại lộ nối 2 zone.
   - **`z2_ben_sen` (Trung Tâm Bến Sen, `x: 300..600`):** quảng trường trung tâm, phố dịch vụ, công viên & bờ sông Bến Sen.
3. **Di chuyển & đồng bộ realtime ngoài phố (Task 23):**
   - WASD + click-to-move A* né vật cản, gửi `player:move` lên `apps/realtime`, hiển thị & nội suy `RemotePlayers` trong AOI `32 m`.

---

## 2. Nguyên tắc thiết kế (chắt lọc từ 4 nguồn tham khảo, bỏ đồ cũ lệch tông)

| Nguồn tham khảo | Điểm áp dụng | Điểm tránh |
|---|---|---|
| **Driver World (Đà Nẵng)** | Chia phong cách theo khu (`neighborhood`, `market`, `center`, `river`); chi tiết mặt tiền Việt Nam (bậc tam cấp, cột góc, ban công, mái ngói/hiên); **Sign Atlas** (biển hiệu tiếng Việt vẽ Canvas); material lặp theo world-space. | Không giữ các khối hộp trơn thiếu chi tiết. |
| **Alo Khách Ơi** | Tách rạch ròi **lòng đường (`carriageway`)** và **vỉa hè (`sidewalk`)** theo trục đường rõ ràng. | Không đùn nhà thành khối hộp khô cứng thiếu sinh khí. |
| **Xe ôm — Sài Gòn 3D** | Địa danh/tiệm dễ nhận diện bằng mắt; có **danh mục POI & mũi tên/chỉ đường nhanh** để người mới không lạc trên phố rộng `600 m`. | Không dùng physics nặng. |
| **Avatar & Xóm Nông Trại** | Nhịp tụ tập ngoài trời (Trà đá 8 ghế nhựa, Công viên 12 ghế đá, Quảng trường); bảng màu tươi sáng đồng bộ với bộ cây & avatar Mixamo hiện tại. | **Không** bê lán tôn tạm (`shops.tsx`) hay rào cũ (`surroundings.tsx`) ra phố. |

---

## 3. Chống lặp cảnh: 5 nhóm tạo hình riêng biệt

Không dùng 1 hàm nhân bản nhà hộp cho 17 POI. Chia rõ 5 nhóm:

1. **Điểm mở ngoài trời (không phải nhà hộp):**
   - `cho_troi` (Chợ Trời Hoa Sữa): cụm lều sạp mái bạt sọc nhiều màu (xanh/đỏ/vàng), bàn sạp + sọt hàng.
   - `tra_da_ba_tu` (Quán Trà Đá Bà Tư): góc vỉa hè dưới tán cây, dù che, bàn thấp + 8 ghế nhựa, phích nước.
   - `quang_truong` (Quảng Trường Bến Sen): sân lát đá hoa văn tròn, bục sân khấu sự kiện.
   - `cong_vien`, `khu_cau_ca`, `ben_tau`: thảm cỏ, lối dạo, 12 ghế đá, bờ kè lan can dọc Sông Bến Sen (`y: 156..160`), **cầu gỗ chữ T vươn ra mặt nước** + cọc neo thuyền.
2. **Công trình công cộng:**
   - `nha_van_hoa` (Nhà Văn Hóa Phường): mái ngói đỏ, sân trước có bảng tin.
   - `van_phong_phuong` (Văn phòng Phường): tường trắng/kem, bậc tam cấp rộng, hòm thư góp ý.
   - `thu_y` (Phòng khám Thú Y): tường trắng, dấu thập xanh, cửa kính gọn.
3. **7 tiệm dịch vụ (mỗi tiệm có đạo cụ đặc trưng đặt ở vỉa hè trước cửa):**
   - `tiem_hat_giong`: bao tải hạt + chậu cây non.
   - `tram_thu_mua`: kho mở + chồng sọt gỗ + bảng đơn hàng.
   - `tiem_tien_loi`: cửa kính sáng + quầy bánh mì/sữa chua.
   - `tiem_may`: cửa kính + ma-nơ-canh/giá treo áo + mái hiên vải.
   - `tiem_xe_dap`: giá để xe + xe đạp mẫu dựng trước cửa.
   - `khu_tro_choi`: biển hiệu nổi màu, đèn viền, ki-ốt game.
   - `quan_an_vat`: xe đẩy kính, mái bạt sọc, bàn ghế thấp.
4. **Nhà dân nền xen kẽ (Filler buildings):**
   - Sinh theo seed cố định dọc các lô trống: biến thiên số tầng (1–3 tầng), bề rộng, màu sơn Việt Nam (kem, vàng nhạt, trắng vôi, xanh bạc hà, gạch), kiểu mái (ngói dốc / sân thượng có lan can + chậu cây), ban công & cửa sổ.
5. **Cây, đèn & đạo cụ đường phố:**
   - Đường Hoa Sữa trồng 2 hàng cây hoa sữa tán cao; đèn đường & biển hiệu hộp đèn tự bật sáng từ **18:00 giờ VN** (đồng bộ `lightAt(hour)` hiện có).

---

## 4. Thiết kế kỹ thuật & File dự kiến thay đổi

### A. `packages/game-config/src/world.ts`
- Va chạm chỉ có **1 nguồn**: `OBSTACLES` trong `world.ts` (`BUILDINGS`, `ROADS`, `PIER`, đạo cụ nhỏ), client và server dùng chung. Không dùng Tiled.
- Vỉa hè suy ra từ `ROADS` (nới mỗi bên 3 m), không tạo `SIDEWALKS` riêng; chưa làm làn xe đạp.
- Thêm `isPathWalkable(from, to)` lấy mẫu mỗi `0,25 m` để chặn đi xuyên tường/đạo cụ mỏng; kiểm trong `server.ts` và test `world.spec.ts`.

### B. `packages/game-client/src/`
1. **`gatePortal.tsx`:** Đặt ở `(14, 21.5)` trong vườn và `(200, 152)` trong lòng Cổng Xóm Vườn ngoài phố. Bán kính kích hoạt ~`1,3 m`, chỉ kích hoạt lại sau khi người chơi đã ra xa hơn `3,5 m` (không dùng cooldown theo thời gian).
2. **`cityBuildings.tsx` & `city.tsx`:** 5 nhóm kiến trúc không lặp, Sign Atlas, đường/vỉa hè, sông Bến Sen, đèn tối 18:00; đạo cụ nhỏ đọc cùng tọa độ từ `world.ts`.
3. **`RemotePlayers.tsx` & `player.tsx`:**
   - Dùng `Character` dựng bằng code cho người chơi khác & NPC ngoài phố (vì `useGLTF` dùng chung 1 scene Mixamo).
   - 3 tầng LOD: `≤ 25 m` (`Character` đầy đủ, tối đa Thấp 12 / Trung 24 / Cao 40), `25–60 m` (1 `InstancedMesh` tô màu áo), `> 60 m` (ẩn).
   - Chống kéo ngược khi mạng giật: client đi bằng `walkSpeed × 0,9`, chỉ dịch về vị trí server khi lệch `> 1,5 m`.
4. **`bridge.ts` & `GameCanvas.tsx`:** 1 `<Canvas>` duy nhất, đổi cảnh vườn/phố qua prop `place`.

### C. `apps/realtime/src/server.ts`
- `PLAYER_MOVE` dùng `isPathWalkable(d.pos, target)`.
- AOI: `zone:snapshot` và `player:spawn` chỉ gửi người trong 9 ô AOI (`32 m`); đổi ô gửi `player:spawn` / `player:despawn`. Không hard-code giả định mỗi zone chỉ có 1 phòng.

### C. `apps/web/src/`
1. **`components/LoadingScreen.tsx`:** Thêm prop `label?: string` (mặc định `"Đang vào vườn…"`, truyền `"Đang ra phố…"` / `"Đang về vườn…"` khi chuyển cảnh).
2. **`lib/realtime.ts` (Mới):** Bọc `socket.io-client` kết nối `apps/realtime` với JWT token, xử lý `zone:join`, `player:move`, `zone:snapshot`, `zone:changed`, `command:error`, tự reconnect.
3. **`app/play/page.tsx` + `components/CityPoiNav.tsx` (Mới):**
   - Quản lý `location: "farm" | "city"`: khi nhận `enterCity` → hiện `LoadingScreen("Đang ra phố…")` → nối socket `zone:join` → tắt loading khi nhận `zone:snapshot`.
   - Khi ở phố: hiện thanh **Tìm đường / POI nhanh** (danh sách 17 POI theo zone, khoảng cách mét + mũi tên chỉ hướng, học từ *Xe ôm Sài Gòn 3D*).

---

## 5. Quyết định đã chốt (theo handoff)

1. Va chạm 1 nguồn `OBSTACLES` trong `world.ts` + `isPathWalkable(from, to)`; không dùng Tiled.
2. Một `<Canvas>` duy nhất, đổi cảnh qua prop `place`, `LoadingScreen` phủ lên trên.
3. Bà Tư, Chú Sáu, Anh Tín đứng cả ở ngõ vườn lẫn ngoài phố là chấp nhận được.
4. Luồng sáng ở `(14, 21.5)` (vườn) và `(200, 152)` (phố), bán kính `1,3 m`, reset sau khi ra xa `> 3,5 m`.
5. Client đi `walkSpeed × 0,9`, chỉ sync lại khi lệch `> 1,5 m`.
6. Người chơi khác/NPC ngoài phố dùng `Character` code + 3 tầng LOD; server lọc 9 ô AOI.
7. Vỉa hè suy ra từ `ROADS` (+3 m mỗi bên).

---

## 6. Thứ tự thực hiện sau khi duyệt kế hoạch

1. **Bước 1:** Cập nhật `OBSTACLES` + `ROADS` trong `packages/game-config/src/world.ts` + test `world.spec.ts`.
2. **Bước 2:** Tạo `gatePortal.tsx` + mở rộng `LoadingScreen.tsx` + `bridge.ts` + `lib/realtime.ts` để thông luồng **Nông trại ↔ Luồng sáng ↔ Loading ↔ `zone:join`**.
3. **Bước 3:** Dựng `cityBuildings.tsx` + `city.tsx` (5 nhóm kiến trúc không lặp, Sign Atlas, đường/vỉa hè, sông Bến Sen, đèn tối 18:00).
4. **Bước 4:** Dựng `RemotePlayers.tsx` + nối `player.tsx` ngoài phố + `CityPoiNav.tsx` + kiểm tra va chạm, chuyển zone `x = 300 ± 2 m`, và chạy `typecheck` + `test`.
