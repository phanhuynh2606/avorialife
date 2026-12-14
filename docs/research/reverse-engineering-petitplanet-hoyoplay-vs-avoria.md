# Đối chiếu & Reverse Engineering Toàn Diện (Kỹ thuật + Chức năng + UI/UX): `Petit Planet` (`PetitPlanet_installa.exe` / HoYoPlay v1.20.1.392) → Avoria Life

> **Ngày cập nhật:** 2026-12-07<br>
> **Đối tượng gốc:** `PetitPlanet_installa.exe` (`225,865,888 bytes`, `215.40 MiB`, SHA-256 `9238e770001c9fb6e75dbcbc570b983ee612c286ceed35e8023cd7349f169043`)<br>
> **Tài liệu đối chiếu phía Avoria Life:** [windows-desktop-app.md](../engineering/windows-desktop-app.md), [STRUCTURE.md](../engineering/STRUCTURE.md), [sw.js](../../apps/web/public/sw.js), [avoria-game-ui/SKILL.md](../../.agents/skills/avoria-game-ui/SKILL.md), [page-1-tong-hop-chuc-nang-upgrade-va-backlog-task.md](./page-1-tong-hop-chuc-nang-upgrade-va-backlog-task.md)<br>
> **Phân định phạm vi bằng chứng (Bắt buộc theo chuẩn REA):**
> 1. **Phần Kỹ thuật & Đóng gói Windows (Observed từ binary):** Phân tích tĩnh trực tiếp `PetitPlanet_installa.exe` bằng **REA v6.7.0**. File này là **bộ cài đặt HoYoPlay Launcher v1.20.1.392** được cấu hình `PrimaryGame = hyg_global` (`PetitPlanet.exe`), **chưa chứa binary/assets 3D của game**.
> 2. **Phần Chức năng Gameplay & UI/UX của Petit Planet (External / Public Research):** Tổng hợp từ tài liệu công khai, bản thử nghiệm (Beta/Final Test) và đánh giá phát hành chính thức của Petit Planet (HoYoverse, HoYoLAB, GameSpot, GameWith, Reddit) — **không suy diễn từ binary bộ cài**, giữ tách bạch nguồn hoàn toàn.

---

## 1. Nguồn bằng chứng & Giới hạn kiểm chứng (REA Evidence Ledger)

| Đối tượng | Loại bằng chứng | REA Evidence ID / Nguồn | Phạm vi đã phân tích |
|---|---|---|---|
| `PetitPlanet_installa.exe` (PE Resources) | **Observed** — Static PE32+ resource tree (`inspect_pe_resources`) | `ev_8efce94d27bf9e264a8686da9fa64e67e8e2fe89559f277aba1f8746f9148ec0` | 13 resources (`RT_ICON` ×10, `RT_GROUP_ICON` `IDI_APPICON`, `RT_VERSION`, `RT_MANIFEST`) + offset & SHA-256 từng payload. |
| `PetitPlanet_installa.exe` (Artifact Graph) | **Observed** — Static package inventory (`inspect_artifact`) | `ev_78f01f36872c13f9fa1b8977c84db43957a88d07a7bc59ad9b3b5d9215345158` (parent `ev_7d9ded1b...`) | Định danh PE32+ x86_64, không có container con chuẩn theo header PE. |
| `PetitPlanet_installa.exe` (Runtime Classifiers) | **Observed** — Go / Rust / Electron static checks | `ev_a5d9903f...`, `ev_10e0f5b5...`, `ev_3068b9e4...` | Không có Go build-info, không có Rust `.dep-v0`, không có Electron fuse sentinel. |
| `PetitPlanet_installa.exe` (PE + Overlay 7z + `SimpleCrypt` Footer + Authenticode) | **Observed** — Static header, signature & payload parser | `Get-AuthenticodeSignature` + Python PE/7z/SimpleCrypt parser | Bóc 5 vùng file, xác thực chữ ký Cognosphere, giải mã JSON footer `SimpleCrypt` v3 (khóa `0x0c2ad323acb7f023` tại VA `0x4869d0`), giải nén thụ động 137 file (`494,257,158 B`). |
| `1.20.1.392\resources\feapp.dat` | **Observed** — Static ZIP inventory (`inspect_artifact`) | `ev_566d45d5b7db27d28f081fcba33b391ac4039108dfe8c743688cc61c749f23f0` (parent `ev_194acf9a...`) | 48 entry ZIP mã hóa (`flag 0x1`): `index.html`, `main_1_20_2_os_*.js`, `vendors_1_20_2_os_*.js`, CSS, `images/manifest.json` và tài nguyên 6 game. |
| `1.20.1.392\*.exe` & `*.dll` | **Observed** — PE exports, PDB, strings & Authenticode | Python PE parser + `Get-AuthenticodeSignature` | `HYP.exe`, `launcher.exe`, `HYPHelper.exe`, `HYPWorker.exe`, `HYUpdater.exe`, `HYSafeMode.exe`, `HYEngine.dll`, `HYContainer.dll`, `HYLauncher*.dll`, `HYUpdaterPlugin.dll`, `HYSysTrayPlugin.dll`, `sophon.dll`, `Astrolabe.dll`, `telemetry.dll`, `HoYoDeviceFpSDK.dll`, `MiHoYoMTRSDK.dll`. |
| **Petit Planet Gameplay & UI/UX** | **External / Secondary Sources** — Web research (không từ binary) | HoYoverse official, HoYoLAB, GameSpot, GameWith, PetitPlanetDB, Reddit reviews | Hệ thống `Luca`/`Luca Arbor`, Farming, `StarDash`, `Footprints`, `Omnidex`/`Omni-Gallery`, `Starsea Voyage`, `Galactic Bazaar`, `Decadanza`, HUD 4 góc, Tool Wheel, Build Mode, phản hồi cộng đồng. |
| **Avoria Life** (`./`) | **Observed** — Static repo audit | Mã nguồn `apps/web/src/components/**`, `packages/game-config/**`, `docs/**` | Toàn bộ 100+ UI components, hệ thống 3 bề mặt giao diện, nông trại, câu cá, bếp, Shipper, Cung Giải Trí, PhonePanel, desktop Tauri proposal. |

**Giới hạn / Unknowns:**
- Chưa có backend decompiler native trên máy Windows (`GHIDRA_INSTALL_DIR`, IDA, Kuna, `objdump`); `inspect_managed_artifact` vượt ngưỡng 128 MiB snapshot (PE header đã xác nhận không có CLR metadata).
- `1.20.1.392\app.conf.dat` (`2,688 B`) và 48 file mã hóa bên trong `feapp.dat` chưa được giải mã AST; không thực thi `.exe` nên hành vi runtime/mạng thực tế chưa được đo.
- Các thông số kỹ thuật nội bộ của **game client 3D `PetitPlanet.exe`** (engine, draw call, shader, cấu trúc asset 3D) hiện là **Unknown** vì không nằm trong bộ cài launcher này.

---

# PHẦN I — REVERSE ENGINEERING KỸ THUẬT `PetitPlanet_installa.exe` (HoYoPlay v1.20.1.392)

## 2. Cấu trúc Single-File SFX & Cơ chế Cấu hình Động (`QInstaller`)

### 2.1. Bố cục nhị phân 5 vùng (Observed)

| Vùng | Offset (hex) | Kích thước | Thành phần & Ghi chú kỹ thuật |
|---|---:|---:|---|
| 1. PE32+ Stub (`InstallSetup`) | `0x00000000` – `0x02a41200` | `44,306,944 B` (`42.25 MiB`) | C++ MSVC 2022 + **Qt 5.15.17 static** (`InstallSetup.pdb`, compile `2026-11-19 11:07:55 UTC`). Manifest đòi `requireAdministrator`. |
| 2. Padding | `0x02a41200` – `0x02a41208` | `8 B` | 8 byte `0x00`. |
| 3. Embedded 7-Zip Archive | `0x02a41208` – `0x0d760e7c` | `181,533,812 B` (`173.12 MiB`) | 7z v0.4 (`37 7a bc af 27 1c 00 04`), **137 file**, giải nén chính xác **`494,257,158 B`** (`471.36 MiB`). |
| 4. Binary Footer + Config | `0x0d760e7c` – `0x0d761378` | `1,276 B` | Header 48 B (magic `123456789` / `0x075bcd15`, uncompressed `494257158`, 7z size `181533812`, 7z offset `0x2a41208`, b64 len `1216`) + chuỗi Base64 mã hóa **Qt `SimpleCrypt` v3**. |
| 5. Authenticode Signature | `0x0d761378` – `0x0d7670a0` | `23,848 B` | Chữ ký PKCS#7 hợp lệ bởi `COGNOSPHERE PTE. LTD.` (DigiCert G4 + Timestamp 2026). |

### 2.2. Giải mã Footer Config (`SimpleCrypt` v3, khóa `0x0c2ad323acb7f023` tại VA `0x4869d0`)

- **Launcher & Attribution:** `ProductDisplayName = "HoYoPlay"`, `AppId = "VYTpXlbWo8"`, `CPS = "pchoyoverse"`, `Channel = "1"`, `SubChannel = "0"`, `Region = "global"`, `EnvValue = "production"`, `LauncherVersion = "1.20.1.392"`, `PageId = "31"`.
- **Game mặc định:** `PrimaryGame = "hyg_global"` (`PetitPlanet.exe`, tên `vi-vn/en-us = "Petit Planet"`, `zh-cn/zh-tw = "星布谷地"`, `ja-jp = "プチプラネット"`, `ko-kr = "쁘띠플래닛"`). Icon `IDI_APPICON` khớp byte-for-byte với `1.20.1.392\ico\hyg_global.ico`.
- **6 game đóng gói chung trong HoYoPlay 1.20.1.392:** `hyg_global` (`PetitPlanet.exe`), `abc_global` (`NexusAnima.exe`), `hk4e_global` (`GenshinImpact.exe`), `hkrpg_global` (`StarRail.exe`), `nap_global` (`ZenlessZoneZero.exe`), `bh3_global` (`BH3.exe`).

## 3. Kiến trúc Đa tiến trình, Microkernel Plugin & JS↔Native Bridge (Observed)

```mermaid
flowchart TD
    Boot["launcher.exe (6.18 MB) - Watchdog & Version Selector"]
    Safe["HYSafeMode.exe (41.26 MB) - Pure Qt5 Fallback (Zero CEF)"]
    Host["HYP.exe (722 KB) + HYEngine.dll (Platform & JSON EventBus)"]
    P1["HYContainerPlugin + HYContainer + QCefView (CEF 109.1.18)"]
    P2["HYLauncherPlugin + HYLauncher + sophon.dll + hpatchz + 7z"]
    P3["HYUpdaterPlugin + HYUpdater.exe (Rollback + FE OTA)"]
    P4["HYSysTrayPlugin (Tray & Native Toast)"]
    Helper["HYPHelper.exe (CEF Renderer / GPU Process)"]
    Worker["HYPWorker.exe (Isolated DeviceFp / OS Worker)"]
    WebUI["resources/feapp.dat (20.7 MB Encrypted ZIP: HTML/JS/CSS 1_20_2_os)"]
    Obs["Astrolabe.dll + crashreport.exe + telemetry.dll + MiHoYoMTRSDK.dll"]

    Boot -->|"Last launch crashed / SafeMode"| Safe
    Boot -->|"Normal launch"| Host
    Host --> P1
    Host --> P2
    Host --> P3
    Host --> P4
    P1 --> Helper
    P1 --> WebUI
    P2 --> Worker
    Host -.-> Obs
    P2 -.-> Obs
```

- **Crash-Loop Safe Mode (`HYSafeMode.exe`):** Nếu lần chạy trước bị crash (`Astrolabe_IsLastLaunchCrashed`), `launcher.exe` chuyển sang `HYSafeMode.exe` (Qt5 tĩnh, **không nạp CEF/Chromium/GPU**) vẫn cho tải game, sửa file và bấm Play (`LAUNCHER_HOME_STARTGAMEBTN_CLICK`).
- **Tách tốc độ cập nhật UI & Native:** Web UI (`feapp.dat`, `1_20_2_os`) cập nhật OTA độc lập qua `updateFEPackage`, còn native cập nhật qua `HYUpdater.exe` có cơ chế khôi phục từng file (`HoYo::UpdateAppManager::rollbackFile`).
- **JS ↔ Native Bridge (60 API quan sát được):** `26 onWebInvoke_*` + `34 onWebQuery_*` trải trên `HYContainer.dll` (cửa sổ, `getGPUInfo`, `getGPUDirectXInfo`, `startUploadLog`), `HYLauncherPlugin.dll` (tải/vá/chạy game, `startDiagnosis`, `zipGameLogStart`, `clearVoicePackage`), `HYUpdaterPlugin.dll` (`updateClient`), và `HYSysTrayPlugin.dll`.
- **Tải Chunk & Observability:** `sophon.dll` (`10.99 MiB`) dùng Cronet `bidirectional_stream_*` + 3 SQLite DB (`chunk.db`, `chunk_config.db`, `chunk_manifest.db`) + `hpatchz.exe`; `Astrolabe.dll` giám sát crash/hang/RAM; `MiHoYoMTRSDK.dll` chạy MTR/DNS/URL diagnostics; `HYPWorker.exe` cô lập `fetchDeviceFpViaWorker`; CEF bật `enable-aggressive-domstorage-flushing`.

---

# PHẦN II — TỔNG HỢP CHỨC NĂNG GAMEPLAY & THIẾT KẾ UI/UX CỦA PETIT PLANET

> *(Nguồn: Tổng hợp từ tài liệu phát hành HoYoverse, HoYoLAB, GameSpot, GameWith, PetitPlanetDB & phản hồi cộng đồng Beta/Launch — **External Research**, không phải trích xuất từ binary `PetitPlanet_installa.exe`.)*

## 4. Toàn bộ Hệ thống Chức năng Gameplay của Petit Planet

### 4.1. Hành tinh Cá nhân, Địa hình & Cây Sinh mệnh (`Luca` & `Luca Arbor`)
- **Sandbox hành tinh cầu (Miniature Spherical Planet):** Người chơi đóng vai *Planet Tender* chăm sóc một hành tinh nhỏ trôi nổi giữa biển sao. Góc nhìn bề mặt cong tạo cảm giác mới lạ và ấm cúng so với bản đồ phẳng truyền thống.
- **Điêu khắc thế giới toàn diện (Terraforming & Atmosphere):** Không chỉ đặt đồ trang trí — người chơi có thể nặn địa hình, chỉnh đường bờ biển, đổi bảng màu bầu trời/thời tiết/cảnh quan thông qua năng lượng **Luca** và **Luca Sprouts**.
- **Trục tiến trình trung tâm (`Luca Arbor`):** Gom `Luca` từ nhiệm vụ ngày, hiến tặng bảo tàng, gắn kết hàng xóm để tưới và nâng cấp cây **Luca Arbor** — mở rộng diện tích hành tinh, mở khóa hệ thống thời tiết, sinh cảnh (biomes) và công trình mới.

### 4.2. Nông trại, Thu hái, Câu cá, Bắt bọ, Nấu ăn & Giao hàng (`StarDash`)
- **Canh tác & Chăm sóc nông sản:** Trồng rau/hoa/cây vũ trụ (cùng NPC hướng dẫn như Yunguo), theo dõi độ ẩm đất, dinh dưỡng và sâu bệnh; một số cây trưởng thành theo thời gian thực / qua đêm.
- **Hoạt động đời thường đa dạng:** Câu cá dưới nước hành tinh, nhặt cua/sinh vật bờ biển (beachcombing), bắt bọ theo sinh cảnh, thu thập gỗ/đá/thạch anh/cỏ dại/vỏ sò.
- **Hệ thống Năng lượng (`Strength`) tinh tế:** Chặt, đào, tưới tốn thể lực, nhưng **nhặt đồ rơi trên mặt đất không tốn năng lượng** — giảm cảm giác ức chế vặt. Hồi thể lực chủ yếu bằng **ăn món đã nấu hoặc uống trà** (tạo động lực thực sự cho nghề nấu ăn thay vì ăn nguyên liệu sống).
- **Nấu ăn khám phá công thức bí mật:** Tự kết hợp nguyên liệu thu được để mở khóa công thức ẩn, dùng để hồi thể lực, tặng hàng xóm hoặc chạy đơn.
- **App Giao đồ ăn hẹn giờ (`StarDash`):** Mở khóa qua NPC Glenn; người chơi nhận đơn món/súp hẹn giờ từ hàng xóm hoặc hành tinh khác → tự nấu tại quầy bếp → giao kịp thời hạn để kiếm **Dough** (tiền cơ bản).

### 4.3. Chế tác (DIY), Nội thất 1,000+ Món & Tùy biến Thời trang
- **1,000+ món đồ nội thất & trang phục:** Trang trí cả trong nhà lẫn toàn bộ mặt ngoài hành tinh; công trình lớn, mở rộng nhà và nhà hàng xóm mở qua **Blueprints**.
- **Chất lượng sống (QoL) vượt trội trong chế tác:**
  - **Bulk Crafting:** Chế tác nhiều món cùng lúc (khắc phục điểm yếu lớn nhất của *Animal Crossing*).
  - **Túi đồ không giới hạn sức chứa (Unlimited Inventory):** Loại bỏ hoàn toàn thao tác dọn rương lặp đi lặp lại.
  - **Phân loại theo chủ đề / Vignette & Nhuộm màu (Dyeing):** Lọc nhanh đồ theo bộ thẩm mỹ, đổi kích thước/màu sắc.

### 4.4. Hàng xóm Động vật (`Fuzzy Neighbors`), Bách khoa (`Omnidex`) & Bảo tàng (`Omni-Gallery`)
- **Hệ thống Hàng xóm sống động:** Các NPC động vật nhân hóa có tính cách và câu chuyện riêng (Isaki, Msafiri, Dorjelang, Tika, Mobai, Glenn, Yunguo…). Người chơi gặp họ khi du hành Starsea, trò chuyện, tặng quà đúng gu, ăn chung, đi dạo để tăng cấp gắn kết và mời về định cư trên hành tinh của mình.
- **Bách khoa toàn thư (`Omnidex`) & Bảo tàng (`Omni-Gallery` — NPC Mors):**
  - Tự động ghi nhận mọi loại cây, hoa, cá, côn trùng, sinh vật bờ biển, món ăn, đồ nội thất và trang phục đã khám phá.
  - **"Quy tắc hiến tặng lần đầu" (Golden Settling Rule):** Con cá/bọ/sinh vật biển đầu tiên bắt được luôn nên nộp cho Mors ở Bảo tàng → ghi vĩnh viễn vào Omnidex, thưởng **Omni-Vouchers** (đổi nội thất bảo tàng & đồ hiếm) và **Danh hiệu** cộng thêm `Luca Sprouts`.

### 4.5. Thám hiểm (`Starsea Voyage`) & Quảng trường Xã hội (`Galactic Bazaar`)
- **Starsea Voyage (Du hành Biển Sao):** Dùng **Star Anchors** chèo thuyền vũ trụ cùng bạn đồng hành tới các tiểu đảo ngẫu nhiên (*Star Islands*) để săn tài nguyên hiếm, nhặt sao băng/mảnh trôi và gặp hàng xóm lang thang.
- **Galactic Bazaar (Multiplayer Social Hub):** Quảng trường chung đông đúc nơi các *Planet Tenders* tụ tập:
  - Giao lưu, kết bạn, mua thời trang/kiểu tóc tại kiosk, ghé thăm hành tinh tùy biến của nhau và mua bán qua quầy hàng người chơi.
  - **Minigame tập thể (`Decadanza`):** Sự kiện nhảy theo nhịp nhạc cùng nhiều người chơi, ô nhạc, vòng quay thưởng kiếm **Bazaar Jellies** đổi quà độc quyền.
  - **Photo Mode:** Chụp ảnh kỷ niệm với góc máy, tạo dáng cùng bạn bè/hàng xóm dưới bầu trời thay đổi theo thời gian thực.

### 4.6. Hệ thống Kinh tế, Gacha & Các điểm UX bị Cộng đồng Phàn nàn (Cảnh báo Quan trọng)
- **Hệ thống tiền tệ phân mảnh (~20 loại đơn vị/token):** `Dough` (tiền cơ bản), `Footprints` (tiền nhiệm vụ ngày tiêu tại `Loomix Mart`), `Luca` / `Luca Sprouts` (tiến trình hành tinh), `Starberry` (tiền nạp thật), `Omni-Vouchers` (bảo tàng), `Bazaar Jellies` (minigame hub), vé gacha `Starsea Calls`…
- **Gacha thẩm mỹ (`Starsea Calls`):** Chia banner `Curio` & `Seasonal`, tách cả bộ đồ nam/nữ và bộ nội thất.
- **4 điểm trừ UX lớn nhất trong các đánh giá Beta/Launch (nên tránh lặp lại ở Avoria):**
  1. **Quá nhiều loại tiền tệ ("Too Many Currencies"):** Menu phần thưởng và cửa hàng bị rối, phá vỡ cảm giác thư giãn nhẹ nhàng của dòng game cozy.
  2. **Time-gate kiểu game mobile:** Chặn tiến độ nâng cấp công trình qua đêm, giới hạn pin/lượt thám hiểm mỗi ngày khiến người chơi thích xây liên tục bị cụt hứng.
  3. **Gacha nội thất & Đồ trùng thiếu giá trị:** Quay ra đồ nội thất trùng bị chê kém hấp dẫn hơn việc mở khóa **blueprint** (để tự chế bao nhiêu tùy thích) hoặc biến đồ trùng thành bảng màu/hiệu ứng mới.
  4. **Thiếu Remap phím PC & Thiếu hỗ trợ Tay cầm (Controller) lúc ra mắt:** Khóa cứng phím tắt trên PC (khó chịu cho người thuận tay trái) và lỗi khóa chuột trong chế độ cửa sổ gây bất tiện khi dùng 2 màn hình.

---

## 5. Phân tích Kiến trúc UI/UX & Điều khiển của Petit Planet

### 5.1. Bố cục HUD 4 Góc Tối giản (Corner-Anchored Minimalist HUD)

Petit Planet giữ toàn bộ vùng trung tâm màn hình trống thoáng để tôn vẻ đẹp hành tinh cong, neo gọn các cụm điều khiển vào **4 góc màn hình**:

| Góc màn hình | Thành phần UI | Phím tắt PC | Mục tiêu UX |
|---|---|---|---|
| **Trên – Trái / Trên – Phải** | Smartphone trung tâm, Sổ nhiệm vụ / Memo, Đồng hồ & Thời tiết, nút nhanh Xây dựng / Balo / Omnidex / Sự kiện | `Esc`, `J`, `E`, `F2`, `F3` | Đọc trạng thái thế giới và mở menu chính trong 1 chạm, ẩn bớt tính năng chưa mở khóa (progressive disclosure). |
| **Dưới – Trái** | Biểu cảm / Emotes, **Photo Mode (Camera)**, khung Chat, bật/tắt con trỏ | `Q`, `C`, `Enter`, `Alt` | Gom toàn bộ tương tác xã hội & khoe ảnh vào 1 cụm nhất quán. |
| **Dưới – Phải** | **Tool Wheel (Bánh xe công cụ)**, ô dùng nhanh thức ăn/vật phẩm | `Tab`, `Z` | Đổi nhanh cần câu / vợt / cuốc / công cụ xây dựng mà không phải mở Balo. |
| **Tương tác ngữ cảnh** | Di chuyển, Chạy nhanh, Nhặt / Nói chuyện / Tương tác | `WASD`, `Shift`/Chuột phải, `F` | 1 phím hành động ngữ cảnh duy nhất, dễ học trên cả PC lẫn nút chạm mobile. |

### 5.2. Luồng UX nổi bật đáng học

1. **Smartphone Trung tâm (`Esc`) là "Cổng điều hành cuộc sống":**
   - Gom sạch các hệ thống dài hạn vào giao diện điện thoại quen thuộc: **Footprints** (nhiệm vụ ngày + cột mốc thành tựu + thanh tiến độ thưởng rõ ràng), **Omnidex** (bách khoa sưu tầm tự động đánh dấu cái đã có / chưa nộp bảo tàng), **StarDash** (app giao đồ ăn), **Memos**, **Photo**, **Bạn bè & Thăm hành tinh**.
2. **Chế độ Xây dựng & Trang trí (Grid / Paint Mode `T`):**
   - Bật `T` chuyển ngay sang lớp lưới căn chỉnh chính xác; lăn chuột đổi mẫu gạch/đất tức thì; chọn đồ nội thất mở góc nhìn tự do / từ trên xuống, xoay mượt bằng `Q`/`E`, đổi kích thước & nhuộm màu trực quan đến mức người mới cũng bố trí được nhanh.
3. **Tùy biến Khả năng tiếp cận UI (UI Scale & Custom Touch Layout):**
   - Trong Cài đặt có thanh chỉnh **UI Scale** và tùy biến vị trí/kích thước nút cho mobile & tablet — được cộng đồng đánh giá rất cao trên đa thiết bị.
4. **Phản hồi Tiến trình rõ ràng (Visual Progression Feedback):**
   - Mọi vòng lặp (tăng cấp hàng xóm, tưới `Luca Arbor`, nộp mẫu `Omnidex`, lên cấp kỹ năng Trang trí) đều có thanh tiến trình + phần thưởng hiện rõ ngay trước mắt, tạo cảm giác "chơi 10 phút vẫn thấy thành quả".

---

# PHẦN III — ĐỐI CHIẾU TOÀN DIỆN: PETIT PLANET (HOYOPLAY) VS AVORIA LIFE

## 6. Bảng Đối chiếu Kỹ thuật Desktop & Phân phối (Từ Binary `PetitPlanet_installa.exe`)

| # | Tiêu chí kỹ thuật | HoYoPlay v1.20.1.392 (`PetitPlanet_installa.exe`) | **Avoria Life (Hiện tại & `windows-desktop-app.md`)** | Kết luận áp dụng |
|---|---|---|---|---|
| 1 | **Dung lượng bộ cài / Bung đĩa** | **`215.4 MiB`** → **`471.4 MiB`** (CEF 109 + ICU + locales > 270 MiB + 3 file Qt static ~124 MiB) | Web `0 MB`; Tauri 2 + WebView2 `downloadBootstrapper` dự kiến **`~5–15 MiB`** | **Giữ Tauri 2 + WebView2** (nhẹ gấp ~20–30 lần). |
| 2 | **Engine Web trong Desktop** | **CEF 109.1.18** (Chromium 109 cũ từ 2023 để giữ Win 7; thiếu WebGPU hiện đại) | **Edge WebView2 Evergreen** (hỗ trợ đầy đủ **WebGPU/TSL** của ADR-046) | Không bao giờ bundle CEF cho Avoria. |
| 3 | **Quyền cài & Native IPC** | Đòi UAC **`requireAdministrator`** + mở **60 hàm** `onWebInvoke_*`/`onWebQuery_*` | Cài user-level + **tắt IPC native** cho remote webview (`windows-desktop-app.md`) | Giữ cài `perUser` và khóa chặt IPC. |
| 4 | **Khôi phục Crash GPU** | `Astrolabe_IsLastLaunchCrashed` → tự mở **`HYSafeMode.exe`** (không cần Chromium/GPU) | Đã có cờ `forceWebGL` trong `GameCanvas.tsx`, chưa có auto-detect crash-loop | **Học ngay:** Auto-fallback `forceWebGL` + preset `Thấp` nếu 2 lần boot không qua frame 3D đầu. |
| 5 | **Cập nhật & Cache tài nguyên** | `feapp.dat` OTA + `HYUpdater.exe` (`rollbackFile`) + `sophon.dll` (3 SQLite DB + `hpatchz`) | Web deploy OTA tức thì + [sw.js](../../apps/web/public/sw.js) (`STATIC_CACHE = avoria-static-v2` cache-first) | Đủ gọn; không xây `sophon` hay `hpatchz`. |
| 6 | **Chẩn đoán & Single Instance** | `startDiagnosis` + `MiHoYoMTRSDK` + `zipGameLogStart` + `QtSingleApplication` | Mới có `ErrorReporting.tsx`, `SupportPanel.tsx`, `FeedbackBoard.tsx`; chưa có nút chẩn đoán GPU/mạng 1 chạm | **Học ngay:** Thêm chẩn đoán GPU/WebGPU/ping 1 chạm + `tauri-plugin-single-instance` / `BroadcastChannel`. |

## 7. Bảng Đối chiếu Chức năng Gameplay & UI/UX (Petit Planet vs Avoria Life)

| # | Phân hệ | **Petit Planet** *(External Research)* | **Avoria Life (Hiện có trong repo)** | **Nên học & Điều chỉnh cho Avoria Life?** |
|---|---|---|---|---|
| 1 | **Trục tiến trình chính** | Nuôi cây `Luca Arbor` để mở rộng đất, thời tiết, sinh cảnh | Cấp độ Player + `StoryDialog` + `ExpandPlotSheet` + `UnlockCard` + `Weather` 4 mùa | **Học điểm hay:** Tạo 1 "cột mốc trực quan" trong Vườn (VD: cây cổ thụ/nhà vườn lớn dần theo mốc cấp) giúp người chơi *nhìn thấy* sự phát triển ngay trên cảnh 3D chứ không chỉ là con số Lv. |
| 2 | **Canh tác, Chế biến & Thể lực** | Trồng cây (ẩm/dinh dưỡng/sâu), **nhặt đồ không tốn lực**, ăn món nấu/trà hồi `Strength`, khám phá công thức bí mật | `PlotPanel`, `BatchBar`, `BarnPanel`, `KitchenPanel`, `needs.ts` (Thể lực/Sạch sẽ/Tâm trạng) | **Học ngay:** Bảo đảm các thao tác nhặt/tương tác nhẹ không trừ thể lực gây nản; thêm **"Công thức ẩn / Đặc sản Hà Nội thử nghiệm"** trong `KitchenPanel` để kích thích tò mò! |
| 3 | **Giao hàng / Shipper** | App **`StarDash`**: nhận đơn đồ ăn hẹn giờ → tự nấu ở bếp → giao kịp lấy `Dough` | Đã có `ShipperPanel` + `ShipperHud` + `DrivingExam` (xe máy/ô tô quanh Hồ Gươm — sâu hơn hẳn Petit Planet!) | **Ý tưởng nối vòng lặp cực hay:** Thêm loại đơn **"Bếp nhà giao phố"** trong `ShipperPanel` — cho người chơi nấu món từ `KitchenPanel` rồi chạy xe giao tận tay NPC ngoài phố để ăn thưởng cao hơn (gắn chặt Nông trại ↔ Bếp ↔ Phố!). |
| 4 | **Sưu tầm & Bảo tàng (`Omnidex`)** | **`Omnidex`** (tự ghi mọi cá/bọ/cây/món/đồ) + **`Omni-Gallery`** (hiến mẫu đầu tiên đổi voucher + danh hiệu) | Đã có `FishingPanel`, `crops.ts`, `livestock.ts`, `cooking.ts`, `TitlePicker.tsx`, `WardPanel.tsx`, **nhưng chưa có Sổ Bách khoa / Bảo tàng tập trung!** | **Học ngay (High ROI):** Thêm **"Sổ Tay Sưu Tầm / Nhà Trưng Bày Phố Cổ"** (track toàn bộ giống cây 4 mùa, loài cá, món ăn, thú cưng, xe, địa danh Hà Nội đã ghé) — hoàn thành bộ tặng **Danh hiệu (`TitlePicker`) + đồ trang trí vườn độc quyền**! |
| 5 | **Trang trí & Chế tác (DIY)** | 1,000+ món, **Bulk Crafting**, túi đồ vô hạn, **Grid/Paint Mode (`T`)** xoay `Q`/`E`, đổi màu, lọc theo bộ chủ đề | Đã có `DecorBar.tsx`, `InventoryPanel.tsx`, `TailorPanel.tsx`, `WardPanel.tsx` | **Học ngay:** Bổ sung **chế tác/nấu ăn hàng loạt (Bulk slider/x5/x10)** trong `KitchenPanel` & `DecorBar`, bộ lọc theo bộ/chủ đề (Tết, Trung Thu, Phố Cổ, Vườn Quê), phím xoay nhanh `Q`/`E` + lưới snap rõ trên mặt đất khi đặt đồ. |
| 6 | **NPC & Mối quan hệ** | Hàng xóm động vật cá tính, gặp ở Starsea → tặng quà/ăn chung/đi dạo → mời về ở | Đã có `NpcAffinity.tsx`, `GiftPanel.tsx`, `hanoi-npc-dialogue.ts`, `MarriagePanel.tsx` | **Học điểm hay:** Cho phép **mời NPC thân thiết / Thú cưng / Bạn đời** ghé thăm vườn hoặc đi dạo cùng, kèm thanh cấp độ hảo cảm & mốc thưởng câu chuyện rõ ràng trong `NpcAffinity`. |
| 7 | **Xã hội, Multiplayer & Minigame** | `Galactic Bazaar` (hub chung, thăm hành tinh, quầy bán, **`Decadanza`** nhảy theo nhịp), `Starsea Voyage` (đảo ngẫu nhiên) | Đã có **Hồ Gươm shared zone**, **Cung Giải Trí (14+ board/card games + Đuổi Chuột Đồng)**, **HTX (`GuildPanel`)**, **Hôn nhân**, **Chợ (`MarketPanel`)**, **Thăm vườn (`FarmSocial`)** | Avoria đã mạnh hơn hẳn về **chiều sâu minigame truyền thống**! Có thể học thêm 1 **hoạt động tập thể nhanh 60–90 giây ở Quảng trường ven Hồ Gươm** (kiểu nhảy sạp / vòng quay lễ hội / câu cá cộng đồng theo khung giờ) để kéo người lạ tụ tập cùng lúc. |
| 8 | **Photo Mode (Chụp ảnh)** | Phím **`C`** mở Photo Mode riêng (góc máy, tạo dáng, chụp cảnh đẹp với bạn/NPC) | Chưa có chế độ Photo Mode chuyên biệt (chỉ có ẩn HUD / góc nhìn camera) | **Học ngay (Viral/Organic Marketing):** Thêm **Chế độ Chụp ảnh (ẩn toàn bộ HUD + chọn biểu cảm/tư thế + khung tem "Avoria Life — Hồ Gươm")** để người chơi chụp ảnh đẹp khoe Facebook/TikTok miễn phí! |
| 9 | **Bố cục HUD & Công cụ nhanh** | HUD 4 góc tối giản + **Tool Wheel (`Tab`)** + phím nhanh 1 chạm + **UI Scale** & tùy biến bố cục mobile | `Hud.tsx` (slate-glass), `PhonePanel.tsx` (`PlayPhone`, `PhoneFarmSummary`, `PhoneWallet`), `MobileDriveControls.tsx`, `GameSettings.tsx` | **Học ngay:** Thêm **UI Scale (`90%–125%`)** trong `GameSettings.tsx` (kết hợp quy tắc anti-truncation tiếng Việt của `avoria-game-ui`); gom công cụ làm vườn/câu cá/trang trí vào **thanh/vòng chọn nhanh (`Tab`)** tránh phải mở nhiều panel; giữ `PhonePanel` là trung tâm điều hành 1 chạm. |
| 10 | **Kinh tế & Tiết chế Tiền tệ** | **~20 loại tiền/token** + Gacha nội thất + Time-gate qua đêm → **bị cộng đồng phàn nàn nặng!** | **2 tiền tệ chính gọn sạch** (`Xu` + `Kim cương` + `Phiếu` minigame), `packages/game-config` quản lý minh bạch | **ĐIỂM MẠNH PHẢI GIỮ CỦA AVORIA:** Tuyệt đối **KHÔNG** đẻ thêm hàng chục loại token/vé rối rắm và **KHÔNG** khóa đồ trang trí cốt lõi sau Gacha trùng lặp gây ức chế. |
| 11 | **Input & Accessibility** | Bị chê vì **khóa cứng phím PC** và **không hỗ trợ tay cầm** lúc ra mắt | Đã có `MobileDriveControls.tsx`, `GameSettings.tsx` | **Tránh vết xe đổ của Petit Planet:** Nếu bổ sung phím tắt mới (`C` Photo, `Tab` Tool Wheel, `Q`/`E` xoay đồ trang trí), lưu bảng phím tập trung để sẵn sàng hỗ trợ **Remap phím & tay cầm** sau này. |

---

# PHẦN IV — GỢI Ý ÁP DỤNG THỰC TẾ CHO AVORIA LIFE (PONYTAIL / YAGNI)

> **Ràng buộc bắt buộc ([AGENTS.md](../../AGENTS.md) & [avoria-game-ui/SKILL.md](../../.agents/skills/avoria-game-ui/SKILL.md)):**
> - `apps/web` dùng **vanilla CSS thuần** (không Tailwind), dùng theme theo màn hình, gồm ba kiểu cơ bản (`dark wood` panel `#2c2416`, `slate-glass` HUD, `parchment` farm popup) và dùng primitive có sẵn (`GamePanel`, `Sheet`, `AlertDialog`, `ItemCard`, `DetailBar`, `Segmented`, `Switch`, `Slider`).
> - Mọi nhãn tiếng Việt (tên mục sưu tầm, công thức, chẩn đoán, nút bấm) phải **wrap tự nhiên (`min-width: 0`)**, không dùng `nowrap` + `ellipsis`, vừa gọn trên viewport `375px`.
> - Mọi phần thưởng sưu tầm/bảo tàng, công thức, đơn hàng đều khai báo trong **`packages/game-config`** và tính toán **server-authoritative**.

### Nhóm 1 — Nên làm sớm (High ROI, công nhỏ, nâng tầm cảm giác chơi & độ ổn định)

1. **Auto Safe Mode cho WebGPU (`GameCanvas.tsx` + `windows-desktop-app.md`):**
   - Ghi cờ `booting` trước khi init `WebGPURenderer`, xóa sau frame 3D đầu tiên. Nếu crash 2 lần liên tiếp → tự bật `forceWebGL` + preset `Thấp` + `<AlertDialog>` tiếng Việt; trên Tauri thêm shortcut Start Menu `/play?safe=1`.
2. **Nút "Chẩn đoán kết nối & Đồ họa" 1 chạm (`SupportPanel.tsx` / `GameSettings.tsx`):**
   - Gom ping `/v1/health`, Socket.IO RTT, GPU/WebGPU adapter (`navigator.gpu` / `WEBGL_debug_renderer_info`), `frameP95Ms`, trạng thái `sw.js`, và 20 lỗi gần nhất (đã lọc sạch token/cookie) thành nút **Sao chép báo cáo**.
3. **Chế độ Chụp ảnh nhanh (Photo Mode — phím `C` hoặc nút trên `Hud.tsx`):**
   - Ẩn toàn bộ HUD, cho xoay góc camera nhẹ + chọn emote nhân vật + chụp canvas ra PNG (kèm watermark nhỏ tùy chọn) — công nhỏ, hiệu quả lan truyền cộng đồng cao.
4. **QoL Nông trại & Trang trí (học điểm sáng của Petit Planet):**
   - **Nấu ăn / Chế tác hàng loạt (Bulk)** trong `KitchenPanel.tsx` (dùng `<DetailBar>` có bộ chọn số lượng).
   - **Lọc theo chủ đề + phím xoay `Q`/`E` + lưới snap rõ** khi dùng `DecorBar.tsx`.
   - **Thanh chỉnh cỡ chữ / UI Scale** trong `GameSettings.tsx` + giữ thao tác nhặt/tương tác vặt không trừ thể lực vô lý.
5. **Chốt checklist Desktop Tauri 2 (`windows-desktop-app.md`):**
   - Thêm `tauri-plugin-single-instance` (và `BroadcastChannel` trên web chống mở 2 tab `/play`), giữ cài user-level (`perUser`), giữ tắt native IPC, và ký số Authenticode trước phát hành công khai.

### Nhóm 2 — Nâng cấp Chiều sâu Cozy Life-Sim (Wave tính năng kế tiếp)

6. **Sổ Tay Sưu Tầm (`Omnidex` phiên bản Avoria) trong `PhonePanel.tsx`:**
   - Tự động đánh dấu tiến độ sưu tầm: Nông sản 4 mùa, Cá ao/hồ, Món ăn Hà Nội, Thú cưng, Xe cộ, Địa danh Hồ Gươm đã ghé thăm — đạt mốc thưởng **Danh hiệu (`TitlePicker`)** và **Đồ trang trí vườn**.
7. **Đơn "Bếp nhà giao phố" (Kết nối `KitchenPanel` ↔ `ShipperPanel`):**
   - Học `StarDash`: mở nhánh đơn Shipper cho phép tự nấu món tại bếp nhà rồi chạy xe giao tận tay NPC ngoài phố để nhận thêm Xu/Uy tín.
8. **Hoạt động tập thể theo giờ tại Quảng trường Hồ Gươm (học `Galactic Bazaar` / `Decadanza`):**
   - 1 minigame/sự kiện ngắn 60–90 giây diễn ra theo khung giờ cố định quanh Hồ Gươm để người chơi mới và cũ gặp gỡ nhau tự nhiên.

### Nhóm 3 — Tuyệt đối KHÔNG học từ Petit Planet / HoYoPlay

- **Không** bundle CEF (`libcef.dll` 195 MB), không xây `sophon` + SQLite chunker, không đòi UAC `requireAdministrator`, không nhúng Device Fingerprinting phần cứng sâu.
- **Không** đẻ ra ~15–20 loại tiền tệ/token chồng chéo làm rối UI.
- **Không** khóa đồ trang trí cốt lõi sau Gacha trùng lặp hay dựng tường chờ qua đêm cứng nhắc phá vỡ nhịp thư giãn.
- **Không** khóa cứng phím tắt PC mà không tính đến khả năng tùy chỉnh/hỗ trợ tay cầm.

---

## 8. Bước tiếp theo nếu muốn RE Sâu vào Binary 3D Game của Petit Planet

Nếu sau khi cài bằng `PetitPlanet_installa.exe`, bạn muốn tiếp tục **Reverse Engineering trực tiếp binary 3D game** (kiểm tra Unity/IL2CPP vs Unreal, shader toon/spherical-world curvature, định dạng asset 3D, LOD, tối ưu draw call, cấu trúc UI prefab thực tế của `PetitPlanet.exe`), hãy cung cấp đường dẫn thư mục game đã tải xong để mình chạy tiếp phân tích REA trực tiếp trên artifact đó.
