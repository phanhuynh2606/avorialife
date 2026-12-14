# Dáng chạy Mixamo — 10/12/2026

Chỉ giữ video trong game và 4 GIF chạy tiêu biểu trong Git để kho mã không phình thêm khoảng 45 MB; các hình khác dựng lại bằng `review-server.mjs` và `pack-evidence.py`.

**Người dùng đã duyệt hình ngày 10/12/2026 và cho gộp.** Thay dáng chạy bị loại của `92227e11` bằng `apps/web/src/assests/models/anim/run.fbx`, dựa trên biến thể `moi` đã duyệt trong `tmp/run-approved/retarget4.py`. Walk trong GLB của `92227e11` được giữ nguyên từng byte; 12 clip ngoài ba gait cũng giữ nguyên byte. Đây là thay đổi hiển thị, không thay tốc độ hoặc luật gameplay.

## Kết quả

- `bake-run.py` căn hướng xương T-pose sang A-pose trước khi retarget. Không sửa bind pose, mesh, weight, chiều dài xương hoặc phụ kiện. Hips lấy dao động so với khung đầu, không lấy chiều cao rest FBX làm chiều cao nhân vật; runtime cân theo đế giày thật.
- Đùi mở 4,5° mỗi bên; cẳng chân nghiêng ngoài khoảng 1–3°. Bàn chân mở ngoài quanh 4°, giữ dao động nhỏ trong lúc vung. Runtime bù riêng theo trục bàn chân từng preset, dùng góc nghiêng ngang thay vì yaw vì mũi giày có lúc chúc qua phương thẳng đứng.
- Giảm biên độ vung trước/sau của đùi và cẳng chân **15%** để không phải kéo chậm dáng chạy. Clip nguồn vòng **0,7000 s**; sau cân nhịp theo đế giày và tốc độ controller **3,2 m/s**, vòng chạy thực tế **0,7894–0,8194 s**. Walk giữ **1,5 m/s**.
- Bàn tay khép hờ bằng trục ngón của chính từng preset, không dùng ngón FBX. Không sửa cổ tay. Chỉ áp vào run/chuyển sang walk; mixer fade về tư thế ngón gốc khi đổi dáng.
- `run_to_walk` được dựng lại từ run mới và walk hiện tại, lệch pha **+0,06** vòng để cùng chân trụ; dài **0,8267 s**, kết thúc đúng pose đầu walk. Fade và cách chọn pha theo tư thế chân giữ như trước.
- Bỏ `adjustRunningShoes` dành cho clip chạy nước rút cũ. Không phát kênh ToeBase của FBX để tránh bẻ giày; vẫn dùng đo đế thật để căn tiếp đất.
- `FOOTSTEP_PHASES.run` là **[0,33; 0,84]**, `RUN_LANDING_PHASE` lấy cùng mốc chân trái. URL mới: `/models/characters/anims.glb?v=jog-20261210-2`.

Shared `PresetAvatar` áp dụng cho người chơi chính và người chơi khác. NPC hiện phát clip từ GLB riêng qua `NpcModel`; thư viện đó không đổi. Không thay code gắn dụng cụ; `vault` và các clip cầm dụng cụ nằm trong 12 clip giữ nguyên byte.

## Hướng nhìn đứng/đi/chạy — `733126b3`

Đo trên bind pose riêng của cả bốn preset cho thấy run cúi thêm **17,66–17,94° so với walk**. Spine2 cũng đổ thêm khoảng **19,7°**, gần như đồng đều giữa các preset; sai khác mức đổ Shoulder giữa các preset khoảng **1°**. Lỗi chính là đầu chưa bù theo độ đổ thân của jog; không thấy một sai lệch Spine/Shoulder riêng ở các preset nữ cần sửa. Giữ nguyên toàn bộ track thân, vai, tay, ngón và chân đã duyệt.

Walk của Nữ 1 cũng vốn cúi khoảng **−18,3°** nên chỉ bù run về walk là chưa đủ. Quy tắc chung trong `avatar/gait-posture.ts`: nếu hướng nhìn walk trung bình thấp hơn **−5°**, chọn đích **−1,5°** cho cả idle, walk, run và run_to_walk; không hard-code preset. Idle cao hơn +10° cũng được đưa về hướng walk, nên Nam 1 idle từ +12,5° về khoảng +9°. Ba preset còn lại giữ nguyên dáng đi/chạy đã đạt.

Phần bù chia **60% Neck / 40% Head**, giữ độ đổ thân. Run_to_walk giảm bù theo trọng số blend gốc nhưng giữ phần nâng hướng nhìn chung, nên nối đúng run ở đầu và walk đã sửa ở cuối. Chỉ chuẩn bị clip một lần khi tải; không sửa tư thế mỗi frame. Không thay `anims.glb` nên giữ nguyên URL và SHA-256 asset; walk trong GLB vẫn nguyên byte, chỉ Neck/Head trong bản chuẩn bị runtime được bù.

| Preset |   Idle |   Walk |    Run | Run_to_walk |
| ------ | -----: | -----: | -----: | ----------: |
| Nữ 1   | −1,51° | −1,53° | −1,51° |      −1,55° |
| Nữ 2   | +2,42° | −1,15° | −1,13° |      −1,18° |
| Nam 1  | +8,97° | +8,95° | +8,97° |      +8,91° |
| Nam 2  | +4,43° | +0,84° | +0,86° |      +0,82° |

Góc trung bình hướng nhìn được quy đổi từ bind pose riêng, không dùng Euler xương. Tất cả nằm trong giới hạn **−6° đến +10°**; đầu run vẫn dao động khoảng **4–5°**. [Số đo Head/Neck/Spine/Shoulder trước và sau](head-posture.json).

Đã tự xem từng contact sheet trần cả đầu, thân, tay, chân ở **8 pha × 3 góc**: Nữ 1, đủ 4 dáng, Nữ 2, Nam 1, Nam 2. Mắt không bị tóc che do cúi gằm, cằm tách khỏi cổ, không thấy đứt cổ; thân vẫn đổ trước, tay/ngón/chân giữ dáng đã duyệt. Đã kiểm lại tóc/cổ áo Nữ 1 và áo mưa + mũ Shipper ở cả bốn dáng, không thấy lỗi xuyên mới rõ rệt tại các pha lấy mẫu. Thêm GIF đứng Nữ 1: sau · trước · bên.

Lượt kiểm tra cuối: **18/18 test avatar đạt** trong 5 file (`gait-lanes`, `gait-phase`, `raincoat-assets`, `running-hands`, `running-head`), typecheck game-client và web đạt. Test mới đã chạy trước sửa quy tắc hướng nhìn: thất bại Nữ 1 ở cả bốn dáng và Nam 1 idle +12,5°. Đối chứng `$env:HEAD_UNCORRECTED='1'; pnpm exec vitest run packages/game-client/test/running-head.spec.ts --testTimeout 30000 --maxWorkers 1` **thất bại 4/4** trên clip thô `ae434f04`. Test còn chặn thay track ngoài Neck/Head và mọi clip ngoài locomotion, nối đúng pha ở hai đầu transition và bước xoay đầu quá lớn ở biên. Theo chỉ đạo mới, đã chạy **một lần** build game-client và web sau sửa cuối: đạt, xuất **31 trang**; không chạy lại toàn bộ test.

## Hình đối chiếu main / mới

**Main (`65d6f495`) bên trái, bản mới bên phải**, cùng camera và thời gian thực. Đây là scene review dùng model runtime, WebGPURenderer/WebGL2 và hàm chuẩn bị clip trích trực tiếp từ runtime hai bản. Góc sau dùng khoảng cách 5,5 m, tâm 1,6 m, polar 1,35, FOV 35°. Mỗi GIF có 32 khung; độ trễ lượng tử theo 10 ms. Hai bản khác nhịp, nên mép vòng GIF bên main có thể cắt giữa vòng; không dùng mép đó để đánh giá chuyển clip.

**Trong game thật, bản production `733126b3`:** [WebM 5,35 giây](play-jog.webm) · GIF. Đã quay lại sau sửa hướng đầu, ghi Canvas `/play` trong Orca; chế độ khách không có chọn preset nên dùng Nam 1 như yêu cầu. Request `/v1/` được stub trả 401 trước khi app chạy, không truy cập tài khoản. Chuỗi bàn phím tự động: đứng → W đi → Shift chạy → thả Shift chuyển sang đi → Shift + Space nhảy khi chạy → đứng. Video ghi trực tiếp bằng `captureStream`/MediaRecorder; GIF lấy 64 khung giải mã từ video ở 12 fps, không điều khiển mixer hay sửa tư thế. Canvas dùng adaptive resolution **531×398**; video không có âm thanh. Canvas của tab nền đã khởi tạo đúng sau khi đặt viewport 1000×750; không dùng preview dev bị kẹt làm bằng chứng. Đã tự xem các khung chạy/chuyển/nhảy; đóng mọi tab/server sau quay.

| Preset | Đi bộ                                                                                               | Chạy                                                                                             | Chuyển chạy → đi                                                                                                         |
| ------ | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Nữ 1   | Sau · Trước · Bên | [Sau](female_01-run-rear.gif) · Trước · [Bên](female_01-run-side.gif) | Sau · Trước · Bên |
| Nữ 2   | Sau · Trước · Bên | Sau · Trước · Bên | Sau · Trước · Bên |
| Nam 1  | Sau · Trước · Bên       | [Sau](male_01-run-rear.gif) · Trước · [Bên](male_01-run-side.gif)       | Sau · Trước · Bên       |
| Nam 2  | Sau · Trước · Bên       | Sau · Trước · Bên       | Sau · Trước · Bên       |

![Chạy Nữ 1, main/mới nhìn sau](female_01-run-rear.gif)

Áo mưa + mũ Shipper ở 4 pha mỗi gait, góc trước/bên: Nữ 1, Nữ 2, Nam 1, Nam 2. Đã xem bốn contact sheet: không thấy lỗi xuyên mới rõ rệt ở các pha lấy mẫu; tay/lớp áo vốn có vẫn lộ ở một số pha đi. Đây là kiểm tra bằng ảnh, không chứng minh mọi vertex/mọi thời điểm đều không giao cắt.

## Số đo bản mới

Đơn vị cm, trừ góc và thời lượng. Đo **241 mẫu/clip/preset**, dùng mesh runtime giải nén, sau chuẩn bị clip như game. Khoảng hở lấy minX giày trái − maxX giày phải khi hai khoảng Z giày giao nhau; đo toàn bộ vertex có tổng weight Foot/ToeBase >0,9. Trượt là dịch chuyển ngang ròng của tâm giày trong hệ mặt đất tiến 3,2 m/s, giữa pha tiếp đất +0,05 và +0,11 vòng; đây là cửa sổ giữa pha trụ, không phải sai số tiếp xúc toàn bộ gót/mũi giày trên địa hình.

| Preset | Vòng chạy (s) | Hở giày chạy tối thiểu | Trượt chạy trái/phải | Hở giày chuyển tối thiểu |
| ------ | ------------: | ---------------------: | -------------------: | -----------------------: |
| Nữ 1   |        0,7894 |                   6,34 |          0,67 / 0,62 |                     4,10 |
| Nữ 2   |        0,8101 |                   7,83 |          0,65 / 0,54 |                     8,16 |
| Nam 1  |        0,8069 |                   6,78 |          0,92 / 0,28 |                     7,73 |
| Nam 2  |        0,8194 |                   2,98 |          1,15 / 0,37 |                     3,57 |

Góc nghiêng ngoài cẳng chân nhỏ nhất trái/phải **0,98° / 1,14°**. Bàn chân dao động khoảng **1,98–4,09°** theo độ chúc của chân vung, không chụm vào trong; test chặn góc bị khóa cứng. Walk giữ số đo trước: hở **6,46–11,14 cm**, trượt **0,94–3,71 cm**. Dữ liệu: [main](measurements-baseline.json), [mới](measurements-after.json), [toàn vẹn asset](asset-integrity.json).

## Tái tạo

Không có nguồn Meshy gốc ngoài repo trên máy này. Bản sửa trực tiếp dùng rig `male_01.glb`, FBX có sẵn và thư viện trước và sau `65d6f495`. Commit trung gian `92227e11` không có trên `main`; dựng lại theo các lệnh dưới cho cùng chuyển động nhưng hash file khác, vì bản trung gian còn chứa clip chạy đã loại:

```powershell
git cat-file blob 65d6f495^:apps/web/public/models/characters/anims.glb > source.glb   # chạy trong Git Bash, PowerShell 5.1 làm hỏng file nhị phân
git cat-file blob 65d6f495:apps/web/public/models/characters/anims.glb > before.glb
node scripts/soften-gaits.mjs source.glb before.glb tmp/run-approved/before.glb
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b --factory-startup --python-exit-code 1 -P scripts/bake-run.py -- apps/web/public/models/characters/male_01.glb apps/web/src/assests/models/anim/run.fbx tmp/run-approved/run.glb
node scripts/replace-run.mjs tmp/run-approved/before.glb tmp/run-approved/run.glb apps/web/public/models/characters/anims.glb
```

`build-anim-library.py` chế độ đầy đủ dùng cùng hai script này sau khi sửa walk; không còn sửa dáng chạy Meshy bị loại. `replace-run.mjs` chỉ thay hai animation và thêm accessor mới; assert toàn bộ binary cũ giữ nguyên. Không lấy thư viện đã ghép làm input khi kiểm hash tái tạo, để tránh thêm lại buffer không còn dùng.

Quay lại: `node docs/handoff/client/gait-softness/review-server.mjs` mở cổng **39823**; mở bằng Orca, đợi `window.ready`, gọi `window.review.capture(preset, clip)` và `window.review.gear(preset)`. `pack-evidence.py` dùng ảnh trong `tmp/gait-softness/frames` và JSON trong `tmp/gait-softness/after`, tạo 36 GIF/4 contact sheet rồi assert walk +12 clip không đổi so với `92227e11`. Đóng tab/server sau khi xong.

## Kiểm tra và giới hạn

- `gait-lanes.spec.ts`: bốn preset đạt; kiểm hở mesh giày, đầu gối, đường cong vung chân, trượt chân trụ, góc nghiêng ngoài cẳng chân/bàn chân và fade idle → walk → run → transition → walk → idle ở bốn pha nguồn.
- `running-hands.spec.ts`: bốn preset đạt; đầu ngón thu về gần bàn tay và quaternion cổ tay không thay đổi.
- `pnpm typecheck`: đạt toàn workspace.
- `pnpm exec vitest run apps/web packages --testTimeout 30000 --maxWorkers 4`: **155 file/1.118 test đạt, 2 test timeout** (Caro mô phỏng 50 seed ở 30 s; Cờ Thú mô phỏng 20 seed ở 60 s), tổng 190,81 s. Không sửa hai bộ mô phỏng ngoài phạm vi. Sau bổ sung dao động góc vung cuối, chạy lại riêng `gait-lanes.spec.ts`: **4/4 đạt**, 24,07 s.
- `pnpm --filter @avoria/game-client build` và `pnpm -C apps/web build`: đạt; Next.js 16.4.6 xuất đủ **31 trang**. Cảnh báo sẵn có về `metadataBase` dùng localhost.
- `prettier` các script JS, test và công cụ/tài liệu review, `git diff --check`, `pack-evidence.py`: đạt. Dựng lại asset từ cùng nguồn cho SHA-256 trùng bản runtime. Lint game-client/web hiện là script `process.exit(0)`, không tính là kiểm lint thật.
- `python -m py_compile scripts/bake-run.py scripts/build-anim-library.py`: đạt. Blender 5.3.0 bake skeleton-only, không xuất mesh.
- Bộ duyệt tự động chặn lệnh mở Chrome headless với thông báo **“blocked by policy”**. Không thử mở Chrome bằng đường khác. Bản build mới đã vẽ được `/play` trong Orca và đã quay video thật như trên; chưa kiểm Chrome ngoài Orca.

Không migration hay thay ConfigDomain. Không đổi cơ chế gameplay nên **không cần sửa Notion 27**; giữ một dòng nhật ký tiếng Việt. Chưa xác minh WebGPU thật, mobile, địa hình dốc, multiplayer trực tiếp hoặc nghe đồng bộ tiếng bước chân. Việc còn lại trước khi gộp: người dùng duyệt GIF/video trong game; kiểm Chrome ngoài Orca nếu cần. Task Notion chưa được đánh dấu Done.
