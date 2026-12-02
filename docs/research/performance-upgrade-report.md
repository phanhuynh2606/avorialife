# Báo Cáo Tổng Kết Nâng Cấp Hiệu Năng Avoria Life (Đợt 1 → Đợt 3 Hoàn Thành · Đợt 4 Sẵn Sàng)

> **Ngày cập nhật:** 2026-12-02  
> **Phạm vi:** Tối ưu khởi động (LCP/INP), tối ưu 40 City GLB & Service Worker Cache-First, và chuyển dựng lưới Hà Nội sang Web Worker + Lookahead Landmark + Pool NPC — giữ nguyên kiến trúc **ADR-046** (`WebGPURenderer`/TSL + WebGL2 fallback).  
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

### Đợt 4 (P3) — Còn Lại (Chạy Tiếp Ở Phiên Sau) ⏳
- **Phạm vi:** Megapixel Cap (`mpx: 0.7 / 1.1 / 1.6`), `shadowRefresh: 2` ở mức Trung, Closed-Loop Adaptive Resolution Governor (`use-resolution-governor.ts`), Contact Shadow 1 Draw Call cho mức Thấp (`shadow === 0`), và Stutter Telemetry (`frameP95Ms`, `stutterCount`, `effectiveDpr`, `dynamicScale`) trên `/lab/city`.
- **Lý do còn cần Đợt 4:** Đo headless Chrome trên `/lab/city` sau Đợt 3 đạt `21 FPS` (WebGPU) / `27 FPS` (WebGL2) với `P95 58–66 ms` do chưa giới hạn megapixel & vẫn cập nhật shadow map mọi frame.
