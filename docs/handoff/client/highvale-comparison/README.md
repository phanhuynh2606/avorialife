# So sánh kỹ thuật Highvale vs Avoria Life & đánh giá TSL vs GLSL

- **Liên kết nội bộ**: [Báo cáo rà soát bug `packages/game-client/src/`](bug-audit.md)
- **Trạng thái**: Tài liệu tham khảo kỹ thuật (chỉ đọc, chưa áp dụng thay đổi code vào game trừ fix regression `RoadMaterial` chưa commit).

- **Đối tượng phân tích**: `https://highvale.basicdough1.chatgpt.site/` (mã nguồn ES module đã tải tĩnh về thư mục scratch).
- **Công cụ REA**: `rea analyze-javascript-application` (v6.8.0) chạy trên toàn bộ thư mục `src/` (**61 file JS**, **603.862 byte**, **132.715 AST nodes**, **777 findings**, **0 lỗi parse**).
- **Bằng chứng REA**:
  - Parent Evidence ID: `ev_ce962b43d6992588cfd068bee1d9b1de054f8e498e96ee59668f1bef33b7911f` (`analyze_javascript_application`)
  - Summary View Evidence ID: `ev_e5ba90b146f31e44033e16f41bff17315426c6e76a077819144e69e575acb99c` (`inspect_analysis_view`)
  - Root Artifact SHA-256: `c5ac3fd35f43209f8596e57cf40af2c60206f1d74bd0d2233f38e2ab2c3aefa4`
  - Bundle đầy đủ (scratch cục bộ, không commit): `_rea_full_bundle.json` (156.531.962 byte)
- **Giới hạn bằng chứng**:
  - **Quan sát tĩnh (static analysis)**: mọi kết luận về Highvale đến từ mã nguồn JS và kết quả phân tích tĩnh của REA; **không thực thi trình duyệt**, không có ảnh chụp runtime hay số FPS thực tế của Highvale.
  - **Độ phủ REA**: syntax `61/61 complete`; examination `60 complete`, `1 limited`; `application.status = partial`; `semantic.status = unknown` (`26.814` semantic unknowns mang tính bảo thủ với các truy cập thuộc tính động của Three.js — không phải lỗi cú pháp).
  - **Chưa xác định**: phiên bản Three.js chính xác của Highvale (`vendor/package/package.json` trả fallback HTML và không tải `three.core.js`).
  - **Đối chiếu Avoria Life**: dựa trực tiếp trên các file nguồn trong `packages/game-client/src/` và tài liệu nội bộ tại thời điểm đọc (`docs/reports/2026-12-18.md`, `docs/handoff/city/lane-arrows/README.md`). Đã đọc bổ sung các module cảnh quan phụ của Highvale (`verge.js`, `crossing.js`, `buttress.js`, `kestrel.js`, `cirque.js`, `stand.js`, phần đạo cụ phố `streets.js`) và phố Hà Nội của Avoria (`district-surfaces.ts`, `HanoiStreetLife.tsx`, `HanoiPropsLayer.tsx`, `street-props.ts`, `hanoi-median-shrubs.ts`, `HanoiLandmarks.tsx`, `farm/surroundings-geometry.ts`).

---

## 1. So sánh TSL vs GLSL — Kỹ thuật nào tốt hơn?

### Hiểu nhanh bằng ví dụ đời thường

- **GLSL** giống như **viết thẳng công thức bằng chữ (string)** cho từng loại card đồ họa hiểu. Trên Three.js kiểu cũ (như Highvale), khi muốn sửa ánh sáng/vật liệu có sẵn, bạn phải dùng `onBeforeCompile` rồi "cắt dán chuỗi" đúng đoạn `#include <map_fragment>`.
- **TSL (Three.js Shading Language)** giống như **lắp ghép khối logic bằng TypeScript/JavaScript**. Bạn viết 1 lần, Three.js tự **dịch sang WGSL** (cho WebGPU) hoặc **dịch sang GLSL** (cho WebGL2 fallback).

### Bảng so sánh chi tiết

| Tiêu chí | **GLSL** (Highvale đang dùng) | **TSL** (Avoria Life đang dùng, ADR-046) | Bên tốt hơn |
| --- | --- | --- | --- |
| **Chạy đa nền tảng (WebGPU + WebGL2)** | Chỉ chạy trực tiếp trên WebGL2. Lên WebGPU phải viết lại toàn bộ shader sang WGSL. | Viết **1 lần**, tự biên dịch ra cả WGSL (WebGPU) lẫn GLSL (WebGL2). | **TSL thắng tuyệt đối** |
| **An toàn kiểu & dễ bảo trì** | Không có TypeScript check; sai tên biến hoặc sai kiểu `vec3`/`float` chỉ nổ lỗi lúc chạy trên trình duyệt. | Có autocomplete, TypeScript check kiểu, tách hàm tái sử dụng sạch như code UI/logic thường. | **TSL thắng** |
| **Độ bền khi nâng cấp Three.js** | `onBeforeCompile` phụ thuộc vào tên `#include <...>` nội bộ; nâng bản Three.js rất dễ gãy âm thầm. | Dùng node API công khai của Three.js, ít phụ thuộc chuỗi nội bộ hơn. | **TSL thắng** |
| **Tốc độ tìm mẫu & viết nhanh ban đầu** | Kho code khổng lồ (Shadertoy, StackOverflow, Three.js cũ >10 năm), AI quen tay hơn. | Tài liệu ít hơn GLSL, đôi khi phải đọc mã nguồn `three/tsl` r186 để biết đúng tên node. | **GLSL thắng (hiện tại)** |
| **Hiệu năng GPU (FPS)** | Ngang nhau nếu cùng thuật toán; GPU chạy mã đã biên dịch. | Ngang nhau về toán shader; hưởng lợi thêm từ WebGPU backend (CPU overhead thấp, compute shader). | **Hòa (TSL lợi về lâu dài)** |
| **Compute shader (hạt/cỏ/vật lý GPU)** | WebGL2 không có compute shader chuẩn. | Hỗ trợ native compute shader qua `Fn` trên WebGPU. | **TSL thắng** |
| **Độ ổn định driver & góc cạnh thực tế** | Rất trưởng thành qua nhiều năm. | Three.js r186 vẫn còn vài góc cạnh cần né (vd: phải đồng bộ định dạng `scenePassTarget` để tránh recompile cả phố 2 s, gắn `customProgramCacheKey(() => target.texture.uuid)` trong `RearMirrors.tsx`, dùng `varying.setInterpolation("flat")` trong `HanoiGeometry.tsx`). | **GLSL ổn định hơn ở bản cũ** |

### So sánh trực diện bằng 2 đoạn code thật

**Highvale (`src/finish.js`) — GLSL thuần (dạng chuỗi):**
```glsl
vec3 gradeScene(vec3 color){
  float level=dot(color,luma);
  vec3 split=mix(darkTint,vec3(1.),smoothstep(0.,.30,level));
  color*=split*mix(vec3(1.),lightTint,smoothstep(.35,1.80,level));
  color=max(vec3(0.),mix(vec3(dot(color,luma)),color,emulsion.x));
  return color+darkTint*emulsion.w*(1.-smoothstep(0.,.1,grey));
}
```
→ *Ngắn, quen mắt, copy thẳng vào WebGL2 được, nhưng không chạy trên WebGPU và không có type-check.*

**Avoria Life (`packages/game-client/src/hooks/use-color-grade.ts`) — TSL (dạng node TS):**
```ts
const color = saturation(source, sat);
const lum = dot(color, vec3(0.2126, 0.7152, 0.0722));
const lift = float(1).sub(smoothstep(0, 0.35, lum)).mul(0.012);
const warm = color.mul(vec3(1.04, 1, 0.94)).add(lift);
```
→ *Hơi dài cú pháp nối chuỗi `.mul().sub()`, nhưng giữ nguyên node graph bằng `uniform` (đổi màu không recompile shader) và chạy được cả WebGPU lẫn WebGL2.*

### Kết luận: Cái nào tốt hơn?

> **Không có ngôn ngữ "tốt nhất cho mọi dự án", mà phụ thuộc kiến trúc:**
> - **GLSL** tốt hơn khi làm **demo/sandbox chỉ chạy WebGL2** và muốn tận dụng nhanh thư viện shader sẵn có (đúng trường hợp Highvale).
> - **TSL tốt hơn rõ rệt cho Avoria Life** — vì dự án đã chốt **WebGPURenderer + WebGL2 fallback (ADR-046)**, cần bảo trì lâu dài và nâng cấp Three.js an toàn.
>
> **WARNING**: Khi học kỹ thuật từ Highvale, **chỉ mượn thuật toán/ý tưởng** (texel snapping, puddle noise, split-tone, voxel AO, dither fade…), rồi **viết lại bằng TSL**. Tuyệt đối không chèn `onBeforeCompile` GLSL vào `MeshStandardNodeMaterial`.

---

## 2. Tổng quan kiến trúc hai dự án

| Hạng mục | **Highvale** | **Avoria Life** |
| --- | --- | --- |
| Thể loại & mục tiêu | Single-player driving sandbox | MMO life-sim + giao thông + server-authoritative |
| Renderer | `WebGLRenderer` + GLSL | `WebGPURenderer` + TSL (fallback WebGL2) |
| Số module nguồn đã kiểm | 61 file trong `src/` (không có backend) | Monorepo `apps/` + `packages/game-client/src/` |
| Hệ xe | ~24 mẫu (`src/fleet.js`: procedural shell + GLB + Hero M8) | 11 ô tô + xe máy/xe đạp GLB (Draco/Meshopt), lưu sơn/mâm/nâng cấp ở DB |
| Phản xạ môi trường | Dynamic triple-buffered `CubeCamera` (512 px / 256 px mobile) + 2 planar mirror (đường ướt & sông) | PMREM tĩnh (`prepare-environment.ts`) + gương hậu phẳng `RearMirrors.tsx` |
| Hậu kỳ (Post) | HDR `HalfFloatType` + MSAA + Contact AO + radial motion blur + bloom 5 tầng + volumetric mist + lens flare + film grade + dither | `RenderPipeline` TSL: `GTAONode` (half-res, chỉ `Cao`) + `useColorGrade` + `FXAANode` |
| Âm thanh xe | `AudioWorklet` tổng hợp V8 cross-plane stereo (`src/sound.js`, 0 mp3) | WebAudio oscillator (`sfx.ts`) + mp3 nền/radio/impact |

---

## 3. So sánh chi tiết từng mảng

### A. Xe (Model, vật liệu, hiệu ứng, cảm giác lái, âm thanh)

| Hạng mục | **Highvale** (quan sát tĩnh từ `src/`) | **Avoria Life** (mã nguồn `packages/game-client/src/`) | **Ai tốt hơn & vì sao** |
| --- | --- | --- | --- |
| **Sơn xe & phản chiếu thân** | `bmw.js`: 2 lớp phản xạ từ dynamic `CubeProbe` (nền metallic mờ theo `panelHeight` + clearcoat Fresnel sắc nét), tách shader riêng cho `glass`, `optics`, `chrome`, `trim`, `metal`, `mirror`; có `metallicGrain` mip-filtered. `traffic.js` dùng chung probe cho xe NPC ở gần. | `vehicles/paint.ts`: `MeshStandardNodeMaterial` TSL với alpha mask sơn, sọc (`stripe`), 3 finish, màu mâm — nhưng **thiếu dynamic cubemap & lớp clearcoat kép**. | **Highvale** (phản xạ phố/đèn sống động hơn hẳn). |
| **Ghế lái, gương & kính mưa** | `driverInterior.js`: cắt lưới vô-lăng GLB; xe không có cabin thì gắn hộp `touringCockpit` giả; không có IK tay lái; gương lấy từ cubeprobe. | `DriverCabin.tsx` + `CorsaInterior.tsx` + `DriverArms.tsx` (IK tay lái) + `hood_view` + **`RearMirrors.tsx` planar RT 256×128 (cập nhật mỗi 4 frame, clone `scenePassTarget`)** + `WindshieldRain.tsx` (cần gạt xóa giọt theo cung). | **Avoria Life** (chân thực và giàu chi tiết hơn rõ rệt). |
| **Xi-nhan & đèn pha** | `indicators.js`: vẽ xi-nhan **ngay trong shader mặt kính đèn** (bám theo đường cong thân xe, 0 mesh thêm). `headlights.js`: **2 `SpotLight` thật + texture `DataTexture` 192×192 low-beam cookie** dùng chung cho người chơi & traffic. | `VehicleLights.tsx`: `circleGeometry` trước mặt kính + 1 `PlaneGeometry` cộng màu (`13 m × 5 m`), đèn hậu đổi đỏ khi phanh (`brakeHold = 0.24`). Chưa có `SpotLight` chiếu sáng vật cản/đường đêm. | **Highvale** (ánh sáng đêm có chiều sâu thật và xi-nhan gọn nhẹ). |
| **Lửa pô, tia lửa & khói lạnh** | `exhaust.js`: 3 pool `InstancedBufferGeometry` (112 vapor, 320 flame, 92 sparks), lửa xanh-cam khi sang số/nhả ga/nitro (có sub-frame birth time), **tia lửa nảy trên mặt đất**, **đốm sáng hắt xuống đường dưới ống xả**. | `vehicles/CarDetails.tsx` (động cơ cấp 3): 2 `coneGeometry` cam đơn giản + `playBackfire()`. | **Highvale** (hiệu ứng xe thể thao sống động hơn nhiều). |
| **Đĩa phanh nóng & vệt lốp** | `rotorHeat.js`: mô phỏng 2 khối nhiệt mỗi trục (bề mặt + lõi), làm đỏ riêng đĩa trước/sau. `brakes.js`: vệt cao su có rãnh thoát nước (384 slot ring buffer), khói lốp + khói hơi đĩa nóng. `wake.js`: 176 sprite nước bắn + hạt nước/bụi sỏi. | `vehicles/TireTrails.tsx`: 1 `InstancedMesh` dùng chung 384 slot (`TIRE_EFFECTS`) cho vệt bánh + khói + bụi vỉa hè + tia nước mưa (từ `8 m/s`). Chưa có đĩa phanh phát sáng nhiệt. | **Cân bằng về hiệu năng** (Avoria gọn); Highvale chi tiết hơn ở đĩa phanh & rãnh lốp. |
| **Lò xo thân xe (pitch/roll)** | `bodyMotion.js`: 4 lò xo + giảm chấn + anti-roll bar tách rời thân xe khỏi bánh dựa theo `longitudinalG` / `lateralG`. | `ambient-effects.ts`: có `BRAKE_DIP = 0.035`, `impactRock` & rung camera/gamepad cho va chạm. Chưa có nhún thân xe khi tăng tốc/vào cua cho xe local. | **Highvale** (cảm giác thân xe có trọng lượng hơn). |
| **Vật lý lái & Camera** | `drive.js` + `drivingTyres.js`: Pacejka combined slip, chuyển tải trọng, ABS/ESC, drift, hộp số + RPM. `drivingView.js`: 3 cự ly chase + cockpit, **lead theo vector trượt (`slip`)** và **thử nâng camera nhìn qua tường thấp trước khi kéo sát**. | `hanoi/vehicle-motion.ts`: quét va chạm footprint + trượt tiếp tuyến theo tường/bó vỉa (ưu tiên **server-authoritative** cho Crab/thi sát hạch). | Highvale hợp game đua; Avoria nên giữ vật lý đơn giản để khớp server, nhưng **rất nên học `drivingView.js` (nâng camera qua tường thấp & lead cua)**. |
| **Âm thanh động cơ** | `sound.js`: **`AudioWorklet` tổng hợp V8 cross-plane stereo** theo RPM, tải ga, ống xả/nạp, sỏi văng, lốp rít, gió theo tốc độ, tiếng dội tường, **lọc kín khi trong cabin**, tiếng gờ cầu (`plank thud`); fallback `ScriptProcessor`. | `audio/sfx.ts`: 2 oscillator (`sawtooth`/`triangle`) + sub-sine đổi tần số theo `mps/max`, cộng `playBackfire()`. | **Highvale** (khoảng cách lớn về chiều sâu âm thanh). |
| **Giao thông NPC gần/xa** | `closeCars.js`: hoán đổi mượt bằng dither ở bán kính `100–125 m` giữa xe `InstancedMesh` (xa/bóng/mirror) và rig đầy đủ chi tiết. | `hanoi/ambient-vehicles.ts` (meshopt instanced) + `ambient-traffic.ts` (ưu tiên giao lộ, nhường đường sau 3 s). | Avoria hợp phố đông Hồ Gươm; mẹo dither chuyển LOD của Highvale rất gọn. |

### B. Cảnh quan (Đường, nước, cây/cỏ, nhà/kính, hầm, núi xa)

| Hạng mục | **Highvale** | **Avoria Life** | **Ai tốt hơn & vì sao** |
| --- | --- | --- | --- |
| **Mặt đường nhựa & mưa ướt** | `ground.js`: xoay 2 góc phá lặp tile, vết lốp mòn bóng (`rubber grooves`), bụi ven lề, vết nứt anti-aliased (`fwidth`), **vũng nước (puddle) theo noise** đổi roughness cục bộ (`0.035` ở vũng), planar `HalfFloatType` mirror theo độ dốc đường (chia lượt frame với sông qua `didWater`). | **Đã sửa regression (chưa commit)**: commit `66cfb7f1` từng thêm noise thế giới ~20 m trong `asphaltMaterial`, sau đó `233a3ae1` tách `roadsBy` nhưng bỏ rơi `roadMaterial` (làm mất lớp phá lặp). Codex đã nối lại `asphaltColor()` qua `RoadMaterial` (`MeshStandardNodeMaterial`) và bỏ `surfaces.asphalt` thừa trong `HanoiGeometry.tsx` (+14/-9). Vẫn chưa có vũng nước mưa cục bộ (`roughness` mưa vẫn đồng đều `0.38`). | **Highvale** (bước tiếp theo nếu muốn nâng tiếp là thêm vũng nước TSL cục bộ). |
| **Mặt nước** | `river.js`: planar `HalfFloatType` mirror (`384/640/960 px`, cắt frustum theo `spans`), 2 tầng ripple normal, Fresnel, độ sâu bờ (`depth`) cho màu nước + bọt mép đá, 2.700 đá cuội instanced. | `hanoi/lake.ts`: sóng 2 tầng TSL + Fresnel giả (màu trời tĩnh ban ngày), nhưng có điểm cộng riêng là **kè đá xanh có mạch vữa, rêu ẩm mép nước, lối ván gỗ và `lakeGlints` đèn vàng phản chiếu Hồ Gươm ban đêm**. | Highvale thật hơn ban ngày; Avoria đúng chất Hồ Gươm đô thị (không cần đá cuội kiểu sông núi). |
| **Cây cối & thảm cỏ** | `canopy.js`: **nướng Vertex AO & làm mượt pháp tuyến tán cây trên lưới voxel `24×36×24`** lúc load (dùng chung mọi instance, lõi tán tối và hơi xanh trời). `meadow-cover.js`: ô 84 m, cỏ nghiêng theo độ dốc đất (`Int8Array`). **`verge.js`**: sợi cỏ micro 3D stream quanh camera theo ô 4 m (pool 100 buffer, budget 3 ô/frame, **0 texture**), cùng sóng gió `windAt`. `flora.js` + `stand.js`: 4 tầng LOD dither. | `trees.tsx` + `HanoiSkyline.tsx`: đã có dither chuyển tán gần/xa cùng gốc cây worker + lá rơi (`HanoiDetails.tsx`, STR-10). Vườn có `grassTufts` và bờ rào dâm bụt (`foliage` + hoa). `hanoi-median-shrubs.ts` vẫn dùng `IcosahedronGeometry` trơn. Chưa có voxel AO nướng cho tán cây & cỏ viền 3D ven hồ/gốc cây. | **Highvale** (nướng AO tán tốn 0 GPU runtime; cỏ micro ven hồ/gốc cây đáng thêm ở `Trung`/`Cao`). |
| **Vỉa hè & đạo cụ đường phố** | `streets.js`: **rãnh thoát nước gang có khe (`drain`)**, cột điện + **dây điện catenary 6 đoạn** + biến áp, tủ điện, rào W-beam, biển báo có **shader rỉ sét/bong tróc/bùn đất (`weatherFixture`)** dùng `patina.js`. | **Rất giàu bản sắc Hà Nội**: `district-surfaces.ts` (gạch cổ phố cổ, đá hoa cương Hồ Gươm, đá lát Nhà Thờ, terrazzo Tràng Tiền, nắp cống), `HanoiStreetLife.tsx` (ghế nhựa xanh/đỏ, bàn gỗ, cờ, đèn lồng, đèn đường Pháp + 6 `PointLight` động, **cột điện 7,5 m + dây parabol 4 đoạn**, chừa sạch quanh hồ 35 m), `street-props.ts` (ghế đá gang đúc, gánh hàng rong, xe đạp hoa, xe bánh mì). **Điểm thiếu**: vật liệu còn phẳng, chưa có patina/bẩn chân cột/rỉ sét nhẹ. | **Avoria thắng về số lượng & bản sắc**; **Highvale thắng về độ cũ thật (weathering/patina)** của vật liệu. |
| **Kiến trúc & kính cửa sổ** | `architecture.js` + `patina.js`: 1 atlas cửa sổ chung, rèm kéo nửa chừng, **vệt nước mưa chảy từ bậu cửa**, ẩm/bẩn/rêu/bong tróc chân tường, kính phản chiếu phố đối diện qua `CubeProbe` có parallax giả. | `HanoiGeometry.tsx`: shader tường + cửa sổ TSL (0 tam giác thêm), ẩm chân tường (`0–0.95 m`), `shopSpill` vàng ấm tầng trệt ban đêm + 4 mẫu nhà ống `img2threejs` + 5 biến thể `nha-ong.ts` + biển hiệu + các công trình biểu tượng Hà Nội. | Avoria rất đúng chất phố cổ + nhẹ; rất nên **mượn chi tiết rèm/vệt mưa/loang bẩn** (+0 draw call). |
| **Cảnh quan đặc thù vùng đèo** | `concreteTunnel.js` (hầm bê tông, rỉ nước, che mưa/fog), `glacier.js` + `cirque.js` (núi băng xa), `buttress.js` + `kestrel.js` (vách đá vôi cắt đèo, đá dăm `talus`, địa y), `crossing.js` (cầu dây văng, cọc tuyết). | Phố Hà Nội đồng bằng, không có đèo/núi băng/hầm đường bộ. | **Không cần bổ sung** (sai bối cảnh, gây over-engineer); chỉ giữ ý tưởng **mask che mưa dưới mái/hiên/cổng**. |

#### Tóm tắt cảnh quan: NÊN bổ sung/nâng cấp vs KHÔNG cần

- **NÊN nâng cấp (tập trung chiều sâu vật liệu & vi chi tiết — không phải thêm nhiều đồ mới)**:
  1. ~~Sửa bug `roadMaterial` bỏ không~~ *(đã khôi phục lớp phá lặp ~20 m trên `roadsBy`, chưa commit)*; tiếp theo nếu cần thì bổ sung **vũng nước mưa + rãnh lốp** (`HanoiGeometry.tsx`).
  2. Thêm **rèm/mành cửa, vệt nước mưa dưới bậu cửa & vết loang** vào `buildingMaterial`.
  3. Nướng **Vertex AO & smooth normal** cho tán cây (`tree-geometry.ts`) và thay dần `IcosahedronGeometry` trơn ở dải phân cách (`hanoi-median-shrubs.ts`).
  4. Thêm **patina/bẩn chân nhẹ** cho cột đèn, cột điện, bó vỉa, gờ nhà và **rãnh thoát nước mép bó vỉa**.
  5. Thêm **cỏ viền 3D nhẹ kiểu `verge.js`** (0 texture, GPU wind, tắt ở `Thấp`) cho bãi cỏ công viên quanh Hồ Gươm & gốc cây/bồn hoa.
- **KHÔNG cần bổ sung**: núi băng/cirque, vách đá vôi/đá dăm talus, cầu dây văng/cọc tuyết, đá cuội bờ sông kiểu suối núi, đường hầm bê tông dài.

### C. Ánh sáng, bầu trời, mưa & hậu kỳ

| Hạng mục | **Highvale** | **Avoria Life** | **Đánh giá** |
| --- | --- | --- | --- |
| **Bầu trời & thời tiết** | `sky.js`: volume noise `128³` raymarch 10 bước trên sky dome (khớp reflection), silver lining, chớp sét đồng bộ mây/sun/đường ướt. `climate.js`: 6 preset + 3 HDR equirectangular. | `world.tsx`: `SkyMesh` theo **giờ VN thật 24h**, 4 mùa, 4 thời tiết (`SUNNY`/`CLOUDY`/`RAINY`/`HEATWAVE`). Ban đêm ẩn `SkyMesh`. | Avoria hơn về **chu kỳ sống 24h & mùa**; Highvale hơn về **mây volumetric & không khí bão**. |
| **Hậu kỳ (Post-processing)** | `finish.js` + `air.js`: 14-tap golden-spiral contact AO (`29–85 m`), volumetric mist 1/4–1/6 res raymarch theo shadow map thật, 1.300 hạt bụi/phấn hoa bay quanh camera, **HDR bloom 5 tầng** có tắt lóe theo sương mù, radial motion blur (che thân xe qua `viewToCar`), lens flare kiểm tra 4 đỉnh, film grade 6 profile, **dither `1/255` chống banding**. | `world.tsx` + `use-color-grade.ts`: `GTAONode` half-res 6 samples (chỉ `Cao`), `useColorGrade` (saturation/warm/sepia/vignette/grain), `FXAANode`. | **Highvale vượt trội về độ điện ảnh**, nhưng bộ HDR+MSAA+volumetric nặng trên GPU tích hợp/mobile. |
| **Ổn định bóng đổ** | `climate.js`: **texel-snap tâm bóng `DirectionalLight`** theo bội số `102 / mapSize` trên trục `right`/`up` vuông góc ánh sáng. | `world.tsx`: 1024 px trên khung `±20 m`, chưa texel-snap (cạnh bóng dễ rung khi di chuyển). | **Rất đáng mượn ngay (~6 dòng toán, 0 cost).** |
| **Mưa ngoài trời** | `climate.js`: 3.100 vệt `LineSegments` wrap quanh `cameraPosition` **hoàn toàn trên GPU**, cộng giọt mưa khúc xạ ở `finish.js`. | `WeatherRain.tsx`: 320/640/1.000 hạt `InstancedMesh` **tính CPU mỗi khung**, nhưng có ưu điểm vòng `splashes` chạm đúng độ cao đài phun nước/mặt đất. | Nên chuyển **hạt rơi** lên vertex shader TSL wrap camera, giữ nguyên **vòng nước `splashes`**. |

### D. Tối ưu hiệu năng & chỉ đường

| Hạng mục | **Highvale** | **Avoria Life** | **Ghi chú** |
| --- | --- | --- | --- |
| **Tự động điều chỉnh đồ họa** | `graphics.js`: lấy mẫu 750 ms, 3 nhịp chậm hạ / 10 nhịp nhanh tăng, điều khiển **độc lập `scale`, `reflections`, `shadowInterval`**. | `use-resolution-governor.ts`: cửa sổ 240 frame, hạ/tăng `scale` và hạ tier preset trên mobile sau 5 mẫu `< 30 FPS`. | Nên học ý tưởng **giãn `shadowRefresh` / tắt gương trước khi hạ hẳn preset**. |
| **Nén texture mobile & warm-up** | `mobileTextures.js`: giới hạn 2 slot giải mã ảnh đồng thời, downscale ảnh quá cỡ bằng `createImageBitmap`. `prime.js`: thu `drawRange` về 1 tam giác + `instanceCount = 1` trước `compileAsync` + `fenceSync`. | `prepare-environment.ts` (proxy PMREM precompile), `use-precompiled.ts` (budget 4 ms/frame WebGPU). | Cả hai đều làm tốt; có thể thử mẹo downscale texture mobile nếu còn áp lực VRAM. |
| **Mũi tên chỉ đường mặt đường** | `drivingLine.js`: 32 chevron instanced trên **layer 1** (ẩn khỏi gương/probe), **tự đổi màu xanh → cam phanh** dựa trên quãng dừng `v²/21 + 7`. | **`NavTrail` + `hanoi/nav-trail-lanes.ts` ĐÃ CÓ SẴN** mũi tên chạy đúng làn phải & bo cong Bézier ở ngã tư! | Chỉ cần **thêm cảnh báo màu cam trước ngã rẽ/điểm giao Crab** và **tách layer khỏi gương**. |

---

## 4. Lộ trình nâng cấp đề xuất cho Avoria Life (theo ROI, chuẩn TSL)

> **NOTE — Nguyên tắc an toàn hiệu năng & kiến trúc**
> - Theo `docs/reports/2026-12-18.md`, Production từng ghi nhận ~32 FPS trên máy yếu/mobile → **KHÔNG bật mặc định** planar mirror, dynamic CubeCamera hay volumetric mist 24 bước cho `Thấp`/`Trung`.
> - Mọi shader mới viết bằng **TSL** (chạy đồng nhất WebGPU + WebGL2).
> - Hiệu ứng nhún xe/lửa pô/tia lửa chỉ là **hiển thị phía client**, không thay đổi logic server-authoritative (Crab, bằng lái, kinh tế).

### P0 — Làm trước (chi phí thấp, thấy khác biệt ngay)

1. **Texel-snap bóng `DirectionalLight`** (`world.tsx` / light rig)
   - *Ưu*: 0 draw call thêm, hết rung răng cưa bóng khi lái xe. *Nhược*: không đáng kể.
2. **Dither `±0.5/255` + Split-tone nhẹ (bóng lạnh / nắng ấm)** trong `use-color-grade.ts`
   - *Ưu*: trời hoàng hôn/đêm/sương hết sọc màu (banding), giữ chi tiết gầm xe. *Nhược*: 0 pass thêm.
3. **Bổ sung vũng nước mưa & rãnh lốp trên `RoadMaterial` của `roadsBy`** (`HanoiGeometry.tsx:89-99,280-290` — regression `roadMaterial` bỏ không đã được Codex khôi phục phần phá lặp ~20 m, chưa commit) — thêm xoay 2 góc phá lặp tile + vết lốp mòn dọc làn + **vũng nước noise** (`roughness` biến thiên `0.04–0.35`, chưa cần planar mirror)
   - *Ưu*: 0 render target thêm, đường phố Hà Nội mưa đẹp hơn hẳn. *Nhược*: tăng nhẹ lệnh texture ở fragment shader đường.
4. **Nướng Vertex AO & smooth normal tán cây** (`tree-geometry.ts` hoặc worker)
   - *Ưu*: 0 chi phí GPU runtime, cây có khối sáng/tối tự nhiên. *Nhược*: thêm vài chục ms lúc dựng geometry trong worker.
5. **Bổ sung màu cảnh báo phanh & tách layer khỏi gương** cho `NavTrail` sẵn có (`nav-trail-lanes.ts` / caller)
   - *Ưu*: tái sử dụng code sẵn có, cực hữu ích khi giao Crab & thi A1/B. *Nhược*: gần như không có.

### P1 — Đáng đầu tư vừa (tăng "chất" xe & không khí Hà Nội)

6. **Nhún thân xe giả lập `bodyMotion` (visual-only)** khi tăng tốc, phanh, ôm cua
   - *Ưu*: cảm giác lái đầm hơn rõ rệt, an toàn multiplayer. *Nhược*: phải kẹp biên độ nhỏ để không chìm bánh hay lệch camera ghế lái.
7. **Nâng cấp `CarDetails.tsx` (lửa pô xanh-cam sprite + khói + đốm sáng hắt đường + đĩa phanh đỏ nhiệt)** cho xe nâng cấp bậc 3
   - *Ưu*: nâng giá trị gói nâng cấp xe STR-13g/j. *Nhược*: +1–2 draw call khi kích hoạt (tắt ở mức `Thấp`).
8. **Rèm cửa, vệt nước mưa dưới bậu cửa sổ & vết loang** trong `buildingMaterial` (`HanoiGeometry.tsx`)
   - *Ưu*: +0 tam giác, +0 draw call, dãy phố cổ sống động hơn nhiều. *Nhược*: fragment shader tường nặng hơn chút ở gần.
9. **Chuyển hạt mưa rơi của `WeatherRain.tsx` sang GPU wrap TSL** (giữ vòng nước `splashes` chạm đúng mặt đất)
   - *Ưu*: giảm tải CPU mỗi frame khi trời mưa ở mức `Trung`/`Cao`. *Nhược*: cần test mask mưa không lọt vào xe mui kín/phòng.
10. **Nâng cấp `audio/sfx.ts` lên `AudioWorklet` tổng hợp máy xe + gió + lọc kín trong cabin** (giữ mp3 nền/radio)
    - *Ưu*: 0 file mp3 nặng, cảm giác tốc độ & chuyển góc V chân thực. *Nhược*: cần fallback oscillator cũ cho trình duyệt/WebView đời cũ.

### P2 — Chỉ cân nhắc cho preset `Cao` trên Desktop

11. **Planar reflection trên Hồ Gươm / mặt đường mưa** (phải clone `scenePassTarget` + chia lượt frame + frustum culling theo đoạn giống `river.js`).
    - *Ưu*: rất ấn tượng về đêm/sau mưa. *Nhược*: thêm 1 lượt vẽ cảnh, dễ kéo sụt FPS nếu thiếu kiểm soát pipeline.
12. **HDR Selective Bloom** (chỉ đèn xe, đèn đường, biển hiệu, lửa pô) + sương nhẹ theo hướng nắng.
    - *Ưu*: đúng chất điện ảnh ban đêm quanh Hồ Gươm. *Nhược*: tốn băng thông HalfFloat trên GPU tích hợp/mobile.
13. **Dynamic CubeCamera amortize 1 face/frame** cho sơn clearcoat bóng.
    - *Ưu*: thân xe phản chiếu đúng phố thật lúc chạy. *Nhược*: tốn VRAM (3 cube RT) + phức tạp hóa vòng đời WebGPU r186; nên ưu tiên PMREM theo giờ/mùa trước.

---

## 5. Tài liệu & nguồn đối chiếu

- **Highvale (static analysis trong scratch)**: `src/game.js`, `src/finish.js`, `src/air.js`, `src/sky.js`, `src/climate.js`, `src/probeHistory.js`, `src/ground.js`, `src/river.js`, `src/glacier.js`, `src/cirque.js`, `src/buttress.js`, `src/kestrel.js`, `src/crossing.js`, `src/concreteTunnel.js`, `src/canopy.js`, `src/meadow-cover.js`, `src/verge.js`, `src/stand.js`, `src/flora.js`, `src/architecture.js`, `src/patina.js`, `src/streets.js`, `src/bmw.js`, `src/fleet.js`, `src/closeCars.js`, `src/traffic.js`, `src/driverInterior.js`, `src/headlights.js`, `src/indicators.js`, `src/exhaust.js`, `src/brakes.js`, `src/rotorHeat.js`, `src/wake.js`, `src/bodyMotion.js`, `src/drive.js`, `src/drivingTyres.js`, `src/drivingView.js`, `src/sound.js`, `src/graphics.js`, `src/mobileTextures.js`, `src/prime.js`, `src/drivingLine.js`.
- **Avoria Life**: [world.tsx](../../../../packages/game-client/src/world.tsx), [use-color-grade.ts](../../../../packages/game-client/src/hooks/use-color-grade.ts), [use-resolution-governor.ts](../../../../packages/game-client/src/hooks/use-resolution-governor.ts), [prepare-environment.ts](../../../../packages/game-client/src/prepare-environment.ts), [lake.ts](../../../../packages/game-client/src/hanoi/lake.ts), [HanoiGeometry.tsx](../../../../packages/game-client/src/hanoi/HanoiGeometry.tsx), [HanoiDetails.tsx](../../../../packages/game-client/src/hanoi/HanoiDetails.tsx), [HanoiSkyline.tsx](../../../../packages/game-client/src/hanoi/HanoiSkyline.tsx), [HanoiStreetLife.tsx](../../../../packages/game-client/src/hanoi/HanoiStreetLife.tsx), [HanoiPropsLayer.tsx](../../../../packages/game-client/src/hanoi/HanoiPropsLayer.tsx), [HanoiLandmarks.tsx](../../../../packages/game-client/src/hanoi/HanoiLandmarks.tsx), [street-props.ts](../../../../packages/game-client/src/hanoi/street-props.ts), [district-surfaces.ts](../../../../packages/game-client/src/hanoi/district-surfaces.ts), [hanoi-median-shrubs.ts](../../../../packages/game-client/src/hanoi/hanoi-median-shrubs.ts), [surroundings-geometry.ts](../../../../packages/game-client/src/farm/surroundings-geometry.ts), [trees.tsx](../../../../packages/game-client/src/trees.tsx), [WeatherRain.tsx](../../../../packages/game-client/src/WeatherRain.tsx), [paint.ts](../../../../packages/game-client/src/vehicles/paint.ts), [TireTrails.tsx](../../../../packages/game-client/src/vehicles/TireTrails.tsx), [CarDetails.tsx](../../../../packages/game-client/src/vehicles/CarDetails.tsx), [RearMirrors.tsx](../../../../packages/game-client/src/vehicles/RearMirrors.tsx), [DriverCabin.tsx](../../../../packages/game-client/src/vehicles/DriverCabin.tsx), [WindshieldRain.tsx](../../../../packages/game-client/src/vehicles/WindshieldRain.tsx), [VehicleLights.tsx](../../../../packages/game-client/src/VehicleLights.tsx), [vehicle-motion.ts](../../../../packages/game-client/src/hanoi/vehicle-motion.ts), [nav-trail-lanes.ts](../../../../packages/game-client/src/hanoi/nav-trail-lanes.ts), [ambient-traffic.ts](../../../../packages/game-client/src/hanoi/ambient-traffic.ts), [ambient-effects.ts](../../../../packages/game-client/src/hanoi/ambient-effects.ts), [sfx.ts](../../../../packages/game-client/src/audio/sfx.ts), [background.ts](../../../../packages/game-client/src/audio/background.ts).
- **Báo cáo nội bộ liên quan**: [2026-12-18.md](../../../reports/2026-12-18.md), [Chỉ đường làn phải](../../city/lane-arrows/README.md).
