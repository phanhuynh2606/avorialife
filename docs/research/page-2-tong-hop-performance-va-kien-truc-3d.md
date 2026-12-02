# Tổng Hợp Performance & Kiến Trúc 3D: Đối Chiếu Các Game Web 3D VN vs Avoria Life — "Làm Sao Tránh Giật Lag Mà Vẫn Đẹp?"

> **Mục đích:** Đối chiếu chuyên sâu kiến trúc 3D, luồng tải, quản lý bộ nhớ GPU và vòng lặp render giữa **`xeomvn.online`**, **`alokhachoi.lctuan.space`**, **`phocohen.com`** với **Avoria Life**, trả lời thẳng câu hỏi cốt lõi: **Cải thiện những gì để hết giật lag (LCP 137s, INP 6.5s, khựng 10–20s khi chạy xe) mà KHÔNG làm xấu đi phố cổ Hà Nội của Avoria Life?**

---

## 1. Kết luận cốt lõi: Đẹp KHÔNG phải nguyên nhân gây giật lag!

Phân tích mã nguồn Avoria Life đặt cạnh `xeomvn.online` và `alokhachoi.lctuan.space` chứng minh một sự thật rất đáng mừng:

> **~80% độ giật lag và thời gian tải chậm hiện tại của Avoria Life đến từ RÁC KỸ THUẬT (cách nạp dữ liệu, cách quản lý bộ nhớ & cách dựng React/Three.js), KHÔNG phải vì cảnh Hà Nội quá đẹp!**  
> Nghĩa là ta có thể cắt LCP từ **137s → <2s**, cắt INP từ **6.5s → <100ms**, và triệt tiêu khựng 10–20s khi chạy xe **mà giữ nguyên 100% (thậm chí đẹp và ổn định hơn) diện mạo Phố cổ Hà Nội + Hồ Gươm!**

---

## 2. Bản đồ Kiến trúc 4 Hệ thống Web 3D Việt Nam

| Trụ cột kiến trúc | `xeomvn.online` *(Xe ôm — Sài Gòn 3D)* | `alokhachoi.lctuan.space` *(Alo Khách Ơi!)* | `phocohen.com` *(Phố Có Hẹn — Hà Nội)* | **Avoria Life (Hiện tại)** |
|---|---|---|---|---|
| **Engine & Render Path** | **Babylon.js** (WebGL2), `freezeWorldMatrix`, `blockMaterialDirtyMechanism`, `ThinInstance` | **Next.js + R3F + Three.js (`WebGLRenderer`)**, `MeshLambertMaterial`, không post-pass | **Three.js** procedural phố cổ, 0 `PointLight` trong hốc shop (`emissive` ấm + `ChunkedMesh` LOD) | **Next.js + R3F + Three.js r186 (`WebGPURenderer`/TSL + WebGL2 fallback)**, `RenderPipeline` + `GTAONode` (Cao) |
| **Cách vào game (Boot / LCP / INP)** | Shell ~250 KB + `<link rel="preload" fetchpriority="high">` WebP + **Double-rAF Paint Gate** + async yield giữa từng bước | Landing `/` SSR/prerender tĩnh, tách hẳn `/play`; dựng chunk theo **40ms `scheduler.yield()`** | Dựng theo lô gọn, ưu tiên hiển thị gần trước | Static-import 25+ panels + **`@avoria/game-config` sync 828 ms** + `HanoiDetails` top-level O(N×M) + `buildHanoiMeshes` sync 100% → **INP 6.5s, LCP 137s** |
| **Xây hình học & Đa luồng** | **4 Web Workers** (`atlasWorker`, `roadSurfaceWorker`, `anSuongGeometry.worker`, `handGeometry.worker`) + **`OffscreenCanvas`** + Zero-copy Transferable | **Main thread cooperative:** `scheduler.yield()` (40ms) + **`requestIdleCallback` (≤ 6ms)** dựng trước chunk phía trước hướng nhìn | Procedural + `InstancedMesh` vỉa hè 0 collider | **0 Web Worker**, 0 `requestIdleCallback`, chạy `planHanoiProps()` **2 lần** |
| **Asset & Texture Budget** | Custom binary tile GLB (`xeom-mapgen`), shared material `Map`, **1 paving/atlas texture**, landmark 3 LOD frozen | **1 KTX2 Trimsheet** (`T_TrimFacade_A.ktx2`) cho cả phố + modular `.gltf` (Meshopt + embedded LOD) | Atlas biển hiệu dùng chung 1 draw call + màu tường procedural + 0 dây điện khu trung tâm | **40 city GLBs = 959,843 tris & 475 KTX2 textures** (`bac_bo_phu` 95k tris/26 tex, `trang_tien_plaza` 90k tris/17 tex...) |
| **Streaming khi lái xe max speed** | 4-stage pipeline, **2ms/2-mesh budget** (tự cắt **1ms/1-mesh** khi `dt>25ms`), **hủy tile đã đi qua (`frame-120`)**, trần RAM 24/48 MB, **chỉ `setEnabled` 3 LOD** | Pre-build trước `view + 250m` theo mũi xe trong `requestIdleCallback(6ms)`, giữ chunk + hysteresis `100/115m`, precomputed `boundingSphere` | Ẩn đồ lặt vặt shop >45m, giữ vỏ sáng >45–90m | Mount nguyên 1 GLB nặng **trong 1 frame** không `compileAsync`, **unmount + dispose** >285m → vòng lại khựng tiếp! Rebuild cây mỗi 6m + `computeBoundingSphere()` mỗi 0.3–0.5s |
| **Bóng đổ & Độ phân giải** | **Contact Shadows 1 draw call**, `shadowRefresh: 2` (Medium), **Megapixel Cap (`mpx: 0.7/1.0/1.6/3.7`)**, **Closed-loop GPU/CPU dynamic resolution** | Shadow theo tier, **Auto-downgrade khi `p90Ms > 50ms`** (lưu `localStorage`) | 0 `PointLight` trong hốc shop, dùng `emissive` + shop-spill | Shadow 1024 **mọi frame** cả GLB 95k tris, không `mpx` cap, không dynamic scaling |
| **Minimap & HUD** | **HTML5 `<canvas>` 2D**, 0 React re-render trong vòng lái | State gọn tách store | Nhẹ | **~2,650 SVG DOM nodes** đổi `viewBox` mỗi 150ms + `findCityRoute()` mỗi 150ms + `PlayPage` (808 dòng) re-render mỗi km/h |
| **Cache & Telemetry** | **SW Precache 23.4 KB** (SHA-256) + IndexedDB + GPU/CPU ms | **SW Cache-first** `/_next/static/*` + `frameP95Ms` + đếm frame `>100ms` | — | `sw.js` chỉ có Web Push (0 cache); chỉ đo FPS 1s/lần |

---

## 3. Sơ đồ So sánh Luồng Tải & Vòng Lặp Lái Xe (Cũ vs Mới)

```mermaid
flowchart LR
    subgraph OLD["Avoria Life — Trước tối ưu (LCP 137s · INP 6.5s · Khựng 10–20s)"]
        direction TB
        O1["Import /play + 25 panels + game-config (828ms sync)"] --> O2["HanoiDetails top-level O(N*M) + buildHanoiMeshes sync (3–6s freeze)"]
        O2 --> O3["Lái xe 10–20s vào 250m"]
        O3 --> O4["Decode 15–26 KTX2 + clone + WebGPU compile trong 1 frame"]
        O3 --> O5["Rebuild InstancedMesh mỗi 6m + computeBoundingSphere 0.3s"]
        O3 --> O6["2,650 SVG minimap + findCityRoute + PlayPage re-render mỗi 150ms"]
        O4 --> O7["KHỰNG 200–1,500ms + Unmount >285m (lặp lại!)"]
    end

    subgraph NEW["Avoria Life — Sau 4 Đợt nâng cấp (LCP <2s · INP <100ms · 60 FPS mượt)"]
        direction TB
        N1["Preload WebP + Double-rAF Paint Gate (<300ms LCP)"] --> N2["Lazy game-config + Lazy 25 panels + SW Cache-First"]
        N2 --> N3["Web Worker dựng lưới phố + Transferable 2ms/frame"]
        N3 --> N4["Lookahead mũi xe + compileAsync ẩn + chỉ toggle visible (0 unmount)"]
        N3 --> N5["Static spatial cell InstancedMesh (0 computeBoundingSphere runtime)"]
        N3 --> N6["Canvas 2D minimap + VehicleGauge cô lập + Megapixel Cap & shadowRefresh:2"]
        N4 --> N7["MƯỢT 55–60 FPS & GIỮ NGUYÊN VẺ ĐẸP PHỐ CỔ"]
    end
```

---

## 4. Phân Tách 3 Tầng: Làm Sao Vừa Mượt Vừa ĐẸP?

### Tầng 1 — 0% Đánh đổi Mỹ thuật (100% Rác kỹ thuật cần diệt ngay — Đợt 1)
Những thứ này làm game giật điên đảo nhưng **xóa bỏ chúng không làm xấu đi dù chỉ 1 pixel**:
1. **Lazy-init `HANOI_WALK` & `HANOI_ROAD_GRAPH`** (cắt `828 ms` đứng máy lúc mở `/play`).
2. **Bỏ top-level O(N×M) `HanoiDetails.tsx`** + thay `nearHouse` bằng spatial bucket 16m + **xóa gọi trùng `planHanoiProps()` lần 2**.
3. **Dynamic-import 25 panel modal** + **Double-rAF Paint Gate** trước khi boot 3D.
4. **Dừng unmount landmark >285m** (chỉ bật/tắt `visible`) + **`compileAsync` trước khi hiện**.
5. **Bỏ rebuild cây mỗi 6m** + **xóa sạch `computeBoundingSphere()` trong `useFrame`** + bỏ nén mảng làm lệch `slot` mỗi 0.3–0.5s.
6. **Chuyển `CityMap2D` từ 2,650 SVG DOM nodes sang `<canvas>` 2D** + dừng chạy lại `findCityRoute()` mỗi 150ms + tách `VehicleGauge` ra khỏi state root `PlayPage`.

### Tầng 2 — Win-Win: VỪA MƯỢT HƠN, VỪA ĐẸP HƠN (Đợt 2 & Đợt 3)
1. **Gộp Texture Atlas / Trimsheet cho 40 City GLB (`475 KTX2 → < 90 KTX2`, `959k → ~250–350k tris`):**
   - *Tại sao vẫn ĐẸP (thậm chí đẹp hơn)?* Các công trình hiện có 15–26 texture rời khiến mipmap bị trashing trên VRAM thấp và sai lệch roughness/màu giữa các mảnh. Nén về **1–3 atlas KTX2 + 1–3 material/công trình** đúng Art Bible giúp vật liệu đồng nhất hơn, tải nhanh gấp 4–5 lần, và cắt ~80% thời gian biên dịch WGSL pipeline!
   - *Mẹo từ `phocohen.com`:* Giữ chi tiết sắc nét ở **tầng trệt & mặt tiền chính (y < 6m)** nơi tầm mắt người chơi nhìn thấy rõ nhất; tối giản phần mái/mặt lưng khuất và bỏ dây điện chằng chịt quanh Hồ Gươm (vừa gọn mắt vừa nhẹ GPU).
2. **Web Worker + Transferable + Lookahead Pre-warm theo hướng mũi xe (`xeomvn` + `alokhachoi`):**
   - Công trình hiện ra mượt mà trước khi xe tới, không bao giờ khựng khung hình lúc đang vào cua tốc độ cao.
3. **Service Worker Cache-First (`sw.js`):**
   - Lần vào game thứ 2 trở đi tải gần như tức thì (<1s).

### Tầng 3 — Trade-off Thông Minh Theo Cấu Hình Máy (Đợt 4 — Bảo toàn vẻ đẹp trên mọi thiết bị)
Thay vì bắt máy yếu & màn 4K phải gánh giống nhau (rồi tụt còn 18 FPS), áp dụng đúng công thức của `xeomvn.online` + `alokhachoi.lctuan.space`:

| Thông số | **Thấp** *(Mobile yếu / iGPU cũ)* | **Trung** *(Mặc định — Laptop / Intel UHD)* | **Cao** *(GPU rời / PC)* | Ghi chú bảo toàn vẻ đẹp |
|---|---|---|---|---|
| **Trần Megapixel (`mpx`)** | `0.7 MP` | `1.1 MP` | `1.6 MP` | Chặn màn 2K/4K đốt fill-rate vô ích mà mắt vẫn sắc nét |
| **DPR tối đa** | `1.0` | `1.25` | `1.5` | Tự giảm `dynamicScale` xuống `minScale` nếu `p90Ms > 33ms` (0 recompile!) |
| **Dynamic Scale tối thiểu** | `0.55` | `0.65` | `0.75` | Mượt 60 FPS liên tục thay vì khựng 60↔20 FPS |
| **Directional Shadow** | Tắt (`0`) + **Contact Shadow 1 draw call** | `1024`, **`shadowRefresh: 2`** *(mỗi 2 frame)* | `1024`, `shadowRefresh: 1` | Mức Thấp xe/người vẫn bám đất đẹp nhờ Contact Shadow; mức Trung giảm 50% GPU shadow pass mà mắt gần như không thấy khác biệt |
| **Landmark Shadow** | Tắt | Chỉ khung nhà chính `< 80m` (tắt mesh trang trí nhỏ) | `< 100m` | Không bắt GPU vẽ 95k tris vào shadow map mỗi frame |
| **Post-processing (TSL)** | Tắt (giữ ánh sáng giờ VN + sương mù + cửa sổ đêm TSL) | Color grading nhẹ (không GTAO) | `GTAONode` 0.5× res + `FXAA` + grading | Giữ nguyên hồn Hà Nội (nắng cam hoàng hôn, đèn đêm vàng ấm, 4 mùa, hồ Gươm) ở **cả 3 mức**! |
| **Tự động bảo vệ FPS** | Hạ `dynamicScale` trước → đề xuất 30 FPS nếu vẫn nghẽn | Hạ `dynamicScale` trước → gợi ý hạ `Thấp` nếu `p90Ms > 50ms` trong 20s | Hạ `dynamicScale` → tắt GTAO trước khi hạ `Trung` | Người chơi không bao giờ phải chịu cảnh giật mà không biết chỉnh ở đâu |

---

## 5. Chuẩn Ngân Sách Hiệu Năng (Guardrails Chặn Hồi Quy Vĩnh Viễn)

Mỗi khi thêm landmark GLB, tính năng hoặc lớp cảnh 3D mới vào Avoria Life, bắt buộc kiểm theo 7 ngưỡng cứng sau (học từ `xeomvn` & `alokhachoi`):

1. **Module import budget:** `import('@avoria/game-config')` phải `< 30 ms` (không chạy tính toán O(N) ở top-level).
2. **Startup Web Vitals:** LCP `< 2.5 s`, INP `< 100 ms`, không có Long Task `> 50 ms` khi `LoadingScreen` đang hiện.
3. **Ngân sách 1 Landmark GLB:** `<= 20,000 tris`, `<= 3 materials`, `<= 4 KTX2 textures` (tổng toàn bộ `models/city/` `< 100 KTX2 textures`).
4. **Streaming frame budget:** Không quá `2 ms / frame` cho việc gắn geometry mới lên GPU (`1 ms` nếu `dt > 25 ms`), tối đa `1` GLB decode/compile in-flight.
5. **Zero runtime allocation / bounds recompute:** Cấm `computeBoundingSphere()` trong `useFrame`, cấm unmount/re-clone landmark trong cùng phiên phố, cấm tạo `CanvasTexture` mới khi lái xe.
6. **HUD isolation:** Sự kiện 150ms (`cityMove`) không bao giờ được trigger re-render root `PlayPage` hay rasterize lại SVG nền bản đồ.
7. **Telemetry kiểm định:** Đo bắt buộc trên `/lab/city` (chạy xe vòng Hồ Gươm 60s): `FPS trung bình >= 55`, `frameP95Ms <= 22 ms`, `stutterCount (dt > 100ms) === 0` ở cả **WebGPU** và **`forceWebGL`**.

---

## 6. Tiến Độ Thực Thi 4 Đợt Nâng Cấp (Giao Codex)

Chi tiết kỹ thuật đầy đủ từng đợt nằm ở Phần V của [reverse-engineering-xeomvn-alokhachoi-vs-avoria.md](file:///D:/Projects/avorialife/docs/research/reverse-engineering-xeomvn-alokhachoi-vs-avoria.md):

- **Đợt 1 (P0 — Diệt LCP 137s, INP 6.5s & ~70% khựng chạy xe):** *Đang giao Codex worker thực thi (`ctx_79cbc091156d`)*.
- **Đợt 2 (P1 — Tối ưu 40 City GLB từ 475 → <90 KTX2 + SW Cache-First):** Chờ nghiệm thu Đợt 1 → giao Codex.
- **Đợt 3 (P2 — Web Worker dựng lưới phố + Lookahead Pre-warm + Pool NPC):** Chờ nghiệm thu Đợt 2 → giao Codex.
- **Đợt 4 (P3 — Megapixel Cap, `shadowRefresh: 2`, Dynamic Resolution Governor, Contact Shadows & Stutter Telemetry):** Chờ nghiệm thu Đợt 3 → giao Codex.
