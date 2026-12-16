# Xe NPC ngoài phố Hà Nội — 09/12/2026

**Review bổ sung:** [Kết quả sửa gương và ba cặp đo FPS đêm](REVIEW.md). Ebike hiện còn **2.139 tam giác**; ba cặp AB/BA/AB ghi trung bình trước **97,02 ± 12,60 FPS**, sau **102,10 ± 2,01 FPS**, không cặp nào giảm quá 5%. Các số đo và hạn chế trong lượt đầu dưới đây được giữ làm lịch sử; kết luận mới nằm trong REVIEW.

## Phạm vi và cách xử lý

- Thay xe nền trong `HanoiAmbient` bằng đủ bảy ô tô `npc_lp2/3/4/7/8/9/10`, bicycle và ebike đã chốt. `NpcRideDrivers` dùng ebike cùng người lái dựng khối; chỉ tải khi có lệnh xuất hiện tài xế.
- Mỗi mẫu là **một `InstancedMesh`, một geometry, một material, không material groups**. Geometry của người lái cũng gộp vào xe. Tối đa 9 draw calls cho xe nền, cộng 1 cho walker; trước đây 2 draw calls xe cộng 1 walker. Số thực tế phụ thuộc những mẫu đang có instance.
- Bake world transforms trước khi merge, chuyển quantized attributes sang Float32 trước khi bake để không tràn số. Gộp các vùng `Texture`/`Glass`/`Bright` qua attribute: giữ atlas, roughness và đèn emissive trong một material TSL. Đây là material PBR rút gọn cho xe nền.
- Chọn ngẫu nhiên giữa bảy mẫu ô tô, giữ màu sơn gốc để tránh đổi màu kính/lốp. Xe hai bánh giữ node bánh. Từ `6b99a7ab`, `bindCarWheels` nhận diện bốn lốp ô tô theo cụm đỉnh trong mesh chung. Shader xoay bánh theo quãng đường đã đi và góc lái. [Đối chiếu chín mẫu ngày 16/12](../../qa/review-2026-12-16/README.md#phố-hà-nội).
- Người lái dựng khối có đùi nối thân/chân và tay gập tới grip. Mặt yên đo trên GLB tại khoảng 0,816 m cho bicycle, 0,845 m cho ebike; hông ở 0,81 m và 0,84 m, sát yên.
- Loader chạy bằng effect, ngoài Suspense. Cảnh tiếp tục chạy với xe khối khi đang tải hoặc tải lỗi. Mức Thấp không mount ambient traffic; tài xế theo lệnh chỉ tải ebike khi cần.
- Giới hạn vẫn là Trung **7 ô tô / 12 xe hai bánh / 18 walker**, Cao **13 / 22 / 32**.

## Asset và pipeline

Nguồn ô tô: các GLB đã có trong `apps/web/public/models/vehicles/lab/`. Nguồn xe hai bánh: `bicycle.glb`, `ebike.glb` trong kho xe hiện hành. Bản dành cho NPC nằm ở `apps/web/public/models/vehicles/npc/`; các file nguồn được giữ nguyên.

`scripts/build-npc-vehicles.mjs` giải nén Draco, chuẩn hóa tâm đáy ô tô, giảm riêng ebike bằng meshoptimizer có trọng số UV/normal và xuất meshopt + atlas WebP gốc. Không flatten hoặc đổi tên bánh. Script assert ngân sách ≤ 3.000 tam giác, bánh chạm đất, node bánh tồn tại trước/sau export và đọc lại GLB đã ghi. Đầu xe +Z được đối chiếu qua vị trí đèn trước/sau và ảnh.

| Mẫu      |     Tam giác GLB NPC |
| -------- | -------------------: |
| npc_lp2  |                1.924 |
| npc_lp3  |                2.264 |
| npc_lp4  |                2.461 |
| npc_lp7  |                2.188 |
| npc_lp8  |                2.254 |
| npc_lp9  |                2.304 |
| npc_lp10 |                2.365 |
| bicycle  |                1.230 |
| ebike    | **2.416**, từ 30.545 |

Người lái thêm 200 tam giác: bicycle + người lái 1.430, ebike + người lái 2.616. [Log build và bounds](assets-build.txt).

Build tools cài ngoài workspace, không thêm dependency vào game: `@gltf-transform/core/extensions/functions` 4.5.1, `meshoptimizer` 1.3.0, `draco3dgltf` 1.5.9. Chạy từ gốc repository:

```powershell
node scripts/build-npc-vehicles.mjs <thu-muc-npm-prefix>
```

## Đo render

Baseline: `24cf5ea848a9e580e1541a5fb8fda13f9a5f4c70`, dev server checkout chính cổng 3000. Bản sửa: worktree này, cổng 3002. Chrome Headless 158 trên Windows, viewport 1280 × 800, DPR thiết bị 1; Playwright 1.65.2. Adapter xác nhận `nvidia / ampere` (máy có RTX 3060 và UHD 770). Khóa giờ Việt Nam 12:00 hoặc 21:00 qua `Date` trong harness, seed RNG 1209. Cùng điểm xuất phát `/lab/city?at=-30,-45`, cùng quality và backend trong mỗi cặp. Cặp Cao và Trung đêm chạy hai context liên tiếp trong cùng một Chrome process, DPR renderer lần lượt 1,25 và 1,03645.

Camera đặt trên trục đường Hàng Trống tại `(178.44, 5.5, 457.44)`, nhìn `(203.52, 0.5, 511.92)`, để nhìn dọc phố thay vì tường ngõ ở góc camera mặc định. Warm-up 25 giây, ổn định camera thêm 3 giây, lấy mẫu 12 giây sau pass render. FPS tính theo số callback frame/thời gian; draw calls đọc `renderer.info.render.drawCalls`, triangles đọc counter cùng frame, lấy trung bình toàn cửa sổ. JSON giữ các mẫu cách 60 frame cùng tổng số frame. Không đổi actor count hoặc bố trí xe để đo; xe vẫn di chuyển, nên số lượng từng variant/vị trí có thể khác giữa lượt.

| Kịch bản    |    FPS trước → sau | Draw calls trước → sau |  Tam giác trước → sau |
| ----------- | -----------------: | ---------------------: | --------------------: |
| Trung, ngày |     99,49 → 113,18 |        309,98 → 315,49 |     880.140 → 912.244 |
| Cao, ngày   |      87,86 → 93,05 |              336 → 342 | 1.080.123 → 1.141.585 |
| Trung, đêm  | **112,52 → 96,47** |        311,48 → 314,84 |     896.633 → 929.475 |

**Điểm chưa đạt:** lượt Trung ban đêm giảm FPS khoảng **14,3%**; chưa thể xác nhận AC “không tụt FPS ở phố đông”. Các lượt độc lập trước đó có dao động lớn cả hai chiều, nhưng không dùng điều đó để bỏ qua kết quả giảm này. Cần profiling bổ sung/cặp lặp dài hơn trước khi xác nhận nghiệm thu performance. Các lượt ngày không ghi giảm FPS. Số tam giác tăng là chủ đích để đổi khối tạm sang silhouette GLB chi tiết hơn.

Ảnh phố chụp **sau** cửa sổ benchmark, camera đi theo một ô tô đang chạy để thấy model và đèn. Góc chụp này khác góc đo cố định. Gallery/cận người lái là cảnh kiểm asset, không dùng để tính FPS.

- [Trước ban ngày](before-day-Trung-gpu.png) · [Sau ban ngày](after-day-Trung-gpu.png)
- [Trước ban đêm](before-night-Trung-gpu.png) · [Sau ban đêm, đèn hậu Bright](after-night-Trung-gpu.png)
- [Đủ chín mẫu trong cùng renderer](models-day.png)
- [Người lái bicycle](bicycle-rider.png) · [Người lái ebike](ebike-rider.png)

Harness tái lập có tại [measure.cjs](measure.cjs) và [checks.cjs](checks.cjs). Chạy từ gốc repo, sau khi hai dev server đã sẵn sàng và build các package nội bộ:

```powershell
$env:NPC_TOOLS = '<thu-muc-npm-prefix-co-playwright>'
node docs/handoff/city/npc-cars/measure.cjs before 3000 day Trung gpu
node docs/handoff/city/npc-cars/measure.cjs after 3002 day Trung gpu
node docs/handoff/city/npc-cars/measure.cjs pair day Cao
node docs/handoff/city/npc-cars/measure.cjs pair night Trung
node docs/handoff/city/npc-cars/checks.cjs
```

## Kiểm chứng và giới hạn

- `pnpm --filter @avoria/database exec prisma generate`: tạo generated client cho checkout; không migration, không truy cập/ghi DB.
- `pnpm -r --filter './packages/*' run build`: pass.
- `pnpm --filter @avoria/web build`: pass, xuất 31 trang tĩnh; còn cảnh báo có sẵn về `metadataBase` và `localStorage`.
- `pnpm typecheck`: pass toàn bộ 13 workspace sau khi generate Prisma Client/build package exports. Typecheck riêng game-client và web cũng pass sau các thay đổi loader/material.
- `pnpm exec vitest run packages/game-client/test/ambient-vehicles.spec.ts packages/game-client/test/hanoi-streaming.spec.ts packages/game-client/test/hanoi-geometry-build.spec.ts`: **18 test pass / 3 file**. Kiểm cả fallback, material unlit, transform quantized, gộp mesh, bánh và độ cao hông.
- `pnpm --filter @avoria/game-client --filter @avoria/web lint`: pass; script lint hiện là no-op.
- Changelog tiếng Việt đã thêm vào bản 09/12/2026. Chỉ thay render/asset, không thay mechanic nên không phát sinh cập nhật Notion 27.

[runtime-checks.json](runtime-checks.json): bốn kiểm tra pass — GLB bị trì hoãn vẫn vẽ phố với ba batch khối; tải lỗi giữ fallback mà không pageerror; mobile 375 × 812 chọn Thấp có **0 request GLB NPC** và không ambient group; WebGL2 nạp đủ 10 batch (7 ô tô, 2 xe hai bánh, 1 walker) và tiếp tục render.

Chưa đo trên điện thoại thật hoặc chạy riêng Intel UHD 770. Không thử Production vì phạm vi task yêu cầu lab Local. Các cảnh báo `THREE.Clock`, index count 0, thiếu position ở geometry rỗng cũng có trong baseline; không có pageerror trong các cửa sổ benchmark hợp lệ.

## File thay đổi và bước tiếp theo

- `packages/game-client/src/hanoi/`: `ambient-models.ts` giữ fallback và người lái; `ambient-vehicles.ts` gộp/instance GLB; `HanoiAmbient.tsx` chia instance theo mẫu; `NpcRideDrivers.tsx` tải tài xế khi có lệnh.
- `packages/game-client/src/hooks/use-ambient-vehicle-models.ts`: loader và cleanup tài nguyên; `packages/game-client/test/ambient-vehicles.spec.ts`: regression tests.
- `packages/assets-manifest/src/index.ts`: đường dẫn asset. `scripts/build-npc-vehicles.mjs` và `apps/web/public/models/vehicles/npc/`: pipeline/bản GLB dành cho NPC.
- `apps/web/src/lib/whats-new.ts`, `docs/engineering/STRUCTURE.md` và thư mục handoff này: changelog, bản đồ code, số đo và ảnh.

Không cần migration hoặc cấu hình server. Bước phụ thuộc tiếp theo là profile lượt ban đêm bằng các cặp ABBA dài hơn, tách CPU/GPU frame time để xử lý/xác nhận chênh lệch FPS trước khi chốt AC performance. Không tự đổi trạng thái task Notion.
