# Mũ Shipper Crab v2

Vỏ mũ nửa đầu rộng 300 mm, gồm 1.496 tam giác và 5 vật liệu. Vỏ ngoài cách ellipsoid sọ 12 mm theo các bán trục, thành mũ dày 7 mm. Quai dệt là dải phẳng rộng 13 mm, tạo đường cong từ trước tai qua má xuống khoá dưới cằm. Gốc trùng xương Head, trục glTF +Y hướng lên và +Z hướng ra trước. Game tô `MAT_CrabTint` theo bậc nghề.

Bốn preset gốc và hai trang phục áo dài có morph `HelmetHair`. Với tóc nữ, dải chuyển tiếp dài tối đa 90 mm từ hai bên xuống gáy ép chân tóc vào trong lòng mũ rồi trả dần về hình dáng cũ bằng smoothstep. Dải ngắn dần về phía trán để giữ dáng tóc mái và khuôn mặt. Các delta được lượng tử hoá trên lưới 1/8192 đơn vị, sau đó ghi dưới dạng sparse accessor với hai buffer view nén Meshopt. Dữ liệu Draco, UV, texture, skin và các buffer gốc được giữ nguyên. `PresetAvatar` đặt weight trên từng bản sao skeleton khi vào hoặc tan ca. URL có phiên bản mới cho cả hai thư mục `characters` và `outfits`.

## Ảnh duyệt

- [Bốn preset, mỗi preset ba góc](preset-fit.png) — trước, góc 3/4 và sau, render Blender ở tỷ lệ game.
- [Tóc nữ nhìn cận](female-hair-closeups.png) — Nữ 1 và Nữ 2 nhìn từ sau, góc 3/4 sau và bên. Phần tóc tiếp giáp vành nằm gọn dưới vỏ. Ở thấp hơn, đuôi tóc Nữ 1 và các lọn bob Nữ 2 nở dần theo kiểu tóc gốc.
- [Hai trang phục áo dài](aodai-fit.png) — trước, góc 3/4 và sau. Cả sáu mẫu qua phép kiểm đỉnh vượt ellipsoid ngoài ở vùng cao hơn đường vành 3 mm.
- [Đạp xe trong ca Crab](in-game-riding.png) và [sau khi tan ca](in-game-off-duty.png) — cùng avatar Áo Dài Nam trong `GameCanvas` ngoài phố trên web local. Fixture tạm gửi lệnh trạng thái ca qua game bridge. Trình duyệt ghi nhận weight đổi từ 1 về 0 và mũ rời khỏi scene.
- [NPC hành khách, ảnh vòng 1](npc-passenger.png) — đường `helmetOnly` gắn mũ Crab dưới nón lá vốn nằm chung trong model NPC. Hai mũ chồng nhau và chỉ thấy một phần vỏ Crab.

## Dựng lại

Chạy từ thư mục gốc repo trên PowerShell. Commit `0c1b38d7f4b9` chứa sáu GLB đầu vào và mũ cũ có texture decal gốc. Git xuất bản sao nguồn vào thư mục tạm để script có thể chạy lặp lại.

```powershell
$work = Join-Path $env:TEMP 'avoria-crab-helmet-v2'
$zip = Join-Path $work 'source.zip'
New-Item -ItemType Directory -Force $work | Out-Null
git archive --format=zip --output $zip 0c1b38d7f4b9 apps/web/public/models/characters apps/web/public/models/outfits apps/web/public/models/crab-helmet.glb
Expand-Archive -LiteralPath $zip -DestinationPath "$work/source" -Force
npm install --prefix "$work/tools" @gltf-transform/core@4.5.1 @gltf-transform/extensions@4.5.1 draco3dgltf@1.5.9 gl-matrix@3.4.4 meshoptimizer@1.1.1

$source = "$work/source/apps/web/public/models"
$blender = 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe'
node scripts/build-helmet-hair.mjs "$work/tools" "$source" apps/web/public/models
& $blender -b --factory-startup --python-exit-code 1 --python scripts/build-crab-helmet.py -- "$source/crab-helmet.glb" apps/web/public/models/crab-helmet.glb
& $blender -b --factory-startup --python-exit-code 1 --python scripts/review-crab-helmet.py -- "$work/render"
```

`scripts/shipper-helmet-fit.json` chứa ellipsoid và đường vành dùng chung. Script Node kiểm tra tọa độ gốc và delta sau khi giải nén. Script Blender dựng mũ kiểm tra mặt suy biến, cạnh kín của các bộ phận đặc và ngân sách tam giác. Script duyệt xuất 24 ảnh rời từ các GLB runtime.

## Dung lượng GLB

Các số trong bảng tính bằng byte. Vòng 1 dùng sparse accessor chưa nén Meshopt. Hai trang phục áo dài ở vòng 1 dùng file gốc.

| Preset     |       Gốc |    Vòng 1 |    Vòng 2 | Tăng so với gốc |
| ---------- | --------: | --------: | --------: | --------------: |
| Nam        | 1.467.628 | 1.737.392 | 1.567.376 |          99.748 |
| Nam 2      | 1.318.904 | 1.540.536 | 1.398.932 |          80.028 |
| Nữ         | 1.346.956 | 1.661.992 | 1.508.220 |         161.264 |
| Nữ 2       | 1.366.980 | 1.582.016 | 1.500.760 |         133.780 |
| Áo Dài Nam | 1.474.172 | 1.474.172 | 1.530.332 |          56.160 |
| Áo Dài Nữ  | 1.582.344 | 1.582.344 | 1.729.296 |         146.952 |

## Kiểm tra

- `pnpm --filter './packages/**' run build` và `pnpm --filter @avoria/web build` pass. Next.js báo cảnh báo `metadataBase` khi xuất trang tĩnh.
- `pnpm --filter @avoria/game-client typecheck` và `pnpm --filter @avoria/web typecheck` pass.
- `pnpm exec vitest run` với chín file kiểm thử Crab trong `packages/game-config/test`, `packages/domain/test` và `apps/web/test`. 44 test pass.
- WebGL2 với Áo Dài Nam và WebGPU với Áo Dài Nữ đều nạp GLB qua URL mới, hiện mũ và trả weight về 0 khi tan ca.
- Thay đổi chỉ liên quan đến hiển thị đồng phục nên không có migration, config cần publish hay sửa quy tắc trong Cẩm Nang Notion.
