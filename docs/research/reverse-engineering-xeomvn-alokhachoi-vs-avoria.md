# Đối chiếu & Reverse Engineering Toàn Diện (Kỹ thuật + Chức năng): `xeomvn.online` & `alokhachoi.lctuan.space` → Avoria Life

> **Ngày cập nhật:** 2026-12-02  
> **Phạm vi:** Reverse Engineering **đầy đủ 2 trụ cột**:
> 1. **Kỹ thuật & Hiệu năng (Loading, 3D Engine, Web Workers, Streaming, Memory/GPU, Driving Frame Pacing)** — giải mã gốc rễ lỗi **LCP 137.61s**, **INP 6,536ms** và **khựng định kỳ 10–20s khi lái xe max speed** của Avoria Life, kèm **Spec 4 Đợt nâng cấp (Codex-ready)**.
> 2. **Toàn bộ Chức năng & Hệ thống Gameplay (Product & Feature Systems)** của `xeomvn.online` và `alokhachoi.lctuan.space`, đối chiếu trực tiếp với các phân hệ hiện có của **Avoria Life** (Shipper, Xe/Garage, Điện thoại, POI/Nội thất, Xã hội, Kinh tế, Minigame, BXH, Thời tiết, Nhà ở) để làm kho học hỏi nâng cấp hiện tại & tương lai.

---

## 1. Nguồn bằng chứng & Phạm vi kiểm chứng (REA Evidence Ledger)

Mọi kết luận đều tách bạch **Quan sát trực tiếp (Observed)**, **Suy luận kiến trúc (Inferred)** và **Chưa quan sát (Unknowns)**:

| Đối tượng | Loại bằng chứng | REA Evidence ID / Công cụ | Phạm vi đã phân tích |
|---|---|---|---|
| `https://xeomvn.online/` | Runtime browser capture (REA `capture_browser_scenario`) | `ev_94836d80d7a2f7b1fcc2a5df111a9878a64b9c33a55101540420b07a720128af` | Tải trang đầu, DOM, network, HTTP headers (Cloudflare + Caddy), `sw.js` (23.4 KB), `manifest.webmanifest`. |
| `xeomvn.online` — Engine & Workers | Static JS AST (REA `analyze_javascript_application`) | `ev_75504c3e15d2a341d95c23ecdc1d48d6c2b6399b10c105017de9cfac9bb7a8f2` (parent `ev_cda6ffa4...`, SHA-256 `ad38a601...`) | 12 core chunks (929 KB, 289,759 AST nodes, 988 findings, 0 parse failures): `main`, `WelcomeBanner`, `gpuTier`, `atlasPrepare`, `atlasWorker`, `roadSurfaceWorker`, `anSuongGeometry.worker`, `contactShadows`, `chaseCamera`, `drivingWorld`, `world`, `streetPaving`. |
| `xeomvn.online` — Gameplay & Features | Static JS AST (REA `analyze_javascript_application`) + full 93-file dump | `ev_166ffac9579d8694dac6e5b3e9c2fc769fc5c1496f18734dab1cb80bdd972e78` (parent `ev_bd31aa8e...`) | 20 gameplay chunks (585 KB, 164,563 AST nodes, 1,174 findings, 0 parse failures): `catalog`, `protocol`, `BackpackPanel`, `SchedulePanel`, `EnglishPanel`, `RestaurantPanel`, `KaraokePanel`, `DriverProfilePanel`, `VehicleUpgradePanel`, `LotterySafari`, `LexoraApp`, `RankBoard`, `CityMap`, `audio`, `policy`, `npcDrivers`, `practicalRoute`, `session-*`, `groundSession` + đối chiếu `runtime`, `gpuTier`, `branches`, `k1..k5`, `youtube`, `flightState`. |
| `https://alokhachoi.lctuan.space/` | Runtime browser capture (REA `capture_browser_scenario`) | `ev_d8e1f8d645ded7461f464f203d2022f36638adf19683a4af74a18e73c7852986` | Trang chủ SSR/prerendered (`x-nextjs-prerender: 1,1`), route `/play`, `sw.js` (2.47 KB), `manifest.webmanifest`. |
| `alokhachoi.lctuan.space` — Gameplay & Engine | Static JS AST (REA `analyze_javascript_application`) + full 56-chunk dump | `ev_396d9b2bee6bb2153757934e49f11b8240f6a86a7e9406504187600595d904c7` (parent `ev_3f8311c5...`) | 5 core feature chunks qua REA AST (321 KB, 107,654 AST nodes, 34 findings, 0 parse failures: `1l4gnt`, `0hzq`, `0val`, `1hnm4`, `1qsv7`) + phân tích toàn bộ 56 Turbopack chunks (Three.js/R3F, KTX2/Meshopt, Rapier WASM, ngân hàng câu hỏi lý thuyết, sân sát hạch A1/B, thoại NPC, voice chat, FPS governor). |
| **Avoria Life** (`D:\Projects\avorialife`) | Static source audit + Node micro-benchmark + GLB binary header audit | Mã nguồn repo + Node benchmark + DevTools screenshot từ PO | `play/page.tsx`, `LoadingScreen.tsx`, `CityPoiNav.tsx`, `CityMap2D.tsx`, `packages/game-client/src/**`, `packages/game-config/src/**`, 40 city GLBs. |

**Giới hạn / Unknowns:**
- Không đăng nhập tài khoản thật vào gameplay có xác thực trên `xeomvn.online` hay `alokhachoi.lctuan.space`; hành vi trong phiên lái xe, tỷ lệ rớt đơn, giá server-side và logic backend của 2 trang được xác lập từ client bundle + manifest/protocol chứ chưa đo trực tiếp trên phiên đăng nhập live.
- Các số đo benchmark Avoria Life (`game-config` 828.1 ms, `sweepHanoiVehicle` 1.65 ms/20 sweeps) đo trên máy dev cục bộ; ảnh DevTools của PO (LCP `137.61 s`, INP `6,536 ms`) phản ánh máy & phiên thử của PO.

---

# PHẦN I — CHẨN ĐOÁN PHÁP Y HIỆU NĂNG AVORIA LIFE

## 2. Tại sao Load bị LCP 137.61s, INP 6,536ms & Lái xe 10–20s lại khựng?

### 2.1. Gốc rễ LCP `137.61 s` (`img.ls-logo`) & INP `3,856–6,536 ms` (`div.ls`)

1. **`@avoria/game-config` khóa main thread `828.1 ms` (Node desktop; >1.2–2s trên browser) NGAY LÚC IMPORT `/play`:**
   - `apps/web/src/app/play/page.tsx:11` static-import `@avoria/game-config`.
   - `packages/game-config/src/hanoi-world.ts:55,93` chạy đồng bộ ở **top-level module eval**:
     - `export const HANOI_WALK = createHanoiMapWalk(HANOI_MAP)` (1,743 buildings, 873 roads, 2 water polygons).
     - `export const HANOI_ROAD_GRAPH = buildRoadGraph(HANOI_MAP.roads, HANOI_WALK.clear)`.
2. **Top-level O(N×M) đồng bộ trong `packages/game-client/src/hanoi/HanoiDetails.tsx:96-325`:**
   - `STREET_TREES`, `DECOR_TREES`, `HANOI_BENCH_TREE_OBSTACLES` tính ngay lúc import chunk 3D; mỗi cây gọi `nearHouse()` quét tuyến tính **1,743 polygon nhà** (~1 triệu phép kiểm tra) không yield.
3. **Dựng toàn bộ hình học thành phố đồng bộ trong 1 React render (`useMemo`) không yield:**
   - `HanoiGeometry.tsx` (`buildHanoiMeshes`: đùn `ExtrudeGeometry` hàng nghìn nhà, `finishBuilding`, `frontageGeometry`, `wallContactGeometry`, `gutterGeometry`, `planHanoiStreets`, `mergeGeometries`) + `ChunkedMesh.tsx` (`splitByCell`).
   - `HanoiPropsLayer.tsx` (`planHanoiProps` + `planHanoiBenches` + 5 mẫu nhà ống + 4 mẫu kit + street props) — và `HanoiSigns.tsx:26` gọi `hanoiKitLots()` **chạy lại `planHanoiProps()` lần 2**!
   - Chuỗi Long Task 3.8s–6.5s liên tiếp chặn paint & input trên `div.ls` → giải thích chính xác chuỗi INP `5,784 ms`, `6,536 ms`, `4,592 ms`, `3,856 ms`, `5,120 ms` trong ảnh DevTools.
4. **Static-import ~25 UI panels ở `apps/web/src/app/play/page.tsx:3-53`** + **`apps/web/public/sw.js` chỉ có Web Push, không cache asset**.
5. **`LoadingScreen` (`img.ls-logo`) tồn tại/re-mount qua nhiều trạng thái** (`profilePending` → `toCity` → `sceneLoading` → `scenePending`) mà không có double-rAF paint gate hay `<link rel="preload" fetchpriority="high">` cho `/brand/official.webp`.

### 2.2. Gốc rễ khựng định kỳ mỗi 10–20 giây khi lái xe max speed (150–360 m/lượt)

#### Thủ phạm #1 (LỚN NHẤT): 40 City GLB = **959,843 tam giác** & **475 KTX2 textures** stream/unmount không có frame budget!

Đo trực tiếp từ binary header của 40 file `.glb` trong `apps/web/public/models/city/`:

| Landmark GLB | Size | Meshes | Materials | **KTX2 Images** | **Tam giác** |
|---|---:|---:|---:|---:|---:|
| `bac_bo_phu.glb` | 2,368 KB | 12 | 12 | **26** | **94,860** |
| `trang_tien_plaza.glb` | 1,628 KB | 10 | 9 | **17** | **90,450** |
| `dai_vua_le.glb` | 1,501 KB | 10 | 10 | **15** | **57,784** |
| `apricot_hotel.glb` | 1,705 KB | 13 | 13 | **17** | **57,196** |
| `den_ba_kieu.glb` | 1,775 KB | 11 | 11 | **18** | **54,996** |
| `mua_roi_thang_long.glb` | 1,777 KB | 12 | 12 | **22** | **54,226** |
| `dinh_nam_huong.glb` | 1,760 KB | 12 | 12 | **18** | **53,940** |
| `cam_tu_quan.glb` | 1,593 KB | 12 | 8 | **18** | **49,971** |
| `nha_tho_lon.glb` | 1,884 KB | 9 | 9 | **15** | **48,299** |
| `buu_dien_ha_noi.glb` | 1,261 KB | 15 | 13 | **16** | **42,552** |
| `tuong_dai_ly_thai_to.glb` | 1,242 KB | 8 | 8 | **21** | **26,808** |
| `tuong_duc_me.glb` | 710 KB | 10 | 10 | **21** | **12,080** |
| **Tổng 40 file `models/city/`** | **31.7 MB** | **312** | **~300** | **475** | **959,843** |

Trong `packages/game-client/src/hanoi/HanoiLandmarks.tsx`:
- Chỉ warm-up trong `STARTUP_RANGE = 80m`. Lái xe 10–20s đi vào bán kính `250m` của các cụm landmark nặng → `KTX2Loader` transcode 15–26 texture cùng lúc → `scene.clone(true)` + clone emissive materials → **gắn cả 10–15 mesh + 15–26 GPU textures vào `WebGPURenderer` trong 1 frame duy nhất (không `compileAsync`, không time-slice)** → WebGPU đồng bộ upload mipmaps + tạo `GPUBindGroup` + **biên dịch pipeline WGSL ngay giữa frame** → **khựng 200–1,500 ms!**
- Chạy qua `285m` (`250 + 35m`) lại **UNMOUNT hoàn toàn (`return null`)** + `useDispose` hủy material → chạy vòng Hồ Gươm 15–20s sau lại clone & compile lại từ đầu!

#### Thủ phạm #2: `NearbyStreetTrees` + `useStreetTreeInstances` rebuild toàn bộ buffer cây mỗi 6 mét!
- `HanoiDetails.tsx:561-589`: cứ di chuyển **6 m** (~0.4s ở tốc độ xe), `setVisible(next)` truyền mảng `instances` mới → `use-street-tree-instances.ts:58-71` chạy lại `useLayoutEffect` → `slots.fill(-1)` → viết lại toàn bộ `setMatrixAt`/`setColorAt` + upload GPU + gọi **`computeBoundingSphere()`**.

#### Thủ phạm #3: `HanoiPropsLayer.tsx` & `use-nearby-instances.ts` dịch slot + `computeBoundingSphere()` mỗi 0.3–0.5s
- Khi 1 phần tử ở đầu mảng ra/vào tầm `90m / 95m / 260m`, nén mảng làm lệch toàn bộ `slot` phía sau → re-upload buffer + `computeBoundingSphere()` cho 25+ `InstancedMesh`.

#### Thủ phạm #4: `CityMap2D.tsx` (2,650 SVG DOM nodes) + `CityPoiNav.tsx` (`findCityRoute` mỗi 150ms) + `PlayPage` re-render cả 808 dòng
- `cityMove` phát mỗi **150 ms**:
  - `CityPoiNav.tsx:125-126` gọi `setPos` → re-render `<CityMap2D>` chứa **1,743 `<path>` nhà + 873 `<polyline>` đường = ~2,650 SVG vector DOM nodes** đang đổi `viewBox` 6.6 lần/giây!
  - Nếu đang dẫn đường (Shipper/POI), `CityPoiNav.tsx:192-195` chạy lại **`findCityRoute()` mỗi 150 ms** và rebuild `NavTrail` 3D!
  - `play/page.tsx:281-288` gọi `setRideSpeed` ngay trên root 808 dòng `PlayPage` mỗi khi tốc độ đổi 1 km/h!

#### Thủ phạm #5: Mount/Unmount `CityNpc` (60m) tạo mới `CanvasTexture` + 1.2 MB GLB + thiếu Megapixel Cap / Shadow Throttling
- `city.tsx:133-150` mount/unmount `<CityNpc>` (tạo `CanvasTexture` nameplate + tải `npc_*.glb`).
- `world.tsx`: chưa có megapixel cap (`mpx`), chưa có `shadowRefresh: 2`, chưa có dynamic resolution scaling.

---

# PHẦN II — REVERSE ENGINEERING KỸ THUẬT & HIỆU NĂNG

## 3. Kiến trúc Kỹ thuật `xeomvn.online` (Babylon.js WebGL2)

1. **Code Splitting & Paint-First Boot (`main-B27Nv5O5.js`, `index.html`):**
   - Landing shell chỉ ~250 KB JS; engine Babylon (`Joystick-CU2fANby.js` 5.11 MB), runtime (`2.68 MB`), world (`view-CmITNoEi.js` 631 KB), vehicles (`165 KB`), English courses (`k1..k5` ~2 MB) và từng panel đều lazy-load.
   - `<link rel="preload" as="image" type="image/webp" fetchpriority="high">` art-directed theo `orientation` & `min-height`.
   - **Double-rAF Paint Gate:** `requestAnimationFrame(() => requestAnimationFrame(resolve))` (timeout 120ms) bảo đảm frame chào paint xong mới dynamic-import `runtime`.
   - **Async Yielded Boot (`view-CmITNoEi.js`):** Bật `scene.blockMaterialDirtyMechanism = true` suốt lúc tạo material/mesh và chèn `await new Promise(r => setTimeout(r, 0))` kèm cập nhật progress bar giữa các bước.
2. **4 Web Workers + OffscreenCanvas + Zero-Copy Transferable:**
   - `atlasWorker-C_JXTwPb.js` (74 KB): Custom binary GLB parser (`DataView`, `xeom-mapgen`) giải mã tile ngoài main thread, tính sẵn `bounds`, trả `positions/normals/indices/colors/uvs/matrices` zero-copy.
   - `roadSurfaceWorker-BbhpPcvG.js` (18.4 KB): Dựng lưới đường, vạch kẻ, hộ lan, bờ sông, cột đèn ngoài main thread.
   - `anSuongGeometry.worker-BtIxKK2N.js` (86.2 KB): Progressive LOD (gửi **LOD 1 trước, LOD 0 sau**) + vẽ texture biển hiệu trên **`OffscreenCanvas.transferToImageBitmap()`**.
   - `handGeometry.worker-D04rNVo_.js` (6.3 KB): Dựng tay lái SDF góc nhìn thứ nhất.
3. **Tile Streaming có Frame Budget Động & Stale Cancellation (`streetPaving-RsX-rvwi.js`):**
   - 4 giai đoạn: `queue` → `fetchTile` (`active < 4`) → `decoding` (tối đa **1 tile decode cùng lúc**) → `prepared` → `building`.
   - Trần bộ nhớ pipeline: **24 MB (mobile) / 48 MB (desktop)**; tối đa 8/16 tile trong ống.
   - **Stale Cancellation:** `if (tile.required < this.frame - 120)` hủy & giải phóng ngay tile xe đã đi qua.
   - **Adaptive Per-Frame Upload Budget:** `builder.step(dt > 0.025 ? 1 : 2, dt > 0.025 ? 1 : 2)` — tối đa **2 ms & 2 primitive/frame**, tự cắt xuống **1 ms / 1 primitive** khi FPS tụt dưới 40! Gán `setBoundingInfo(precomputedBounds)` (không bao giờ gọi `computeBoundingSphere()`).
4. **Collision Grid Nhị phân Thưa (`XCOL`) + Trajectory Lookahead (`world-dWeBCmrW.js`):**
   - `tiles/col/{x}_{y}.bin` + sparse `occupied[]`, LRU tối đa `48` cells, zero-GC pool `this.pool[r] ??= ...`, spatial hash `64m`.
   - `wantTrajectory(x, z, vx, vz)`: dự đoán `min(700, v²/28 + 2v + 80)` m phía trước mũi xe, prefetch mỗi `75m`.
5. **Multi-LOD Frozen Landmarks & Contact Shadows 1 Draw Call (`view-CmITNoEi.js`, `contactShadows-DL-hB3cf.js`):**
   - Chợ Bến Thành / Cầu Ba Son dựng sẵn `LOD 0/1/2` với 3–4 material dùng chung + `freezeWorldMatrix()`, **chỉ `setEnabled(bool)`**, không unmount.
   - Contact shadows nướng 1 texture gradient tròn + vẽ toàn bộ bóng tĩnh & động bằng **1 `ThinInstance` quad batch** (`alwaysSelectAsActiveMesh = true`).
6. **Preset Đồ họa, Megapixel Cap & Closed-Loop GPU/CPU Dynamic Resolution (`view-CmITNoEi.js`):**
   - `low`: `mpx 0.7`, `dpr 1.0`, `shadow 0`, `msaa 0`, `minScale 0.5`.
   - `medium`: `mpx 1.0`, `dpr 1.25`, `shadow 1024`, **`shadowRefresh: 2`**, `msaa 0`, `minScale 0.6`.
   - `high`: `mpx 1.6`, `dpr 1.5`, `shadow 2048`, `shadowRefresh: 1`, `msaa 0`, `minScale 0.7`.
   - `ultra`: `mpx 3.7`, `dpr 2.0`, `shadow 2048`, `csm: true`, `msaa 4`, `minScale 0.75`.
   - Công thức cap: `scale = Math.min(dpr, Math.sqrt(mpx * 1e6 / (w * h)))`.
   - `EngineInstrumentation.captureGPUFrameTime = true` đo riêng GPU ms vs CPU ms → nghẽn GPU tự hạ `le -= 0.1` qua `setHardwareScalingLevel` (0 recompile); nghẽn CPU tự hạ preset (`onTierAdvice(-1)`) hoặc chia đôi FPS cap `60 → 30`.
7. **SoA TypedArray Traffic + Canvas 2D Minimap + SW Precache 23.4 KB + IndexedDB.**

## 4. Kiến trúc Kỹ thuật `alokhachoi.lctuan.space` (Next.js + Three.js + R3F — Cùng Stack Avoria!)

1. **SSR/Prerendered Landing `/` + tách `/play` + `/sw.js` cache-first** (`/_next/static/*`, `/icons/*`, bypass `/api/*` & `/admin/*`).
2. **`WebGLRenderer` thuần (không WebGPURenderer/TSL post-pass):** `antialias: false` trên low/mobile, `ACESFilmicToneMapping`, dùng `MeshLambertMaterial` cho khối nhẹ, `gl.compileAsync(scene, camera)` + `onFirstFrame`.
3. **Cooperative Time-Slicing 2 Tầng (`01e0o4mqfdjdy.js`, `2z0v-l5piko17.js`):**
   - Boot (`tH`): chia chunk theo lát cắt `sliceMs = 40ms`, nhường luồng qua `self.scheduler?.yield() ?? new Promise(r => requestAnimationFrame(r))`.
   - Runtime (`tX`): `requestIdleCallback(d => fn(d.didTimeout ? 8 : Math.min(6, d.timeRemaining())), { timeout: 50 })` build trước các chunk nằm **phía trước hướng nhìn camera** (`view + 250m`, `detail + 500m`), gán sẵn `geo.boundingSphere = new THREE.Sphere(center, radius)`.
4. **1 KTX2 Trimsheet (`T_TrimFacade_A.ktx2`) + Modular glTF + Embedded LOD (`assetLod`/`lodDistance`) + `InstancedMesh` Pooling (`DynamicDrawUsage`, `far-riders-people`).**
5. **Auto-Downgrade FPS Governor & Telemetry (`1saoie_a2_y1_.js`, `1l4gnt_dexdff.js`):**
   - Đo cửa sổ `20s` / `minFrames: 200`; nếu `p90Ms > 50ms` tự hạ nhà về `"simple"` và lưu `localStorage["alo.houses.slow"] = "1"`.
   - Telemetry: `frameP95Ms`, `lowFpsShare`, đếm frame `>100ms`, Socket.IO `sioSent/sioLost` ping.
6. **Rapier3D WASM** (`rapier_wasm3d_bg.wasm`) fixed timestep (`world.timestep = stepS`).

---

# PHẦN III — REVERSE ENGINEERING TOÀN BỘ CHỨC NĂNG & GAMEPLAY

## 5. Toàn bộ Hệ thống Chức năng của `xeomvn.online`

*(Observed qua REA `ev_166ffac9...` + toàn bộ 93 chunks `xeomvn/assets`)*

### 5.1. Nghề nghiệp, Dispatch Kinh tế & Bay Drone Giao hàng
- **3 dịch vụ đường bộ + đa hãng đối tác (`catalog-BS37-U0F.js`):**
  - `ride` (Chở khách: mở cửa 8k, 3.5k/km, tối thiểu 10k), `food` (Giao đồ ăn: 7k, 3k/km, min 10k), `parcel` (Giao kiện COD: 9k, 4k/km, min 12k).
  - Hãng gọi xe mô phỏng (`GỒNG`, `BÀO`...) có đồng phục & chiết khấu riêng (`commissionBps: 1500` = 15%).
- **Vòng đời đơn hàng siêu thật:**
  - `offerLeaseSec: 15s`, từ chối bị backoff `5s`, `requestTtlSec: 600s`.
  - **Heatmap cầu khách (30s)** & **Hệ số giá tăng giờ cao điểm Surge (60s)**.
  - **Luật đón/trả thực tế:** Vào bán kính `25m`, **dừng hẳn (`<= 0.5 m/s`) trong `2s`**, bàn giao trong `2.5m`, đọc **mã đơn 4 ký tự** cho quầy (`orderId.slice(-4)`), nộp **tiền mặt COD**, xử lý **khách no-show (`180s`) / phí chờ** và **bom đồ ăn (`bombedMeal`)** — tài xế có thể **ăn luôn món bị bom để hồi độ đói!**
- **Chấm điểm chuyến 4 thành phần (`ratingMilli`):** `40% an toàn + 30% đúng giờ + 20% êm ái/giữ hàng (kèm chất lượng món 0–100) + 10% lịch sự` → quyết định tiền tip (`mayTip`), XP và tiến cấp tài xế (`ws = [0, 100, 300, 650, 1100, 1800]`).
- **Nghề Bay Drone Giao hàng (`Courier D1`, `session-DGVSBJtb.js`, `flightState-DF8lw3K6.js`):**
  - Cất cánh & hạ cánh trên bãi đáp 3D (bay qua nóc Landmark 81!), kiểm tra khoảng trống phía trên & pin >20%, pin dự phòng thấp tự quay về trạm sạc.
  - 3 chế độ điều khiển: **Thủ công**, **Bay tự động theo hành lang bay server xác minh**, **Giữ vị trí (`B`)**, kèm radar bản đồ bay & màn bàn giao mã người nhận.
- **Dịch vụ phụ:** Lái xe hộ người say (`BUTL`).

### 5.2. Đội xe, Độ xe 5 Nhóm Linh kiện 3D, Bảo dưỡng & Giấy tờ
- **Đội xe:** Xe số Phố 110 (`16 m/s`), Xe ga Đô thị 125 (`16.7 m/s`), Xe điện E-Velo (`15.3 m/s`), Sedan City S (`30 m/s`), VinFast VF e34 Taxi điện (`30 m/s`), Drone Courier D1. Hỗ trợ **Thuê xe theo ngày** & **Mua chính chủ** (có **Biển kiểm soát**).
- **Xưởng Độ xe 3D xoay 360° (`VehicleUpgradePanel-C1oxWEnD.js`):**
  - 5 nhóm linh kiện nâng cấp riêng cho xe máy & ô tô:
    1. `power` (Động lực — 50% share tăng tốc độ tối đa & lực kéo: 12k xe máy / 36k ô tô)
    2. `controller` (Bộ điều khiển — 30% share phản hồi tay ga: 10k / 30k)
    3. `drivetrain` (Truyền động — 20% share giữ lực kéo: 8k / 24k)
    4. `tires` (Lốp bám đường — tăng độ bám vào cua: 6k / 18k)
    5. `brakes` (Phanh hiệu năng — tăng lực phanh: 6k / 18k)
- **Bảo dưỡng & Dịch vụ xe:**
  - Sửa xe tại `Tiệm sửa xe Chú Bảy` (chạy xe vào đúng ô sửa rồi xuống đứng cạnh xe).
  - **Vệ sinh nội thất ô tô** (hút bụi/lau cabin/kính → độ sạch 100%).
  - Đổ xăng (`Trạm xăng Sương Mai / Bến Sông`), **Trạm sạc VinFast** (sạc có kế hoạch + biên nhận).
  - **Cứu hộ miễn phí 1 lần/ngày** (tiếp chút nhiên liệu), quá lượt kéo xe về trạm.
- **Ví Giấy tờ & Bảo hiểm (`BackpackPanel-BX8iuFD3.js`):**
  - Thẻ đối tác tài xế, GPLX theo hạng, Đăng ký xe, **Thẻ BHYT** (mua tại `BHXH Quận 1`), **Bảo hiểm TNDS** (`Quầy bảo hiểm An Tâm`).

### 5.3. Sát hạch Bằng lái 3D (`practicalRoute-BIMMGqdD.js`)
- **Hạng A1 (Xe máy):** 4 bài sa hình 3D kèm dẫn đường chấm xanh từng cung (Hình số 8, đường thẳng hẹp, đường quanh co, đường gồ ghề).
- **Hạng B (Ô tô):** Đầy đủ **11 bài sa hình** (Xuất phát → Nhường người đi bộ → Dừng & khởi hành ngang dốc → Vệt bánh xe & vuông góc → Ngã tư tín hiệu → Chữ S → Ghép dọc → Dừng trước đường sắt → Tăng tốc → Ghép ngang → Kết thúc).

### 5.4. "Siêu Phone 16 Pro Max" & Hệ sinh thái Ứng dụng Đời sống
- **Ngân hàng MB Bank & Ví MoMo (`POI_BANK`, `runtime`):** Chuyển tiền P2P bằng STK/SĐT, xem lịch sử giao dịch, **Vay vốn / Trả góp mua xe** cứu cánh kẹt tiền.
- **Giải trí & Mạng xã hội giả lập:** **Tóp Tóp** (lướt hóng biến khi ế cuốc), **Facebook & Threads**, **YouTube** (nhúng video thật + **Thư viện nhạc cá nhân cho phép upload file nhạc tới 20 MB** phát trong game!), **Shopee** (mua quần áo/mũ bảo hiểm chọn size vòng đầu, áp voucher).
- **Học Tiếng Anh tích hợp (`LexoraApp` + `EnglishPanel` + 5 khóa `k1..k5`):** Flashcard + Spaced Repetition (SRS), nghe chậm, ghi chú cá nhân, từ khó, luyện gõ chính tả, mục tiêu ngày + chuỗi streak, gắn với `Trung tâm Anh ngữ` ngoài phố!
- **Lịch trình Ngày (`SchedulePanel-CRo1hL89.js`):** Timeline kéo-thả sắp hoạt động (hôm nay/ngày mai/hôm qua), tự ước lượng số phút đi xe tới điểm tiếp theo, cảnh báo lịch dày thiếu thời gian nghỉ, tổng kết ngày theo số liệu thật.
- **Vé số Kiến thiết Mô phỏng (`LotterySafari-BVUeQbsG.js`):** 8 hạng giải (Đặc biệt 2 tỷ → Giải 8 100k), nhiều đài theo ngày, tự động dò vé trong Balo và cộng thưởng vào ví.

### 5.5. Thế giới 3D có Giờ Mở cửa & Trải nghiệm Nội thất Sống động (28+ POI)
- **Nhà hàng / Quán nhậu (`RestaurantPanel`, `policy`):** Gửi xe theo vạch sáng đầu hướng vào quán → tự đi tới chọn bàn/ghế → **nhân viên NPC chạy ra bàn phục vụ** bia hơi/bia tươi/đồ nướng/hải sản/đậu phộng rang!
- **Karaoke 3D (`KaraokePanel` — `Mây Đêm Karaoke`):** Sảnh lễ tân → vào phòng riêng → chọn beat thêm hàng chờ → phát video YouTube lên màn hình 3D trong phòng → **bật micro thật (`Web Audio API`) hiển thị mức âm vào & nghe lại qua tai nghe**!
- **Rạp Phim Ánh Sao (`POI_CINEMA`):** Chọn suất chiếu, giữ ghế, xuất **Vé điện tử**, vào rạp ngồi đúng số ghế.
- **Chùa Thiện Tâm (`POI_TEMPLE`):** Kiến thức văn hóa (Hoành phi, Đại hồng chung), thực hiện nghi lễ đứng/vái, thỉnh chuông (cooldown 15s giữ yên tĩnh).
- **Phòng Gym (`gymState`):** Tập theo nhóm cơ (Ngực/Vai/Core, Xe đạp tập).
- **Spa / Massage (`POI_SPA`), Club Đêm (`POI_BAR`).**
- **Bất động sản & Chỗ ở (`POI_HOME`, `POI_REALESTATE` An Cư Land):** Khởi đầu từ **Phòng trọ Hẻm 12** (đóng/né tiền trọ) → mua **Biệt thự Ven Sông** (chỉ chủ nhà vào được, nâng cấp nội thất).
- **Bản đồ `CityMap` kiểu Google Maps (`CityMap-DnqsAWHB.js`):** Multi-waypoint (kéo đổi thứ tự điểm đến), đề xuất nhiều tuyến (`Tuyến 1/2`), **Local Guide Reviews** cho từng địa điểm (giờ mở cửa, chỗ đỗ xe máy, khung giờ đông khách!).
- **Đa bản đồ:** Chuyển đổi giữa bản đồ Classic & TP.HCM mở rộng (`branches-Qzj-GWaO.js` chứa hàng trăm địa danh/chi nhánh thật từ Q1 tới Bến xe An Sương, Landmark 81...).

### 5.6. Xã hội & Co-op Độc đáo (`protocol-ExBHP9xC.js`, `session-Dx_1TdVr.js`, `DriverProfilePanel`, `RankBoard`)
- **Xin đi nhờ xe (Hitchhike Co-op):** Người đi bộ xin ngồi sau xe người chơi khác! State machine hoàn chỉnh: check cả 2 ngoài phố/không có đơn/chủ xe dừng hẳn/ghế sau trống, TTL 15s, cooldown từ chối 30s, **tính thêm `companionLoadKg: 70` vào vật lý xe**, chủ xe mời xuống hoặc tự xuống khi dừng!
- **Hồ sơ & Quyền riêng tư:** 3 mức (`Công khai / Bạn bè / Chỉ mình tôi`), kết bạn bằng SĐT, chống trùng phiên đăng nhập 2 tab/thiết bị.
- **Bảng xếp hạng (`RankBoard`):** Nhiều hạng mục, top 3 nổi bật, auto-refresh 5s khi mở.

---

## 6. Toàn bộ Hệ thống Chức năng của `alokhachoi.lctuan.space`

*(Observed qua REA `ev_396d9b2b...` + toàn bộ 56 Turbopack chunks)*

### 6.1. Nghề "Ủa alo" & "AloCar", Kinh tế Chia sẻ Doanh số & AI Hành khách
- **Đa loại hình:** Chở khách xe máy (`Ủa alo`), Giao đồ ăn (quán đang chuẩn bị → lấy hàng → giao), **AloCar** (ô tô 4–9 chỗ đón cả nhóm khách).
- **Kinh tế Thuê xe vs Sở hữu (`0stxy4191py55.js`):**
  - Tài xế **xe cơ hữu (thuê)**: chia sẻ doanh số **70%**, có cơ chế **ứng tiền / nộp tiền mặt / công nợ** (`Nộp X · còn nợ Y`), gói thuê theo giờ (vd 8 giờ).
  - Tài xế **xe platform (sở hữu)**: chia sẻ doanh số **100%**!
- **Quy tắc bảo vệ công bằng & chiều sâu cuốc:**
  - **Thưởng chạy đêm** (`Chạy đêm được trả cao hơn`), **Cuốc khách quen**, **Phí chờ khi khách ra trễ**.
  - Khách hủy / khách không ra / bảo trì / đổi bản đồ → **không bị phạt & bù đủ giờ thuê xe**.
- **AI Hành khách & NPC Giao thông có cảm xúc (`1ii3fli38t_k8.js`, `0h7d69xwqk0nw.js`):**
  - 3 tính cách khách (`FRIENDLY`, `PICKY`, `RELAXED`) bình luận theo thời tiết thật (*"Mưa quá trời luôn ha bác tài"*), mắng khi vượt đèn đỏ/đi vỉa hè.
  - **Tông mạnh làm khách văng khỏi xe (`Khách bị văng! Quay lại đỡ khách`)** — tạo tình huống hài hước viral!
  - Người đi bộ & xe NPC phản ứng va chạm bằng >30 câu thoại tiếng Việt tự nhiên (*"Ủa alo, xe người ta mới rửa đó!"*, *"Xi nhan đâu bạn ơi?"*).

### 6.2. Luật Giao thông, Chốt CSGT & Thi Bằng lái Chuẩn Bộ Công an 2025
- **Lý thuyết thật (`3ugq-uw5dapi9.js`, `2blbvtg01hp9n.js`):** Hàng trăm câu hỏi chuẩn Cục CSGT – Bộ Công an 2025 có **câu điểm liệt** (`sai câu điểm liệt` = rớt ngay). Rút gọn khéo léo cho game: thi 5 câu, thi lại 1 câu, chạy thử sa hình miễn phí.
- **Sân sát hạch 3D riêng (`3sc4fz5snst2c.js`, `1sgsggpuccx08.js`, `322x7s6adlgeb.js`):** Sân A1 (vòng số 8, đường thẳng, vạch cản, bắt lỗi `Hai bánh xe ra ngoài hình`, `Quá vạch Xm`, thành tích `Sa hình 100 điểm`), Sân B + `Thi lái xe trên đường`.
- **Đèn giao thông & Chốt CSGT (`chot-dai-lo-tay`):** Kiểm tra 4 đầu mục (`Bằng lái A1`, `Giấy tờ xe`, `Tình trạng xe <30% cảnh báo không đảm bảo an toàn`, `Phạt chưa nộp`), bắt lỗi vượt đèn đỏ, quá tốc độ (`speedKmh · giới hạn limitKmh`), leo vỉa hè, thiếu mũ bảo hiểm, chưa thắt dây an toàn → biên bản phạt (`UNPAID` / `PAID`).

### 6.3. Cảm giác Lái, Điều khiển Đa chế độ & 15+ Mẫu Xe
- **3 chế độ điều khiển + Accessibility (`3xcwbvldu0n6-.js`):** Nút trái-phải, **Vô lăng ảo**, **Joystick**, hỗ trợ **Lái tay trái**, tùy chỉnh **Độ nhạy phím** & **Remap phím**.
- **Tính năng xe chân thực:** Hộp số **D/R** (phím `Z`/`X`, **phải dừng hẳn mới vào số**), **Xi nhan trái/phải**, **Đèn khẩn cấp (Hazard)**, **Còi (`Bíp bíp!`)**, **Thắt dây an toàn**, **Camera lùi**, **Đèn pha ban đêm**.
- **Đội xe 15+ mẫu:** Xe số, Xe ga, Xe côn, Xe điện, Xe Maxi, Xe Sport, Mini điện 4 chỗ, Sedan 5 chỗ, MPV 7 chỗ, Limousine 9 chỗ, Bán tải 5 chỗ, Địa hình 4 chỗ, Siêu xe 2 chỗ, Siêu xe V12 Goblin, Alfa Romeo 33 Stradale 1967, McLaren W1 2025.
- **Hao mòn & Vá/Sửa xe:** Thanh tình trạng xe (`<30%` cảnh báo mất an toàn), ghé tiệm vá xe / sửa như mới, trạm xăng/sạc, cứu hộ.

### 6.4. Proximity Voice Chat, BXH Tuần, Progression & Cổng Cộng đồng In-Game
- **Proximity Voice Chat (`1l4gnt_dexdff.js`, `0hzq-t2vxyxdr.js`):** Bấm để nói với tài xế chạy gần (`🎙 Đang nói`), **tắt tiếng từng người**, **báo cáo quấy rối**, khóa trùng micro đa tab.
- **8 Cấp bậc tài xế (`Học việc` → `Huyền thoại Quận 1`):** Mỗi cấp mở buff thực dụng — **giảm giá xăng/sửa/thuê xe (`shopDiscountBasisPoints`)**, **nổ cuốc nhanh hơn (`offerWaitFactor`)**, thưởng tiền danh hiệu!
- **BXH Tuần 3 bảng + Phần thưởng Danh vọng:** Yêu cầu `minTrips`, nhận thưởng hạng cao nhất trong 3 bảng, **Top 10 mang dấu riêng trên bảng tên suốt tuần sau**!
- **Retention & LiveOps:** 3 nhiệm vụ ngày (`FULL_DAY` bonus), Nhiệm vụ đặc biệt tuần, Streak chạy liên tiếp, Huy hiệu thành tích, **Sự kiện tài trợ (`sponsorName`)**, tùy biến trang phục + **Hình nền điện thoại**.
- **Cổng cộng đồng tích hợp (`/news`, `/roadmap`, `/feedback`):** Người chơi xem lộ trình, bình chọn & **gửi góp ý kèm ảnh ngay trong game** không cần thoát thành phố!

---

# PHẦN IV — ĐỐI CHIẾU TOÀN DIỆN (KỸ THUẬT + CHỨC NĂNG) VỚI AVORIA LIFE

## 7. Bảng Đối chiếu Kỹ thuật & Hiệu năng

| # | Tiêu chí kỹ thuật | `xeomvn.online` | `alokhachoi.lctuan.space` | **Avoria Life (Hiện tại)** |
|---|---|---|---|---|
| 1 | **Engine** | Babylon.js (WebGL2) | Three.js + R3F (`WebGLRenderer`) | Three.js r186 + R3F (`WebGPURenderer`/TSL + WebGL2 fallback) |
| 2 | **Initial Boot / First Paint** | ~250 KB shell + preloaded WebP + **double-rAF paint gate** | SSR `/` + tách `/play` | Static-import 25+ panels + **`@avoria/game-config` sync 828 ms** |
| 3 | **Build hình học phố** | **4 Web Workers** + OffscreenCanvas + Transferable + async yield | **`scheduler.yield()` (40ms)** + **`requestIdleCallback` (6ms)** | **100% đồng bộ Main Thread** (`HanoiDetails` top-level O(N×M) + `buildHanoiMeshes` + `planHanoiProps` ×2) |
| 4 | **Streaming khi lái xe** | 4-stage pipeline, **2ms (1ms khi `dt>25ms`) / 1–2 prims**, stale cancel (`frame-120`), 24/48 MB cap | Lookahead hướng camera (`+250m/+500m`) trong `requestIdleCallback` 6ms | Mount nguyên 1 GLB (10–15 mesh, 15–26 KTX2, 50k–95k tris) **trong 1 frame**, không `compileAsync` |
| 5 | **Lifecycle công trình** | 3 LOD frozen (`freezeWorldMatrix`), **chỉ `setEnabled`** | Giữ chunk + hysteresis `100/115m` | **Unmount hoàn toàn >285m + dispose** → quay lại clone/compile lại |
| 6 | **Texture & Material** | Shared atlas/procedural materials | **1 KTX2 trimsheet** (`T_TrimFacade_A.ktx2`) + `MeshLambertMaterial` | **475 KTX2 textures & ~300 materials** cho 40 city GLBs |
| 7 | **Instancing & Culling** | Precomputed `BoundingInfo`, static `ThinInstance` | Precomputed `boundingSphere`, `InstancedMesh` `DynamicDrawUsage` | `NearbyStreetTrees` rebuild mỗi **6m** via `useLayoutEffect`; `HanoiPropsLayer`/`useNearbyInstances` dịch slot + `computeBoundingSphere()` mỗi 0.3–0.5s |
| 8 | **Minimap & HUD khi lái** | **Canvas 2D**, 0 React re-render | Store tách slice | **~2,650 SVG DOM nodes** đổi `viewBox` mỗi 150ms + `findCityRoute()` mỗi 150ms + `PlayPage` (808 dòng) re-render khi đổi km/h |
| 9 | **Shadows & Resolution** | **Contact shadows 1 draw call**, `shadowRefresh: 2`, **Megapixel cap (`mpx`)**, **Closed-loop GPU/CPU scaling** | Shadow theo preset, **Auto-downgrade khi `p90Ms > 50ms`** | Shadow 1024 mọi frame cả GLB 95k tris, không `mpx` cap, không dynamic scaling |
| 10 | **SW Cache & Telemetry** | **SW Precache 23.4 KB** + IndexedDB + GPU/CPU ms | **SW Cache-first** + `frameP95Ms` + đếm frame `>100ms` | `sw.js` chỉ có Web Push (0 cache); chỉ đo FPS 1s/lần |

## 8. Bảng Đối chiếu Chức năng & Gameplay (Gợi ý Nâng cấp cho Avoria Life)

> **Định vị riêng của Avoria Life:** Nông trại + Đời sống phố cổ Hà Nội (Hồ Gươm) + Cộng đồng (HTX/Hôn nhân/Cung Giải Trí/Thú cưng). **Không biến Avoria thành game chạy xe ôm thuần túy**, mà **chắt lọc tinh hoa của `xeomvn` & `alokhachoi` để nâng cấp đúng các tính năng Avoria đang có & mở rộng tự nhiên cho giai đoạn sau.**

| Phân hệ | `xeomvn.online` | `alokhachoi.lctuan.space` | **Avoria Life (Hiện tại)** | **Nên học gì cho Avoria Life?** |
|---|---|---|---|---|
| **1. Nghề Shipper / Giao hàng** | 3 dịch vụ, heatmap 30s, surge 60s, dừng hẳn 2s, chấm điểm 4 tiêu chí (`ratingMilli`), bom hàng ăn hồi đói, **Drone bay giao hàng** | Ủa alo + AloCar (4–9 chỗ), thưởng chạy đêm, khách quen, phí chờ, bảo vệ khi hủy, **khách văng khi tông mạnh** | Đã có `ShipperPanel` (Lv 18, 3 loại đơn AGRI/FOOD/PASSENGER, 6 tuyến cố định, VIP reputation, tip nếu giao nhanh <50% hạn) | **Nâng cấp ngay (P2+):** Thêm **Thưởng chạy đêm / trời mưa** (tận dụng `Weather` sẵn có!), **chấm điểm êm ái/đúng giờ**, **phản ứng hội thoại khách theo thời tiết**, mở rộng tuyến tự động theo POI thay vì 6 tuyến cứng. |
| **2. Xe cộ, Độ xe & Bảo dưỡng** | 6 xe (thuê/mua) + **Độ xe 5 nhóm linh kiện 3D xoay 360°**, sửa xe đúng ô, rửa nội thất, cứu hộ 1 lần/ngày | 15+ xe (thuê 8h chia 70% / mua 100%), hao mòn `<30%` mất an toàn, vá/sửa xe | Đã có **13 xe** (xe đạp → xe cổ 1936), xăng/điện + 6 trạm xăng/sạc, sạc nhanh bằng Xu, Lán xe ở vườn | **Nâng cấp ngay:** Thêm **Cứu hộ 1 lần/ngày** (tránh dắt bộ quá lâu khi hết xăng xa trạm), **Độ xe / Nâng cấp linh kiện** (làm Xu sink cực tốt cho người chơi Lv 25–45!), **Hao mòn nhẹ & Rửa/Sửa xe** tại Cửa hàng xe Chú Bảy. |
| **3. Điều khiển & Cảm giác lái** | Chase-cam tỉ lệ màn hình portrait/landscape, còi, phanh, chuyển góc nhìn | **3 kiểu điều khiển mobile** (nút / vô lăng / joystick) + **lái tay trái**, hộp số D/R, **xi nhan**, hazard, **camera lùi**, còi | WASD/mũi tên, nghiêng xe, leo vỉa hè <6 km/h, 3 góc nhìn (`V`), phố đi bộ cuối tuần bắt dắt bộ | **Nâng cấp ngay:** Thêm **Còi xe (`H`)**, **Xi nhan / Đèn pha tự bật ban đêm**, **tùy chọn Vô lăng / Joystick & độ nhạy cho mobile** (cực quan trọng cho PWA/mobile!). |
| **4. Giao thông, Luật lệ & Sát hạch** | Sa hình 3D A1 (4 bài) + B (11 bài) chuẩn VN | Lý thuyết Bộ Công an 2025 (câu điểm liệt) + Sân A1/B + Đèn giao thông + Chốt CSGT + Phạt nguội | Phố đi bộ cuối tuần (rào vàng-đen), đường 1 chiều/2 chiều, chưa có đèn giao thông/thi bằng | **Ý tưởng mở rộng:** Tạo minigame **Thi bằng lái A1/B vui ở Nhà Văn Hóa / Sân tập** để mở khóa xe máy/ô tô (hoặc giảm giá mua xe/mở khóa Shipper VIP) + đèn giao thông ở các ngã tư lớn quanh Hồ Gươm! |
| **5. Co-op Di chuyển (Đi nhờ xe)** | **Xin đi nhờ xe (Hitchhike)** đầy đủ state machine + tải trọng 70kg | Chưa có đi nhờ giữa 2 player | Đã có **Hôn nhân (Phu thê)** & **Bạn bè**, nhưng đi ngoài phố vẫn chạy xe riêng | **Ý tưởng cực hợp Avoria!!** Học `protocol-ExBHP9xC.js` làm tính năng **"Đèo bạn đời / bạn bè ngồi sau xe máy hoặc ngồi ghế phụ ô tô"** dạo quanh Hồ Gươm! Cực kỳ gắn kết cộng đồng & tận dụng sẵn hệ Hôn nhân! |
| **6. Voice Chat & Xã hội** | Chat khu vực, hồ sơ 3 mức riêng tư, kết bạn SĐT | **Proximity Voice Chat (`Bấm để nói`)** + mute từng người + report + khóa trùng tab | Chat zone, Emote, Báo cáo chat, Kết bạn, Hôn nhân (tim + rương), HTX (Guild) | **Ý tưởng nâng cấp:** Thêm **Proximity Voice Chat (opt-in)** hoặc **Voice trong phòng Cung Giải Trí / HTX** + **Quyền riêng tư hồ sơ** (`Công khai / Bạn bè / Ẩn`) + **chống mở 2 tab trùng phiên**. |
| **7. Điện thoại trong game (`PhonePanel`)** | **Siêu Phone:** MB Bank/MoMo (chuyển tiền/vay vốn), Tóp Tóp, YouTube + **Upload nhạc**, Shopee, Lexora học tiếng Anh, Lịch trình kéo-thả, Vé số | Ứng dụng Ủa alo, bản đồ, ngân hàng/nợ, **đổi hình nền điện thoại**, cài đặt đầy đủ, **Góp ý in-game** | `PhonePanel` hiện là launcher mở các bảng (Nhà, Lán xe, HTX, Chợ, Đơn, Shipper, Bạn bè, Thư, Bản đồ) | **Nâng cấp ngay:** Thêm **Đổi hình nền điện thoại**, **App Góp ý & Lộ trình (Feedback/Roadmap)** trực tiếp trong điện thoại, **App Nhạc/Radio Hà Nội** (nghe nhạc thư giãn khi làm vườn/chạy phố), và **App Sổ tay / Lịch ngày** (gom việc cần làm: tưới cây, cho ăn, đơn Shipper, sự kiện). |
| **8. Nội thất & Điểm đến Đời sống** | 28+ POI có giờ mở cửa: **Quán ăn/nhậu có nhân viên phục vụ tận bàn**, **Karaoke hát mic thật**, **Rạp phim chọn ghế + vé điện tử**, **Chùa thỉnh chuông**, **Gym**, **Spa**, **BĐS Biệt thự Ven Sông** | Quán ăn, cây xăng, trạm sạc, tiệm sửa/thuê xe, sân sát hạch | Đã có **Showroom Ô tô**, **Cung Giải Trí nhiều tầng (bài/cờ/mạt chược)**, **Phố cổ Hàng Hành**, **Cửa hàng tiện lợi walk-in**, Quán Trà Đá Bà Tư, Đền Ngọc Sơn, Nhà Thờ Lớn | **Ý tưởng mở rộng đậm chất Hà Nội:** (1) **Ngồi uống trà đá/ăn phở/bún chả có NPC bưng ra bàn** như `RestaurantPanel`! (2) **Lễ Đền Ngọc Sơn / thỉnh chuông / xin xăm đầu ngày** (học `POI_TEMPLE` cooldown 15s + buff may mắn nhẹ). (3) **Karaoke / Phòng trà / Rạp Công Nhân** (sẵn landmark `rap_cong_nhan.glb`!) chiếu clip/hát cùng bạn bè. (4) **Mua/nâng cấp Nhà phố cổ** ngoài Nhà vườn! |
| **9. Bản đồ 2D (`CityMap`)** | Multi-waypoint, chọn nhiều tuyến, **Local Guide Reviews** cho từng địa điểm, render **Canvas 2D** | Bản đồ chọn điểm lọc nhanh (xăng/sạc/sửa/đông khách), GPS nhắc rẽ sớm | `CityMap2D` (SVG) + dẫn đường `NavTrail` 3D | **Nâng cấp ngay:** Đổi sang **Canvas 2D** (hiệu năng), thêm **lọc nhanh cây xăng / trạm sạc gần nhất** (học `alokhachoi`), thêm **thẻ giới thiệu văn hóa & mẹo giờ cao điểm** kiểu Local Guide cho từng địa danh Hồ Gươm! |
| **10. Nhu cầu Sinh tồn & Thực phẩm** | Đói/Năng lượng/Tâm trạng, ăn món bị bom hồi đói, đi gym/spa/ngủ trọ | Không tập trung nhu cầu sinh tồn (tập trung tình trạng xe & tiền) | Đã có **Nhu cầu** (`needs.ts`: Thể lực, Sạch sẽ + ruồi bay, Tâm trạng), Bếp nấu ăn, Giếng/Nhà tắm | Avoria đã mạnh sẵn phần này! Có thể học thêm **tương tác ghế đá ven hồ / Quán Trà Đá Bà Tư ngồi nghỉ hồi năng lượng + nói chuyện**. |
| **11. BXH, Thành tích & LiveOps** | BXH nhiều hạng mục auto-refresh 5s; Xổ số mô phỏng 8 giải | **BXH tuần 3 bảng + Top 10 mang huy hiệu bảng tên cả tuần sau**, Streak, 3 NV ngày (`FULL_DAY`), **Sự kiện tài trợ**, `/news` + `/roadmap` + `/feedback` | Đã có BXH HTX tuần/tháng, Nhiệm vụ ngày/cốt truyện, Sự kiện lịch `event-close.worker`, `Có gì mới` trong Hud | **Nâng cấp ngay:** Học `alokhachoi` gắn **Huy hiệu Top 10 BXH lên nameplate 3D cả tuần sau** (tạo động lực cày cực mạnh, chi phí code rất nhỏ!) + cổng **Góp ý & Lộ trình có bình chọn** cho cộng đồng. |
| **12. Phản hồi Sống động & Thế giới có Hồn** | NPC lái xe (`npcDrivers`), thời gian trong ngày mở/đóng quán | **Thoại NPC & người đi đường phản ứng va chạm**, khách bình luận mưa/nắng/đèn đỏ | Đã có `AmbientNpc` đi dạo, thời tiết 4 mùa, lịch NPC theo giờ VN | **Nâng cấp ngay:** Thêm **thoại bong bóng ngắn cho `AmbientNpc`** khi người chơi bấm còi / đi sát / trời mưa (học `alokhachoi` — cực nhẹ nhưng làm phố Hà Nội sống động gấp 10 lần!). |
| **13. An toàn Phiên & Bảo vệ người chơi** | Khóa 1 tab/thiết bị (`online ở tab khác`), giữ giao dịch chờ xác nhận server | Bù giờ thuê xe/cooldown khi bảo trì, khóa micro 2 tab | Đã có Server-authoritative + Idempotency + bảo trì `ops` | **Nâng cấp:** Thêm thông báo rõ khi mở trùng 2 tab `/play` và đảm bảo không mất đơn Shipper khi bảo trì đột xuất. |

---

# PHẦN V — LỘ TRÌNH NÂNG CẤP HIỆU NĂNG 4 ĐỢT (CODEX-READY HANDOFF SPEC)

> **Hướng dẫn giao cho Codex:** Thực hiện tuần tự **Đợt 1 → Đợt 4**, mỗi đợt là một PR/commit độc lập, **giữ nguyên kiến trúc ADR-046** (`WebGPURenderer`/TSL + WebGL2 fallback, server-authoritative, không đổi engine), tuân thủ `AGENTS.md` và `docs/engineering/STRUCTURE.md`. **Không đụng các file uncommitted khác ngoài phạm vi đợt.**

---

## Đợt 1 (P0) — Diệt LCP 137s, INP 6.5s & ~70% Khựng khi Lái xe *(Code-only, ưu tiên cao nhất)*

### Mục tiêu & Phạm vi file
1. **Loại bỏ blocking top-level module evaluation:**
   - `packages/game-config/src/hanoi-world.ts`: Chuyển `HANOI_WALK`, `HANOI_ROAD_GRAPH`, `alleyClear` sang **lazy singleton getter** (chỉ khởi tạo lần đầu khi có hàm tra cứu phố được gọi, thay vì chạy `828 ms` đồng bộ ngay lúc import `@avoria/game-config`). Giữ nguyên toàn bộ public export/API để không phá `apps/realtime` và `apps/api` (hoặc dùng `Proxy`/getter cho export `HANOI_WALK`/`HANOI_ROAD_GRAPH` nếu có consumer đọc trực tiếp).
   - `packages/game-client/src/hanoi/HanoiDetails.tsx`: Chuyển `STREET_TREES`, `DECOR_TREES`, `HANOI_BENCH_TREE_OBSTACLES` từ top-level sang lazy cache; thay `nearHouse()` O(N×M) quét tuyến tính 1,743 polygon bằng tra cứu spatial bucket 16m (tái sử dụng hoặc cùng cấu trúc bucket như `hanoi-walk.ts`).
   - `packages/game-client/src/hanoi/HanoiPropsLayer.tsx` & `HanoiSigns.tsx`: Cache kết quả `planHanoiProps()` (không chạy lại lần 2 khi `HanoiSigns` gọi `hanoiKitLots()`).
2. **Giải phóng tải đầu `/play` & Paint-First Gate:**
   - `apps/web/src/app/play/page.tsx`: Chuyển toàn bộ các panel modal không hiện lúc đầu (`InventoryPanel`, `NpcShopPanel`, `GiftPanel`, `QuestPanel`, `FriendsPanel`, `OrdersPanel`, `ShipperPanel`, `BarnPanel`, `KitchenPanel`, `MarketPanel`, `GuildPanel`, `MailPanel`, `MinigamePanel`, `CityPoiSheet`, `GaragePanel`, `VetPanel`, `PhonePanel`, `PlotPanel`, `HomeSheet`, `ExpandPlotSheet`, `ChatReportSheet`) sang `next/dynamic(..., { ssr: false })`.
   - `apps/web/src/app/play/page.tsx` + `LoadingScreen.tsx`: Thêm `<link rel="preload" as="image" href="/brand/official.webp" fetchPriority="high" />` (hoặc metadata/head) và **double-rAF paint gate** trước khi kích hoạt import/mount `GameCanvas`, bảo đảm `LoadingScreen` paint ngay ở frame đầu.
   - Tách state tốc độ xe (`rideSpeed`, `ridePushing`, `riding`) vào bên trong `VehicleGauge` (lắng nghe trực tiếp `bridge.onEvent("cityMove")`) để **xóa `setRideSpeed` trên root `PlayPage`**.
3. **Chuyển `CityMap2D` sang Canvas 2D & Chặn `findCityRoute()` spam 150ms:**
   - `apps/web/src/components/CityMap2D.tsx`: Vẽ toàn bộ lớp tĩnh `MapTerrain` (1,743 buildings + 873 roads + greenery + water) **1 lần duy nhất ra offscreen `<canvas>`** (cache theo kích thước/dpr), mỗi lần `pos` đổi chỉ `drawImage()` crop + vẽ mũi tên người chơi/POI/route trên `<canvas>` 2D (xóa 2,650 DOM `<path>`/`<polyline>`).
   - `apps/web/src/components/CityPoiNav.tsx`: Chỉ tính lại `findCityRoute()` khi người chơi lệch khỏi đoạn đường hiện tại `> 12m` hoặc sau `>= 2s` kể từ lần tính trước (không chạy mỗi 150ms).
4. **Dừng unmount/re-clone Landmark & Diệt rebuild `InstancedMesh` khi chạy xe:**
   - `packages/game-client/src/hanoi/HanoiLandmarks.tsx`:
     - Khi landmark đã mount (`admitted`) và ra khỏi `mountRange + 35m`: **KHÔNG unmount (`return null`)** — giữ nguyên trong scene và chỉ đặt `visible = false` trên `<primitive>` / `<group>`!
     - Trước khi bật `visible = true` cho landmark vừa stream xong: chạy `await gl.compileAsync(model, camera)` (bọc try/catch cho WebGL2 fallback) khi đang `visible = false` hoặc gắn từng mesh con theo budget `<= 2ms/frame`.
     - Stale cancellation: nếu khi GLB tải xong mà camera đã ra khỏi `mountRange + 35m` thì giữ `visible = false`.
   - `packages/game-client/src/hanoi/HanoiDetails.tsx` (`NearbyStreetTrees`) & `packages/game-client/src/hooks/use-street-tree-instances.ts`:
     - Bỏ React `setVisible(next)` mỗi 6m làm thay đổi reference `trees` prop và kích hoạt `useLayoutEffect` rebuild toàn bộ buffer!
     - **Xóa mọi lệnh `mesh.computeBoundingSphere()` trong vòng `useFrame`** ở `use-street-tree-instances.ts`, `HanoiPropsLayer.tsx`, `use-nearby-instances.ts`; đặt `frustumCulled = false` (vì đã tự quản lý visibility theo tầm) hoặc tính `boundingSphere` tĩnh **1 lần duy nhất** lúc mount!
     - Với `HanoiPropsLayer` & `HanoiStreetLife`: chia static spatial cells `80–120m` (mỗi cell 1 `InstancedMesh` bất biến, chỉ toggle `cell.visible` với hysteresis 25m) thay vì nén mảng & re-upload `instanceMatrix` mỗi 0.3–0.5s.

### Acceptance Criteria (Đợt 1)
- [ ] `node` đo `import('@avoria/game-config')` giảm từ `~828 ms` xuống `< 30 ms`.
- [ ] Chrome DevTools trên `/play`: **LCP < 2.5 s**, **INP < 150 ms** trên màn `LoadingScreen`.
- [ ] Chạy xe max speed vòng quanh Hồ Gươm 60 giây trên `/lab/city` hoặc `/play`: không còn hiện tượng unmount/remount landmark, không còn `computeBoundingSphere()` trong hot frame loop, không còn SVG 2,650 nodes re-rasterize.
- [ ] `pnpm run typecheck`, `pnpm --filter @avoria/game-config test`, `pnpm --filter @avoria/game-client test`, `pnpm --filter @avoria/web build` pass sạch.

---

## Đợt 2 (P1) — Tối ưu 40 City GLB (475 KTX2 → < 90 KTX2) & Service Worker Cache-First

### Mục tiêu & Phạm vi
1. **Gộp Texture Atlas & Giảm Material/Polycount cho Top 15 Landmark nặng (`scripts/`, `apps/web/public/models/city/`):**
   - Mục tiêu ngân sách cho mỗi landmark GLB:
     - **Tam giác (LOD0):** `<= 20,000 tris` (hiện `bac_bo_phu` 94.8k, `trang_tien_plaza` 90.4k, 8 công trình khác 40k–58k).
     - **Materials:** `<= 3 materials` / landmark (hiện 9–13 materials).
     - **KTX2 Textures:** `<= 3–4 textures` / landmark (hiện 15–26 textures; tổng 40 GLB từ **475** xuống **< 90 KTX2**).
   - Cập nhật script nén (`scripts/compress-glb-ktx2.py` hoặc script bake Blender mới) để xuất kèm proxy/LOD1 đơn giản (hoặc tắt `castShadow` trên mesh trang trí nhỏ, chỉ giữ `castShadow` cho khối kiến trúc chính).
2. **Mở rộng `apps/web/public/sw.js` sang Cache-First cho Static Assets (học `alokhachoi` + `xeomvn`):**
   - Giữ nguyên logic `push` & `notificationclick` hiện tại.
   - Bổ sung `fetch` handler chuẩn:
     - `cache-first` cho `/_next/static/*`, `/basis/*`, `/models/*`, `/icons/*`, `/images/*` (có versioned cache name & cleanup cache cũ ở `activate`).
     - **Tuyệt đối bypass (network-only)** cho `/v1/*`, `/api/*`, `/admin/*`, `/socket.io/*` và mọi request không phải `GET` / khác origin.

### Acceptance Criteria (Đợt 2)
- [ ] Script kiểm tra header 40 city GLB xác nhận tổng số KTX2 images `< 100` (giảm ≥ 75%), không còn GLB nào > 25,000 tris hoặc > 6 textures, kiểm hình ảnh trực quan trên `/lab/city` không vỡ mặt tiền/UV.
- [ ] Tải lại `/play` lần 2 trong Chrome DevTools Network: toàn bộ `/_next/static/*`, `/basis/*`, `/models/*` phục vụ từ `(ServiceWorker)` trong `< 10 ms`, không ảnh hưởng auth/API/realtime.

---

## Đợt 3 (P2) — Web Worker Geometry Build + Cooperative Time-Slicing + Lookahead Pre-Warm

### Mục tiêu & Phạm vi
1. **Web Worker cho `buildHanoiMeshes()` & `splitByCell()` (`packages/game-client/src/hanoi/`):**
   - Tách phần tính toán thuần dữ liệu (Extrude/polygons/streets/gutter/contact shadow + chia cell 80m + tính sẵn `boundingSphere` từng cell) sang Web Worker (`hanoi-geometry.worker.ts`), trả về mảng `Float32Array` / `Uint32Array` qua **Zero-Copy Transferable**.
   - Main thread chỉ nhận TypedArrays và gắn `BufferGeometry` theo **budget `<= 2 ms / frame`** (hoặc `scheduler.yield()` / `requestIdleCallback(Math.min(6, timeRemaining()))`), có fallback sync nếu môi trường không hỗ trợ Worker.
2. **Lookahead Pre-Warm Landmark theo hướng mũi xe (`HanoiLandmarks.tsx`):**
   - Học `wantTrajectory` (`xeomvn`) + `requestIdleCallback(6ms)` (`alokhachoi`): khi đang lái xe (`speed > 5 m/s`), dự đoán vị trí `150–300m` phía trước theo hướng di chuyển, ưu tiên tải + `compileAsync` từng landmark **trước khi xe chạm ngưỡng `250m`**.
   - Giới hạn tối đa **1 GLB decode + 1 `compileAsync` in-flight** cùng lúc; tự cắt budget upload xuống `1 ms` khi `delta > 25 ms`.
3. **Pool `CityNpc` & Nameplate (`city.tsx`):**
   - Không tạo/huỷ `THREE.CanvasTexture` liên tục khi NPC ra/vào 60m: giữ pool hoặc toggle `visible` với hysteresis `60m / 72m`.

### Acceptance Criteria (Đợt 3)
- [ ] Vào phố từ Vườn (hoặc F5 trực tiếp vào phố) không có Long Task `> 50 ms` trong Chrome Performance trace trong lúc dựng mesh thành phố.
- [ ] Lái xe max speed liên tục 2 phút quanh Hồ Gươm: **0 frame khựng > 50 ms** do landmark streaming hoặc NPC mount.

---

## Đợt 4 (P3) — Megapixel Cap, Dynamic Resolution Scaling, `shadowRefresh: 2` & Stutter Telemetry

### Mục tiêu & Phạm vi
1. **Megapixel Cap & Shadow Refresh Throttling (`packages/game-client/src/world.tsx`, `GameCanvas.tsx`):**
   - Bổ sung vào bảng `QUALITY` (học `xeomvn.online`):
     - `Thấp`: `mpx: 0.7`, `dpr: 1.0`, `shadow: 0`, `shadowRefresh: 0`, `minScale: 0.55`.
     - `Trung`: `mpx: 1.1`, `dpr: 1.25`, `shadow: 1024`, `shadowRefresh: 2`, `minScale: 0.65`.
     - `Cao`: `mpx: 1.6`, `dpr: 1.5`, `shadow: 1024`, `shadowRefresh: 1`, `minScale: 0.75`.
   - Áp công thức `effectiveDpr = Math.min(dpr, Math.sqrt(mpx * 1e6 / (w * h))) * dynamicScale` khi resize / đổi preset.
   - Khi `shadowRefresh === 2` ở phố: chỉ cập nhật directional shadow map mỗi 2 frame (giảm 50% chi phí shadow pass).
2. **Closed-Loop Adaptive Resolution Governor (`packages/game-client/src/hooks/`):**
   - Thu thập frame time cửa sổ trượt (học `alokhachoi` + `xeomvn`): tính `p90Ms`, `p95Ms`, đếm frame `> 100 ms`.
   - Nếu `p90Ms > 33 ms` duy trì 5s → hạ `dynamicScale` theo bước `-0.1` tới `minScale` (**không recompile shader!**). Nếu duy trì rảnh (`p90Ms < 18 ms`) 45s → nâng lại `+0.1`.
   - Nếu máy vẫn `< 20 FPS` sau khi chạm `minScale` (cửa sổ 20s / 200 frame) → gợi ý/tự chuyển preset nhẹ hơn và lưu cờ `localStorage`.
3. **Contact Shadow 1 Draw Call cho preset `Thấp`:**
   - Thêm 1 `InstancedMesh` quad bóng mềm dưới gầm xe, người chơi và NPC khi `shadow === 0`.
4. **Stutter Telemetry trong `Report` & `/lab/city`:**
   - Phát thêm `frameP95Ms`, `stutterCount` (`dt > 100ms`), `effectiveDpr` qua `bridge` để kiểm định hồi quy hiệu năng trên mọi bản build.

### Acceptance Criteria (Đợt 4)
- [ ] Màn 2K/4K ở mức `Trung` bị khóa pixel render `<= 1.1 MP`, FPS tăng rõ rệt trên Intel UHD / laptop văn phòng (đạt ≥ 55 FPS theo mục tiêu `avoria-game-client`).
- [ ] Khi giả lập tải nặng (CPU/GPU throttle), `dynamicScale` tự giảm mượt không khựng recompile shader; `/lab/city` hiển thị đúng `frameP95Ms` & `stutterCount`.
- [ ] Kiểm chứng pass trên cả **WebGPU** và **`forceWebGL`** (WebGL2 fallback), `pnpm run typecheck && pnpm run build` pass.
