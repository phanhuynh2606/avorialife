# Tổng Hợp Chức Năng: Sửa Hợp Lý · Upgrade Hiện Tại · Mở Rộng Tương Lai (Backlog Tạo Task Avoria Life)

> **Mục đích:** Gom toàn bộ ý tưởng chức năng rút ra từ Reverse Engineering **`xeomvn.online`** (REA `ev_166ffac9...`), **`alokhachoi.lctuan.space`** (REA `ev_396d9b2b...`) và **`phocohen.com`** (`docs/references/pho-co-hen-hanoi-walkin-shops.md`), lọc qua lăng kính bản sắc **Avoria Life** *(Nông trại + Đời sống Phố cổ Hà Nội quanh Hồ Gươm + Cộng đồng HTX/Hôn nhân/Cung Giải Trí/Thú cưng)* thành **3 nhóm rõ ràng để tạo Notion Task ngay**.  
> **Nguyên tắc lọc:** Không biến Avoria thành game chạy xe ôm thuần túy — chỉ giữ những cơ chế **tăng giữ chân (Retention), tạo nguồn tiêu Xu hợp lý (Xu Sink), tăng tương tác xã hội (Viral/Co-op) và sửa chỗ chưa mượt về UX**.

---

## Tổng quan 3 Nhóm Backlog

| Nhóm | Bản chất | Khi nào làm? | Số Task đề xuất |
|---|---|---|---:|
| **Nhóm A — Sửa cho hợp lý hơn (Fix & UX Polish)** | Chỉnh sửa bất hợp lý trên tính năng Avoria **đã có sẵn**, công nhỏ, tác động cảm giác chơi ngay | **Ngay lập tức** (song song/sau đợt tối ưu hiệu năng) | **8 tasks** (`FIX-01` → `FIX-08`) |
| **Nhóm B — Upgrade tính năng đang có (High-Impact Upgrades)** | Nâng cấp chiều sâu cho Shipper, Xe/Garage, Hôn nhân/Bạn bè, Phone, BXH, POI Hà Nội | **Đợt tính năng kế tiếp** (Wave sau P2) | **9 tasks** (`UPG-01` → `UPG-09`) |
| **Nhóm C — Chức năng thêm mới sau này (Future Expansion)** | Hệ thống lớn mới cho giai đoạn mở rộng cộng đồng & nội dung dài hạn | **Post-MVP / P3+** (chọn lọc từng cái theo KPI) | **8 tasks** (`NEW-01` → `NEW-08`) |

---

## NHÓM A — Các Chức Năng Nên Sửa Cho Hợp Lý Hơn (Trên Hệ Thống Hiện Có)

Những điểm Avoria Life đã làm nhưng qua đối chiếu với `xeomvn.online` và `alokhachoi.lctuan.space` thấy **còn bất hợp lý về trải nghiệm hoặc bỏ lỡ chất "đời sống"**:

### `FIX-01` · Cứu hộ xe miễn phí 1 lần/ngày khi hết xăng/pin giữa phố
- **Vấn đề hiện tại:** Xe máy/ô tô hết xăng hoặc pin xa trạm (`FUEL_STATIONS`) buộc người chơi dắt bộ (`1.5 m/s`) hàng trăm mét — rất nản.
- **Học từ:** `xeomvn.online` (*"Cứu hộ miễn phí 1 lần/ngày (thêm ít nhiên liệu); sau đó kéo xe tới trạm"*), `alokhachoi` (App Cứu hộ).
- **Cách sửa hợp lý cho Avoria:** Thêm nút **Cứu hộ** ngay trong `VehicleGauge` (khi `fuelM === 0`): miễn phí **1 lần/ngày** tiếp đủ ~1.5 km để chạy tới cây xăng/trạm sạc gần nhất; từ lần 2 tốn phí Xu (cấu hình trong `game-config/src/world.ts`, server-authoritative).

### `FIX-02` · Shipper: Chuyển từ 6 tuyến cố định sang sinh tuyến động theo POI + Bảo vệ khi bảo trì/hủy
- **Vấn đề hiện tại:** `packages/game-config/src/shipper.ts` khóa cứng đúng 6 `routes` cố định (`routes.length === 6`), dễ gây nhàm chán; thiếu luật rõ ràng bảo vệ đơn khi server bảo trì.
- **Học từ:** `alokhachoi` (bù giờ & không phạt khi bảo trì/đổi map), `xeomvn` (bảng đơn đa điểm + mã đơn 4 ký tự).
- **Cách sửa hợp lý:** Cho phép ghép cặp động từ danh sách POI mở khóa (vẫn kiểm khoảng cách min/max từ `HANOI_ROAD_GRAPH`), thêm chế độ miễn phạt & hoàn hàng nếu server vào bảo trì (`ops`).

### `FIX-03` · Minimap & Bản đồ: Thêm bộ lọc nhanh "Cây xăng / Trạm sạc gần nhất" + Chỉ đường 1 chạm
- **Vấn đề hiện tại:** Khi đồng hồ báo xăng/pin dưới 15%, người chơi phải tự mò trên bản đồ tìm trạm xăng/sạc.
- **Học từ:** `alokhachoi` (*"Chỉ đường tới trạm sạc gần nhất"*, *"Đến cây xăng"*, *"Đến khu đông khách"*).
- **Cách sửa hợp lý:** Khi `fuelRatio < 0.15`, hiện 1 nút nhỏ ngay cạnh `VehicleGauge` hoặc đầu `CityPoiNav`: **"⛽/🔋 Trạm gần nhất"** — bấm 1 cái vẽ luôn `NavTrail` tới đúng trạm xăng (xe xăng) hoặc trạm sạc (xe điện) gần vị trí hiện tại nhất!

### `FIX-04` · Điều khiển xe trên Mobile & Cài đặt Phím (3 chế độ + Lái tay trái + Độ nhạy)
- **Vấn đề hiện tại:** Điều khiển xe tối ưu chủ yếu cho WASD desktop; trên điện thoại/tablet thiếu tùy chọn vô lăng/joystick & chỉnh độ nhạy.
- **Học từ:** `alokhachoi` (`3xcwbvldu0n6-.js`: 3 kiểu **Nút trái-phải / Vô lăng ảo / Joystick** + **Chế độ lái tay trái** + thanh chỉnh **Độ nhạy lái**), `xeomvn` (`chaseCamera` tự điều chỉnh `vfov`/`boom`/`pitch` riêng cho màn hình dọc `portrait` vs ngang `landscape`).
- **Cách sửa hợp lý:** Thêm cài đặt `Chế độ lái` & `Độ nhạy` trong `settings.ts` + tách thông số `CAM` cho portrait/landscape trong `player-camera.ts`.

### `FIX-05` · Phố sống động tức thì: Thêm thoại bong bóng ngắn cho `AmbientNpc` & phản ứng thời tiết/còi xe
- **Vấn đề hiện tại:** `AmbientNpc` ngoài phố chỉ đi dạo im lặng; khi trời mưa hoặc xe chạy sát/bấm còi chưa có phản ứng.
- **Học từ:** `alokhachoi` (>30 câu thoại đời thường kiểu *"Ủa alo, xe người ta mới rửa đó!"*, *"Mưa quá trời luôn ha bác tài"*).
- **Cách sửa hợp lý:** Thêm tập câu thoại ngắn đậm chất Hà Nội (client-only, không tốn socket/DB, cooldown 8–10s/NPC) khi: trời mưa/nắng gắt (`weather`), người chơi bấm còi gần (`< 6m`), hoặc giờ cao điểm tối.

### `FIX-06` · Chống mở trùng 2 tab `/play` (Single-Session Guard) & Cảnh báo rõ ràng
- **Vấn đề hiện tại:** Mở 2 tab `/play` cùng tài khoản dễ làm lệch state vườn/phố hoặc đá socket không rõ lý do.
- **Học từ:** `xeomvn` (*"Tài xế này đang online ở tab hoặc thiết bị khác"*), `alokhachoi` (khóa trùng tab).
- **Cách sửa hợp lý:** Dùng `BroadcastChannel` cục bộ + mã lý do rõ từ `apps/realtime` khi socket cũ bị thế chỗ → hiện hộp thoại lịch sự *"Tài khoản đang mở ở tab/thiết bị khác — Bấm để tiếp tục tại đây"*.

### `FIX-07` · Cắt bỏ rác hình học không thấy trên phố (theo bài học `phocohen.com`)
- **Vấn đề hiện tại:** Một số khu vẫn dựng dây điện/cột điện dày và đồ nhỏ trên vỉa hè không mang lại giá trị gameplay nhưng tốn tam giác/draw call.
- **Học từ:** `phocohen.com` (*"5 thứ đã làm nhưng phải tắt"*: không dựng dây điện chằng chịt khu trung tâm Hồ Gươm, không dựng đồ sân thượng cao ≥5.5m / mặt lưng khuất, ẩn sạch đồ lặt vặt trong hốc shop ở tầm trung/xa).
- **Cách sửa hợp lý:** Tinh gọn `HanoiStreetLife.tsx` khu ven Hồ Gươm (bỏ/giảm mạnh lưới dây điện `wire` quanh hồ) và khóa chặt `maxDistance` cho đồ nội thất hốc shop.

### `FIX-08` · Dừng hẳn mới gài số lùi & Còi xe (`H`) + Xi nhan / Đèn pha tự động ban đêm
- **Vấn đề hiện tại:** Chạy xe chưa có còi, chưa có đèn pha bật sáng khi `night > 0.4`, cảm giác tương tác xe còn đơn giản.
- **Học từ:** `alokhachoi` (còi `Bíp bíp!`, đèn pha ban đêm, xi nhan, camera lùi).
- **Cách sửa hợp lý:** Thêm phím `H` bấm còi (âm thanh WebAudio + bong bóng nhỏ + trigger `AmbientNpc`), tự bật chùm sáng đèn pha giả (emissive + cone/pool nhẹ, 0 `SpotLight` tốn GPU ở mức Thấp/Trung) khi trời tối.

---

## NHÓM B — Chức Năng Upgrade Mạnh Cho Hệ Thống Đang Có (High-Impact Upgrades)

Những nâng cấp **đánh thẳng vào Retention, Xu Sink và Xã hội**, tận dụng 80% hạ tầng Avoria Life đã xây sẵn:

### `UPG-01` · Co-op Đèo Bạn Đời / Bạn Bè Ngồi Sau Xe (Hitchhike Co-op) ⭐⭐⭐
- **Học từ:** `xeomvn.online` (`protocol-ExBHP9xC.js` — state machine xin đi nhờ xe + `companionLoadKg: 70`).
- **Tại sao CỰC HỢP với Avoria Life:** Avoria đã có sẵn **Hệ Hôn nhân (`MarriagePanel`, nhẫn, `MarriageHearts`)** và **13 mẫu xe máy/ô tô**, nhưng hai vợ chồng/bạn bè ra phố vẫn phải chạy 2 xe tách rời!
- **Thiết kế đề xuất:**
  - Người đi bộ đứng gần bạn bè/bạn đời đang dừng xe (`speed < 0.5 m/s`, ngoài phố, không đang làm đơn chở khách) → bấm nút **"Xin ngồi sau / Lên xe cùng"** (TTL 15s, cooldown từ chối 30s).
  - Chủ xe đồng ý → nhân vật ngồi đúng ghế sau xe máy (`RiderRig` passenger seat) hoặc ghế phụ ô tô; server realtime đồng bộ `ridingWith: hostPlayerId`; chủ xe có thể mời xuống hoặc hành khách bấm `B` xuống khi xe dừng!
  - Nếu là **Phu thê**: cộng điểm thân thiết `couple_daily` khi chở nhau dạo quanh Hồ Gươm!

### `UPG-02` · Xưởng Độ Xe 5 Nhóm Linh Kiện 3D (Xu Sink cho Mid/Late-Game Lv 16–45) ⭐⭐⭐
- **Học từ:** `xeomvn.online` (`VehicleUpgradePanel-C1oxWEnD.js`: 5 nhóm `Động lực / Bộ điều khiển / Truyền động / Lốp bám đường / Phanh hiệu năng`, xem xe xoay 360° trong xưởng).
- **Tại sao cần:** Người chơi Avoria từ Lv 25–45 cần mục tiêu tiêu Xu dài hạn ngoài việc mua xe mới.
- **Thiết kế đề xuất:** Mở quầy **Nâng cấp xe** ngay tại `Cửa hàng xe Chú Bảy` (xe máy/điện) & `Showroom Ô tô` (ô tô), cấu hình trong domain `vehicles` (ADR-026):
  - 5 nhóm linh kiện (mỗi nhóm bậc 1→3): Động lực (+% tốc độ tối đa trong biên an toàn server), Tiết kiệm nhiên liệu (+% `rangeM`), Sạc nhanh (-% `chargeSeconds`), Lốp bám đường (giảm trượt cua & giảm mất tốc độ vỉa hè), Phanh hiệu năng (phanh ngắn hơn).
  - Đòi hỏi đứng ở xưởng & không trong chuyến Shipper; ghi ledger nguyên tử + idempotency.

### `UPG-03` · Nâng cấp Nghề Shipper: Thưởng Mưa/Đêm + Chấm điểm 4 Tiêu chí + Khách Quen ⭐⭐
- **Học từ:** `alokhachoi` (*"Chạy đêm được trả cao hơn"*, khách quen, phí chờ) + `xeomvn` (chấm điểm `40% an toàn + 30% đúng giờ + 20% êm ái/giữ hàng + 10% lịch sự`, chất lượng món, ăn món bị bom hồi thể lực).
- **Tích hợp sẵn vào Avoria:** Avoria đã có sẵn **`Weather` (`RAINY` / `HEATWAVE`)** và **giờ VN (`vnHour`)**!
  - Cộng hệ số thưởng **+20–30% Xu** khi giao đơn lúc **trời mưa** hoặc **ban đêm (21h–5h)** (server-authoritative theo timestamp + `WorldWeather`).
  - Chấm điểm chuyến theo: số lần va chạm mạnh khi chạy xe (`safety`), giao trước hạn (`onTime`), giữ tốc độ êm (`care`) → thưởng thêm tiền boa + tăng `reputation` mở bậc VIP nhanh hơn.
  - Bổ sung thoại khách đặt hàng & **đặc sản Hà Nội** (Phở, Bún chả, Cốm, Trà đá, Nông sản vườn).

### `UPG-04` · Huy hiệu Top 10 BXH Tuần gắn lên Nameplate 3D suốt Tuần Sau ⭐⭐
- **Học từ:** `alokhachoi` (*"Top 10 mang dấu riêng trên bảng tên cả tuần sau"*, 3 bảng xếp hạng có điều kiện `minTrips`).
- **Tích hợp sẵn vào Avoria:** Avoria đã có `RemotePlayers.tsx` hiển thị `guildTag`/`guildBadge` và `marriage` trên nameplate, cùng hệ kỳ BXH tuần của HTX (`guild.ts`).
- **Thiết kế đề xuất:** Mở rộng thêm BXH cá nhân tuần (VD: *Vua Shipper*, *Nông dân Chăm chỉ*, *Cao thủ Cung Giải Trí*) → Top 10 mỗi bảng tự động mang **huy hiệu/vương miện nhỏ** trên nameplate ngoài phố suốt tuần kế tiếp! Chi phí dev thấp, động lực cạnh tranh cực lớn.

### `UPG-05` · Trải nghiệm Ngồi Quán Đời sống: Quán Trà Đá Bà Tư / Quán Phở có NPC Bưng Món ⭐
- **Học từ:** `xeomvn.online` (`RestaurantPanel-DLOWut1D.js`: chọn bàn/ghế → nhân viên NPC chạy ra bàn nhận món & mang đồ ăn/uống ra).
- **Tích hợp vào Avoria:** Đã có `npc_tra_da_ba_tu.glb`, `quan_an_vat`, `hall-seats.ts` (đã có cơ chế ngồi ghế đồng bộ giữa người chơi và `RemotePlayers`!).
- **Thiết kế đề xuất:** Cho phép người chơi (hoặc nhóm bạn/vợ chồng) bấm vào ghế ở Quán Trà Đá Bà Tư / Quán ăn vặt để **ngồi xuống**, gọi trà đá/hướng dương/phở → hồi **Thể lực + Tâm trạng** (nhiều hơn khi ngồi cùng bạn bè/vợ chồng!), Bà Tư/Dì Út ra chào.

### `UPG-06` · Lễ Đền Ngọc Sơn — Nghi lễ Văn hóa, Thỉnh Chuông & Xin Quẻ Đầu Ngày ⭐
- **Học từ:** `xeomvn.online` (`POI_TEMPLE` Chùa Thiện Tâm: bảng thuyết minh văn hóa, hành động vái lễ, thỉnh chuông cooldown 15s giữ yên tĩnh).
- **Tích hợp vào Avoria:** Đã có sẵn **Đắc Nguyệt Lâu + Cầu Thê Húc + Đền Ngọc Sơn** dựng tỉ mỉ ở Hồ Gươm!
- **Thiết kế đề xuất:** Thêm tương tác tại Đền Ngọc Sơn: đọc bia thuyết minh lịch sử ngắn, hành động vái lễ / thỉnh chuông (cooldown 15s, âm thanh chuông êm), **Xin quẻ may mắn 1 lần/ngày** (tặng buff nhẹ +5% XP hoặc +1 lời chúc hài hước tiếng Việt, config qua `game-config`).

### `UPG-07` · Nâng cấp `PhonePanel`: Hình nền Điện thoại + Sổ tay Việc ngày + Cổng Góp ý/Lộ trình In-Game ⭐⭐
- **Học từ:** `alokhachoi` (`phone-wallpaper`, `/feedback` có upvote + đính ảnh, `/roadmap` xem ngay trong game) + `xeomvn` (`SchedulePanel` tổng hợp việc trong ngày).
- **Thiết kế đề xuất:**
  - **Đổi hình nền điện thoại** (mở khóa theo cấp/sự kiện/thành tích).
  - **App "Hôm nay làm gì?"** (gom 1 chỗ: ô cây sắp chín, chuồng sắp đói, đơn Shipper còn lượt, nhiệm vụ ngày, sự kiện đang live, điểm danh — bấm là dẫn đường tới luôn!).
  - **App "Góp ý & Lộ trình"** ngay trên điện thoại (gửi góp ý + bình chọn tính năng sắp ra mắt, nối thẳng bảng Admin `/ops`).

### `UPG-08` · Bản đồ Địa danh "Local Guide Hà Nội" + Nhiều Điểm Dừng (Multi-Waypoint) ⭐
- **Học từ:** `xeomvn.online` (`CityMap-DnqsAWHB.js`: thẻ địa điểm có review cộng đồng, giờ mở cửa, chỗ đỗ xe, kéo thả sắp xếp nhiều điểm dừng).
- **Tích hợp vào Avoria:** Mở rộng thẻ công trình trong `CityPoiNav.tsx` hiển thị: giờ hoạt động NPC, dịch vụ hiện có, ghi chú văn hóa/mẹo chơi (*"Cuối tuần phố đi bộ phải dắt xe"*), và cho phép ghim **2–3 chặng nối tiếp** (VD: Trạm xăng → Điểm nhận đơn Shipper → Điểm giao).

### `UPG-09` · Quyền riêng tư Hồ sơ & Quản lý Bảng tin Cộng đồng
- **Học từ:** `xeomvn` (`DriverProfilePanel`: 3 mức `Công khai / Bạn bè / Chỉ mình tôi`) + `alokhachoi` (`/news` & `/roadmap` công khai cho SEO + giữ chân người chơi quay lại).
- **Thiết kế đề xuất:** Thêm nút chọn quyền riêng tư khi người chơi khác xem hồ sơ/vườn (công khai hay chỉ bạn bè), và nâng cấp mục `Có gì mới` gắn với bảng tin cập nhật công khai từ Admin.

---

## NHÓM C — Chức Năng Sẽ Thêm Sau Này (Future Expansion Backlog — P3 / Post-MVP)

Các hệ thống lớn, giàu tiềm năng giữ chân & lan truyền nhưng cần ngân sách riêng — lưu làm backlog dài hạn:

| Mã | Tên chức năng tương lai | Học từ | Giá trị cho Avoria Life | Độ khó |
|---|---|---|---|---|
| `NEW-01` | **Thi Bằng Lái A1 / B 3D Vui** (5 câu lý thuyết giao thông VN + chạy vòng số 8 / ghép xe ở sân tập gần Nhà Văn Hóa) | `alokhachoi` (luật Bộ Công an 2025 + sân A1/B) + `xeomvn` (11 bài sa hình) | Biến cột mốc mở khóa Xe máy (Lv 16) & Ô tô (Lv 25) thành sự kiện đáng nhớ, cực dễ viral clip TikTok/YouTube! | **L** |
| `NEW-02` | **Proximity Voice Chat (Opt-in) / Voice Phòng Cung Giải Trí & HTX** (bấm để nói, mute từng người, report, chống 2 tab) | `alokhachoi` (`1l4gnt_dexdff.js`) | Tăng cực mạnh tính cộng đồng khi chơi Tiến Lên/Tá Lả/Mạt Chược trong Cung Giải Trí hoặc tụ tập ven Hồ Gươm. | **L** |
| `NEW-03` | **Rạp Công Nhân / Phòng Karaoke 3D cùng Bạn Bè** (chọn ghế, vé điện tử, phát clip YouTube / nhạc chung trong phòng) | `xeomvn` (`KaraokePanel`, `POI_CINEMA`) | Tận dụng ngay landmark `rap_cong_nhan.glb` đã có sẵn trên bản đồ Hà Nội! | **L** |
| `NEW-04` | **Bất Động Sản Phố Cổ** (mua/thuê nhà ống trong Phố cổ bên cạnh Nhà vườn, tự trang trí nội thất) | `xeomvn` (`An Cư Land`, `Biệt thự Ven Sông`) | End-game goal & Xu/Gem sink lớn nhất cho người chơi Lv 40+. | **L** |
| `NEW-05` | **App Nhạc / Radio Hà Nội trong Điện thoại** (playlist chill theo giờ VN sáng/chiều/đêm/mưa + nhạc người chơi chọn) | `xeomvn` (`audio`, `youtube`) | Tăng thời gian ở lại phiên chơi (Session Length) khi làm vườn & chạy phố. | **M** |
| `NEW-06` | **Hệ thống Đèn Giao Thông & AI Giao Thông Nhẹ (NPC chạy xe SoA `InstancedMesh`)** | `alokhachoi` (đèn xanh/đỏ, luật) + `xeomvn` (`npcDrivers` SoA `ThinInstance`) | Làm đường phố Hà Nội nhộn nhịp thật sự (chỉ bật từ mức Trung trở lên, kiểm soát chặt draw call). | **L** |
| `NEW-07` | **Vay vốn / Gửi tiết kiệm Ngân hàng & Bảo hiểm xe/nông trại** (cứu kẹt tiền trả góp xe hoặc bảo hiểm mùa mưa bão) | `xeomvn` (`MB Bank`, `BHXH`, `TNDS`) | Tăng chiều sâu mô phỏng đời sống & kinh tế tuần hoàn. | **M** |
| `NEW-08` | **Xổ số Kiến thiết / Vòng quay May mắn Cộng đồng theo kỳ** (tiền ảo trong game, dò kết quả định kỳ) | `xeomvn` (`LotterySafari` 8 hạng giải) | Tạo điểm hẹn quay lại game mỗi ngày/tuần (cần rà kỹ tuân thủ pháp lý & không nạp tiền thật). | **M** |

---

## Bảng Master Backlog Sẵn Sàng Chuyển Thành Notion Tasks

| Mã | Nhóm | Tên Task ngắn | Độ khó | Tác động chính | Nguồn tham chiếu | Phụ thuộc chính |
|---|---|---|---:|---|---|---|
| `FIX-01` | A (Sửa) | Cứu hộ xe miễn phí 1 lần/ngày khi hết xăng/pin | **S** | UX / Chống nản | `xeomvn`, `alokhachoi` | `world.ts`, `VehiclePanel` |
| `FIX-02` | A (Sửa) | Shipper sinh tuyến động + miễn phạt bảo trì | **M** | Replayability | `alokhachoi`, `xeomvn` | `shipper.ts`, `apps/api/shipper` |
| `FIX-03` | A (Sửa) | Nút 1 chạm "Trạm xăng / Trạm sạc gần nhất" | **S** | UX lái xe | `alokhachoi` | `VehiclePanel`, `CityPoiNav` |
| `FIX-04` | A (Sửa) | 3 kiểu lái Mobile (Nút/Vô lăng/Joystick) + Portrait Cam | **M** | Mobile UX | `alokhachoi`, `xeomvn` | `player-camera.ts`, `settings.ts` |
| `FIX-05` | A (Sửa) | Thoại bong bóng `AmbientNpc` phản ứng mưa/còi | **S** | Thế giới sống động | `alokhachoi` | `city.tsx` |
| `FIX-06` | A (Sửa) | Cảnh báo mở trùng 2 tab `/play` (Single-Session) | **S** | Ổn định phiên | `xeomvn`, `alokhachoi` | `use-city.ts`, `apps/realtime` |
| `FIX-07` | A (Sửa) | Tinh gọn dây điện quanh Hồ Gươm & LOD đồ trong shop | **S** | Thẩm mỹ + FPS | `phocohen` | `HanoiStreetLife`, `HanoiShops` |
| `FIX-08` | A (Sửa) | Phím Còi (`H`) + Đèn pha tự bật ban đêm | **S** | Cảm giác lái | `alokhachoi` | `player.tsx`, `vehicles.tsx` |
| `UPG-01` | B (Upgrade) | **Co-op Đèo Bạn đời / Bạn bè ngồi sau xe** | **M** | Viral / Social | `xeomvn` | `apps/realtime`, `RemotePlayers`, `player.tsx` |
| `UPG-02` | B (Upgrade) | **Xưởng Độ xe 5 nhóm linh kiện (Xu Sink)** | **L** | Economy / Retention | `xeomvn` | `world.ts`, DB migration, `Showroom` |
| `UPG-03` | B (Upgrade) | **Shipper 2.0: Thưởng mưa/đêm + Chấm điểm 4 tiêu chí** | **M** | Core Loop | `alokhachoi`, `xeomvn` | `shipper.ts`, `weather.ts` |
| `UPG-04` | B (Upgrade) | **BXH Tuần cá nhân + Huy hiệu Top 10 trên Nameplate** | **M** | Competition / D7 | `alokhachoi` | `RemotePlayers`, `apps/worker` |
| `UPG-05` | B (Upgrade) | Ngồi bàn Quán Trà Đá Bà Tư / Ăn vặt có NPC chào | **M** | Đời sống / Social | `xeomvn` | `hall-seats.ts`, `city.tsx` |
| `UPG-06` | B (Upgrade) | Lễ Đền Ngọc Sơn: Thuyết minh, Thỉnh chuông, Xin quẻ | **S** | Bản sắc Hà Nội | `xeomvn` | `HanoiModels`, API daily buff |
| `UPG-07` | B (Upgrade) | Phone 2.0: Hình nền + "Hôm nay làm gì" + Góp ý in-game | **M** | Retention / Ops | `alokhachoi`, `xeomvn` | `PhonePanel`, `apps/admin` |
| `UPG-08` | B (Upgrade) | CityMap Local Guide Hà Nội + Multi-Waypoint | **M** | Khám phá | `xeomvn` | `CityPoiNav` (sau Đợt 1 Canvas) |
| `UPG-09` | B (Upgrade) | Quyền riêng tư Hồ sơ 3 mức + Bản tin `/news` | **S** | Social / SEO | `xeomvn`, `alokhachoi` | `FriendsPanel`, `public-site` |
| `NEW-01` | C (Tương lai) | Thi bằng lái A1/B 3D vui tại sân tập | **L** | Viral / Milestone | `alokhachoi`, `xeomvn` | Sau P1/P2 Perf |
| `NEW-02` | C (Tương lai) | Proximity Voice Chat / Voice phòng Cung Giải Trí | **L** | Social Retention | `alokhachoi` | WebRTC / LiveKit |
| `NEW-03` | C (Tương lai) | Rạp Công Nhân / Karaoke phòng riêng cùng bạn bè | **L** | Hangout / Social | `xeomvn` | `interior/gateway.ts` |
| `NEW-04` | C (Tương lai) | Bất động sản Phố Cổ (mua & trang trí nhà phố) | **L** | End-game Xu Sink | `xeomvn` | `interiors.ts`, DB schema |
| `NEW-05` | C (Tương lai) | App Nhạc / Radio Hà Nội theo giờ & thời tiết | **M** | Session Length | `xeomvn` | `PhonePanel`, WebAudio |
| `NEW-06` | C (Tương lai) | Đèn giao thông + AI xe NPC chạy phố (SoA Instanced) | **L** | World Immersion | `alokhachoi`, `xeomvn` | Sau Đợt 3–4 Perf |
| `NEW-07` | C (Tương lai) | Ngân hàng (Gửi tiết kiệm / Trả góp) & Bảo hiểm | **M** | Economy Depth | `xeomvn` | `ledger.ts`, DB migration |
| `NEW-08` | C (Tương lai) | Xổ số mô phỏng / Sự kiện quay số cộng đồng | **M** | Daily Habit | `xeomvn` | `apps/worker`, rà pháp lý |
