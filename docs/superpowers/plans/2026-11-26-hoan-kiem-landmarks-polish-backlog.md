# Backlog lớn (làm sau) — Hoàn Kiếm 3D: Nâng cấp Công trình Biểu tượng GLB PBR & Mặt tiền Phố thật

Ngày ghi nhận: 2026-11-26  
Cập nhật gần nhất: 2026-11-30  
Trạng thái: **Cơ bản hoàn tất (21/21 GLB Đợt A–C nén KTX2, tối ưu mức `Cao` WebGPU/WebGL2, sửa vị trí Tràng Tiền & biển tên; còn bước đối chiếu Street View ngoài trời & mở rộng Nhà Hát Lớn tùy chọn)**

> **Tiến độ phiên 2026-11-27 (Blender 5.3 + Meshopt/WebP):**
> - Đã dựng & tích hợp xong **100% Hạng mục 1 (12 công trình kiến trúc + 4 tượng đài = 16 GLB PBR)**:
>   1. **Bưu điện Hà Nội** (`buu_dien_ha_noi.glb`, `42.5k tris`, `15 mesh`, `851 KB` / `259 KB` gzip)
>   2. **Tràng Tiền Plaza** (`trang_tien_plaza.glb`, `90.5k tris`, `10 mesh`, `1,405 KB` / `515 KB` gzip)
>   3. **Nhà Thờ Lớn Hà Nội** (`nha_tho_lon.glb`, `48.3k tris`, `9 mesh`, `1,536 KB` / `523 KB` gzip)
>   4. **Bắc Bộ Phủ (12 Ngô Quyền)** (`bac_bo_phu.glb`, `94.9k tris`, `12 mesh`, `2,238 KB` / `974 KB` gzip)
>   5. **Nhà Bát Giác (Nhà Kèn)** (`nha_bat_giac.glb`, `26.9k tris`, `8 mesh`, `845 KB` / `317 KB` gzip)
>   6. **Nhà hát Múa rối nước Thăng Long (57B Đinh Tiên Hoàng)** (`mua_roi_thang_long.glb`, `54.2k tris`, `12 mesh`, `1,419 KB` / `490 KB` gzip)
>   7. **Tháp Hòa Phong** (`thap_hoa_phong.glb`, `5.7k tris`, `7 mesh`, `243 KB` / `139 KB` gzip)
>   8. **Đền Bà Kiệu (59 Đinh Tiên Hoàng)** (`den_ba_kieu.glb`, `55.0k tris`, `11 mesh`, `1,393 KB` / `754 KB` gzip)
>   9. **Trung tâm Triển lãm 45 Tràng Tiền** (`trien_lam_trang_tien.glb`, `37.4k tris`, `11 mesh`, `863 KB` / `172 KB` gzip)
>   10. **Khách sạn Apricot (136 Hàng Trống)** (`apricot_hotel.glb`, `74.9k tris`, `13 mesh`, `1,841 KB` / `711 KB` gzip)
>   11. **Rạp Công Nhân (42 Tràng Tiền)** (`rap_cong_nhan.glb`, `28.8k tris`, `11 mesh`, `678 KB` / `160 KB` gzip)
>   12. **Đình Nam Hương (75 Hàng Trống)** (`dinh_nam_huong.glb`, `53.9k tris`, `12 mesh`, `1,379 KB` / `750 KB` gzip)
>   13. **Tượng đài Vua Lý Thái Tổ** (`tuong_dai_ly_thai_to.glb`, `21.9k tris`, `8 mesh`, `486 KB` / `291 KB` gzip)
>   14. **Đài tưởng niệm Vua Lê Thái Tổ** (`dai_vua_le.glb`, `57.8k tris`, `10 mesh`, `1,057 KB` / `536 KB` gzip)
>   15. **Tượng Đức Mẹ (Nhà Thờ Lớn)** (`tuong_duc_me.glb`, `12.1k tris`, `10 mesh`, `314 KB` / `180 KB` gzip)
>   16. **Tượng đài Cảm Tử Quân** (`cam_tu_quan.glb`, `50.0k tris`, `12 mesh`, `975 KB` / `641 KB` gzip)
> - Pipeline chuẩn đã kiểm chứng trên **Blender 5.3**: ghi tạm PNG trước `img.pack()` để tránh mất buffer ảnh, xuất `EXT_meshopt_compression` + `WEBP` (tắt Draco), giữ trần cứng **`≤ 100.000 tris`** và **`≤ 15 mesh`**, gắn qua `MeterLandmarkGlb` (1:1 theo mét, tự tăng phát sáng khi `?night=1`).

## 1. Nền tảng đã hoàn thành sẵn (2026-11-26)

- **Công cụ đối chiếu thực tế trong `/lab/hanoi`** (`apps/web/src/app/lab/hanoi/hanoi-reference.ts`, `HanoiReference.tsx`):
  - Phủ ảnh vệ tinh Esri World Imagery (`zoom 18`, khớp `< 1 cm` tọa độ `HANOI_MAP`), thanh trượt độ mờ, chuyển `Phủ mặt đất` / `Phủ trên mái`.
  - Chấm tọa độ 3D (`x, y` ↔ `lat, lon`), copy nhanh và mở thẳng **Google Street View**, **Map4D 3D**, **Google Vệ tinh**, **OSM**.
- **Dọn nhà thừa & chuẩn hóa dữ liệu** (`scripts/hanoi-frontage.py`, `packages/game-config/src/hanoi-map.ts`, `apps/web/public/maps/hanoi-preview.json`):
  - Giảm từ `3.755 → 2.481` công trình (nhà `fill`: `2.602 → 1.346`), dọn sạch 16 vùng quảng trường / sân di tích / vườn hoa.
  - Sửa kích thước **Bưu điện Hà Nội** về `(279.5, 178.0)`, góc `-97.12°`, **`62 × 20 m`** (xóa 12 căn nhà đè mặt tiền, giữ riêng Bưu điện Quốc tế `id=515`).
  - Dời **Cung Giải Trí (`khu_tro_choi`)** sang `(469, 6)` góc `75°`, trả lại trục lịch sử `(364, 85)` cho **Tượng đài Lý Thái Tổ**; sắp xếp lại 22 NPC dân phố + 22 điểm dịch vụ (`hanoi-layout.ts`).
- **Khối công trình dựng bằng code & biển báo** (`packages/game-client/src/hanoi/landmarks.ts`, `landmark-kit.ts`, `landmarks-extended.ts`, `HanoiDetails.tsx`, `HanoiSigns.tsx`):
  - Nâng cấp 6 landmark cũ (sửa đúng dáng 4 tầng mặt phố cho Nhà hát Múa rối Thăng Long) + dựng mới 14 công trình quanh vòng 360° Hồ Gươm (`EXTRA_LANDMARKS`).
  - Sửa lỗi cắm cột biển công viên/công trình xuống lòng đường (`awayFromRoad` + test tự động).

---

## 2. Công việc lớn cần làm sau (Checklist triển khai)

### Hạng mục 1 — Thiết kế model `.glb` PBR thật thay thế khối dựng bằng code
> Đặt file `.glb` nén Meshopt (`EXT_meshopt_compression`) + WebP vào `apps/web/public/models/city/`, đăng ký trong `@avoria/assets-manifest`, thay thế từng `id` trong `HanoiDetails.tsx` (giữ nguyên tọa độ, góc xoay, va chạm). **Chuẩn hiệu năng:** mỗi công trình **`≤ 100.000 tris`**, **`≤ 15` mesh (draw call)**, dựng tỉ lệ 1:1 theo mét (`+Z` mặt tiền, `Y = 0` mặt đất).

**Đợt A — Ưu tiên cao nhất (6 cụm mặt tiền & điêu khắc cận cảnh quanh hồ):**
- [x] **Nhà Thờ Lớn Hà Nội** `(-176.0, -59.0)` (`scripts/build-nha-tho-lon.py` → `nha_tho_lon.glb`) + **Tượng Đức Mẹ** `(-171.5, -72.9)` (`scripts/build-tuong-duc-me.py` → `tuong_duc_me.glb`).
- [x] **Tượng đài Vua Lý Thái Tổ** `(364.0, 85.0)` (`scripts/build-tuong-dai-ly-thai-to.py` → `tuong_dai_ly_thai_to.glb`) + **Nhà Bát Giác (Nhà Kèn)** `(388.0, 85.0)` (`scripts/build-nha-bat-giac.py` → `nha_bat_giac.glb`).
- [x] **Bưu điện Hà Nội (75 Đinh Tiên Hoàng)** `(279.5, 178.0, 62×20m, -97.12°)` — mặt tiền 4 tầng thập niên 70, lam chắn nắng, tháp đồng hồ 4 mặt, chữ nổi (`scripts/build-buu-dien-ha-noi.py` → `buu_dien_ha_noi.glb`).
- [x] **Tràng Tiền Plaza** `(244.5, 373.5, 35×76m, id=535)` — 6 tầng tân cổ điển Pháp, cửa vòm kính trưng bày, mái mansard & vòm đồng xanh chóp vàng (`scripts/build-trang-tien-plaza.py` → `trang_tien_plaza.glb`).
- [x] **Tháp Hòa Phong** `(240.0, 213.0)` (`thap_hoa_phong.glb`) + **Đền Bà Kiệu** `(291.5, -330.1)` (`den_ba_kieu.glb`) + **Tượng đài Cảm Tử Quân** `(285.0, -313.4)` (`scripts/build-cam-tu-quan.py` → `cam_tu_quan.glb`).
- [x] **Đài tưởng niệm Vua Lê Thái Tổ** `(-4.3, -89.6)` (`scripts/build-dai-vua-le.py` → `dai_vua_le.glb`) + **Đình Nam Hương (75 Hàng Trống)** `(-14.5, -85.0)` (`scripts/build-dinh-nam-huong.py` → `dinh_nam_huong.glb`).

**Đợt B — Công trình lớn vòng ngoài & văn hóa:**
- [x] **Bắc Bộ Phủ (Nhà khách Chính phủ)** `(444.4, 180.9)` — dinh thự Pháp cổ vàng, cầu thang đôi, hàng rào sắt uốn (`scripts/build-bac-bo-phu.py` → `bac_bo_phu.glb`).
- [x] **Nhà hát Múa rối nước Thăng Long (57B Đinh Tiên Hoàng)** `(252.47, -386.05)` — mặt tiền 4 tầng + sảnh biểu diễn (`scripts/build-mua-roi-thang-long.py` → `mua_roi_thang_long.glb`).
- [x] **Trung tâm Thông tin Triển lãm 45 Tràng Tiền** `(275.0, 288.5)` (`scripts/build-trien-lam-trang-tien.py` → `trien_lam_trang_tien.glb`).
- [x] **Khách sạn Apricot (136 Hàng Trống)** `(-19.8, 14.1)` (`scripts/build-apricot-hotel.py` → `apricot_hotel.glb`).
- [x] **Rạp Công Nhân (42 Tràng Tiền)** `(392.5, 327.5)` — mặt tiền Art Deco, mái đón & tháp sân khấu (`scripts/build-rap-cong-nhan.py` → `rap_cong_nhan.glb`).

**Đợt C (Bước 5) — 5 điểm check-in nhỏ quanh hồ (đã lên 21/21 GLB PBR):**
- [x] **Kem Tràng Tiền** `(35 Tràng Tiền)` — `scripts/build-kem-trang-tien.py` → `kem_trang_tien.glb` (`25,192 tris`, `10 meshes`, `309 KB`).
- [x] **Tòa soạn Báo Hà Nội Mới** `(44 Lê Thái Tổ + tủ báo)` — `scripts/build-bao-ha-noi-moi.py` → `bao_ha_noi_moi.glb` (`11,920 tris`, `12 meshes`, `223 KB`).
- [x] **Quảng trường Đông Kinh Nghĩa Thục** `(đài phun nước 3 tầng & ghế đá)` — `scripts/build-dong-kinh-nghia-thuc.py` → `dong_kinh_nghia_thuc.glb` (`42,388 tris`, `9 meshes`, `790 KB`).
- [x] **Cột mốc Km0 Hà Nội** — `scripts/build-cot-moc-km0.py` → `cot_moc_km0.glb` (`7,716 tris`, `6 meshes`, `103 KB`).
- [x] **Tháp Bút & Đài Nghiên** `(lối vào cầu Thê Húc)` — `scripts/build-thap-but.py` → `thap_but.glb` (`40,503 tris`, `10 meshes`, `793 KB`).

> **Lưu ý về file `.blend`:** Toàn bộ 16 file `.blend` nguồn (`51 MB`) đã tách ra ngoài repo tại `D:\Projects\model_game\hoan-kiem-landmarks\` và đã ignore `*.blend`, `*.blend1`, `*.blend2` trong `.gitignore`. Repo chỉ giữ `scripts/build-*.py` + `.glb` nén Meshopt/WebP + ảnh preview.
>
> **Kinh nghiệm phân công Agent (rút ra từ 16 GLB — 8 Antigravity vs 8 Codex):**
> - **Codex** mạnh rõ về mỹ thuật chi tiết, mái đao cong, rêu phong, phào chỉ cổ & điêu khắc tượng (Đình Nam Hương, Đền Bà Kiệu, Đài Vua Lê, Cảm Tử Quân, Bắc Bộ Phủ, Tràng Tiền Plaza), nhưng dễ đẩy tris/VRAM cao nếu không khóa trần → **giao Codex các công trình cầu kỳ / di tích / điêu khắc và luôn ghi rõ trần VRAM `≤ 10 MB` (texture `256×256`, tối đa `512×512` cho hero) trong spec**.
> - **Antigravity** mạnh về độ gọn nhẹ real-time (nhẹ hơn ~2.3× tris & ~2.7× VRAM), tốc độ nhanh, kiến trúc hình khối/hiện đại, tích hợp code, tối ưu hiệu năng & duyệt chất lượng.

### Hạng mục 2 (Bước 3) — Nâng chất mặt tiền & cửa nhà dân theo 5 khu (`facade-*.ts`)
- [x] Tinh chỉnh chi tiết cửa tầng trệt trong `facade-tube.ts` (3 kiểu cửa: cửa cuốn tôn, cửa gỗ bức bàn cổ, cửa xếp sắt + bậc thềm & mái hiên di động), `facade-lakeside.ts` (bậc thềm, tay nắm cửa kính đôi, mái hiên vải), `facade-cathedral.ts` (bậc thềm, chân cửa & đèn tường vàng), `facade-french.ts` (bậc tam cấp, chân cửa/tay nắm đồng, đèn cầu tường trên trụ đá), `facade-villa.ts` (bậc tam cấp, chân cửa gỗ 2 cánh & đèn lồng cột hiên) — 0 thêm draw call.
- [ ] Đối chiếu `/lab/hanoi` (bật `Ảnh vệ tinh` + `Street View`) để chuẩn hóa chiều cao tầng thật cho dãy mặt hồ Đinh Tiên Hoàng, Lê Thái Tổ, Hàng Khay, Tràng Tiền *(đã đối chiếu top-down `Ảnh vệ tinh` + 52 footprint OSM khớp >80% và chuẩn hóa nhịp tầng ở `facade-lakeside.ts`/`hanoi-houses.ts`, còn đối chiếu `Street View` thực địa từng căn; Rạp Công Nhân đã xong ở `922bd6c`)*.
- [x] Rà lại toàn bộ biển tên công trình mới (`EXTRA_LANDMARKS`) xem góc xoay và khoảng cách đứng so với vỉa hè đã đẹp mắt chưa *(sửa `kem_trang_tien` về `(386.21, 373.12, rotY: 2.846, dz: 7.4)` trên vỉa hè Nam 35 Tràng Tiền cách lòng đường `2.62 m`; chỉnh `trien_lam_trang_tien` `(275.0, 288.5, rotY: -1.86, dz: 24.6)`, `rap_cong_nhan` `(392.5, 327.5, rotY: -0.31, dz: 24.3)`, `bao_ha_noi_moi` `(dz: 6.0)` thoát hoàn toàn lòng đường & nhà kế bên)*.

### Hạng mục 3 (Bước 4) — Cây xanh thật từ OSM & cảnh quan bờ hồ
- [x] Lọc và đồng bộ **297 gốc cây thật** (từ 742 node `natural=tree` trên OSM) quanh bờ Hồ Gươm, Vườn hoa Lý Thái Tổ, Tây Sơn, Hàng Trống trong `osm-park-trees.ts` (lọc sạch nhà/lòng đường/mặt nước/16 công trình GLB, phân loài lộc vừng, liễu rủ, sấu, bằng lăng, phượng vĩ, đa cổ thụ và gộp chung `InstancedMesh` theo loài — `+0 draw call`).
- [x] Tinh chỉnh **gờ bờ kè đá xanh Hồ Gươm** (khối đá xanh kèm mạch vữa mỗi 1,8 m trong `lake.ts`, `+0 draw call`) và chuyển `lakeGlints` sang `visible={night > 0.05}` để hoàng hôn → đêm không nháy khung hình.

### Hạng mục 4 (Bước 2 — làm ngay khi mở phiên mới) — Duyệt thực tế trình duyệt, đo FPS / giật lag & tối ưu
- [x] Chụp & duyệt trực quan toàn bộ **16 công trình & tượng đài GLB Đợt A–B** (ngày & `?night=1`), **5 điểm check-in Đợt C** và **4 góc top-down vệ tinh** trong `/lab/hanoi` (`41` ảnh, `0` lỗi runtime/console), xác nhận normal map KTX2 sạch vệt loang và vị trí mới cụm Tràng Tiền khít vỉa hè/phố.
- [x] **Đo hiệu năng & phát hiện giật lag (profiling thực tế `/lab/hanoi`, WebGPU):**
  - Đo trước tối ưu (`Ven hồ / Đình Nam Hương / Cổng Đông Hồ`): `p95Ms` `150–275 ms`, `stutters >50ms` `13–18`, `drawCalls` `383–418`, `triangles` `501k–556k`.
  - Phát hiện thêm nguyên nhân gây spike `~1.1s` & tăng JS Heap khi đổi góc trong `/lab/hanoi`: `<Canvas key={view?.id ?? "overview"}>` tạo lại toàn bộ WebGPU canvas mỗi lần bấm nút đổi góc; đồng thời `HanoiPreview.tsx` thiếu truyền `night={night ? 1 : 0}` vào `<HanoiDetails />` (đã sửa).
- [x] **Tối ưu VRAM & hiệu năng cho Mobile (đã hoàn thành cả 2 bước):**
  - [x] **Nén texture KTX2/Basis cho toàn bộ 34 GLB thành phố không dùng Draco (`scripts/compress-glb-ktx2.py`):** gắn `packages/game-client/src/gltf-ktx2.ts` (`initKtx2Loader` + `attachKtx2` với `apps/web/public/basis/basis_transcoder.{js,wasm}`), nén `ETC1S` cho albedo và `UASTC` (`normalMap=False`, `separateRGToRGB_A=False`, giữ đúng normal RGB `(X,Y,Z,255)` + full mipmaps) → **VRAM 194.9 MB → 48.7 MB (giảm 4.0×)**, đĩa `21.70 MB → 32.07 MB` (trừ 5 asset Draco giữ nguyên).
  - [x] **Bật lazy-mount theo khoảng cách (~250 m, hysteresis 285 m) + giới hạn `castShadow` trong 140 m** cho 16 `MeterLandmarkGlb` trong `HanoiDetails.tsx` (tách `<Suspense>` riêng từng tòa, overview `y > 160 m` vẫn hiện đủ 16 tòa không đổ bóng) → **`p95Ms` giảm 2–4.1×** (`274.9 → 66.6 ms` tại Ven hồ, `158.3 → 66.6 ms` tại Đình Nam Hương, `p50Ms` `33.3 → 25.0 ms`, `stutters >50ms` giảm ~45–54%).
  - [x] **Tối ưu mức `Cao` (`QUALITY.Cao`) & đổi góc không remount:** trong `HanoiPreview.tsx` bỏ `key={view?.id}` thay bằng đồng bộ camera (`?cam=`/`#cam=`), gộp `Post` trong `world.tsx` thành 1 pass (`scenePass` + AO theo depth + FXAA), chỉnh `Cao` (`dpr [1, 1.5]`, `shadow 1024`, `landmarkShadow 80`, `landmarkRange 260`) và ổn định `<directionalLight key={shadow > 0 ? 1 : 0}>`. Đo `/lab/city?at=232,213` ở mức `Cao`: WebGPU **`27 FPS` (`30` HUD FPS, `p50 33.4`, `p95 66.6`, `max 91.7 ms`, `19` stutters, `364` draws, `1,417,718` tris, `0` errors)** và WebGL2 (`?gl=1`): **`28 FPS` (`32` HUD FPS, `p50 33.3`, `p95 66.7`, `max 116.6 ms`, `28` stutters, `364` draws, `1,417,718` tris, `0` errors)** (hết đơ `10.8–20.1 s` và giảm từ `613 → 364` draws).
- [ ] *(Tùy chọn mở rộng bản đồ)* Nếu muốn đưa **Nhà Hát Lớn Hà Nội** (`21.0242, 105.8577`) vào map thì mở rộng `east` của `HANOI_MAP` thêm ~200 m về phía Đông Nam.

---

## 3. Tiêu chí nghiệm thu (Acceptance Criteria)
1. Mỗi công trình lớn được thay bằng `.glb` khớp đúng footprint/góc xoay trên ảnh vệ tinh trong `/lab/hanoi`, không đè đường/vỉa hè/NPC và có va chạm đầy đủ.
2. Không có biển báo hoặc cột cắm xuống `"road"`, không có nhà `fill` mọc trong quảng trường/vườn hoa.
3. Pass toàn bộ test `@avoria/game-config`, `@avoria/game-client`, `@avoria/web` và giữ FPS mượt trên trình duyệt.

---

## 4. Kế hoạch chạy tiếp phiên sau (copy-paste)

> **Trạng thái đã chốt:** 16/16 GLB Hạng mục 1 đã push lên `origin/main` (0 file `.blend` trong repo; file `.blend` lưu tại `D:\Projects\model_game\hoan-kiem-landmarks\`).

```text
Đọc @docs/superpowers/plans/2026-11-26-hoan-kiem-landmarks-polish-backlog.md và chạy tiếp theo thứ tự:
1. Bước 2 (Hạng mục 4): Mở /lab/hanoi kiểm tra trực quan 16 công trình & tượng đài GLB (ngày & ?night=1); đo FPS trung bình, 1% low / frame-time p95–p99, draw calls, shader/GLB stutter khi đi quanh hồ để tối ưu đúng nút thắt (lazy-mount 250 m, KTX2 cho 5 tòa VRAM lớn, shadow pass).
2. Bước 3 (Hạng mục 2): Nâng chất mặt tiền & cửa tầng trệt 5 khu nhà dân (facade-*.ts) + chuẩn hóa chiều cao tầng quanh hồ.
3. Bước 4 (Hạng mục 3): Đồng bộ 742 cây xanh thật OSM & tinh chỉnh bờ kè đá xanh Hồ Gươm.
4. Bước 5 (Tùy chọn — Đợt C): Lên GLB PBR (Meshopt+WebP, lưu .blend ra D:\Projects\model_game\hoan-kiem-landmarks\) cho 5 điểm check-in nhỏ (Kem Tràng Tiền, Báo Hà Nội Mới, Đông Kinh Nghĩa Thục, Cột mốc Km0, Tháp Bút).
```

## 5. Kiểm tra nghiệm thu 2026-11-30

- Đủ 16 GLB Đợt A–B. Đọc chunk JSON trong từng file xác nhận Meshopt/WebP, tối đa 94.860 tam giác và 15 primitive mỗi asset. Cả hai phiên trình duyệt tải đủ 16 file.
- Bổ sung vật cản cho Tượng Đức Mẹ, Tượng đài Lý Thái Tổ, Nhà Kèn, Tháp Hòa Phong, Đài Vua Lê và Tượng đài Cảm Tử Quân. Vị trí và góc xoay dùng chung với renderer. Chỉnh ba đoạn đường đi bộ vòng qua đế Tháp Hòa Phong và sàn Nhà Kèn. Lối tiếp cận Đài Vua Lê vẫn đi được.
- `/lab/hanoi?gl=1` ép WebGL2 như `/lab/city`. Có thể kết hợp với `?night=1&gl=1`. Hàm `measureHanoiFrame()` trong bản dev trả thêm tên backend và thông tin adapter khi Three.js cung cấp.
- Xem tổng thể với lớp phủ Esri, cả 63 tile trả HTTP 200. Kiểm tra cận cảnh Đình Nam Hương ở 1280 × 720, ban ngày trên WebGPU và ban đêm trên WebGL2. Còn cần đối chiếu riêng vị trí, góc xoay của từng GLB và chiều cao tầng của bốn dãy phố với Street View.
- Phép chiếu đỉnh gần đáy GLB xuống bản đồ cho thấy mép nền Triển lãm 45 Tràng Tiền và Rạp Công Nhân giao với vùng phân loại lòng đường. Cần đối chiếu ảnh tham chiếu tại hai góc trước khi chỉnh mô hình hoặc vị trí.
- Chromium headless ở 1280 × 720 đo góc Đình Nam Hương trong `/lab/hanoi` ở 26 FPS ban ngày (WebGPU, p95 50 ms) và 18 FPS ban đêm (WebGL2 trên Intel UHD, p95 100 ms). Trong `/lab/city`, khi di chuyển ở mức Trung, WebGPU đạt 31 FPS (p95 58 ms) và WebGL2 đạt 38 FPS (p95 33 ms).
- Bản production local ở mức Cao vẫn khựng khi đổi preset. Sau 65 giây, mẫu di chuyển đo được 16 FPS trên WebGPU (p95 83 ms) và 21 FPS trên WebGL2 (p95 67 ms). Cả hai ghi nhận khoảng 666 draw calls và 2,34 triệu tam giác. Tiêu chí hiệu năng vẫn mở.

### Kiểm tra bổ sung

- Bỏ cửa sau do snapshot gán nhầm cho đế tượng. Giữ đoạn nối `-27045` thành lối đi bộ vì ngõ đã duyệt `-23029` nối vào đó. Bộ sinh dữ liệu đã loại footprint tượng khỏi danh sách nhà nhưng lần chạy lại dừng ở bước đối chiếu các lô của một nhánh ngõ, nên bản đồ áp dụng sửa này khi đọc snapshot.
- 297 vị trí cây đã lọc đều khớp với 742 điểm `natural=tree` trong dữ liệu OSM ở sai số tối đa 0,07 m. Bản đồ hiện tại phân loại cả 297 điểm ngoài lòng đường và ngoài các vùng va chạm.
- Kiểm tra dữ liệu OSM trong phạm vi lab tìm thấy 52 footprint có chiều cao hoặc số tầng. Trong bốn dãy phố cần rà, bốn footprint khớp trên 80% với snapshot hiện tại, gồm hai GLB. Rạp Công Nhân có số tầng khác nhau giữa hai nguồn, nên cần thêm đối chiếu hiện trường. [OpenStreetMap](https://www.openstreetmap.org/way/1582903215) · [Hồ sơ HANDICO](https://www.handico.com.vn/vi/tin-handico/khanh-thanh-va-gan-bien-cong-trinh-ky-niem-1000-nam-thang-long-%E2%80%93-ha-noi-cho-cong-trinh-rap-cong-nhan-ns1033.html?AspxAutoDetectCookieSupport=1)
- Bản production dựng hình trên hai backend sau khi tắt tính ánh sáng ở lượt dựng độ sâu và pháp tuyến cho AO. Lượt dựng chính vẫn áp dụng AO và ánh sáng. WebGPU đo 19 FPS, p95 66 ms. Ba lượt WebGL2 đo riêng đạt 20–24 FPS, p95 50–83 ms. Số tam giác giảm từ khoảng 2,34 xuống 2,30 triệu mỗi khung. Mức Cao vẫn chưa đạt tiêu chí chạy mượt trên máy thử.
- `pnpm exec vitest run packages/game-config packages/game-client apps/web --maxWorkers 2 --testTimeout 30000` → 361 test pass. `pnpm --filter @avoria/web... build`, typecheck và lint của ba workspace đều pass.

### Đối chiếu Đình Trấn Ba và Tháp Rùa 2026-12-01

- Thứ tự QA là Local trước, rồi Production tại `https://xomvuon.online`. Dùng tài khoản test cho bước kiểm tra `/play` trên Production và chụp hai landmark trong `/lab/hanoi?gl=1` với cùng góc camera ở hai môi trường.
- Cả hai môi trường đều tái hiện lỗi. Khối nhà `331` cao 5 m che thân Đình Trấn Ba ở góc đã chụp. Khối nhà `3` cao 4 m che phần dưới Tháp Rùa, phía trên bệ đảo. Diện tích giao với hình chữ nhật bao model theo mặt bằng lần lượt là 96,56% và 80,58% trên snapshot của cả hai môi trường.
- Production đăng nhập được, `/play` hiển thị canvas và tải cả hai GLB thành công. `pnpm exec vitest run apps/web/test/hanoi-building-overlap.spec.ts packages/game-client/test/hanoi-geometry-build.spec.ts packages/game-client/test/hanoi-landmarks.spec.ts` → 37 test pass. Lỗi hiển thị còn mở và chưa có số đo frame time A/B.

### Sửa hai khối nhà chồng landmark

- Commit `c9ab4b7` đã xử lý khối `524` của Đền Ngọc Sơn. Bộ lập bản đồ nay cũng đánh dấu khối `331` và `3` là footprint có GLB để renderer bỏ khối nhà thô, giữ dữ liệu footprint cho hệ thống đi bộ.
- Hai test hồi quy tái hiện lỗi trước khi sửa. Sau thay đổi, build `@avoria/web...` thành công và 93 test liên quan đến bản đồ, đường đi và hình học đều pass.
- Ảnh chụp WebGL2 cùng góc camera xác nhận bản Local mới hiện rõ hàng cột đình và các ô vòm tầng dưới của tháp. Production hiện vẫn tái hiện cả hai lỗi. Bản sửa đang ở Local.

### Tháp Rùa dựng lại và rà hình học chồng

- `scripts/build-thap-rua.py` xuất asset Tháp Rùa bằng Blender. Mesh mới giữ kích thước game 5,7 × 6,5 × 6,7 m và dùng một primitive với vertex colors. Asset giảm từ 4.000 xuống 3.660 tam giác và từ 776.804 xuống 287.416 byte.
- Rà 25 landmark theo khoảng bao GLB và 1.594 footprint còn qua bộ lọc nhà thô của renderer. Tháp Rùa, Đình Trấn Ba, Đền Ngọc Sơn và Đắc Nguyệt Lâu không giao footprint nhà thô trên Local.
- Kiểm tra lại tam giác GLB trong thể tích các nhà có giao nhau: Kem Tràng Tiền × `496` khoảng 122,65 m² diện tích chiếu, Đền Bà Kiệu × `1048` khoảng 26,83 m², Apricot × `239` khoảng 10,14 m² và Bưu điện Hà Nội × `386` khoảng 1,69 m². Các số đo dùng chiều cao từ dữ liệu nhà. Cần đối chiếu ranh lô trước khi chỉnh các khối này vì phần còn lại có thể thuộc nhà lân cận.
- Chrome WebGL2 chụp Local trước rồi đối chiếu Production. Local tải đúng GLB mới, Production còn tải GLB cũ và còn khối `3` che tháp. Hai góc Kem Tràng Tiền và Đền Bà Kiệu được chụp trên cả hai môi trường. Build `@avoria/web...` thành công, 93 test liên quan pass.

### Cắt nhà lấn landmark và căn lại va chạm

- Cắt phần lấn của lô `496` cạnh Kem Tràng Tiền và lô `1048` cạnh Đền Bà Kiệu. Giữ phần nhà bên cạnh và bổ sung vật cản theo phần đặc của GLB. Thay footprint kín `1047` ở Đền Bà Kiệu bằng va chạm theo chính điện, tường, trụ và song sắt để cổng giữa đi được.
- Đình Trấn Ba dùng chân cột và mép bệ làm vật cản. Hai cầu thang ở giữa dẫn lên nền đình với độ cao lấy từ mặt cắt GLB. Đường đi trên mặt hồ vẫn theo luật hiện tại.
- Renderer và bộ kiểm tra di chuyển dùng chung vị trí và kích thước chân cột điện, cột đèn. Bộ đặt cột chừa đường đi bộ, miệng ngõ và điểm vào dịch vụ.
- So ảnh WebGL2 trên Local rồi Production cho Đền Bà Kiệu, Kem Tràng Tiền và Đình Trấn Ba. Production vẫn phục vụ bố cục cũ. `pnpm --filter @avoria/web... build` và typecheck realtime thành công. `pnpm exec vitest run packages/game-config packages/game-client apps/web apps/realtime --maxWorkers 4 --testTimeout 30000` cho 445 test pass, 8 skip.

### Va chạm thân xe tại Hà Nội

- Cả 13 mẫu xe dùng footprint đo từ GLB, xoay theo hướng thân xe. Client và realtime kiểm tra cùng đoạn di chuyển và góc xoay. Server lấy mẫu xe từ trạng thái đã xác thực.
- Khi tông thẳng vào cột hoặc tường, xe dừng ở điểm chạm. Khi quẹt xéo, xe giảm tốc và có thể trượt dọc mép nếu còn chỗ. Xe dài cần khoảng trống lớn hơn khi quay đầu.
- WebGL2 Local cho ô tô Hatchback và xe đạp chạy cùng hướng vào một chân cột. Tâm xe đạp dừng gần cột hơn 1,29 m. Test gateway xác nhận server chặn cản trước của ô tô dù đường đi của tâm xe vẫn thông.
- [Notion 27](https://app.notion.com/p/415c49753825815fba9cd72f8c7b6845) đang chờ quyền chỉnh sửa để cập nhật hướng dẫn người chơi.
