# Backlog lớn (làm sau) — Hoàn Kiếm 3D: Nâng cấp Công trình Biểu tượng GLB PBR & Mặt tiền Phố thật

Ngày ghi nhận: 2026-11-26  
Cập nhật gần nhất: 2026-11-27  
Trạng thái: **Đang triển khai (Hoàn thành 100% Hạng mục 1 — 16/16 công trình kiến trúc & tượng đài GLB Đợt A–B)**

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
- [x] **Trung tâm Thông tin Triển lãm 45 Tràng Tiền** `(278.6, 289.3)` (`scripts/build-trien-lam-trang-tien.py` → `trien_lam_trang_tien.glb`).
- [x] **Khách sạn Apricot (136 Hàng Trống)** `(-19.8, 14.1)` (`scripts/build-apricot-hotel.py` → `apricot_hotel.glb`).
- [x] **Rạp Công Nhân (42 Tràng Tiền)** `(397.2, 333.8)` — mặt tiền Art Deco, mái đón & tháp sân khấu (`scripts/build-rap-cong-nhan.py` → `rap_cong_nhan.glb`).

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
- [ ] Đối chiếu `/lab/hanoi` (bật `Ảnh vệ tinh` + `Street View`) để chuẩn hóa chiều cao tầng thật cho dãy mặt hồ Đinh Tiên Hoàng, Lê Thái Tổ, Hàng Khay, Tràng Tiền.
- [ ] Rà lại toàn bộ biển tên công trình mới (`EXTRA_LANDMARKS`) xem góc xoay và khoảng cách đứng so với vỉa hè đã đẹp mắt chưa.

### Hạng mục 3 (Bước 4) — Cây xanh thật từ OSM & cảnh quan bờ hồ
- [x] Lọc và đồng bộ **297 gốc cây thật** (từ 742 node `natural=tree` trên OSM) quanh bờ Hồ Gươm, Vườn hoa Lý Thái Tổ, Tây Sơn, Hàng Trống trong `osm-park-trees.ts` (lọc sạch nhà/lòng đường/mặt nước/16 công trình GLB, phân loài lộc vừng, liễu rủ, sấu, bằng lăng, phượng vĩ, đa cổ thụ và gộp chung `InstancedMesh` theo loài — `+0 draw call`).
- [x] Tinh chỉnh **gờ bờ kè đá xanh Hồ Gươm** (khối đá xanh kèm mạch vữa mỗi 1,8 m trong `lake.ts`, `+0 draw call`) và chuyển `lakeGlints` sang `visible={night > 0.05}` để hoàng hôn → đêm không nháy khung hình.

### Hạng mục 4 (Bước 2 — làm ngay khi mở phiên mới) — Duyệt thực tế trình duyệt, đo FPS / giật lag & tối ưu
- [ ] Chụp & duyệt trực quan toàn bộ **16 công trình & tượng đài GLB** trong `/lab/hanoi` (chế độ ngày & `?night=1`), kiểm tra lệch góc, chìm nền, va chạm biển báo.
- [x] **Đo hiệu năng & phát hiện giật lag (profiling thực tế `/lab/hanoi`, WebGPU):**
  - Đo trước tối ưu (`Ven hồ / Đình Nam Hương / Cổng Đông Hồ`): `p95Ms` `150–275 ms`, `stutters >50ms` `13–18`, `drawCalls` `383–418`, `triangles` `501k–556k`.
  - Phát hiện thêm nguyên nhân gây spike `~1.1s` & tăng JS Heap khi đổi góc trong `/lab/hanoi`: `<Canvas key={view?.id ?? "overview"}>` tạo lại toàn bộ WebGPU canvas mỗi lần bấm nút đổi góc; đồng thời `HanoiPreview.tsx` thiếu truyền `night={night ? 1 : 0}` vào `<HanoiDetails />` (đã sửa).
- [ ] **Tối ưu VRAM & hiệu năng cho Mobile (tách thành 2 bước độc lập):**
  - [ ] **Nén texture KTX2/Basis (`gltf-transform etc1s / uastc`) cho 5 tòa nặng VRAM nhất:** `trang_tien_plaza` (`28.2 MB`), `den_ba_kieu` (`27.2 MB`), `dinh_nam_huong` (`27.2 MB`), `bac_bo_phu` (`26.9 MB`), `mua_roi_thang_long` (`22.3 MB`) — hiện 5 tòa này chiếm **`110 MB / 179.4 MB`** tổng texture VRAM của cả 16 GLB *(cần gắn thêm `KTX2Loader` + `basis_transcoder.wasm` vào `packages/game-client` trước khi xuất KTX2, hoặc hạ texture 5 tòa này xuống `256×256` để giảm 4× VRAM ngay không cần WASM)*.
  - [x] **Bật lazy-mount theo khoảng cách (~250 m, hysteresis 285 m) + giới hạn `castShadow` trong 140 m** cho 16 `MeterLandmarkGlb` trong `HanoiDetails.tsx` (tách `<Suspense>` riêng từng tòa, overview `y > 160 m` vẫn hiện đủ 16 tòa không đổ bóng) → **`p95Ms` giảm 2–4.1×** (`274.9 → 66.6 ms` tại Ven hồ, `158.3 → 66.6 ms` tại Đình Nam Hương, `p50Ms` `33.3 → 25.0 ms`, `stutters >50ms` giảm ~45–54%).
  - [ ] Tinh chỉnh bán kính/độ phân giải shadow map hoặc bỏ `key={view?.id}` remount Canvas trong `HanoiPreview.tsx` để hết spike khi chuyển góc lab.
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
