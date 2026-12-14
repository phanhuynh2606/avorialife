# Kiểm tra animation nhân vật — bản bàn giao 10/12/2026

## Hiện trạng và cách xử lý

Theo brief cuối `tmp/user-report/brief-v3.md`, giữ nguyên clip vault gốc có lộn người. Lỗi cần sửa ở vault là chân đáp sát rào; không đổi pose, nhịp hoặc độ cao clip.

- `scripts/build-anim-library.py`: bỏ toàn bộ bake IK chân và hàm tạo vault mới của các lần trước. Bắt đầu từ gait gốc, xoay UpLeg khi cổ chân vào trong vệt riêng; walk dùng vệt ±0,115 m ở source, run/run_to_walk ±0,076 m. Giữ keyframe đầu gối, nhịp, thời lượng và pha tiếp đất; assert góc chỉnh đùi dưới 9°. Chỉnh hướng bàn chân, giữ heel lift.
- `avatar/PresetAvatar.tsx`: dùng lại phép đo mặt đế theo mesh từng preset vốn có cho chạy. Với walk, loại yaw/roll lệch ngang trong pha vung, giữ pitch; pha chân trụ căn mặt đế phẳng và mũi giày theo hướng đi. Pha đặt chân/rời đất blend mềm, không khóa chân bằng IK. `FOOTSTEP_PHASES` chỉ được export để dùng chung, giá trị không đổi.
- `packages/game-config/src/player-vault.ts`: điểm đáp xa thêm **0,5 m** sau vị trí trống đầu tiên. Kiểm tra toàn bộ phần đường thêm theo bước collision hiện có; nếu có vật cản hoặc vượt biên thì từ chối vault. Cập nhật crossing theo tổng khoảng cách mới, để điểm vượt vẫn nằm trên vật cản thật. Client và realtime dùng cùng hàm.
- `use-foot-animation.ts`, `VaultHand.tsx`: khôi phục quỹ đạo/hand IK gốc; chỉ giữ phần sửa momentum nhảy đi bộ. Đứng nhảy 0 m, đi bộ nhảy 0,8325 m, chạy nhảy 1,776 m theo phép đo controller lần đầu; logic này không đổi trong lần sửa cuối.
- `anims.glb`: đủ 15 clip, không chứa mesh/material/texture. So sánh dữ liệu từng track với bản gốc: **12 clip ngoài ba gait, bao gồm vault, sai khác tối đa 0**; tên, timeline và số track giữ nguyên. Vault vẫn 1,6 giây và playback rate 0,85. Không sửa body GLB, mesh, weights, bone names hoặc rest pose.

## Skills đã áp dụng

Plugin **Blender Agent Skills**, bản 1.4.3 tại `C:/Users/HuynhPhan/.codex/plugins/cache/blender-agent-skills/blender-agent-skills/1.4.3/skills/`:

| Skill | Bước áp dụng |
| --- | --- |
| `blender-core` | Kiểm môi trường Blender 5.3, MCP/Bridge và CLI headless, cập nhật dependency graph trước khi đọc pose. |
| `blender-animation` | Sửa quaternion key của gait qua action slot/channelbag, giữ nhịp, timeline và key đầu gối; không sửa vault gốc. |
| `blender-character-rigging` | Kiểm chuỗi UpLeg–Leg–Foot, giới hạn góc, giữ armature/rest pose/weights; không skin lại hay thêm IK rig. |
| `blender-export-pipelines` | Xuất GLB chỉ skeleton bằng ACTIONS, không resample clip; parse lại GLB và so track trước/sau. |
| `blender-asset-qa` | Kiểm phạm vi asset và ảnh biến dạng/tiếp đất; kiểm finite key, số action và dữ liệu xuất. Script mesh QA trả `no mesh objects to check` với skeleton-only asset, nên không ghi nhận mesh QA là pass; topology/material/triangle checks không áp dụng (0 triangles xuất), body không đổi. Chi tiết `blender-asset-qa.json` trong thư mục bằng chứng. |
| `.agents/skills/avoria-avatar-pipeline` | Kiểm thư viện dùng chung, shoe offsets, bốn preset và consumer runtime. |
| `.agents/skills/qa-review` + Orca browser | Đối chiếu ảnh thực tế trong scene vườn, camera người chơi/chính diện/bên cạnh, kiểm chân trụ và điểm đáp. |

Không dùng Build 3D Game Rooms. Bản `.blend` sửa trực tiếp bằng MCP lưu trong thư mục bằng chứng; GLB runtime tái tạo từ cùng hàm trong script qua CLI.

## Kiểm tra đã chạy

- `pnpm exec vitest run packages/game-client/test/gait-lanes.spec.ts packages/game-client/test/walk-shoes.spec.ts packages/game-client/test/vault-motion.spec.ts packages/game-client/test/vault-hand.spec.ts packages/game-client/test/foot-animation.spec.ts packages/game-config/test/player-vault.spec.ts`: **17 pass**. Test gait lấy 240 mẫu/clip/preset; test mặt đế dùng skinned shoe mesh để xác nhận chân trụ phẳng nhưng heel pitch còn ở toe-off; test planner kiểm khoảng trống mới và vật cản sau rào.
- `pnpm exec vitest run packages/game-config/test packages/game-client/test`: **565 pass, 1 fail**, 90/91 file pass. Fail có sẵn `raincoat-assets.spec.ts:39`: `raincoats.glb` 4.852 triangles so với budget 4.000; không sửa asset/test đó.
- `pnpm exec vitest run apps/realtime/test/gateway.spec.ts -t 'chỉ chấp nhận đích vượt rào'`: **1 pass, 46 skipped**; server chấp nhận đúng điểm đáp map mới và từ chối điểm spoof. Trước đó checkout thiếu Prisma Client/dist; đã chạy `pnpm -C packages/database prisma:generate` và `pnpm --filter '@avoria/database...' build` thành công, không truy cập hoặc sửa database.
- `pnpm -C packages/game-client exec tsc -b --force`: pass; đã xóa instrumentation bằng rebuild và khôi phục lab source.
- `pnpm --filter @avoria/game-client typecheck`, `pnpm --filter @avoria/game-config typecheck`: pass.
- `pnpm -C apps/web build`: pass, 31 trang; có warning môi trường `metadataBase`, `localStorage` như trước.
- `pnpm -C apps/web typecheck`: pass; Prettier năm file test thay đổi và `git diff --check`: pass.
- Lint game-client/web: pass, nhưng script hiện chỉ gọi `process.exit(0)`.

## Ảnh trước/sau trong game

Thư mục: `C:/Users/HuynhPhan/AppData/Local/Temp/avoria-animation-review-v3/`.

- Đi bộ chính diện: `walk-front-before-after.png`; GIF `before-female_01-walk-front.gif`, `after-female_01-walk-front.gif`.
- Cận bàn chân: `walk-feet-before-after.png`, crop cùng camera game tại frame 16, 40, 64, 96, 112; không đổi pose hoặc góc máy khi ghép.
- Khoảng ngang tâm giày nhỏ nhất trong 125 frame đi bộ: female_01 **18,64 cm**, female_02 **18,77 cm**, male_01 **22,34 cm**, male_02 **20,43 cm**; đo vertex vùng đế từng giày, không chỉ khoảng cách cổ chân. Mặt đế giữa pha trụ đo từ nhóm vertex đáy: nữ áo tím lệch tối đa **2,08°**; preset khác khoảng **0,59–4,54°** tùy độ cong mesh. Đây là mặt phẳng xấp xỉ; không khẳng định mọi vertex trên đế cong đồng phẳng.
- Vault ngang rào, frame đáp: `vault-before-after.png`; GIF `before-female_01-fence-east-side.gif`, `after-female_01-fence-east-side.gif`.
- Có camera người chơi (`game`), góc bên (`side`), và ba hướng vault còn lại (`west`, `north`, `south`), cùng PNG contact sheet và JSON frame/plan/vertex measurement.
- Before walk là bản v2 bị loại; before vault là clip gốc với điểm đáp cũ, để so đúng lỗi chân đáp sát cọc. Các GIF dùng cùng bước thời gian 1/60 giây, mỗi ảnh cách 8 frame; không dùng GIF để đo FPS.
- Vị trí: đi thẳng từ `(0,9)` trên lối đất; vault từ `(0.5,5)` hướng +X, `(2.5,5)` hướng −X, `(5,-0.5)` hướng −Z, `(5,-2.5)` hướng +Z. Điểm đáp mới tương ứng `(2.3,5)`, `(0.7,5)`, `(5,-2.3)`, `(5,-0.7)`, đều xa hơn cũ 0,5 m và walkable.
- Nhân vật nữ áo tím: bốn hướng đều không còn vertex giày/cẳng chân trong dải ±10 cm quanh rào ở frame đáp **88–120**. Clip gốc vẫn có giao cắt ở nhịp lộn sớm (khoảng frame 35–41); giữ nguyên theo yêu cầu không thay clip, không khẳng định toàn bộ vault hết giao cắt.
- `source-corrected.blend`: gait chỉnh bằng MCP; `blender-asset-qa.json`: phạm vi QA animation-only. Bằng chứng nhảy giữ momentum ở thư mục `avoria-animation-review/` lân cận.

## Tái tạo asset

```powershell
$env:MESHY_IDLE = 'D:/Project/game/Assest/nhanvat/Meshy_AI_Blue_Tee_Boy_20261122_animated_mixamo_Idle_9.glb'
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b --factory-startup --python-exit-code 1 --python scripts/build-anim-library.py -- 'D:/Project/game/Assest/nhanvat/character_male_02_game.glb' '<thu-muc-tam>' male_02
Copy-Item '<thu-muc-tam>/anims.glb' apps/web/public/models/characters/anims.glb
```

Chỉ copy thư viện animation, giữ body runtime đã nén. Nguồn Meshy ngoài repo có sẵn trên máy người dùng.

## Đồng bộ tài liệu và giới hạn

Đã cập nhật Notion [27 — Cẩm Nang Gameplay](https://app.notion.com/p/415c49753825815fba9cd72f8c7b6845), mục Thành Phố & Di Chuyển: nhảy đi bộ giữ đà, điểm đáp thêm 0,5 m và từ chối khi phần đường thêm bị chặn. Có dòng tiếng Việt trong `whats-new.ts`, cập nhật `STRUCTURE.md`. Không migration, không thay ConfigDomain, không push/merge/deploy.

QA dùng headless WebGL2 với scene farm/controller/mixer thật tại `/lab/city`, query và instrumentation tạm để stepping. Chưa kiểm tra WebGPU, mobile, Production hoặc mọi ghế/vật cản thấp. Không thay geometry/weights để xử lý các giới hạn clip gốc. Verdict: đạt phạm vi brief v3 về đi bộ và điểm đáp; giao cắt ở nhịp lộn sớm của clip gốc vẫn giữ theo yêu cầu.
