# Backlog lớn (làm sau) — Hoàn Kiếm 3D: Nâng cấp Công trình Biểu tượng GLB PBR & Mặt tiền Phố thật

Ngày ghi nhận: 2026-11-26  
Cập nhật gần nhất: 2026-11-27  
Trạng thái: **Đang triển khai (2/11 công trình GLB Đợt A–B đã hoàn thành & tích hợp)**

> **Tiến độ phiên 2026-11-27 (Blender 5.3 + Meshopt/WebP):**
> - Đã dựng & tích hợp xong **Bưu điện Hà Nội** (`buu_dien_ha_noi.glb`, `42.5k tris`, `15 mesh`, `851 KB` / `258 KB` gzip) và **Tràng Tiền Plaza** (`trang_tien_plaza.glb`, `90.4k tris`, `10 mesh`, `1,405 KB` / `511 KB` gzip) qua `MeterLandmarkGlb` (1:1 theo mét, tự tăng phát sáng khi `?night=1`, giải nén Meshopt nội bộ `useGLTF(url, false, true)`).
> - Pipeline chuẩn đã kiểm chứng trên **Blender 5.3**: ghi tạm PNG trước `img.pack()` để tránh mất buffer ảnh, xuất `EXT_meshopt_compression` + `WEBP` (tắt Draco), giữ trần cứng **`≤ 100.000 tris`** và **`≤ 15 mesh`**.
> - **Gợi ý cặp làm tiếp theo:** **Nhà Thờ Lớn Hà Nội** (`-176.0, -59.0`) + **Bắc Bộ Phủ** (`443.9, 178.0`) hoặc **Nhà hát Múa rối Thăng Long** (`252.47, -386.05`).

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
- [ ] **Nhà Thờ Lớn Hà Nội** `(-176.0, -59.0)` + **Tượng Đức Mẹ** `(-171.5, -72.9)` — đá Gothic rêu phong, cửa hoa hồng, đồng hồ mặt tiền.
- [ ] **Tượng đài Vua Lý Thái Tổ** `(364.0, 85.0)` + **Nhà Bát Giác (Nhà Kèn)** `(388.0, 85.0)` — tượng đồng điêu khắc & kèo sắt Pháp cổ.
- [x] **Bưu điện Hà Nội (75 Đinh Tiên Hoàng)** `(279.5, 178.0, 62×20m, -97.12°)` — mặt tiền 4 tầng thập niên 70, lam chắn nắng, tháp đồng hồ 4 mặt, chữ nổi (`scripts/build-buu-dien-ha-noi.py` → `buu_dien_ha_noi.glb`).
- [x] **Tràng Tiền Plaza** `(244.5, 373.5, 35×76m, id=535)` — 6 tầng tân cổ điển Pháp, cửa vòm kính trưng bày, mái mansard & vòm đồng xanh chóp vàng (`scripts/build-trang-tien-plaza.py` → `trang_tien_plaza.glb`).
- [ ] **Tháp Hòa Phong** `(240.0, 213.0)` + **Đền Bà Kiệu** `(293.0, -327.0)` + **Tượng đài Cảm Tử Quân** `(285.0, -313.4)` — gạch cổ mái rêu & cụm di tích đối diện Tháp Bút.
- [ ] **Đài tưởng niệm Vua Lê Thái Tổ** `(-4.3, -89.6)` + **Đình Nam Hương** `(-14.5, -85.0)` — trụ tượng đồng cao & tam quan mái đao cổ bờ Tây.

**Đợt B — Công trình lớn vòng ngoài & văn hóa:**
- [ ] **Bắc Bộ Phủ (Nhà khách Chính phủ)** `(443.9, 178.0)` — dinh thự Pháp cổ vàng, cầu thang đôi, hàng rào sắt uốn.
- [ ] **Nhà hát Múa rối nước Thăng Long (57B Đinh Tiên Hoàng)** `(252.47, -386.05)` — mặt tiền 4 tầng + sảnh biểu diễn.
- [ ] **Trung tâm Thông tin Triển lãm 45 Tràng Tiền** `(274.3, 292.4)`.
- [ ] **Khách sạn Apricot (136 Hàng Trống)** `(-36.5, 8.4)`.
- [ ] **Rạp Công Nhân (42 Tràng Tiền)** `(397.2, 333.8)`.

*(Các điểm quy mô gọn như **Quảng trường Đông Kinh Nghĩa Thục**, **Báo Hà Nội Mới**, **Cột mốc Km0**, **Kem Tràng Tiền** có thể giữ procedural + nâng texture PBR/biển hiệu.)*

### Hạng mục 2 — Nâng chất mặt tiền & cửa nhà dân theo 5 khu (`facade-*.ts`)
- [ ] Tinh chỉnh chi tiết cửa tầng trệt trong `facade-tube.ts`, `facade-lakeside.ts`, `facade-cathedral.ts`, `facade-french.ts`, `facade-villa.ts`: cửa cuốn, cửa gỗ bức bàn, cửa kính sáng ban đêm, mái hiên vải/tôn, bậc tam cấp, lan can ban công.
- [ ] Đối chiếu `/lab/hanoi` (bật `Ảnh vệ tinh` + `Street View`) để chuẩn hóa chiều cao tầng thật cho dãy mặt hồ Đinh Tiên Hoàng, Lê Thái Tổ, Hàng Khay, Tràng Tiền.
- [ ] Rà lại toàn bộ biển tên công trình mới (`EXTRA_LANDMARKS`) xem góc xoay và khoảng cách đứng so với vỉa hè đã đẹp mắt chưa.

### Hạng mục 3 — Cây xanh thật từ OSM & cảnh quan bờ hồ
- [ ] Lọc và đồng bộ **742 gốc cây thật (`natural=tree`) trên OSM** quanh bờ Hồ Gươm, Vườn hoa Lý Thái Tổ, Tây Sơn, Hàng Trống (lọc không đè nhà/lòng đường, phân loài lộc vừng, liễu rủ, đa cổ thụ, sấu).
- [ ] Tinh chỉnh bờ kè đá xanh Hồ Gươm, mặt nước phản chiếu & đèn đường ven hồ.

### Hạng mục 4 — Kiểm tra trực quan, hiệu năng & mở rộng tùy chọn
- [ ] Chụp & duyệt trực quan từng góc quanh hồ trên trình duyệt (ngày & `?night=1`), đo FPS thật ở mức đồ họa Cao / Trung bình (WebGPU & WebGL2).
- [ ] *(Tùy chọn mở rộng bản đồ)* Nếu muốn đưa **Nhà Hát Lớn Hà Nội** (`21.0242, 105.8577`) vào map thì mở rộng `east` của `HANOI_MAP` thêm ~200 m về phía Đông Nam.

---

## 3. Tiêu chí nghiệm thu (Acceptance Criteria)
1. Mỗi công trình lớn được thay bằng `.glb` khớp đúng footprint/góc xoay trên ảnh vệ tinh trong `/lab/hanoi`, không đè đường/vỉa hè/NPC và có va chạm đầy đủ.
2. Không có biển báo hoặc cột cắm xuống `"road"`, không có nhà `fill` mọc trong quảng trường/vườn hoa.
3. Pass toàn bộ test `@avoria/game-config`, `@avoria/game-client`, `@avoria/web` và giữ FPS mượt trên trình duyệt.

---

## 4. Prompt mẫu chạy tiếp trên máy ở nhà (copy-paste)

> **Chuẩn bị 1 lần trên máy nhà:** Cài Blender (bản mới nhất/LTS, mặc định vào `C:\Program Files\Blender Foundation\...`, **không cần cài MCP Blender**), rồi `git pull`.

```text
Đọc @docs/superpowers/plans/2026-11-26-hoan-kiem-landmarks-polish-backlog.md và làm tiếp 2 công trình chưa tick ở Hạng mục 1:
- Bạn làm: <Tên công trình 1, VD: Nhà Thờ Lớn Hà Nội>
- Giao 1 worker Codex chạy song song qua Orca (--worktree current) làm: <Tên công trình 2, VD: Bắc Bộ Phủ hoặc Nhà hát Múa rối Thăng Long>

Làm đúng pipeline đã kiểm chứng trong scripts/build-buu-dien-ha-noi.py và scripts/build-trang-tien-plaza.py:
1. Chạy Blender headless (CLI `blender -b --factory-startup --python scripts/build-<ten>.py`), không cần MCP.
2. Quy ước tọa độ: dựng tỉ lệ thật 1:1 theo mét, tâm đáy tại (0,0,0), Z=0 là mặt đất, -Y trong Blender là mặt tiền (+Z trong glTF/Three.js), khớp đúng footprint & góc xoay hiện có trong landmarks.ts / landmarks-extended.ts / HanoiDetails.tsx (nếu có biển hiệu ở HanoiSigns.tsx thì chừa hở 3–5 cm tránh z-fighting).
3. Vật liệu PBR thật (Albedo + Normal + Roughness) tạo ảnh bằng numpy rồi ghi tạm PNG trước khi `img.pack()` (tránh lỗi Blender 5.3 làm rỗng buffer ảnh). Render engine `BLENDER_EEVEE`, bầu trời `MULTIPLE_SCATTERING`.
4. Xuất đủ 4 file mỗi công trình: `scripts/build-<ten>.py`, `design/landmarks/<ten>.blend`, `design/landmarks/<ten>_preview.png` (ảnh ghép 4 góc), và `apps/web/public/models/city/<ten>.glb`.
5. Bắt buộc tự xem ảnh `*_preview.png` để kiểm duyệt hình khối, tỷ lệ, ánh sáng, chất liệu rồi mới tích hợp; nếu lỗi thì sửa và render lại.
6. Chuẩn hiệu năng & xuất GLB: `≤ 100.000 tris`, `≤ 15 mesh` (gom theo vật liệu), bật `export_meshopt_compression_enable=True` (`EXT_meshopt_compression`) + `export_image_format='WEBP'` (`quality=78`), tắt Draco (`export_draco_mesh_compression_enable=False`) để dùng thẳng `useGLTF(url, false, true)`.
7. Khi cả 2 bên xong: đăng ký vào `packages/assets-manifest/src/index.ts`, gắn vào `HanoiDetails.tsx` bằng `MeterLandmarkGlb`, chạy build `@avoria/assets-manifest`, `vitest run packages/game-client/test/hanoi-landmarks.spec.ts`, typecheck `@avoria/game-client` & `@avoria/web`, cập nhật trạng thái trong file backlog và hiển thị ảnh preview 4 góc cho mình xem.
```
