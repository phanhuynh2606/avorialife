# Rà soát Bug (Static Audit) — `packages/game-client/src/`

Tài liệu ghi nhận kết quả rà soát chỉ đọc (static read-only bug hunt) trên 3 mảng của `packages/game-client/src/` ngày 20/12/2026, đối chiếu trực tiếp mã nguồn dự án và Three.js `0.186.0` (`packages/game-client/node_modules/three/build/`).

- **Trạng thái**: Đã kiểm chứng lại toàn bộ **46 mục** bằng 3 worker Codex song song (`run_8a798d116dea`, đối chiếu Three.js `0.186.0` và caller thực tế) và **đã đo runtime local trước commit** (`measure-before-commit/summary.md`, `repro-gl-farm/`):
  - **`FIXED`**: **15** mục (`H2`, `H3`, `H4`, `M1`, `M2`, `M3`, `M6`, `M9`, `M10`, `L2`, `L3`, `L6`, `L8`, `L12`, `L13`). Ngoài ra regression `roadMaterial` trong `HanoiGeometry.tsx` đã sửa trước đó (`ctx_172698cd54b9`).
  - **`NOT A BUG`**: **17** mục (`H1`, `M4`, `L1`, `L5`, `L7`, `L9`, `L10`, `L11`, `L14`, `L15`, `L16`, `S5`, `S6`, `S7`, `S8`, `S11`, `S15`).
  - **`CONFIRMED-NEEDS-RUNTIME`**: **3** mục (`M7`, `S1`, `S4`). Sau lượt đo trước commit: **`S1` PASS**, **`M7` FAIL** (đã tái hiện visual), **`S4` FAIL** (đã tái hiện nhảy sáng 18:28→18:29).
  - **`DEFERRED`**: **11** mục (`M5`, `M8`, `M11`, `L4`, `S2`, `S3`, `S9`, `S10`, `S12`, `S13`, `S14`). Sau lượt đo trước commit: **`S2` PASS** (đã kiểm tra mắt trên cả `asphalt` và `patchedAsphalt`).
- **Kiểm chứng tổng thể (coordinator chạy sau khi cả 3 worker hoàn tất)**:
  - `git diff --stat -- packages/game-client`: **23 file, +176 / -124** (gồm cả fix `HanoiGeometry.tsx` trước đó).
  - `pnpm --dir packages/game-client build` (`tsc -b`): **exit 0**.
  - `pnpm --dir apps/web typecheck` (`tsc --noEmit`): **exit 0**.
  - `npx vitest run --maxWorkers=2 --testTimeout=30000 packages/game-client/test`: **94/94 file, 540/540 test qua**.
- **Đo runtime trước commit (local `127.0.0.1:3198` và tái hiện WebGL2 `127.0.0.1:3199`)**:
  - Xem chi tiết số liệu tại [measure-before-commit/summary.md](measure-before-commit/summary.md).
  - `gl-farm-after.jpg` (xanh `#d8ecf7`, 6,160 bytes) được Codex xác nhận là **Case A** (frame tạm khi `use-resolution-governor.ts:149` đổi DPR trong lúc màn chờ `SceneWarmup.tsx:178–196` chặn `Post` qua `canRender`), trùng SHA-256 ở `+1,5s`, WebGL2 tự hồi phục 219 draw từ `+3,3s` (`repro-gl-farm/gl-clean.json`); chênh `tex` 58→59 (86→87 ở lượt dài) do `ShadowMap` 1024 cấp sau `ShadowDepthTexture`.
- **Còn mở (chưa sửa trong đợt này)**: đã sửa xong `S4`, `M7`, `L4` (xem [fix-s4-m7-l4/summary.json](fix-s4-m7-l4/summary.json), chưa commit). Ngoài ra có số đo sau merge [measure-after-merge/summary.md](measure-after-merge/summary.md) và đo cô lập [measure-isolated-e183ff80/summary.md](measure-isolated-e183ff80/summary.md). Còn lại `H3` chưa ép race compile và chưa kiểm tra Production.
- **Liên kết**: [So sánh Highvale & TSL vs GLSL](README.md)

---

## 0. Kết quả xác minh của Codex (46/46 mục)

| ID | Verdict | Ghi chú ngắn từ Codex |
| --- | --- | --- |
| H1 | `NOT A BUG` | `PassNode` gọi setter `three.core.js:9463-67` tự gán owner cho `depthTexture`, nên `clone()` tách depth riêng và `setSize()` resize đúng (đã kiểm bằng Node mock). |
| H2 | `FIXED` | `paint.ts:20-30,120-123` (chặn release lặp + xóa đúng `WeakRef` khi `dispose`), `vehicles.tsx:651-656` (chờ compile trước khi release). |
| H3 | `FIXED` | `use-ambient-vehicle-models.ts:16-58` (gắn state theo `urls`/`gl`, reset, đợi compile trước khi dispose). |
| H4 | `FIXED` | `old-quarter-lab.tsx:125,146-153` (bỏ dispose singleton `cardMats` dùng chung). |
| M1 | `FIXED` | `HanoiPropsLayer.tsx:269,297-298,322` (memo + `useDispose` material `nha-ong` riêng). |
| M2 | `FIXED` | `HanoiPropsLayer.tsx:166,288-291` (trả `seats` thuần, đăng ký/dọn bằng layout effect). |
| M3 | `FIXED` | `HangHanhScene.tsx:138-139,344-353` (chuyển sang `useDispose` sống sót StrictMode). |
| M4 | `NOT A BUG` | `FishingRig.tsx:440` đã `key` theo `code`; 7/7 GLB chỉ có `baseColorTexture`. |
| M5 | `DEFERRED` | Giữ `samples` cũ khi đổi `aoOn`; cần đo chi phí đổi pipeline trước khi sửa. |
| M6 | `FIXED` | `VehiclePlate.tsx:41-43` (giữ phần sau nhiều dấu cách, căn giữa biển 1 dòng). |
| M7 | `FIXED` (đã bỏ bib + sửa dáng ngồi 5 xe) | `ShipperGear.tsx`: bỏ hẳn 2 khối hộp `bib` placeholder trước ngực (giữ mũ Crab GLB + thùng hàng sau xe GLB). Đồng thời sửa `rider-rig.tsx` + `vehicles.tsx` dựng thẳng hông từ clip lái ô tô và chia đều độ ngả `Spine/Spine1/Spine2` cho cả 5 xe hai bánh (`bikes-5-after.jpg`, `adventure-shipper-after.jpg`). |
| M8 | `DEFERRED` | Heuristic nhả ga remote có chủ đích, chưa ghi nhận flicker thực tế. |
| M9 | `FIXED` | `PhotoMode.tsx:24-50` (giữ ref + `done(null)` khi bị thay hoặc unmount). |
| M10 | `FIXED` | `use-player-camera-controls.ts:62-69,122-125` (khởi tạo `close` 3 m đúng `walkView`). |
| M11 | `DEFERRED` | `horn`/`backfire` dùng node hữu hạn; cần heap trace trước khi kết luận leak. |
| L1 | `NOT A BUG` | `reverse()` chỉ đảo walker trên đoạn đã đảo hai đầu nên chiều dài bằng nhau. |
| L2 | `FIXED` (đã xác minh runtime) | `GameCanvas.tsx:408-427,495-515,558,657,715` (hủy rAF/timer, chặn recovery trùng, bỏ `key` trên `FarmMount` để không teleport khi đổi đồ họa). `gl-farm-after.jpg` xanh nhạt `#d8ecf7` đã xác nhận là **Case A** (frame tạm khi đổi DPR lúc đang loading, tự hồi phục 219 draw từ `+3,3s` ở `repro-gl-farm/`). |
| L3 | `FIXED` | `player.tsx:497-501` (cleanup `beginPhoto` khôi phục pose và lens khi unmount). |
| L4 | `FIXED` (đã xác minh runtime) | `ParkedVehicle.tsx` nhận `upgrades` và `player.tsx:1024` truyền `upgrades={vehicleUpgrades}`. Ảnh `parked.jpg` xác nhận Hatchback đỗ giữ đủ 4 kẹp phanh đỏ và 2 ống xả đôi. |
| L5 | `NOT A BUG` | `VehicleLights.tsx:51-70` gán màu trước lượt draw đầu theo R3F. |
| L6 | `FIXED` | `vehicles.tsx:515,551,880-886` + `CarDetails.tsx:15,64` (chọn đúng cache `logo`/`rims` theo prefix lỗi). |
| L7 | `NOT A BUG` | `level` nằm giữa `sub` và `filter` đều được ngắt và bỏ ref. |
| L8 | `FIXED` | `audio/background.ts:159-170` (reset `radioTransition` khi không có URL hoặc đang phát đúng BGM). |
| L9 | `NOT A BUG` | Caller `TireTrails.tsx:153-168` chỉ emit khi `distance >= sampleDistance` (`0.35`). |
| L10 | `NOT A BUG` | 76/76 node `wheel_[fr]_[lr]` trong GLB hiện tại đều có mesh. |
| L11 | `NOT A BUG` | Renderer mặc định `reversedDepthBuffer = false`. |
| L12 | `FIXED` | `HanoiSigns.tsx:157,162` + `district-signs.ts:299` (dùng đúng `map`/`surfaceAt`, bỏ `signed` thừa). |
| L13 | `FIXED` | `district-surfaces.ts:203-204,305-315` (xóa 2 texture chết `wornPaint`/`manhole` và `manholeMetres`, cập nhật spec tương ứng). |
| L14 | `NOT A BUG` | Geometry tạm chưa upload GPU; `hanoi-geometry-data.ts` đã lọc mesh trống. |
| L15 | `NOT A BUG` | Nguồn CPU trước `toNonIndexed`, GC thu hồi bình thường. |
| L16 | `NOT A BUG` | Không phải bug runtime (chỉ có màu/tham số dư và vài comment lệch). |
| S1 | `CONFIRMED-NEEDS-RUNTIME` → `PASS (runtime)` | `WeatherRain.tsx`: vòng nước mưa mờ dần đúng (70/70 WebGPU, 80/80 WebGL2) và không lỗi `instanceColor`. |
| S2 | `DEFERRED` → `PASS (runtime)` | `RoadMaterial` dùng `materialColor` theo từng material; đã kiểm tra cả `asphalt` và `patchedAsphalt` khô/mưa trên WebGPU và WebGL2 (roughness 0.92→0.38, mảng vá rõ, không lỗ/mặt đen). |
| S3 | `DEFERRED` | Cơ chế `idle` tránh đếm FPS lúc đứng yên, cần đo thực tế trên mobile yếu. |
| S4 | `FIXED` (đã xác minh runtime) | `world.tsx:45-87,177-200`: xoay `sun` nửa vòng quanh trục đứng, lerp mượt màu/cường độ/`fogNight` và hòa `SkyMesh` opacity theo `1 - night`. Thêm `test/light-at.spec.ts` quét 1.440 phút × mọi mùa/thời tiết; WebGPU 18:28→18:29 từ `0.369→0.85` thành `0.783→0.786` (`after-dusk.jpg`). |
| S5 | `NOT A BUG` | `BufferGeometry.dispose()` r186 giữ nguyên CPU attributes và WebGPU cache nạp lại được. |
| S6 | `NOT A BUG` | `reversedDepthBuffer` mặc định `false`, không có override. |
| S7 | `NOT A BUG` | Gán từ giá trị trước phép xoay, vô hại. |
| S8 | `NOT A BUG` | Cập nhật `count` trước lượt render đầu theo R3F. |
| S9 | `DEFERRED` | Chưa ghi nhận sai chân đế trên bản đồ hiện tại. |
| S10 | `DEFERRED` | Chưa xác nhận trùng tọa độ 2 biển ngõ khác tên. |
| S11 | `NOT A BUG` | `NpcRideDrivers` chỉ dùng `ebike`, `BODY_SWATCH` chỉ có ô tô. |
| S12 | `DEFERRED` | Cập nhật canvas 4 s để hoàn tất cần gạt; chưa chứng minh upload GPU khi ẩn. |
| S13 | `DEFERRED` | Nhánh cửa `return` trước đoạn xoay xương; chưa xác nhận clip thiếu track. |
| S14 | `DEFERRED` | `film` grain âm tối thiểu `-0.015`, chưa thấy artifact thực tế. |
| S15 | `NOT A BUG` | Chỉ dùng 1 HDR hiện tại. |

---

## Chi tiết phát hiện ban đầu (trước khi Codex kiểm chứng)

---

## 1. Nhóm `HIGH`

### H1. `RearMirrors.tsx:195-201` — Clone `scenePass.renderTarget` dùng chung `DepthTexture` với pass vẽ chính
- **File**: `packages/game-client/src/vehicles/RearMirrors.tsx:195-201`
- **Root cause (đã đối chiếu r186)**: `PassNode` tạo `depthTexture` nhưng không gán `depthTexture.renderTarget = renderTarget`. `RenderTarget.prototype.copy` rơi vào nhánh copy tham chiếu `this.depthTexture = source.depthTexture`, và `copy.setSize(256, 128)` không resize `depthTexture`.
- **Ảnh hưởng**: WebGPU bind `DepthTexture` full-res của `scenePass` làm `depthStencilAttachment` của mirror `256×128` (sai kích thước / đè depth / validation error); WebGL2 cảnh báo *"Shared depth texture is not supported with MSAA..."*.
- **Gợi ý kiểm tra/vá**: xác nhận trên r186; nếu đúng thì `copy.depthTexture = null;` trước `copy.setSize(256, 128)`.

### H2. `paint.ts:17-29,53-56,117` + `vehicles.tsx:648` — `retainPaint` dispose material nhưng giữ lại trong `variants` cache
- **File**: `packages/game-client/src/vehicles/paint.ts`, `packages/game-client/src/vehicles.tsx:648`
- **Root cause**: Khi refcount về `0`, `m.dispose()` chạy ngay nhưng không xóa `key` khỏi `variants` (`WeakRef` có thể vẫn trả về material đã dispose trước khi GC chạy). Cleanup closure thiếu cờ `released` (gọi 2 lần sẽ trừ âm refcount). `vehicles.tsx:648` gọi `retainPaint` đồng bộ trong `useLayoutEffect`, không hoãn như `useDispose` và không đợi `waitForSceneCompiles(gl)`.
- **Ảnh hưởng**: Dùng lại material đã dispose khi đổi xe / showroom / garage / StrictMode hoặc hủy sớm khi `usePrecompiled` còn chạy.

### H3. `use-ambient-vehicle-models.ts:14-44` — Dispose đồng bộ cabin/GLB khi unmount & không reset state
- **File**: `packages/game-client/src/hooks/use-ambient-vehicle-models.ts:14-44` (caller: `DriverCabin.tsx:122-124`, `CorsaInterior.tsx:123-125`)
- **Root cause**: Cleanup gọi `dispose()` đồng bộ (phá `waitForSceneCompiles` khi thoát/đổi xe lúc còn compile WebGPU). Khi `urls` đổi (hoặc StrictMode), `models` state không reset về `[]` nên vẫn render model cũ đã bị dispose trong lúc chờ tải mới. Ngoài ra chỉ dispose `material.map`, chưa xử lý `normalMap`/`roughnessMap`/`metalnessMap`/`emissiveMap` hay mảng `material`.
- **Ảnh hưởng**: Render tài nguyên GPU đã hủy khi đổi xe/thoát góc lái hoặc dev StrictMode; có thể rò PBR map phụ nếu GLB có nhúng.

### H4. `old-quarter-lab.tsx:125,146-153` — Dispose nhầm singleton `cardMats` dùng chung toàn thành phố
- **File**: `packages/game-client/src/hanoi/old-quarter-lab.tsx:125,146-153` (nguồn: `nha-ong.ts:174-183`)
- **Root cause**: `createFoliageMaterial(FOLIAGE_ATLAS_URL)` trả về singleton cache trong `cardMats` (dùng chung với `HanoiPropsLayer`, `ServiceBuildings`, `HangHanhScene`), nhưng `old-quarter-lab.tsx` dispose đồng bộ trong `useEffect` mà không gỡ khỏi cache (và không dùng `useDispose`).
- **Ảnh hưởng**: Unmount lab hoặc StrictMode phá vật liệu tán cây đang dùng ở cảnh khác.

---

## 2. Nhóm `MEDIUM`

| ID | File | Mô tả & nguyên nhân gốc | Ảnh hưởng |
| --- | --- | --- | --- |
| M1 | `hanoi/HanoiPropsLayer.tsx:294,318` | `createNhaOngMaterial()` tạo `MeshStandardNodeMaterial` mới mỗi lần nhưng không dispose (`dispose={null}`). | Rò material/shader mỗi lần mount hoặc rebuild `[plan.nhaOng, overview]`. |
| M2 | `hanoi/HanoiPropsLayer.tsx:166,287-292` | Gọi `setBenchSeats(...)` (mutate global `benchSeats` + `setVehicleBoxes`) trong `useMemo` và không clear khi unmount (chỉ clear `setPropBoxes([])`). | Ghost collider ghế đá sau khi rời Hà Nội; concurrent render bị hủy vẫn ghi đè state. |
| M3 | `hanoi/hang-hanh/HangHanhScene.tsx:138-141,346-358` | Dispose geometry/material/texture memoized đồng bộ trong `useEffect` thay vì `useDispose`. | Lỗi WebGPU / mất hình khi React StrictMode double-effect ở dev. |
| M4 | `hanoi/CaughtFish.tsx:19,30-50` | Dispose `loaded` ngay khi đổi `fish.code` mà không `setScene(null)`; chỉ dispose `material.map`. | Vẽ model cá đã hủy lúc chờ tải cá mới; rò PBR map phụ nếu có. |
| M5 | `vehicles/RearMirrors.tsx:195-213` | `target` chỉ memo theo `[gl]` và `warmed` cache theo `gl`; khi `Post` (`world.tsx:200-226`) đổi `aoOn` và thay `scenePass.renderTarget` (`samples` khác), gương giữ format cũ. | Lệch pipeline giữa gương và pass chính khi đổi đồ họa lúc ngồi xe. |
| M6 | `vehicles/VehiclePlate.tsx:40-44` | Xe 2 bánh `plate.split(" ")` không guard. | Biển không dấu cách vẽ literal `"undefined"`; ≥ 2 dấu cách bị cắt phần sau. |
| M7 | `ShipperGear.tsx:70-78,107` | Truyền `inverse = undefined` vào `followBone(bib.current, chest, undefined, ...)`. | Áo bib chỉ bám vị trí `Spine2`, không xoay theo ngực (đứng thẳng tách/lún khi gập người lái xe máy). |
| M8 | `vehicles/CarDetails.tsx:102-109` | Xe remote đoán nhả ga bằng `speed >= state.speed` không có hysteresis. | Dao động damping mạng ở `> 0.7 * maxSpeed` làm nháy lửa ống xả liên tục. |
| M9 | `PhotoMode.tsx:24-39` | Không queue / không resolve `done(null)` cho request `captureFrame` cũ khi bị đè hoặc unmount. | Caller chờ promise chụp ảnh bị treo vĩnh viễn. |
| M10 | `hooks/use-player-camera-controls.ts:58-65,102-119` | Effect 2 (`[controls, pos]`) cứng `dollyTo(CAM.distance, false)` chạy sau Effect 1 (`walkView === "close"`). | Góc nhìn đi bộ gần (3 m) đã lưu luôn bị đặt lại về 5,5 m lúc mount. |
| M11 | `audio/sfx.ts:103-111,221-241` | `playSfx("horn", mix)` (`panner`/`gain`) và `playBackfire()` (`source`/`filter`/`level`) thiếu `disconnect()` khi `onended`. *(Lưu ý: `output.gain = gain` không mutate bus chung vì `getAudioOutput` trả object mới.)* | Rò AudioNode mỗi lần còi NPC hoặc backfire. |

---

## 3. Nhóm `LOW` & dọn dẹp / code thừa

| ID | File | Mô tả |
| --- | --- | --- |
| L1 | `hanoi/ambient-traffic.ts:146-156` | `reverse()` gán `a.leg = link.turn` trước khi tính `a.offset = a.leg.length - a.offset` → dễ ra offset âm khi đoạn quay đầu ngắn hơn (và bỏ qua lặng lẽ nếu `back === undefined` hoặc `!link?.turn`). |
| L2 | `GameCanvas.tsx:427-430,617,652-662` | Đổi quality trong vườn remount `<FarmMount key={rendered.key}>` gây teleport người chơi; `wasCity` không reset về `false`. Timer `onWarmed` / `onDeviceLost` (dòng `419-424`, `480-492`) chưa cancel khi unmount. |
| L3 | `player.tsx:582-591,911-922` | Không gọi `restorePhoto` trong cleanup unmount → giữ nguyên `fov`/`near`/vị trí camera nếu unmount khi đang bật PhotoMode. |
| L4 | `vehicles/ParkedVehicle.tsx:36` & `player.tsx:1012` | Không truyền `upgrades` xuống `<VehicleMesh>` → xe đỗ mất kẹp phanh đỏ & ống xả đôi. |
| L5 | `VehicleLights.tsx:92` | `tail` material thiếu `color` ban đầu → nháy trắng 1 frame đầu khi spawn lúc bật đèn. |
| L6 | `vehicles.tsx:874` | `VehicleLoadBoundary` chỉ `useGLTF.clear` GLB thân xe, không clear `rims.glb` hay `/brand/logo.webp`. |
| L7 | `audio/sfx.ts:182-189,210-216` | `createEngine()` quên lưu `level` GainNode để disconnect trong `stop()`. |
| L8 | `audio/background.ts:64-68,158-163,187` | `radioTransition` kẹt `true` khi tắt radio lúc `musicMood === null`. |
| L9 | `vehicles/TireTrails.tsx:44-67` | `createPool().emit()` chia `0.24 / length` không guard `length < 1e-6` (`NaN` nếu `from` trùng `point`). Caller hiện tại đã chặn. |
| L10 | `vehicles/CarDetails.tsx:33-49` | `hub()` sinh `±Infinity` nếu node `wheel_*` không chứa `T.Mesh` con. |
| L11 | `vehicles/RearMirrors.tsx:43` | `createMirrorFilter` thiếu tham số thứ 3 `camera.reversedDepth`. |
| L12 | `hanoi/HanoiSigns.tsx:158,163` & `hanoi/district-signs.ts:299` | Hardcode `HANOI_MAP`/`hanoiSurfaceAt` thay vì tham số `map`; `signed` Set (`HanoiSigns.tsx:78,253`) chưa dùng. |
| L13 | `hanoi/district-surfaces.ts:24,320-345` | Texture `wornPaint` và `manhole` (+ `manholeMetres`) được tạo/upload/dispose nhưng có 0 nơi dùng. |
| L14 | `hanoi/build-hanoi-meshes.ts:277,282,396,426,431` | `walls`/`gutters` không dispose sau `mergeGeometries`; `roadMesh`/`sidewalkMesh` luôn rỗng. |
| L15 | `HanoiStreetLife.tsx:35,204`, `HanoiSigns.tsx:399`, `nha-ong.ts:63`, `lake.ts:126` | Intermediate indexed geometry không dispose phía JS sau `toNonIndexed()`. |
| L16 | `tree-geometry.ts:69-103`, `farm/yard-geometry.ts:25-26`, `farm/surroundings-geometry.ts:29-34`, `pond.tsx:5`, `world.tsx:190` | Tham số/màu thừa (`parts.core`, `COLORS.*` không dùng) và vài comment lệch code. |

---

## 4. Nghi vấn cần kiểm chứng runtime (`WARNING`)

| ID | File | Nội dung cần kiểm tra |
| --- | --- | --- |
| S1 | `WeatherRain.tsx:108,111,133-147` | `rings.instanceColor` chỉ được tạo khi giọt đầu chạm đất (sau khi `precompileSceneMeshes` chạy). Kiểm tra WebGPU/WebGL2 xem vòng nước có mờ dần theo `1 - age` không hay gây warning/recompile. |
| S2 | `hanoi/HanoiGeometry.tsx:89,96,184,285` | (Diff `RoadMaterial` vừa sửa, chưa commit) Kiểm tra trên cảnh thật WebGPU + WebGL2 xem 1 node `roadColor` dùng chung cho 2 `<RoadMaterial>` có bind đúng từng `districtTex[finish]` và màu mưa không; cân nhắc `mx_noise_float` trả `[-1, 1]` đưa thẳng vào `smoothstep(0.42, 0.46, ...)`. |
| S3 | `hooks/use-resolution-governor.ts:159-163` | Trên mobile, `idle` bật sau 2 s dừng tay gọi `resetSamples()` xóa sạch `slowSamples` → có thể khiến máy yếu không bao giờ tự hạ đồ họa. |
| S4 | `world.tsx:76-82` | `lightAt()` lật hướng đèn và nhảy cường độ ~2,4× đúng mốc `night === 0.5`. |
| S5 | `farm.tsx:318,326,359` | `lastBuild` giữ `geos` đã bị `useDispose` hủy khi rời vườn (`farm → city → farm`). |
| S6 | `hanoi/HanoiSkyline.tsx:127` | `clip.w.sub(0.28)` sẽ vẽ sai nếu renderer bật `reversedDepth = true`. |
| S7 | `hanoi/ambient-wheels.ts:74-75` | `positionLocal.assign(this.localPosition)` tự tham chiếu `positionLocal`. |
| S8 | `hanoi/HanoiDetails.tsx:325` | `FallingLeaves` khởi tạo `InstancedMesh` với `count = 24` identity matrix tới frame đầu. |
| S9 | `hanoi/HanoiLandmarks.tsx:118,218-219` | Kiểm tra `min.y === 0` nghiêm ngặt và `dong_kinh_nghia_thuc` chỉ scale X/Z. |
| S10 | `hanoi/HanoiSigns.tsx:492` | React key `${x}:${z}` có nguy cơ trùng khi 2 biển ngõ chung tọa độ. |
| S11 | `hanoi/NpcRideDrivers.tsx:99,129` | Fragility nếu sau này thêm GLB xe máy vào `BODY_SWATCH` (`batch.paint` sẽ bằng 0). |
| S12 | `vehicles/WindshieldRain.tsx:144-146` | Khi `drops === false` và vừa tạnh mưa, vẫn upload canvas `768×360` 30 FPS suốt 4 s dù mesh ẩn. |
| S13 | `rider-rig.tsx:160-191` | Handedness `scale.x = -1` (cửa phụ `classic`) và clip thiếu track xương có thể cộng dồn rotation. |
| S14 | `use-color-grade.ts:57` | `film` grain có thể đẩy RGB tuyến tính xuống âm (`-0.015`). |
| S15 | `prepare-environment.ts:18-24` | Chỉ có 1 HDR hiện tại; nếu sau này đổi `source`, target cũ bị dispose sớm khi promise resolve. |

---

## 5. Đã kiểm tra & loại trừ (không phải bug)

- `audio/sfx.ts:109` (`output.gain = gain`): `getAudioOutput` (`audio/output.ts:174`) luôn tạo object mới nên không mutate bus chung.
- `hooks/use-resolution-governor.ts:62-64` (`sorted.indexOf(expired)`): đã chặn `!(dtMs > 0)`.
- `world.tsx` (`SkyMesh` scale 900 vs `far`, `Post` `GTAONode`/`FXAANode` dispose/restore).
- `HanoiStreetLife.tsx:273` (`wire.instanceMatrix.needsUpdate`), `mats.pool.visible`.
- `HanoiGeometry.tsx` `materialColor` trong `colorNode` (đã đối chiếu r186 không đệ quy).
- `FishingRig.tsx:99`, `HanoiAmbient.tsx` `halfL`/`halfD`, `WaitingPlots.tsx:25-27`, `geometry-transfer.ts:25`.
- `use-precompiled.ts` lock/restore, `gltf-ktx2.ts` dispose, `GlbVehicle` `useFrame(-0.1)`, `DriverCabin.tsx:157`, `DriverArms.tsx:194-232`, `VehicleLights.tsx:78-81`, `TireTrails.tsx:207`, `CorsaInterior.tsx:188-193`, R3F `<primitive>` auto-dispose.
