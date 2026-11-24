# Hướng Dẫn Thiết Kế & Nâng Cấp UI 10 Minigame Avoria Life (Tham Khảo `boardgamevui.com`)

> **Nguồn bằng chứng (REA Static Analysis):**
> - Target: `https://boardgamevui.com/` (BGVN) — **trùng khớp đúng 10/10 minigame** đang có trong `apps/web/src/components/minigame/boards/` của Avoria Life.
> - REA Evidence ID: `ev_cff197f7dff436325748ce42f6217c67ccfe3497452bf88785d7a23e88cce4a1` — phân tích tĩnh `11/11` script chính (`shared/ui/feel.js` + `main.js` của cả 10 game), `0` lỗi parse, `64,606` AST nodes, kết hợp đọc trực tiếp `scene3d.js` / `city.js` / CSS của cả 10 game.
> - Tài liệu này viết để **đưa thẳng cho Claude** triển khai nâng cấp UI minigame trong Avoria Life mà không phá hợp đồng server-authoritative.
> - **Bổ sung 2 game bài mới (Tá Lả & Sâm Lốc):** xem đặc tả đầy đủ luật + thuật toán + bot + UI tại [`bgvn-tala-sam-spec.md`](./bgvn-tala-sam-spec.md).

---

## 0. Nguyên Tắc Bắt Buộc Khi Implement Trong Avoria Life

1. **Giữ nguyên Server-Authoritative & `BoardProps<V>`:**
   - 10 renderer trong `apps/web/src/components/minigame/boards/*.tsx` chỉ đọc `view`, `tableId`, `hints`, `mySeat`, `seats`, `canAct`, `deadline` và gọi `act(action)`.
   - Không sửa logic luật ở `packages/domain` hoặc contract trừ khi được yêu cầu rõ.
   - Chỉ mở gợi ý nước đi khi `hints === true` (`hintsAllowed(t.seatList)` trong `MinigamePanel.tsx`).
2. **Giữ bản sắc thẩm mỹ & asset sẵn có của Avoria Life:**
   - Tận dụng toàn bộ ảnh có sẵn trong `apps/web/public/minigames/` (quân gỗ Cờ Vua, tượng Cờ Thú, chiếu & linh vật Đông Hồ Bầu Cua, bàn gỗ chạm sen Ô Ăn Quan, mặt bàn nỉ Tiến Lên, icon nhà/hotel/landmark Cờ Tỷ Phú, 2 mặt sau bài `back-crimson` / `back-jade`).
   - Học từ BGVN: **bố cục vừa khít `100dvh`, phản hồi chạm/âm thanh zero-asset, trạng thái lượt cực rõ, giảm bấm nhầm trên mobile, micro-animation mượt**.
3. **Tôn trọng `prefers-reduced-motion` & không cài thêm npm package mới.**

---

## 1. Hệ Thống "Game Feel" Dùng Chung Cho Cả 10 Game

### 1.1. Viewport-Fit Layout (`container-type: size`)
- Bọc khu bàn bằng container `container-type: size; flex: 1; min-height: 0; display: grid; place-items: center;`.
- Bàn vuông `1:1`: `width: min(100cqw, 100cqh, 580px); aspect-ratio: 1;`.
- Bàn `9:10` (Cờ Tướng): `width: min(100cqw, 90cqh, 600px); aspect-ratio: 9 / 10;`.
- Lưới `N×N` (Caro): `--cs: min(calc((min(100vw, 680px) - 24px) / var(--n)), calc((100dvh - 240px) / var(--n)));`.
- Thêm `touch-action: manipulation; user-select: none; -webkit-tap-highlight-color: transparent;`.
- **Mobile xoay ngang (`@media (orientation: landscape) and (max-height: 560px)`):** chuyển từ xếp dọc sang 2–3 cột ngang để bàn chiếm tối đa chiều cao.

### 1.2. Nút lún vật lý & Khung "Tới lượt bạn!" (`.mg-turn-dock`)
- Mọi nút tối thiểu `min-height: 44px`, có bevel đáy `inset 0 -3px 0 rgba(0,0,0,.22)`, lún `translateY(1px) scale(.97)` khi `:active`.
- Khi `canAct === true`: thanh nút hành động gắn `.mg-turn-dock` có viền vàng nhịp nhẹ (`#ffc83d`) + nhãn pill nổi `"🎲 Tới lượt bạn!"`.
- Trong `MinigamePanel.tsx`: nếu `document.hidden && canAct` → nháy `document.title` luân phiên `"🎲 Tới lượt bạn!"` mỗi 900ms, quay lại tab thì tắt ngay.

### 1.3. WebAudio SFX Zero-Asset (`apps/web/src/lib/minigame-sfx.ts`) + Haptic
Tổng hợp 100% bằng WebAudio (0 file `.mp3`/`.wav`, ~120 dòng), kèm nút 🔊/🔇 trên `.mg-room-head` lưu `localStorage`:
- `uiTick(primary)`: sine `880→1320Hz` (nút chính) / `620→360Hz` (nút phụ), debounce 45ms + `navigator.vibrate?.(8)` trên touch.
- `knock(capture)`: tiếng gõ gỗ cờ (lowpass noise 30ms + 3 mode sine `[430, 960, 1620]Hz`, `ring 0.08s`); ăn quân đánh 2 nhịp lệch `75ms`.
- `cardPlay(n)` / `cardSnap` / `chop` (noise sweep `5200→800Hz` + bass `90Hz` + ngân `1760Hz`).
- `diceRoll` (8–10 burst noise `1400–4000Hz`) / `hop` / `kick` / `pebbleDrop` (`760 + rand*160Hz`).
- `turn` / `win` / `lose` / `bad`.

### 1.4. Lớp hiệu ứng nổi (`MinigameFxLayer`)
- **Queued Center Banner** (xếp hàng tối đa 3, `1.2s`): `Chiếu tướng!`, `CHẶT! 🔪`, `Đá bay màu!`, `Tới trắng!`.
- **Floating Delta Text** (`+200`, `-150`, `Bỏ 🙈`, `Vụt! 🌀 +14`).
- **Screen Shake (`.mg-shake`)** khi chặt heo / chìm tàu / bị đá ngựa / phá sản.
- **Canvas WinBurst:** 1 `<canvas>` 2.4s (40–70 mảnh confetti), tránh tạo 120 DOM node.

### 1.5. Nâng cấp `PlayingCard.tsx`
- Vân giấy bài bằng `feTurbulence` SVG data-URI + gradient trắng ngà `#fffefa → #f2ebdc`.
- `container: pc-card / inline-size;` → dưới `48px` tự đổi sang layout compact (số to + chất to ở giữa).
- Trạng thái: `.heo` (viền vàng lá 2), `.picked` (nhấc `-16px` + hào quang cam-vàng), `.dim` (mờ lá không đi được), `.hl` (viền sáng lá ghép được cùng bộ đang chọn).

---

## 2. Phân Tích Chuyên Sâu: Cờ Tỷ Phú 3D (và Các Game 3D) Trên BGVN

**Xác nhận từ source code BGVN:** Trên `boardgamevui.com`, có **4/10 game dùng Three.js 3D**:
- **3D mặc định:** **Cờ Tỷ Phú Sài Gòn 3D** (`typhu/js/scene3d.js` 54 KB + `city.js` 19 KB) và **Cờ Cá Ngựa 3D** (`cangua/js/scene3d.js` 41 KB).
- **Có nút bật/tắt 3D tùy chọn (mặc định 2D):** **Cờ Vua** (`covua/js/view3d.js` 12 KB) và **Cờ Thú** (`cothu/js/scene3d.js` 23 KB).

### 2.1. Cách BGVN dựng Cờ Tỷ Phú 3D siêu nhẹ (0 file `.glb`!)
1. **Toàn bộ 40 ô dựng bằng `BoxGeometry` + `CanvasTexture` động (`tileCanvas`):**
   - Mỗi ô chỉ redraw texture khi `owner / mort / rent` của ô đó thay đổi (cache theo key JSON).
   - 4 ô góc xoay chữ chéo `-45°`; ô bị thế chấp đóng dấu đỏ chéo `THẾ CHẤP` trực tiếp lên canvas ô.
   - Bàn đặt trên đế xanh lá viền vàng (`BoxGeometry`), giữa bàn là 1 `plazaCanvas` 1024×1024 + 2 chồng thẻ 3D `Cơ Hội` / `Khí Vận` (6 hộp xếp xoay lệch nhẹ).
2. **Nhà / Landmark / Cờ cắm đất 100% Procedural Geometry:**
   - Nhà (`house`): `BoxGeometry` thân kem + `ConeGeometry(4)` mái nhọn màu chủ sở hữu.
   - Landmark (`landmark`): 3 tầng tháp kính `CylinderGeometry(4)` + chóp vàng + ngôi sao `OctahedronGeometry` xoay trên đỉnh.
   - Cờ chủ quyền (`flag`): cắm khi đất trống đã có chủ. Tất cả có hiệu ứng nảy `pop()` bounce khi vừa xây/mua.
3. **Phông nền thành phố Low-Poly xung quanh bàn (`city.js`):**
   - Các biểu tượng Sài Gòn (Nhà thờ Đức Bà, Bưu điện, Chợ Bến Thành, Bitexco, Landmark 81...) dựng bằng vài khối hộp/trụ/chóp.
   - Dùng 1 texture cửa sổ `64×128` làm `emissiveMap` → đổi 3 theme **Ngày nắng / Hoàng hôn / Đêm Sài Gòn** bằng cách tăng `emissiveIntensity` (0 → 1.4) + bật 4 đèn đường + 400 điểm sao (`THREE.Points`).
4. **Tối ưu hiệu năng & UX cực thực tế:**
   - **3 mức chất lượng (`low / med / high`):** `low` tắt `antialias`, `shadow: 0`, `city: 0` (ẩn nền thành phố), `tex: 150px`; mobile tự chọn `med`.
   - **Camera mặc định đứng yên (`spin: false`):** BGVN từng xoay camera theo từng quân đi nhưng tắt mặc định từ 20/11/2026 vì chóng mặt; hỗ trợ chuột trái pan, chuột phải xoay, chạm < 7px mới tính là click ô (`Raycaster`).
   - **Xúc xắc vẫn có lớp CSS 3D cube (`#dice-ov`)** rơi ở giữa màn hình + nút giữ lực `#rollfab` để nhìn rõ số bất kể góc quay camera 3D!

### 2.2. Cách BGVN dựng Cờ Cá Ngựa 3D siêu nhẹ (`cangua/js/scene3d.js`, 0 file `.glb`!)
1. **Bố cục chữ thập 15×15 kinh điển** (4 góc là 4 sân chuồng, 56 ô đường đua đi chữ thập, 4 cầu thang bậc đích `1..6` cao dần về tâm `STEP_H(n) = 0.1 + n * 0.075`, chính giữa đặt **Cúp Vàng `LatheGeometry` + ngôi sao xoay**).
2. **Tối ưu draw call:**
   - Toàn bộ **56 ô đường đua bo góc** gom vào đúng **1 `InstancedMesh`** (`roundTile` ExtrudeGeometry + `setColorAt`).
   - Toàn bộ **cột & thanh hàng rào 4 chuồng** gom vào **2 `InstancedMesh`** (`posts`, `rails`) + nhà chuồng ngựa mini + cuộn rơm ở góc.
   - Đèn chớp hiệu ứng đá ngựa/pháo hoa dựng sẵn `2 PointLight(intensity = 0)` từ lúc khởi tạo (chỉ đổi cường độ, không thêm/bớt đèn gây biên dịch lại shader).
3. **16 quân ngựa procedural (`knightGeo` `ExtrudeGeometry`)** có đế trắng, cổ màu phe, bờm, mắt, tự xoay mặt theo chiều đi (`restYaw`); khi nhiều ngựa đứng chung ô an toàn tự xếp vòng tròn (`r = 0.24`) khỏi đè nhau.
4. **Chế độ Vui (`fun`):** Ô an toàn gắn decal khiên xanh `🛡️`; 4 cổng dịch chuyển `🌀` là `TorusGeometry` tím `emissive` + nhãn `CỔNG +14`, có animation chui cổng xoay tít thu nhỏ rồi bật ra cổng đích + hạt `burst`.
5. **Chạm cực dễ trên mobile (`marks` pool + `pickAt` bán kính 52px):** Mỗi nước đi hợp lệ hiện vòng sáng (đỏ nếu đá địch, vàng nếu đi thường) + **ngựa ma mờ (`opacity 0.42`)** tại ô đích + nhãn nổi `ĐÁ! 6 ô` / `Xuất chuồng`; `pickAt()` chiếu 3D → màn hình 2D với bán kính bắt chạm **52px** quanh ngựa, ô đích và nhãn nổi. Hover nút ở thanh dưới sẽ `pulseMark(i)` làm nhấp nháy đúng nước đi đó trên bàn 3D.

### 2.3. Trade-off cho Avoria Life: Nên làm Cờ Tỷ Phú & Cờ Cá Ngựa 2D/2.5D hay 3D?

| Tiêu chí | Phương án A: 2D / 2.5D Nâng Cấp (CSS + Sổ Đỏ + Xúc xắc 3D CSS) | Phương án B: Bàn 3D Three.js Procedural (`TyPhuBoard3D` + nút chuyển `2D / 3D`) |
|---|---|---|
| **Tài nguyên GPU/VRAM** | **Rất nhẹ (0 WebGL context thêm)** — cực an toàn vì Avoria đang mở sẵn cảnh 3D thành phố Hà Nội phía sau `MinigamePanel`! | Cần mở thêm WebGL/WebGPU canvas (hoặc **bắt buộc tạm pause render loop** cảnh phố Hà Nội nền khi đang mở bàn 3D để tránh iOS Safari/máy yếu bị tụt FPS hoặc context lost). |
| **Tốc độ làm & bảo trì** | Nhanh (1–2 ngày), sạch đẹp trên mọi kích thước màn hình, không lỗi chữ nhỏ. | Lâu hơn (3–5 ngày): cần OrbitControls, raycaster, CanvasTexture 40 ô, phông Hà Nội low-poly (Tháp Rùa, Cầu Thê Húc, Chợ Đồng Xuân, Khuê Văn Các), dispose sạch geometry/texture. |
| **Độ "wow" thị giác** | Gọn, rõ chữ, cảm giác board game cao cấp (giống ZingPlay 2D / Monopoly Go flat). | Rất hút mắt, đúng tinh thần "Cờ Tỷ Phú Phố Avoria 3D", đặc biệt khi xây nhà/Landmark nảy lên + đổi ngày/đêm. |

> **Khuyến nghị tối ưu (2 nấc, không lãng phí công):**
> - **Nấc 1 (Bắt buộc trước):** Nâng cấp phần **HUD, Sổ Đỏ `.deed`, hộp `"🏗️ Xây mấy nhà?"`, thanh cân giao dịch `.tr-val`, đấu giá nhanh, lật thẻ 3D CSS, nút `#rollfab` + xúc xắc 3D CSS, `.recap`**. Toàn bộ lớp HUD này **dùng chung 100%** cho cả bàn 2D lẫn bàn 3D sau này!
> - **Nấc 2 (Tùy chọn sau khi Nấc 1 xong):** Thêm toggle `🗺️ 2D / 🏙️ 3D` (lazy-load `TyPhuBoard3D.tsx`, tạm dừng render loop cảnh phố nền khi bật 3D, default 2D trên máy yếu/mobile low-tier). Tương tự có thể làm cho **Cờ Cá Ngựa 3D** nếu muốn.

---

## 3. Spec Nâng Cấp Chi Tiết Cho Cả 10 Game Avoria Life

### 3.1. Cờ Caro (`boards/caro.tsx`)
- Viewport-fit `--cs` (không scroll ngang với bàn `≤ 15×15`); đậm nhẹ mỗi đường thứ 5 (`:nth-child(5n)`).
- Xoay nhẹ ngẫu nhiên quân `X/O` (`--rt`) + animation bật `cr-pop`.
- Ô `pending` (chạm 2 lần) hiện **quân mờ 40%** + nút chính `✔ Đánh` dưới bàn.
- Kẻ **đường gạch bút bi xuyên 5 quân thắng** (4 góc `0° / 90° / 45° / -45°`).
- Toggle 2 kiểu bàn (lưu `localStorage`): **Giấy kẻ ô X/O** ↔ **Bàn gỗ quân cờ Đen/Trắng**.

### 3.2. Ô Ăn Quan (`boards/oanquan.tsx`)
- **Luôn xoay 180° theo `mySeat`** để 5 ô dân của mình luôn nằm hàng dưới (nhớ đảo đúng `direction` khớp `◀ / ▶`).
- **Đổi sang chọn 2 bước:** Ẩn 10 nút `↺/↻` bé ở đáy ô → chạm 1 ô dân có sỏi sẽ sáng `.sel` và bật ra **2 nút mũi tên lớn `◀` / `▶` (`38×44px`)** ở hai mép trái/phải ô đó.
- Thanh điểm 2 người chơi trên/dưới bàn rõ ràng + badge số sỏi nền tối mờ (dùng thêm `soi3.webp` / `soi7.webp` đã có sẵn).
- Landscape mobile: bàn bên trái, 2 thẻ người chơi + status xếp cột bên phải.

### 3.3. Cờ Tướng (`boards/cotuong.tsx`) — *Ưu tiên cao*
- Chuyển từ CSS Grid 90 ô vuông sang **`<svg viewBox="0 0 900 1000">` chuẩn 9×10 giao điểm**: đường cung chéo, 14 dấu chân Pháo/Tốt, chữ sông `楚 河 / 漢 界` (hoặc `SỞ HÀ / HÁN GIỚI`).
- Đặt 90 hit-target và quân cờ theo phần trăm giao điểm `[(c + 0.5)/9 * 100%, (r + 0.5)/10 * 100%]` với `transition: left .22s, top .22s` để **quân trượt mượt khi đi**.
- Quân đang chọn nhấc lên + viền vàng; Tướng bị chiếu nhấp nháy đỏ + banner `"Chiếu tướng!"`; nước đi cuối khung nét đứt.
- **Khay quân đã ăn** trên thanh 2 kỳ thủ (tính client-side từ `16 quân chuẩn − v.board`).
- Toggle **Chữ Việt / Chữ Hán** và nút chuyển **`🗺️ 2D / ♟️ 3D`** (lazy-load bàn 3D Three.js kiểu **on-demand rendering** học từ `covua/js/view3d.js`: chỉ gọi `requestAnimationFrame` khi quân đang bay `260ms` hoặc user đang xoay `OrbitControls` → 0% GPU lúc đứng yên; bàn gỗ `CanvasTexture` 9×10 giao điểm + 32 quân gỗ tiện tròn `CylinderGeometry` khắc chữ Việt/Hán + raycast giao điểm).

### 3.4. Cờ Vua (`boards/covua.tsx`)
- Tọa độ `a–h` / `1–8` tích hợp ngay trong ô viền (tự đổi màu tương phản giữa ô sáng/tối).
- **Modal Phong Cấp 4 nút ảnh quân to `74×74px`** bật ra ngay lúc đẩy Tốt xuống hàng cuối (thay cho `<select>` tĩnh).
- Đỏ radial glow ngay trên ô Vua khi `v.check === true`.
- Thanh 2 kỳ thủ hiển thị **quân đã ăn xếp chồng (`-6px`) + chênh lệch điểm chất (`+3`)** tính từ `v.board`.
- Hiệu ứng FLIP trượt quân khi `v.last` đổi (gồm cả nhập thành).

### 3.5. Cờ Thú (`boards/cothu.tsx`)
- Giữ ảnh tượng 2.5D có sẵn + gắn **huy hiệu thứ bậc `1–8` góc chân đế** (`.ct-rk`).
- Khi đứng trong **bẫy đối thủ** → class `.weak` (ảnh xám nhẹ, số bậc đổi thành **`0`**).
- Khi Chuột xuống **sông (`~`)** → class `.swim` (vòng bọt sóng trắng); nước nhảy qua sông (`|dr|+|dc| > 1`) → keyframe `.jump` nhảy vòng cung.
- Tận dụng `view.moves` tách rõ **chấm trắng** (ô trống) vs **vòng đỏ nhấp nháy** (ô ăn quân địch).
- Cờ tam giác bay nhẹ ở 2 ô Hang (`A`/`B`) + **dải 8 con thú sống/chết (`.zoo`)** của 2 phe.

### 3.6. Bắn Tàu (`boards/bantau.tsx`)
- Khi vào `battle`: đặt **Biển đối thủ lên trước & to 100%** (`cursor: crosshair`), **Biển của bạn xuống sau & thu gọn (`62%` trên mobile)**.
- Thêm **thanh hạm đội (`.fleet`)** dưới mỗi bàn biểu diễn độ dài từng tàu bằng các ô vuông nhỏ (chìm tô đỏ).
- Giai đoạn `place`: 1 bàn căn giữa + hover preview các ô tàu `nextLength` sẽ đặt (vàng hợp lệ / đỏ tràn biên hoặc đè tàu).
- Highlight ô vừa bắn gần nhất (`.bt-last`) + tiếng trúng/trượt/chìm + rung bàn khi chìm tàu.

### 3.7. Cờ Cá Ngựa (`boards/cangua.tsx`)
- Tách 4 thẻ người chơi ra dải phía trên bàn kèm **4 chấm tiến độ ngựa** (chuồng / đang chạy / đã lên đích), để `.cn-center` thoáng đẹp.
- Thêm **`<DiceRollFab />` (giữ lấy lực + chạm nhanh vẫn đổ)** và **`<Dice3DOverlay />` (xúc xắc 3D CSS 6 mặt)** dùng chung với Cờ Tỷ Phú.
- **Cho chạm trực tiếp ngựa / ô đích trên bàn** (1 nước → đi ngay; nhiều nước → sáng ô đích / highlight nút dưới); hover nút nước đi bên dưới làm nhấp nháy ô đích trên bàn.
- Phân màu nút nước đi (đỏ = đá địch, vàng = xuất chuồng, xanh = lên đích); khi `≥ 4` nước trên mobile tự chia 2 cột `.btns.many`.

### 3.8. Tiến Lên Miền Nam (`boards/tienlen.tsx`)
- Bố trí **4 ghế quanh bàn nỉ** (`pos-top`, `pos-left`, `pos-right`, mình ở dưới) + vòng đếm ngược `conic-gradient` quanh avatar + cảnh báo đỏ khi đối thủ còn `≤ 2` lá.
- Chồng bài giữa bàn **xòe quạt nhẹ** + bóng mờ lượt trước (`.pile-prev`) + hào quang đỏ khi giữa bàn là Hàng.
- Tay bài tính động `--ov` bằng `ResizeObserver` để 13 lá vừa 1 hàng; làm mờ lá không đi được (`.dim`), tô sáng lá ghép cùng bộ (`.hl`).
- Dải phản hồi `.suggest` báo tên bộ đang chọn / lý do chưa hợp lệ + chip gợi ý 1-chạm (chỉ hiện khi `hints === true`).
- **Tách nút `Bỏ lượt` sang trái bằng vạch ngăn `.act-gap`**; nút `Đánh` to `1.7×` đổi thành **`🔪 Chặt!`** đỏ rực khi chặt heo/hàng + hiệu ứng vết chém & banner.
- Kéo-thả tự xếp bài client-only (`pointerdown/move/up`, ngưỡng 8px) + bảng tổng kết cuối ván dạng thẻ huy chương `🥇🥈🥉💀` + chip pill từ `v.ledger`.

### 3.9. Bầu Cua Tôm Cá (`boards/baucua.tsx`)
- Giữ bộ ảnh tranh Đông Hồ & đĩa/bát sẵn có; thêm lắc bát nhẹ khi đang đặt cược + **3 xúc xắc bật ra lệch nhịp** (`0 / 120 / 240ms`).
- Ô trúng mặt gắn badge **`×1 / ×2 / ×3`** góc trên trái; ô không ra giảm bão hòa (`.miss`).
- Hiện cược của mình (góc trên phải) + **nhãn cược của từng người chơi khác** theo màu phe ở đáy ô (từ `view.bets`).
- Nút chọn mệnh giá đổi thành **đồng chip tròn `48×48px` viền nét đứt**, nhấc `-5px` khi chọn, tự nhớ `localStorage`, tự hạ mệnh giá khi số dư thấp.
- Nút `✅ Chốt` ghi rõ tổng cược (`✅ Chốt 40 chip`); dải người chơi dạng thẻ ngang màu phe có `+ / -` delta xanh/đỏ.

### 3.10. Cờ Tỷ Phú Phố Avoria (`boards/typhu.tsx`)
- Tách **dải người chơi** (trên/trái) và **thanh hành động `.tp-act` có Turn Spotlight Halo** (dưới) ra ngoài `.tp-center` để mặt bàn 11×11 rộng thoáng.
- Giữa bàn giữ sạch: tiêu đề + hộp **Tóm tắt lượt vừa rồi (`.recap`)** thu gọn được + `<DiceRollFab />` + `<Dice3DOverlay />`.
- Bấm vào ô bất kỳ mở **Sổ Đỏ (`.deed`)** trong Sheet/Modal: header màu nhóm đất + bảng giá thuê **tô sáng mức hiện tại** + nút `✈️ Bay tới đây` khi ở phase `travel`.
- Khi `rules.buildOnLanding`: thay `<select>` bằng lưới nút to **`.ask-grid` ("🏗️ Xây mấy nhà?")** ghi rõ chi phí và mức thuê mới (`−200 · thuê 220`).
- Nâng cấp `TyPhuTradeForm.tsx` thêm thanh **so sánh tổng giá trị 2 bên (`.tr-val`: `▲ Lời / ▼ Bù / ⚖️ Ngang giá`)** và hộp cảnh báo `.tr-warn` (cam / đỏ `.win`) nối thẳng vào `v.tradeImpact`.
- Hiệu ứng **lật thẻ 3D CSS (`Tin Phố` / `Quỹ Xóm`)** + nút tăng giá nhanh `+10 / +50 / +100` trong `auction`.
- *(Nấc 2 tùy chọn)* Thêm nút `🗺️ 2D / 🏙️ 3D` với `TyPhuBoard3D.tsx` procedural (CanvasTexture 40 ô + nhà/Landmark 3D + phông Hà Nội low-poly, nhớ tạm pause render loop cảnh phố nền khi bật 3D).

---

## 4. Lộ Trình 4 Đợt Triển Khai

1. **Đợt 1 (Shared Layer):** `lib/minigame-sfx.ts`, `MinigameFxLayer`, `<DiceRollFab />` + `<Dice3DOverlay />`, nút 🔊/🔇 + title flash trong `MinigamePanel.tsx`, nâng cấp `PlayingCard.tsx`, CSS `.mg-turn-dock`.
2. **Đợt 2 (3 game tạo khác biệt lớn nhất):** Cờ Tướng (SVG giao điểm), Cờ Cá Ngựa (chạm bàn + xúc xắc 3D), Cờ Tỷ Phú (tách HUD + Sổ Đỏ + `.ask-grid` + `.tr-val`).
3. **Đợt 3 (Game bài & dân gian):** Tiến Lên Miền Nam, Ô Ăn Quan, Bầu Cua Tôm Cá.
4. **Đợt 4 (4 game chiến thuật + tùy chọn 3D):** Cờ Vua, Cờ Thú, Cờ Caro, Bắn Tàu (và tùy chọn Nấc 2 `TyPhuBoard3D` nếu muốn).
