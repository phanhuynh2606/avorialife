# Reverse Engineering Chuyên Sâu: Setting, UI Điện Thoại, Giao Hàng (Shipper) & Âm Thanh

> **Ngày cập nhật:** 2026-12-04  
> **Liên kết tài liệu trước:** [reverse-engineering-xeomvn-alokhachoi-vs-avoria.md](./reverse-engineering-xeomvn-alokhachoi-vs-avoria.md)  
> **Mục tiêu:** Bổ sung chi tiết thiết kế UI/UX và kiến trúc client cho 4 mảng còn thiếu trong các đợt RE trước (**Cài đặt**, **UI Điện thoại**, **Giao hàng / Shipper**, **Âm thanh**) từ các web game live, phục vụ tham chiếu thiết kế cho **Avoria Life**.

---

## 1. Nguồn bằng chứng & Giới hạn kiểm chứng (REA Evidence Ledger)

Mọi nhận định bên dưới tách bạch giữa **Observed** (quan sát trực tiếp từ bundle/source live tải về ngày 2026-12-04 và phân tích qua `rea-agents@6.8.0 analyze-javascript-application`) và **Unknowns** (chưa quan sát được):

- **REA Evidence ID (Static JS AST):** `ev_75c9536efd30fb570aef64b97b29e73eb5e4d41eb1398c8078fc34a5435e9cff`

| Đối tượng | Trạng thái live (2026-12-04) | Tệp / Chunk chính đã kiểm tra | Ghi chú phạm vi |
|---|---|---|---|
| `https://xeomvn.online/` | HTTP 200 (111 files) | `assets/runtime-oRAVGDqR.js`, `assets/audio-CfkoKy8r.js`, `assets/runtime-cxrHJdOl.css` | Đọc trực tiếp UI Setting, Phone 3 lớp, Offer/Trip HUD, EndShift và hệ thống `WebAudio` + `SpeechSynthesis`. |
| `https://driverworld.edgeone.dev/` | HTTP 200 (`v4.1.0` / `dw410-ban-doi`, 253 JS modules + 55 root files) | `interface.394-khu-dan-cu.js`, `phone-layout399.js`, `phone-power.387f.js`, `control-mode.387f.js`, `audio.387f.js`, `soundtrack.387f.js`, `food-cards389.js` | Bản mới hơn bản cũ trong Notion; có đầy đủ Phone pin thật, QD Mart, door handoff, bus âm thanh. |
| `https://alokhachoi.lctuan.space/play` | HTTP 200 (47 Next.js/Turbopack chunks) | `2ejam8878m4an.js`, `1chnhi8qz-m5t.js`, `1fwu8_7lvdm8j.js` | Đọc trực tiếp stack drawer Setting, Phone `cqw` Android/iPhone, Offer/Compass HUD, Hybrid `.wav` + synth. |
| `https://xom.farm/play` | HTTP 200 (226 files) | `SettingsPanel-Bwo3KQfF.js`, `OrdersPanel-4VxkJl0v.js`, `index-yyd58swq.js` | Kiểm chứng Setting nông trại, bảng đơn 9 slot, BGM theo buổi + WebAudio synth fallback. |
| `https://boardgamevui.com/` | HTTP 200 (11 files) | `shared/ui/settings.js`, `shared/audio/volume.js`, `shared/audio/bgm.js` | Kiểm chứng Setting gọn, đường cong âm lượng `x * x`, `AudioNode.prototype.connect` router. |
| `https://phocohen.com/` (`spawn.co/@lukasgame/pho-co-hen`) | HTTP 200 | `scripts/ui/dock.js`, `scripts/lib/hudhide.js`, `scripts/lib/hudzones.js`, `scripts/ui.js` | **Unknowns:** Các script nội dung phone/food (`scripts/ui/phone*.js`, `scripts/ui/foodapp.js`, `scripts/food-ship.js`) không nằm trong 201 block manifest tải về, chỉ xác minh được Dock + Mob Button + Draggable HUD Zones. |
| `https://game.mindtheoperation.com/` (Hưu Ở Sài Gòn) | **HTTP 410 Gone** | — | **Unknowns:** Trang đã ngừng hoạt động; không thể kiểm chứng code UI/Audio mới ngoài tài liệu Notion cũ. |

---

## 2. Thiết kế phần Setting (Cài đặt)

### 2.1. So sánh kiến trúc điều hướng UI

| Game | Mô hình UI | Các nhóm / mục quan sát được | Điểm UX nổi bật |
|---|---|---|---|
| **XeOmVN** | Modal 5 tab (`G0`) | `graphics`, `audio`, `input`, `access`, `conversation` | Có nút **"Đặt lại nhóm này"** riêng ở footer từng tab; có tab riêng cho AI hội thoại (`customerAiConsent` + mute từng NPC). |
| **AloKhachOi** | Stack Drawer **List → Detail** (`mn`) | `profile`, `account`, `phone`, `sound`, `voice`, `graphics`, `controls`, `keys`, `feel`, `credits`, `policy`, `donate` | **Cấu hình điều khiển tách riêng theo loại xe** (`scooter` vs `car`); chọn giới tính/độ tuổi tài xế để đổi cách NPC xưng hô. |
| **DriverWorld v4.1.0** | Card cuộn + Dialog con (`settingsMarkup`) | Độ dài 1 ngày (`CITY_DAY_OPTIONS`, mặc định 25p), hướng vuốt camera, `moneyHud`, `deviceMode`, `audio`, `quality`, `fpsLimit`, `autoRaincoat`, `wellnessReminder`, `walkCamera`, `giftcode`, `updates`, `reset` | Accordion `<details class="camera-direction-card">` cho chỉnh đảo hướng vuốt ngang/dọc độc lập; có nút **"Nghe thử giọng tiếng Việt"** ngay trong dialog âm thanh. |
| **Xóm Nông Trại** | Single-scroll sheet chia section (`SettingsPanel-Bwo3KQfF.js`) | Hero Profile + Title Book, Account, Settings, WebPush, Ads, PWA Install, Danger Zone, Legal/Changelog | Tách riêng toggle xác nhận tiêu tiền (`askBeforeXuSpend`, `askBeforeGoldSpend`); có hướng dẫn GPU & copy link thoát in-app browser. |
| **Board Game Vui** | Modal gọn (`.st-ov/.st-box`) | Ngôn ngữ, Giao diện (`Sáng/Tối/Theo máy`), Push, Nhạc Giáng Sinh, Tốc độ hiệu ứng (`Chậm/Vừa/Nhanh`), Tên, Âm thanh, Online, Xóa dữ liệu | Kéo slider volume rồi **thả tay mới phát 1 tiếng `uiTick(true)`** để test âm lượng, không phát liên tục gây ồn khi kéo. |

### 2.2. Các nhóm thiết lập đáng chú ý (Observed)

1. **Tối ưu thao tác di động & khả năng tiếp cận (Ergonomics & Accessibility):**
   - **XeOmVN:** `touchControls` (`auto|on|off`), `leftHanded` (đảo cần lái và bàn đạp trái/phải), `textScale` (`100–200%` step `10` gắn vào biến CSS `--text-scale`), `reducedMotion`, `highContrast`, `subtitles`, `assistedDriving`, `lightNeeds`, `clockScale`. Tự động thu gọn HUD trên màn hình hẹp qua `hudFold` (`guide`, `trip`, `minimap`).
   - **AloKhachOi:** Cấu hình `controls` chia theo từng xe với các tham số: chế độ lái (Nút / Vô lăng / Joystick), `side` (bên lái), `size` (cỡ nút), `opacity` (độ rõ nút), `height` (độ cao cụm nút — chú thích dành cho máy tính bảng hoặc máy đeo ốp dày), `steerFeel`, `gasFeel`, `haptic` (rung khi bấm), kèm nút Reset riêng từng xe.
   - **DriverWorld:** Nhận diện thiết bị `auto | phone | tablet | desktop` (`detectControlMode`) ánh xạ ra 5 `touchLayout` classes; nhắc nghỉ ngơi và uống nước (`wellnessReminder`) mỗi 45 phút khi xe dừng.
2. **An toàn thao tác phá hủy dữ liệu (Danger Zone):**
   - **AloKhachOi:** Reset dữ liệu yêu cầu gõ chính xác `"LÀM LẠI"`; xóa tài khoản yêu cầu gõ `"XÓA"`.
   - **Xóm Nông Trại:** Xóa tài khoản yêu cầu gõ đúng `displayName` hiện tại.
3. **Bố cục HUD kéo thả (Phố Có Hẹn):**
   - Các widget gắn class `.zDrag` cho phép người chơi tự kéo thả vị trí trên màn hình và lưu qua `sendAction("settings", { hudPos })`; double-click để đưa về vị trí mặc định.

---

## 3. Thiết kế UI Điện thoại (Phone UI)

Các game lái xe giải quyết bài toán **"vừa chạy xe vừa nhìn điện thoại trên màn hình nhỏ"** theo 3 cách khác nhau:

### 3.1. XeOmVN — Kiến trúc 3 lớp + Single-Iframe YouTube Dock
1. **Lớp 1 — Điện thoại gắn ghi-đông 3D (`.phone-mount`, `Gg()`):**
   - Sử dụng CSS `matrix3d(...)` (homography) chiếu thẳng giao diện React `.phone-mounted` lên khung giá đỡ 3D trên xe khi đang lái (`riding`); chuyển sang `.phone-mount-locked` khi khóa/đứng yên.
2. **Lớp 2 — Mini Driver Phone (phím `Tab`, `.phone` / `.driver-phone-content`):**
   - Khung gọn phục vụ chạy đơn nhanh: `.phone-status` (giờ + `5G`), `.phone-head`, 4–5 tab đáy `.phone-tabs` (`home`, `earnings`, `inbox`, `calendar`, `profile`) và các sub-route (`order`, `bank`, `atm`, `garage`).
3. **Lớp 3 — iPhone 16 Pro Max Simulator (phím `P`, `.iphone16-chassis`, `f3()`):**
   - Máy trạng thái đầy đủ: `screen_off` → `lock_screen` (`Tv` + thông báo) → `home_screen` (`Bv`: `home-sim-banner`, widget số dư `Mv`, `home-apps-grid`, 4 app dock `["phone","safari","driver","music"]`) → `app` (registry `Wr`: `driver`, `phone`, `messages`, `safari`, `music`, `maps`, `photos`, `camera`, `weather`, `clock`, `calculator`, `notes`, `calendar`, `wallet`...) → `app_switcher` (`Pv` dạng thẻ vuốt).
   - Kèm Dynamic Island (`Px`), Home Bar (`Gx`), Control Center (`Lv` có máy bay, 5G, Wi-Fi, Bluetooth, đèn pin, DND, khóa xoay, 2 cột chỉnh độ sáng & âm lượng) và Notification Center (`Fv`).
4. **Kỹ thuật `xm-yt-dock` (`S1` / `di`):**
   - Chỉ render **1 iframe YouTube duy nhất** ngoài React portal và di chuyển vị trí/kích thước của iframe theo vùng đặt trong App Music của Phone hoặc HUD Mini-Player `.pmp`, nhờ đó chuyển giữa Phone và ngoài đường **không bị tải lại hay ngắt nhạc**.

### 3.2. AloKhachOi — Co giãn bằng `cqw`, chọn vỏ máy & xoay ngang
- **Chọn kiểu máy (`hT.p`):** Người chơi đổi giữa `ANDROID` (`"Camera đục lỗ"`) và `IPHONE` (`"Dynamic Island"`), kèm lưới hình nền 3 cột tỉ lệ `9:16` (`phone-wallpaper`).
- **Co giãn chuẩn mọi kích thước bằng CSS Container Query (`cqw`):** Ví dụ màn hình khóa dùng `px-[5cqw] pt-[9cqw] pb-[7cqw]` và đồng hồ `text-[17cqw]`, giúp bố cục giữ nguyên tỉ lệ dù mở trên điện thoại 375px hay màn hình desktop rộng.
- **Xoay ngang (`alo.phone.turned` trong `localStorage`):** Có nút xoay ngang điện thoại để thao tác bản đồ/giao diện rộng hơn.
- **2 vai trò trong cùng App "Ủa alo" (`oz` tabs):** Khi ra phố, thanh tab đáy chuyển giữa `Đặt xe` (Khách) ↔ `Chạy xe` (Tài xế), mỗi tab có chấm đỏ báo đơn/tin chưa đọc.

### 3.3. DriverWorld v4.1.0 — Pin thật, sạc trên xe & tùy biến Home
- **Khung máy `<aside id="phone">`:** Status bar (`clock`, Dynamic Island `phone-camera`, `% pin`), header `QD Driver` (hiển thị trạng thái `Máy cầm tay` hay đang gắn giá đỡ, chuông thông báo, nút `Thu máy`), `#phone-music-slot`, vùng cuộn `#phone-content`, và **6 tab đáy cố định** (`Trang chủ`, `Ca làm`, `Bản đồ`, `Địa điểm`, `Camera`, `Hồ sơ`).
- **Tùy biến màn hình chính (`phone-layout399.js`):** Gom app thành 4 nhóm (`Lái xe`, `Tiền và giao dịch`, `Đời sống`, `Giải trí`), có chế độ **"Chỉnh trang chủ"** để ghim hoặc đẩy thứ tự app (`Lên`, `Xuống`, `Ưu tiên`).
- **Cơ chế Pin & Sập nguồn (`phone-power.387f.js`):**
  - Pin tụt theo tác vụ thực tế: chơi game `.058%/s`, sáng màn hình `.029%/s`, bật GPS `.017%/s`, bật nhận cuốc `.0104%/s`, chờ `.0072%/s` (khi mưa có túi chống nước `dryBag397` nhân hệ số `.77`).
  - Sạc qua cổng USB trên xe (`+.29%/s`) hoặc đứng trong bán kính điểm sạc (`home`, `garage`, `fuel`, `dealer` ≤ 13m; ổ cắm trọ ≤ 1.6m).
  - Cảnh báo ở `20%` và `5%`. Về **`0%` sập nguồn (`switchOffPhone`)**: ép `online = false`, khóa đa số app nhưng **vẫn giữ điểm đến cuốc hiện tại trên HUD** để tránh kẹt đơn, cho chọn GPS tới điểm sạc hoặc trả `100.000` kích pin về `35%`.

> [!NOTE]
> **Trade-off thiết kế Phone UI:** Simulator 14+ app kiểu iPhone 16 Pro Max (`XeOmVN`) mang lại độ chân thực cao nhưng tăng chi phí bảo trì UI và dễ làm loãng vòng lặp gameplay. Mô hình **4–6 tab đáy + Home Grid tùy biến + cơ chế pin/dock liên thông HUD** (`DriverWorld` / `AloKhachOi`) thực dụng hơn cho game vừa di chuyển vừa thao tác nhanh trên mobile.

---

## 4. Thiết kế phần Giao hàng / Ship (Delivery Flow & HUD)

Cả 3 game giao vận/chở khách đều triển khai vòng đời **6 chặng UI**, khác nhau ở độ chi tiết thao tác tại điểm dừng:

1. **Chặng 1 — Bật app & chuẩn bị ca:**
   - `XeOmVN`: Onboarding 4 bước (`EquipAndActivate`: mặc trang bị → bật nhận việc → nhận chuyến → chốt ca).
   - `DriverWorld`: Toggle **Ghép 2 đơn** (`foodBundle`) và bảng `ridePlanMarkup` cho chọn trước cách trò chuyện khi nhận cuốc.
2. **Chặng 2 — Popup Mời đơn (Offer Card + Countdown):**
   - `XeOmVN`: Hiện cước gộp, thực nhận tài xế, chiết khấu, badge surge, thanh đếm ngược `offerLeaseSec = 15s`, lộ trình điểm đón/trả + ETA, ghi chú tiền ứng quán / thu hộ COD / hành lý, 2 nút lớn `Nhận chuyến (Y)` / `Bỏ qua (N)`.
   - `AloKhachOi` (`r9`): Chia lưới nút **1 cột `Bỏ qua` : 2 cột `Nhận đơn`/`Nhận cuốc`** để giảm rủi ro bấm nhầm bỏ qua; thanh countdown `scaleX(r/m)` đổi màu vàng hổ phách cho đơn VIP.
   - `DriverWorld`: Banner thanh toán (`KHÁCH TRẢ TIỀN MẶT` vs `KHÁCH TRẢ QUA VÍ QD`), lưới 3 cột (`Cách điểm đón` + ETA | `Quãng đường` + ETA | `Lãi ước tính`), bảng `trip-quote392`, và `<details>` mở rộng xem trước đường đi trên `<canvas id="offer-map">`.
3. **Chặng 3 — HUD trong chuyến (Active Trip HUD):**
   - `AloKhachOi` (`lc`): Mũi tên la bàn xoay theo góc thực tế `rotate(-bearing rad)` + số mét làm tròn — nhận hướng tức thì không cần nhìn minimap.
   - `XeOmVN` (`.trip-objective`): Trên màn hình nhỏ tự thu gọn thành `.trip-compact-bar` kèm nút `"Chi tiết"`; khi khách gọi hiện `.call-card` (`Từ chối` / `Nghe`), cho chọn câu trả lời nhanh hoặc chat AI (`SpeechRecognition vi-VN`).
   - `DriverWorld` (`pControl`): Đổi nhãn pha (`eyebrow`) theo tiến trình (`ĐIỂM ĐÓN / LẤY` → `ĐIỂM GHÉ` → `ĐIỂM GIAO / TRẢ` → `ĐI BỘ · NHÀ SỐ 25` / `SẢNH B` → `HOÀN CUỐC`); đơn nhiều điểm dừng cho bấm **`Giao trước`** để chủ động đổi thứ tự; gắn nút bật/tắt áo mưa nhanh ngay trong card xe máy.
4. **Chặng 4 — Xác nhận điểm dừng & xử lý tình huống Ship:**
   - **Bắt buộc dừng hẳn xe:** `AloKhachOi` (`ll` `boardingEndsAt` `"Dừng hẳn xe"`), `XeOmVN` (giữ `"Dừng xe xác nhận · X%"` 2 giây), `DriverWorld` (`!isParkedAt(s,motion)` disable nút hành động).
   - **Sự cố & xác thực bàn giao:**
     - `AloKhachOi`: Bộ đếm `ln` (No-Show), `la` (khách không nghe máy → hoàn đơn), `ls` (lỗi thanh toán → cộng tiền chờ), và modal sự cố 2 lựa chọn (`car.case`).
     - `DriverWorld`: Trạng thái `food-boom-wait`, `customer-wait` (chỉ mở khóa hoàn thành sau khi đã bấm `Nhắn khách`/`Gọi khách`), `doorHandoff` (xuống xe đi bộ vào hẻm/sảnh giao tận tay), `car-trunk` (mở cốp xe ô tô khi có hành lý), checklist nhặt hàng siêu thị (`mart-list`), mã nhận túi/lô kho, và thẻ món ăn vẽ bằng inline SVG (`food-cards389.js`).
     - `XeOmVN`: Flow xác nhận `Bàn giao` (`readyForHandoff`) và trường nhập **OTP 6 số** (`otp-input`).
5. **Chặng 5 — Kết cuốc & Chấm sao (`AloKhachOi` `od`, `oc`):**
   - Banner kết cuốc hiện `+ tiền nhận`, 5 sao, kèm **3 pill breakdown**: `Đúng giờ`, `An toàn`, `Chạy êm` (xanh đạt vs vàng cảnh báo) giúp người chơi hiểu rõ tiêu chí chấm điểm.
6. **Chặng 6 — Chốt ca (`XeOmVN` `q0` `EndShift`):**
   - Bảng quyết toán cuối ca tách rõ: `Doanh thu gộp + Tip - Chiết khấu - Xăng/Sửa xe/Thuê xe/Ăn uống/Đồng phục = Lãi vận hành + Thưởng = Lợi nhuận`.

> **Góc nhìn bổ sung — Giao hàng Nông trại (`xom.farm`, `OrdersPanel-4VxkJl0v.js`):**  
> Dùng bảng đơn xe tải 9 slot có tính năng **ghim sao theo `slot` + chữ ký công thức** (`xnt.orders.starred.*` trong `localStorage`) để tránh xóa nhầm đơn tốt, cho truy ngược từ món thiếu về ruộng/máy chế biến, và hiển thị banner `MarketWave` cho các nông sản đang tăng giá tuần.

---

## 5. Thiết kế hệ thống Âm thanh (Audio Architecture)

Cả 5 game đều dùng **WebAudio API làm xương sống** (kết hợp synth tại chỗ với file MP3/WAV chọn lọc) để giảm dung lượng tải và giữ độ trễ thấp:

| Game | Kiến trúc Bus & Nén động | Nguồn âm thanh | Cơ chế kỹ thuật đáng học |
|---|---|---|---|
| **DriverWorld** (`audio.387f.js`, `soundtrack.387f.js`) | `DynamicsCompressor (-12dB, ratio 4)` → 6 bus: `musicBus`, `effects`, `ambientBus`, `arcadeBus`, `filmBus`, `voiceBus` (HPF 79Hz + Peak 2650Hz) + `tvBus` | **27 `BEEPS`** (oscillator) + **19 `TEXTURES`** (noise bandpass) + 3 MP3 soundtrack + **MP3 thoại & `speechSynthesis vi-VN`** | `voiceBus` nói thì tự **duck** nhạc/hiệu ứng xuống **`0.56`**; chỉnh pitch phân biệt nhân vật (`Chú Tư` `.85`, `Cô Liên` `1.12`); tab ẩn tự `suspend()`. |
| **XeOmVN** (`audio-CfkoKy8r.js`) | `DynamicsCompressor (-10dB, ratio 8)` → `engineBus`, `ambBus`, `uiBus` | Synth xe xăng (saw+square), xe điện (sine 220Hz), còi ô tô 2 nốt, còi xe máy `"bíp-bíp"` (peak 2200Hz), chuông chùa `temple()` | **30+ thoại POI** có cooldown `16s–180s`, phát `/audio/voices/${id}.mp3` hoặc `vi-VN` TTS, tự **duck ambience `*0.45`**; mưa/đường phố liên tục. |
| **AloKhachOi** (`1chnhi8qz-m5t.js`) | Mixer 4 kênh (`master`, `sfx`, `ambient`, `music`) | **9 file CC0 `.wav`** (`/audio/sfx/*.wav`) + WebAudio synth | **`AudioBoot` bắt click toàn cục** (`document.addEventListener("click", ..., {capture:true})`) cho button/tab/switch/radio/link; xe có **5 cấp số (`D`)**; còi xe ngoài phố dùng **`StereoPannerNode`** định hướng trái/phải. |
| **Xóm Nông Trại** (`index-yyd58swq.js`) | HTML5 `Audio` + WebAudio fallback (`Fh` 27 cues) | MP3 (`soundUrls`) → lỗi fallback về `synthesizeCue(ctx, name, vol)` | **Debounce `60ms`/cue** (`lastPlayedAt`) chống rè khi click/thu hoạch nhanh; BGM đổi theo **3 buổi (`sang`, `chieu`, `dem`)**; tắt khi xem quảng cáo (`adPlaying`); warmup bằng `requestIdleCallback`. |
| **Board Game Vui** (`volume.js`, `bgm.js`) | Intercept **`AudioNode.prototype.connect`** định tuyến tự động vào `sfx` / `music` master gain | Procedural `renderSong()` theo mood (`lobby` im lặng, `game` phát) + `xmasMusic()` overlay | **Đường cong âm lượng bình phương (`x * x`)** khớp cảm nhận tai người hơn tuyến tính; crossfade `1.8s`; có **3s watchdog** + `visibilitychange` xử lý kẹt audio trên iOS Safari. |

---

## 6. Gợi ý áp dụng cho Avoria Life (Thực tế & Có chọn lọc)

> [!WARNING]
> **Ràng buộc bắt buộc của Avoria Life ([AGENTS.md](../../AGENTS.md) & `.agents/skills/avoria-game-ui/SKILL.md`):**
> - `apps/web` **không cài Tailwind CSS** — không copy utility class kiểu `AloKhachOi` (ví dụ `px-[5cqw]`), cần quy đổi về CSS thuần và 3 theme chuẩn của Avoria (`dark wood` panel, `slate-glass` HUD, `parchment` farm).
> - Tên tiếng Việt của vật phẩm, cuốc, POI **không dùng `nowrap` + `ellipsis`**; phải cho phép wrap (`min-width: 0`) và hiển thị gọn trên viewport `375px`.
> - Mọi thông số gameplay của Shipper (giá, chiết khấu, timer, thưởng/phạt) **chỉ đọc từ `packages/game-config` và server**, tuyệt đối không hard-code ở UI.

1. **Cho Setting (`apps/web`):**
   - Slider âm lượng `0–100%` bước `5%` chỉ phát 1 cue test khi thả tay (kiểu `Board Game Vui`), kèm nút **"Đặt lại mặc định"** theo từng tab/nhóm (`XeOmVN`).
   - Hỗ trợ `leftHanded` (đảo tay điều khiển mobile), `textScale` (`--text-scale`), và `<AlertDialog>` xác nhận gõ chữ cho thao tác xóa/reset nhạy cảm.
2. **Cho UI Điện thoại (`apps/web`):**
   - Chọn mô hình **4–6 tab đáy + Home Grid có badge thông báo đỏ + thanh Mini-Player giữ trạng thái** thay vì simulator 14+ app cồng kềnh.
   - Áp dụng **Container Query (`cqw`)** trong CSS thuần cho khung điện thoại để co giãn mượt từ mobile 375px lên desktop.
3. **Cho UI Shipper (`Shipper 2.0`):**
   - **Offer card:** Nổi bật hình thức thanh toán (`Tiền mặt/COD` vs `Ví`), lãi ước tính, thanh countdown tuyến tính, và nút `Bỏ qua` nhỏ hơn `Nhận đơn` để chống bấm nhầm.
   - **Active HUD:** Thu gọn 1 thanh compact trên mobile, bổ sung **mũi tên chỉ hướng + khoảng cách mét** ngay trên HUD, **khóa nút xác nhận khi xe chưa dừng hẳn**, hỗ trợ chặng **đi bộ giao tận tay (`doorHandoff`)** và **3 nhãn breakdown sau cuốc** (`Đúng giờ`, `An toàn`, `Chạy êm`).
4. **Cho Âm thanh (`packages/game-client` / `apps/web`):**
   - Đặt **`DynamicsCompressorNode`** trước `destination` + dùng **đường cong gain bình phương (`v * v`)**.
   - Kết hợp **Global UI click hook (debounce ~60ms)** + **Voice/Alert Ducking** (hạ BGM còn ~50%) + **`visibilitychange` suspend/resume** cho iOS/mobile.
   - Giữ kiến trúc **Hybrid Synth + MP3/WAV**: cue UI/còi/xi-nhan dùng WebAudio synth (không tốn băng thông, phản hồi tức thì), còn BGM Hà Nội và thoại đặc trưng dùng file audio tải lười.
