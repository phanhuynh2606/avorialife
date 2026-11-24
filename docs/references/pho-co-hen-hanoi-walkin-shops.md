# Tài Liệu Tham Khảo: Cơ Chế Walk-in Shop & Phố Cổ Hà Nội (Học Từ PHỐ CÓ HẸN)

> **Mục đích:** Tài liệu kỹ thuật tham khảo cho việc nâng cấp bản đồ Hà Nội (`packages/game-client/src/hanoi/` và `packages/game-config/src/hanoi-world.ts`) trong **Avoria Life**, đúc kết từ phân tích mã nguồn công khai của **PHỐ CÓ HẸN** (`frontage.js`, `oq-shopfronts.js`, `facade-phap.js`, `facade-moi.js`, `shop_signs.js`, `sidewalk.js`, `door.js`, `interiors.yml`).

---

## 1. Cơ Chế "Đi Thẳng Vào Cửa Hàng" (2 Tầng Song Song)

PHỐ CÓ HẸN **không** dựng full nội thất mọi tòa nhà ngoài phố (sẽ nổ RAM), nhưng cũng **không** biến mặt phố thành hộp đặc đóng kín. Họ tách thành **2 lớp cửa hàng**:

- **Lớp A — Walk-in Ground Floor (Hàng trăm cửa hàng mặt phố, không load scene):** Khoét hốc sâu `3.0–4.5 m` ngay trong tầng 1 của khối nhà để người chơi bước thẳng từ vỉa hè vào.
- **Lớp B — Full Interior Place (Địa điểm lớn: Karaoke, Bar, Văn phòng, Nhà riêng):** Cửa kích hoạt trigger chuyển `place` liền mạch, dùng chung tọa độ phố (`gate`, `exit`, `bounds`) và có khóa chống dội cửa `2 giây` (chỉ cho đi ngược sau khi bước lệch `≥ 0.15 m`).

### 1.1. Công thức khoét khối nhà 4 mảnh + 1 hàm `shopRoom()` dùng chung

1. **Single Source of Truth giữa Mesh, Collider và Nội thất:**
   ```ts
   // Chỉ khoét cho nhà mặt phố đủ rộng & đủ sâu
   function shopRoom(width: number, depth: number, bodyHeight: number) {
     if (width < 2.2 || depth < 4) return null;
     return {
       RD: Math.min(4.5, depth - 1),       // Độ sâu phòng đi vào được: 3.0 → 4.5 m
       GH: Math.min(2.7, bodyHeight - 0.4),// Chiều cao trần tầng 1: tối đa 2.7 m
       T: 0.14,                            // Bề dày 2 bức vách hông: 14 cm
     };
   }
   ```
2. **Tách 1 khối nhà đặc thành 4 mảnh (áp dụng đồng nhất cho cả Visual Mesh lẫn Walkability Obstacles):**
   - **[1] Khối tầng trên:** `y: GH → bodyHeight`, `d: 0 → depth`
   - **[2] Khối đặc phía sau:** `y: 0 → GH`, `d: RD → depth`
   - **[3] & [4] Hai vách hông mảnh:** dày `T = 0.14 m` ở mép trái/phải, `d: 0 → RD`
   - **Mặt tiền `d = 0`:** Để trống hoàn toàn (hoặc chỉ có 2 mảng kính/tường 2 bên, chừa lối đi `1.3–1.8 m`).
3. **Ánh sáng ấm bên trong với 0 Dynamic PointLight:**
   - Tường hậu trong hốc (`d = RD - 0.01`): màu kem ấm + `emissive(0.32, 0.26, 0.17)`.
   - Trên trần (`y = GH - 0.06`, `d = 0.4 * RD`): 1 hộp đèn tuýp LED dài `1.2 m` dùng `emissive(1.6, 1.4, 1.0)`.
   - Nền hốc nâng `+0.02 m`, lát gạch bông nâu đất hoặc gạch kem.
4. **Chống kẹt nhân vật tuyệt đối:**
   - **Toàn bộ đồ bày bên trong hốc shop & trên vỉa hè đều KHÔNG có collider (`walk-through`).** Chỉ 3 bức tường hông/hậu của khối nhà chặn bước chân.
   - Quầy thu ngân đặt lệch sát 1 bên tường gần cửa (rộng `~0.55 m`), chừa trọn hành lang giữa đi thẳng vào trong.
   - Các khối vá khe (`annex`) nếu lấn `≥ 20%` diện tích hốc `shopRoom` phải tự động bị loại bỏ cả mesh lẫn collider.
5. **Tối ưu LOD / Distance Culling:**
   - **Gần (`≤ 35–45 m`, dùng `ChunkedMesh maxDistance`):** hiện đầy đủ kệ hàng 3 tầng, quầy, quạt trần, lịch bloc, đồ bày theo ngành.
   - **Trung (`45–90 m`):** chỉ giữ vỏ hốc phòng sáng ấm + bóng đèn tuýp (ẩn sạch đồ lặt vặt).
   - **Xa:** 1 mặt phẳng phát sáng ấm nhẹ + biển hiệu.

---

## 2. Công Thức Phố Cổ Hà Nội Nhìn 1 Giây Là Nhận Ra

### 2.1. Dãy nhà ống chống lặp (`rowMassing` + `facade-phap` + `facade-moi`)
- **Trộn 50/50 nhà cổ & nhà ống hiện đại:** ~50% nhà Pháp cổ / Phố Cổ (1–2.5 tầng, mái ngói, vàng mù tạt ~62%, cửa chớp xanh lá/nâu) xen kẽ ~50% nhà ống hiện đại (3–5 tầng: kính khung nhôm, ốp gạch men, ban công kính/inox, lam xanh che nắng, tum ngói đỏ; tối đa 3 nhà hiện đại liên tiếp).
- **3 quy tắc chống lặp theo hàng xóm:**
  1. Hai nhà liền kề không trùng màu tường.
  2. Hai nhà liền kề không trùng cả bề rộng lẫn số tầng.
  3. Không có 3 nhà thấp (1–1.5 tầng) nối tiếp nhau → tạo đường chân trời nhấp nhô *cao–thấp–cao*.
- **Chi tiết nhô khỏi mặt tường (`10–70 cm`):** Cửa sổ đứng tỉ lệ `1:2` có mũ cửa + khung + bệ nhô `10–14 cm`, 40% cửa chớp mở gập, 25–30% ô kính tầng trên phát sáng vàng ấm về đêm, ban công con tiện bê tông / lan can sắt, cục nóng điều hòa (20%), mái tôn che cửa sổ (20%).
- **Tường hồi lộ thiên & tường đầu dãy:**
  - Đầu dãy ra ngã ba (`neighbour < 0.5 m`): trổ `1–2` cửa sổ chớp hông/tầng + vệt nước mưa dưới bệ.
  - Tường hông cao hơn nhà bên cạnh `≥ 2.5 m`: thêm mảng vữa xi măng xám vá tường, bóng mờ mái ngói cũ, ống thoát nước dọc tường, vệt rêu đen răng cưa dưới gờ mái.
  - Khe đất xéo `0.08–2.5 m` giữa 2 lô xoay góc: tự đổ tường vá khe cao bằng nhà thấp hơn.

### 2.2. Hệ thống Biển Hiệu 5 kiểu + Biển Vẫy Dọc (`blade sign`)
- **5 kiểu biển chọn theo ngành hàng** (khai báo bằng data trên cấu hình phố/shop, không hard-code code thực thể):
  1. `son`: Biển tôn/bạt khung sắt gắn cách tường `15 cm`.
  2. `maivai`: Chữ in thẳng lên mái hiên bạt dốc (quán phở, ăn vặt, cafe).
  3. `hopden`: Hộp đèn khung nhôm dày `30 cm` tự phát sáng ban đêm (bia hơi, giày dép, tiện lợi).
  4. `go`: Biển gỗ tối có con sơn đỡ (sách, tranh, lụa, bạc, khắc đá).
  5. `chunoi`: Nền đá/tối + bảng chữ nổi + 2 đèn rọi cổ ngỗng (boutique, cafe hiện đại).
- **Biển vẫy dọc (`0.5 × 1.3–2.3 m`):** Có ở 30–85% shop tùy ngành. **Mẹo quan trọng:** Cả 1 dãy phố treo biển vẫy ở **cùng 1 phía mép cửa** (`bside = -1` hoặc `+1`) để 2 nhà liền kề không bao giờ va nhau; dùng lại chính UV atlas biển chính xoay 90° (giữ nguyên **1 draw call** trong `HanoiSigns.tsx`!).
- **Mái hiên bạt & Cờ đỏ:** ~42% bung mái hiên bạt sọc/trơn, phần còn lại cuộn tròn trên trục; ~40% treo cờ đỏ tầng 2 ở mép đối diện biển vẫy.

### 2.3. Vỉa Hè 3 Dải + 6 "Khoảnh Khắc Đời Thường" (InstancedMesh, 0 collider)
- **Dải Tường (`0 → 0.4 m`):** Chồng ghế nhựa, két bia, chậu cây (luôn chừa trống `±0.65–0.7 m` trước lối vào cửa hàng!).
- **Dải Đi Bộ (`≥ 1.0 m`):** Luôn sạch thoáng cho người chơi đi bộ, điểm xuyết nắp hố ga gang và khe cỏ nhỏ.
- **Dải Bó Vỉa (`0.85 m` sát lòng đường):** Bàn trà đá nhựa (`38×38×46 cm`) + ghế đẩu `26 cm` + phích/khay trà.
- **6 khoảnh khắc vỉa hè** (tối đa 1 điểm mỗi đoạn phố `≥ 30 m`, 2 bên đường không trùng loại): *gánh hàng rong góc ngã tư*, *góc xe ôm*, *đánh giày*, *đánh chìa khóa*, *cắt tóc vỉa hè*, *bơm vá xe*.

### 2.4. 5 Thứ PHỐ CÓ HẸN Đã Từng Làm Nhưng Phải Tắt (Tránh Lặp Lại Sai Lầm)
1. **Không dựng dây điện / cột điện chằng chịt** quanh khu Hồ Gươm / phố trung tâm (vừa nặng tam giác, vừa rối tầm nhìn).
2. **Không dựng đồ sân thượng & mặt mái cao `≥ 5.5 m` / mặt lưng bị khuất** (player đi bộ dưới đường không thấy).
3. **Không rải hàng dài xe máy đỗ procedural** dọc vỉa hè (rối mắt, chỉ đặt ít xe thật có chọn lọc).
4. **Không đặt bàn thờ Ông Địa ngoài vỉa hè** (nếu có thì đặt bên trong góc cửa hàng, tỉ lệ thưa `1/8`).
5. **Bắt buộc ẩn đồ lặt vặt trong shop ở tầm trung/xa** (`ChunkedMesh maxDistance`).

---

## 3. Ánh Xạ Thẳng Vào Avoria Life (5 Hạng Mục Gọn)

| # | Hạng mục | File chính trong Avoria Life |
|---|---|---|
| 1 | **Walk-in Ground Floor Bay (4 mảnh + `shopRoom()`)** đồng bộ giữa mesh và walkability obstacles, tường hậu `emissive` ấm + thanh đèn tuýp trần (0 PointLight) | `packages/game-client/src/hanoi/nha-ong.ts`, `HanoiGeometry.tsx`, `HanoiShops.tsx`, `packages/game-config/src/hanoi-world.ts` |
| 2 | **Chống lặp hàng xóm + Nhà hiện đại xen kẽ + Cửa sổ tường hồi đầu dãy** | `packages/game-client/src/hanoi/nha-ong.ts`, `HanoiGeometry.tsx` |
| 3 | **Biển vẫy dọc (blade sign) cùng phía + phân loại style biển (hộp đèn / gỗ / bạt)** vẫn giữ 1 draw call atlas | `packages/game-client/src/hanoi/HanoiSigns.tsx` |
| 4 | **TSL Night Shop-Spill** (ánh sáng vàng ấm tầng trệt hắt ra vỉa hè theo `night`, không tăng `NearLampLights`) | `packages/game-client/src/hanoi/nha-ong.ts`, `city-lighting.ts` |
| 5 | **Vỉa hè 3 dải + Khoảnh khắc đời thường bằng `InstancedMesh` (0 collider)** | `packages/game-client/src/hanoi/HanoiStreetLife.tsx` |
