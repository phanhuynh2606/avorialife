# Báo Cáo Tổng Kết Nâng Cấp Hiệu Năng Avoria Life (Đợt 1–4)

> **Ngày cập nhật:** 2026-12-02  
> **Phạm vi:** Hiệu năng khởi động (LCP/INP), 40 City GLB, Service Worker Cache-First, Web Worker dựng lưới Hà Nội, lookahead landmark, pool NPC và tối ưu render theo preset. Kiến trúc theo **ADR-046** (`WebGPURenderer`/TSL + WebGL2 fallback).
> **Nguồn kỹ thuật đối chiếu:** [reverse-engineering-xeomvn-alokhachoi-vs-avoria.md](./reverse-engineering-xeomvn-alokhachoi-vs-avoria.md)

---

## 1. Bảng Số Đo Tổng Hợp (Trước → Sau Đợt 1–3)

| Hạng mục đo | Trước tối ưu | Sau Đợt 1–3 (Đã kiểm chứng) | Kết quả |
| --- | ---: | ---: | --- |
| **LCP local (`/play` — `img.ls-logo`)** | `137.61 s` | **`1,084 ms`** | **Giảm ~127×** |
| **Tương tác màn tải (INP)** | `6,536 ms` | **`40 ms`** | **Giảm ~163×** |
| **Import `@avoria/game-config` (trung vị)** | `512.8 ms` *(828 ms lần đầu)* | **`186.1 ms`** | **Giảm 63.7%** *(còn >30ms do JSON map tĩnh)* |
| **40 City GLB — KTX2 Textures** | `468` *(475 images)* | **`98`** *(105 images)* | **Giảm 79.1%** *(vượt mục tiêu `< 100`)* |
| **40 City GLB — Materials** | `302` | **`78`** | **Giảm 74.2%** |
| **40 City GLB — Primitives (Draw Calls)** | `312` | **`83`** | **Giảm 73.4%** |
| **40 City GLB — Triangles** | `959,843` | **`777,538`** | **Giảm 19.0%** *(khóa mép giữ mặt tiền, 29/29 bbox khớp)* |
| **40 City GLB — Dung lượng đĩa** | `31.70 MiB` | **`22.44 MiB`** | **Giảm 29.2%** |
| **Service Worker Reload lần 2** | `0` cache *(chỉ Web Push)* | **`4.2 – 5.0 ms`** *(Cache Storage)* | Phục vụ chunk, `/basis/*`, GLB tức thì |
| **Landmark unmount/remount quanh hồ** | Unmount >285m → compile lại liên tục | **5/5 giữ nguyên UUID** | Diệt hoàn toàn vòng lặp re-clone |
| **Web Worker dựng lưới Hà Nội (732 phần)** | 100% đồng bộ main thread | **Worker Transferable (`0` fallback)** | Lát CPU dựng `BufferGeometry` main thread max **`0.5 ms` (WebGPU) / `1.1 ms` (WebGL2)** |
| **Lookahead Pre-Warm Landmark (<250m)** | Stream đúng lúc chạm 250m | **8 landmark (WebGPU) / 6 (WebGL2)** compile xong ở `299–454 m` | Nạp trước khi xe tới tầm nhìn |
| **Kiểm chứng build & test** | — | `typecheck` PASS · **188** config tests · **148** client tests · **21/21** Next.js routes build PASS | **0 lỗi console trên WebGPU & WebGL2** |

---

## 2. Chi Tiết Thay Đổi Theo Từng Đợt

### Đợt 1 (P0) — Diệt LCP 137s, INP 6.5s & Khựng Cốt Lõi ✅
- Lazy-init `HANOI_WALK` & `HANOI_ROAD_GRAPH` (`packages/game-config/src/hanoi-world.ts`, `hanoi-layout.ts`).
- Bỏ top-level O(N×M) `HanoiDetails.tsx`, xóa gọi trùng `planHanoiProps()`, xóa `computeBoundingSphere()` trong `useFrame` và bỏ rebuild `InstancedMesh` cây mỗi 6m (`use-street-tree-instances.ts`, `use-nearby-instances.ts`, `HanoiPropsLayer.tsx`).
- Dynamic-import ~25 modal panels (`PlayPanels.tsx`), Double-rAF Paint Gate + preload `/brand/official.webp` (`LoadingScreen.tsx`, `play/page.tsx`), tách `VehicleGauge` khỏi state root `PlayPage`.
- Chuyển `CityMap2D.tsx` từ ~2,650 SVG DOM nodes sang `<canvas>` 2D + chặn spam `findCityRoute()` mỗi 150ms (`CityPoiNav.tsx`).
- Không unmount landmark >285m (`HanoiLandmarks.tsx` — giữ trong scene và toggle `visible`).

### Đợt 2 (P1) — Tối Ưu 40 City GLB & Service Worker Cache-First ✅
- Bổ sung bộ công cụ kiểm toán & nén tái chạy được: `scripts/audit-city-glbs.py`, `scripts/optimize-city-glbs.py`, `scripts/city-glb-meshopt.mjs`, `scripts/test-static-worker.mjs`.
- Nén atlas KTX2 + Meshopt cho 29/40 landmark nặng (giảm 468 → 98 KTX2, 302 → 78 materials, 312 → 83 primitives, 29/29 bounding box khớp chuẩn).
- Mở rộng `apps/web/public/sw.js` + `StaticAssetsWorker.tsx` sang Cache-First cho `/_next/static/*`, `/basis/*`, `/models/*`, `/icons/*`, `/images/*`, `/brand/*`, bypass tuyệt đối `/v1/*`, `/api/*`, `/admin/*`, `/socket.io/*`.

### Đợt 3 (P2) — Web Worker Geometry, Lookahead Pre-Warm & Pool NPC ✅
- Tách dựng hình & chia cell 80m sang `packages/game-client/src/hanoi/hanoi-geometry.worker.ts` + `build-hanoi-meshes.ts` + `geometry-cells.ts` + `hanoi-geometry-data.ts` + `use-hanoi-geometry.ts`, chuyển 732 phần qua Zero-Copy Transferable và gắn theo frame budget.
- Bổ sung `landmark-lookahead.ts` vào `HanoiLandmarks.tsx`: dự đoán hướng mũi xe, pre-warm & `compileAsync` từng GLB trước ngưỡng 250m.
- Giữ ổn định `CityNpc` & nameplate với hysteresis `60 m / 72 m` (`city.tsx`, `npcs.tsx`, `character.tsx`) + test mới `packages/game-client/test/hanoi-streaming.spec.ts`.

### Đợt 4 (P3) — Megapixel Cap, Adaptive Resolution, Shadow Refresh và Telemetry

- Preset Thấp/Trung/Cao áp trần 0,7/1,1/1,6 MP. Governor dùng cửa sổ trượt 240 frame, dừng khi ẩn tab và đổi DPR qua `setPixelRatio`. Hạ một preset khi P90 vượt 50 ms ở sàn scale trong ít nhất 20 giây và 200 frame. Preset nhẹ hơn được lưu cho lựa chọn đồ họa hiện tại.
- Ở phố, mức Trung cập nhật directional shadow mỗi hai frame. Mức Thấp gom bóng tiếp đất của người chơi, NPC gần và xe vào một `InstancedMesh`. HUD `/lab/city` hiển thị P95, stutter, DPR, scale và preset đang render.

## 3. Số đo thực tế Đợt 4 trên build cục bộ

Production static export, Chrome headless trên Windows 11, GPU đang hoạt động theo Chrome CDP là NVIDIA GeForce RTX 3060 (WebGL2 xác nhận qua ANGLE D3D11). Viewport 2560 × 1440, DPR của trình duyệt bằng 1. Mỗi lượt đo frame time trong 60 giây sau warm-up khi lái Xe phượt theo tuyến ven Hồ Gươm, quãng đường lấy mẫu 579–623 m. Static host thử nghiệm ánh xạ favicon mặc định tới asset thương hiệu.

| Backend | Preset | FPS TB | P95 toàn lượt | Frame > 100 ms | DPR | Drawing buffer | Directional shadow hoặc contact draw | Lỗi console / page / HTTP |
| --- | --- | ---: | ---: | ---: | ---: | --- | --- | --- |
| WebGPU | Thấp | 139,86 | 7,0 ms | 4 | 0,436 | 1115 × 627 | 8393 contact draw / 8393 frame | 0 / 0 / 0 |
| WebGPU | Trung | 138,43 | 7,0 ms | 6 | 0,546 | 1398 × 786 | 4154 shadow pass / 8308 frame | 0 / 0 / 0 |
| WebGL2 (`forceWebGL`) | Thấp | 135,30 | 7,0 ms | 14 | 0,436 | 1115 × 627 | 8120 contact draw / 8120 frame | 0 / 0 / 0 |
| WebGL2 (`forceWebGL`) | Trung | 128,68 | 7,0 ms | 20 | 0,546 | 1398 × 786 | 3862 shadow pass / 7723 frame | 0 / 0 / 0 |

- Ở mức Trung, resize lên 3840 × 2160 hạ DPR từ 0,546 xuống 0,364. Drawing buffer vẫn là 1398 × 786 (1.098.828 pixel) trên cả hai backend. Mọi cặp shadow pass liên tiếp cách đúng hai frame. Mức Thấp có tối đa ba instance trong lượt đo và gọi batch một lần mỗi frame.
- Cả bốn lượt đạt mục tiêu FPS ≥ 55 và P95 ≤ 22 ms trên máy đo, với `dynamicScale` giữ ở 1. Mục tiêu 0 stutter chưa đạt (4–20 frame trên 100 ms mỗi lượt). HUD báo stutter theo 240 frame gần nhất, còn bảng cộng trên toàn bộ 60 giây. Chưa đo riêng trên Intel UHD. Mốc headless cũ 21 FPS (WebGPU), 27 FPS (WebGL2) và P95 58–66 ms thuộc môi trường đo trước Đợt 4.
- Kiểm tra governor ở 1080p trên cả hai backend bằng CPU throttle 20× rồi giãn nhịp render khoảng 55–63 ms. Scale đi qua `1.00 → 0.90 → 0.80 → 0.70 → 0.65`. Trong các bước đổi DPR, không ghi nhận lần gọi `compileAsync`, tạo shader module/render pipeline (WebGPU) hoặc tạo/compile shader và tạo program (WebGL2). Tải nặng kéo dài khiến preset chuyển Trung → Thấp, lưu `avoria.graphics-fallback` và khôi phục mức Thấp sau reload trên cả hai backend.
- `pnpm run typecheck`, `pnpm exec vitest run packages/game-client/test --maxWorkers 2` (158/158) và `pnpm --filter @avoria/web build` (21/21 trang static) đều exit 0. Build vẫn in cảnh báo `metadataBase` và Node `localStorage`. Chrome ghi warning Three.js về `THREE.Clock` và vertex attribute `position`; WebGPU có thêm warning về adapter preference và draw với index count bằng 0.

## 4. Đo lại Đợt 4 trên xomvuon.online

Hai bộ số đo dùng cùng máy RTX 3060, Chrome headless, viewport 2560 × 1440 và cùng tuyến chạy Xe phượt ven Hồ Gươm trong 60 giây trên `/lab/city`. Đợt 4 đã lên live khi đo lần sau.

| Backend | Preset | FPS TB trước → sau | P95 trước → sau | Frame > 100 ms trước → sau | Lỗi console / page / HTTP sau |
| --- | --- | ---: | ---: | ---: | --- |
| WebGPU | Thấp | 121,77 → 141,17 (+15,9%) | 8,2 → 7,1 ms | 6 → 1 | 0 / 0 / 0 |
| WebGPU | Trung | 121,85 → 139,51 (+14,5%) | 8,2 → 7,1 ms | 6 → 5 | 0 / 0 / 0 |
| WebGL2 (`forceWebGL`) | Thấp | 117,99 → 134,56 (+14,0%) | 8,2 → 7,0 ms | 17 → 16 | 0 / 0 / 0 |
| WebGL2 (`forceWebGL`) | Trung | 113,99 → 126,79 (+11,2%) | 8,2 → 7,1 ms | 16 → 22 | 0 / 0 / 0 |

- Trên cả hai backend, mức Trung giữ drawing buffer **1398 × 786** tại 2K và 4K. DPR giảm từ 0,546 xuống 0,364 khi resize lên 4K. Directional shadow pass luôn cách đúng hai frame (4186/8372 frame ở WebGPU và 3806/7611 frame ở WebGL2).
- Mức Thấp render contact shadow đúng một draw call mỗi frame. Cả bốn lượt giữ `dynamicScale = 1`.
- FPS và P95 cải thiện ở cả bốn lượt. Stutter vẫn còn và tăng ở WebGL2 Trung. Chưa đo riêng trên Intel UHD hoặc mobile.

### /play với tài khoản test

WebGPU ở 2K, đi bộ trong phố 30 giây mỗi preset. Lượt Thấp dùng đường tránh cổng về vườn để giữ cảnh phố trong cả cửa sổ đo. Đoạn đi bộ có thể khác nhau giữa hai lần đo.

| Preset | FPS TB trước → sau | P95 trước → sau | Frame > 100 ms trước → sau | Lỗi console / page / HTTP sau |
| --- | ---: | ---: | ---: | --- |
| Trung | 128,77 → 134,00 | 8,1 → 13,7 ms | 0 → 1 | 0 / 0 / 0 |
| Thấp | 125,53 → 143,73 | 8,1 → 7,0 ms | 0 → 0 | 0 / 0 / 0 |
