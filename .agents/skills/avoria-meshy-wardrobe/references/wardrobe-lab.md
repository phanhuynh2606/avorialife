# Cách thay đồ và kiểm chứng trong Avoria Lab

## Phân biệt đồ rời, đầm liền và Preset

Ghi loại món khi bàn giao từ Blender. Giữ cách phân biệt này ở Lab và khi chuyển vào game để người chơi biết họ đang thay một món hay áp dụng cả bộ.

| Loại                  | Ví dụ                                          | Hành vi cần kiểm tra                                                                                                                                 |
| --------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Đồ rời một slot       | Cardigan, chân váy xếp ly, hài Sao Mai         | Đổi riêng từng món, giữ các slot và màu khác. Chân váy thuộc `bottom`, hài thuộc `shoes`.                                                            |
| Đồ rời chiếm hai slot | Đầm Ngân Hà (`Dress_Galaxy`)                   | Mặc một lần, tạm ẩn `top` và `bottom` cùng lớp lót và mask tương ứng. Giữ các lựa chọn bên dưới. Tháo đầm khôi phục đồ cũ. Tóc và giày thay độc lập. |
| Preset phối đồ        | Áo dài Mai Xuân, quần lụa, hài, tóc búi và mấn | Áp dụng tổ hợp các món và màu đã chọn. Sau đó vẫn đổi từng món. Phân biệt với preset nhân vật nguyên khối cũ có trang phục dính vào thân.            |

Ở mốc thử Blender 21/12/2026, `WardrobeLab.tsx` mới có bốn slot `hair`, `top`, `bottom`, `shoes`. Trước khi chuyển, kiểm tra lại code và thống nhất cách biểu diễn món chiếm hai slot, phụ kiện và Preset. Đừng gán đầm thành hai món độc lập hay gộp giày vào mesh đầm. Thử mặc đầm trên bộ rời, đổi giày, tháo đầm và kiểm tra màu, mask, lớp lót, độ cao đế và chuyển động. Kiểm tra lại sau khi áp dụng Preset nếu đã hỗ trợ.

Trong Blender, giữ một mesh riêng cho mỗi phụ kiện. Gắn gọng kính và miện theo đầu. Với ghim áo, cho dây trang trí bám theo weight dọc ve áo để tránh chìm vào vải khi giơ tay. Ghi rõ tóc hoặc áo tương thích và thử đổi qua lại cả hai Preset để kiểm tra màu. Hài Sao Mai (`Shoes_Stardust`, tên cũ trong file v3 là Guốc Sao Mai) hở gót, dùng với Mai Xuân. Bản v4 thử giày kín gót Dạ Tinh (`Shoes_Celeste`) cho Ngân Hà. Hai đôi dùng chung độ dốc bàn chân, mỗi đôi có đường bù đế riêng.

## Xác định base thật trước khi thao tác

Mỗi base sở hữu danh tính nhân vật, cơ thể, bộ xương và các vùng da. Tóc, áo, quần, giày dép là các slot thay được. Màu tóc là tùy chọn của tóc. Một bộ phối là tổ hợp các lựa chọn, không cần tạo thêm nhân vật.

Chạy lệnh từ gốc repo. Khi đổi máy, có thể kiểm tra ngay các GLB đã có sau khi cài dependencies. Để chỉnh sửa hoặc xuất lại, cần chuyển riêng file Blender và các tài nguyên ngoài repo. Đối chiếu đường dẫn với máy hiện tại.

| Thành phần  | Vị trí hoặc trạng thái                                                                                                                                                           |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nguồn nam   | `LatestFile/avoria-tu-do-nam.blend` ngoài repo, rig `SmartRigArmature`, thân `Body_*`. Xem mục File gốc và món dùng chung                                                        |
| Nguồn nữ    | `LatestFile/avoria-tu-do-nu.blend` ngoài repo, rig `SmartRigArmature`, thân `Base_Female`. `female_01.glb` và `female_02.glb` trong thư mục characters là preset nguyên khối cũ. |
| Web Lab     | `apps/web/src/app/lab/wardrobe/WardrobeLab.tsx`, route `/lab/wardrobe`, thư mục GLB `apps/web/public/models/characters/wardrobe/`                                                |
| Export      | `scripts/export-wardrobe.py` đang chọn item theo danh sách và ghi `base-male.glb`. Đọc lại trước khi dùng cho rig hoặc base khác                                                 |
| Chuyển động | `apps/web/public/models/characters/anims.glb` cung cấp clip. `male_01.glb` là tham chiếu retarget của Lab ở mốc này                                                              |

### Nguồn chưa nằm trong `LatestFile`

Kiểm ngày 24/12/2026: áo mưa chỉ có ở `game-v3/ao-mua-20261223` (dựng bằng `coat.py`), và bản nam trong `LatestFile` lưu trước lần nới vạt áo dài Hạc Vân (`nam-hac.blend` cùng thư mục). Đối chiếu trước khi xuất lại áo dài nam, tránh đưa lỗi cũ trở lại. Không xóa `ao-mua-20261223` khi dọn ổ.

### File gốc và món dùng chung

`LatestFile` nằm trong `../Assest/nhanvat/Base_Preview/Base_v2/game-v3/` và chỉ chứa bản đã kiểm, mỗi nhân vật một file kèm toàn bộ tủ đồ:

- `avoria-tu-do-nam.blend` và `avoria-tu-do-nu.blend` là nguồn để sửa tiếp và xuất Lab.
- `avoria-tu-do-xem-chung.blend` chỉ để xem hai bộ phối nam nữ, không dùng để xuất.

Dựng và thử ở thư mục làm việc riêng. Khi đạt thì chuyển bản trước vào `../luu-tru` rồi thay file cùng tên. Không thêm hậu tố phiên bản trong `LatestFile`. File `avoria-male.blend` ở thư mục cha là nguồn của GLB Lab ngày 20/12/2026, chỉ giữ để đối chiếu.

Món dùng chung là **một mã món với hai bản fit**. Người chơi thấy một món, game nạp GLB theo base đang mặc. Tên object trùng nhau ở hai file, còn số trên rig thì khác:

| Object             | Slot     | Số nam | Số nữ |
| ------------------ | -------- | ------ | ----- |
| `Tee`              | Áo       | 1      | 1     |
| `Polo`             | Áo       | 6      | 2     |
| `Tee_Base`         | Áo       | 7      | 3     |
| `Blazer`           | Áo       | 4      | 4     |
| `Bomber`           | Áo       | 5      | 5     |
| `Sweatshirt`       | Áo       | 2      | 8     |
| `Hoodie`           | Áo       | 3      | 9     |
| `Shorts`           | Quần     | 1      | 1     |
| `Cargo`            | Quần     | 3      | 2     |
| `Joggers`          | Quần     | 2      | 5     |
| `Trousers`         | Quần     | 4      | 6     |
| `Sneaker_Runner`   | Giày dép | 6      | 1     |
| `Sandals`          | Giày dép | 1      | 4     |
| `Sandals-flipflop` | Giày dép | 2      | 5     |
| `Sneakers`         | Giày dép | 3      | 6     |
| `Oxford`           | Giày dép | 4      | 7     |
| `Sneaker_High`     | Giày dép | 5      | 8     |
| `Sneaker_SlipOn`   | Giày dép | 7      | 9     |
| `Sneaker_Court`    | Giày dép | 8      | 10    |

`Glasses_Luna` cũng dùng chung. Khi thêm món chung, fit lại từ bản đã có và giữ topology, UV, material, tên và ô nhuộm. `Blazer`, `Bomber`, `Tee_Base` là ngoại lệ có lưới riêng cho từng base. Mẫu cách làm là `nu11-fit.py`, `nu11-clear.py` và `nu11-scan.py` trong `wardrobe-20261220-1618`.

Đo va chạm bằng dáng của game, không dùng tư thế tự dựng. `game22-pose.py` cung cấp các dáng, `game22-scan.py -- <Áo> core` quét áo với quần ở những dáng hay gặp. Dáng ngồi lấy theo `createNpcPoseClips` trong `packages/game-client/src/npc-animation.ts`. Clip `sit` trong `anims.glb` mà Lab đang phát không phải dáng ngồi của game. Hầu hết áo thân ngắn có shape key `Ngồi · Left/Right` chạy theo góc đùi bằng driver Blender. GLB không mang driver, nên khi đưa vào Lab và game phải tự đặt giá trị morph theo góc xương `UpLeg`.

1. Xác định checkout đang chạy, tìm code, file nguồn và bản runtime. Đối chiếu `SLOTS`, `initialItem`, `Item`, `Avatar`, `DYE_GAIN` và hàm `asset` với exporter. Kiểm tra mesh `Body_*`, Armature, driver và cách ẩn da. Mã hiển thị tiếng Việt, tên object Blender và tên file GLB có thể khác nhau.
2. Chọn đúng cặp **mã base + mã món**. Nếu mới có một base thì chỉ báo đạt trên base đó. Với bản nữ tương lai, yêu cầu một base có vùng da thay được và rig đã xác nhận. Xuất thử vào thư mục riêng, xác minh code chọn đúng base, đường dẫn và biến thể món. Không chạy exporter đang ghi cứng tên nam vào thư mục chứa bản nam khi xuất nữ. Không tự suy diễn URL hoặc quy ước file nữ.
3. Ghi lại một dòng cho mỗi bản fit trong ghi chú ngoài repo. Dùng cùng mã thiết kế cho các bản fit của cùng một món. Ví dụ các cột có ích

| Mã thiết kế | Slot | Base      | GLB gốc / task   | File Blender + object           | GLB đã fit | Mask / morph        | Kết quả và ảnh                    |
| ----------- | ---- | --------- | ---------------- | ------------------------------- | ---------- | ------------------- | --------------------------------- |
| bomber      | top  | base-male | bomber-meshy.glb | avoria-tu-do-nam.blend / Bomber | bomber.glb | tay dài, BomberNeck | Điền kết quả thực tế của lần chạy |

## Thêm, thay hoặc tháo một món

- **Chỉ mặc thử** — chọn nút trên UI, hoặc dùng mã trong query như `/lab/wardrobe?hair=hair-original&top=bomber&bottom=cargo&shoes=sneakers&clip=driving`. Mở lại với `&t=0.45` để dừng ở 45% clip. `?top=` tháo áo nếu option trống còn được hỗ trợ. Xác nhận nút active và tên mesh thực tế, vì mã sai có thể rơi về mặc định. Không cần sửa source khi món đã có.
- **Thêm món mới** — tạo bản fit mới trong file làm việc. Tìm đúng property và cập nhật lựa chọn, giới hạn, mô tả, driver ẩn/hiện của slot. Ở bản nam hiện có, `01 Tóc`, `02 Nhuộm tóc`, `03 Màu tóc`, `04 Áo`, `05 Quần`, `06 Giày dép` nằm trên rig. Giữ số cũ để các lựa chọn khác tiếp tục hoạt động. Thêm object vào `items` và quy tắc tên trong exporter nếu cần. Khai đúng stem GLB trong `SLOTS[slot].options`, giữ mặc định trừ khi có yêu cầu đổi.
- **Thay mẫu cũ** — ưu tiên giữ mã, slot, đường dẫn, bone names, material/driver và lựa chọn đang lưu. So sánh trước và sau, thay đúng file đã đạt, cập nhật phiên bản URL theo cơ chế hiện có nếu cache giữ mẫu cũ. Nếu chỉ đổi màu bằng chức năng nhuộm hiện có thì dùng màu, tránh nhân bản GLB.
- **Che da** — đọc điều kiện Blender và Web cùng lúc. Ở mốc hiện tại `tee` riêng cho tay ngắn, `shorts` riêng cho quần ngắn. Món ngắn mới phải vào đúng nhánh. Tay dài giữ `Body_Hand`, tay ngắn giữ `Body_Sleeve` và `Body_Forearm`. Quần dài giữ `Body_Ankle`, quần ngắn lộ `Body_Thigh` và `Body_Shin`. Khi tháo phải khôi phục vùng gốc. Chỉ bật `BomberNeck` cho mẫu tương thích. Xem thêm `lift` theo đế giày, độ hở chân và gain nhuộm tóc.
- **Đổi base** — chỉ đổi sang biến thể đã xác nhận cho base đích. Kiểm tra trang phục, màu tóc, skeleton, chiều cao chân, mask và morph sau khi đổi qua lại. Món thiếu bản fit phải được báo rõ. Không tự quyết định hành vi mua bán hoặc lưu trang phục.

## Xuất và kiểm tra offline

Chỉ xuất khi đã xác nhận đúng bản làm việc. Một exporter dùng cho cả nam và nữ, tự nhận thân và đọc danh sách món từ driver ẩn/hiện, ghi lại toàn bộ danh sách. Xuất ra thư mục tạm rồi chép sang, vì ghi thẳng vào `public` khi dev server đang chạy có thể đứt giữa chừng do file bị giữ. Thay `$blend` và `$blender` theo vị trí thực trên máy.

```powershell
$blend = (Resolve-Path -LiteralPath '../Assest/nhanvat/Base_Preview/Base_v2/game-v3/LatestFile/avoria-tu-do-nam.blend' -ErrorAction Stop).Path
$blender = Join-Path $env:ProgramFiles 'Blender Foundation/Blender 5.3/blender.exe'
if (-not (Test-Path -LiteralPath $blender -PathType Leaf)) { throw 'Đặt $blender theo đường dẫn Blender trên máy' }
$out = Join-Path $env:TEMP ('wardrobe-' + [guid]::NewGuid().ToString('N'))
& $blender -b --factory-startup $blend --python-exit-code 1 -P scripts/export-wardrobe.py -- $out
if ($LASTEXITCODE -ne 0) { throw 'Xuất GLB thất bại' }
```

Kiểm lại các mesh, UV, skin, thứ tự xương, inverse bind, số ảnh, primitive và dung lượng GLB. Không đóng gói action vào từng món. Giữ bản nguồn chất lượng cao riêng. Đối với Lab này, WebP 1K và Draco là cấu hình đã dùng cho áo có texture. Đo sau xuất, tránh tăng draw call để chữa lỗi UV. So sánh danh sách đầu ra với file đang dùng và chỉ cập nhật phần được yêu cầu.

Công cụ [check-wardrobe.py](../scripts/check-wardrobe.py) cần Python có Playwright (`python -m pip install playwright` trong môi trường Python đang dùng), Google Chrome và Three.js của `apps/web` (`pnpm install --frozen-lockfile` tại gốc repo). Nó đọc file local qua route nội bộ của Playwright. Có thể kiểm tra GLB hiện có mà không cần mở Blender, chạy dev server hay gọi Meshy.

```powershell
$check = '.agents/skills/avoria-meshy-wardrobe/scripts/check-wardrobe.py'
$models = 'apps/web/public/models/characters/wardrobe'
python -X utf8 $check "$models/nam/bomber.glb" --base "$models/nam/base.glb" --shoulders
```

Với file vừa xuất thay `$models` bằng `$out`. Truyền `--base` trỏ đúng GLB thân người. Bỏ `--shoulders` để quét toàn món. Vùng vai định sẵn chỉ dành cho tọa độ rest của bản nam game-v3. Khi dùng base khác, quét toàn bộ và đọc lại retarget. Nếu Lab đã đổi cách retarget hoặc nguồn animation, đồng bộ [check-poses.js](../scripts/check-poses.js) với code hiện hành trước khi diễn giải số liệu.

- Mã 0 nghĩa là không có mặt nghi lật tại các mốc và vùng đã quét. Mã 1 báo lỗi đọc, cấu trúc hoặc rig. Mã 2 báo có khung cần xem lại. Đọc `clips`, `seconds`, `part`, `triangle` và `maxMm2` để định vị. `seconds` tính bằng giây, còn query `t` là giây chia độ dài clip.
- Công cụ dùng Three.js đọc GLB, so joint và inverse bind với base, kiểm tra skin đã nạp, rồi so pháp tuyến tam giác sau skinning với pháp tuyến nghỉ biến đổi theo xương. `faces` cộng số lần nghi lật qua các khung. Chỉ là phép sàng lọc. Các nếp gập có thể báo nhầm. Công cụ không đo xuyên da, độ ôm, ánh sáng hay kiểm mọi khung nội suy.
- Khi thay đổi code Web mới chạy typecheck và test liên quan. `apps/web/test/wardrobe-lab.spec.ts` kiểm tra Lab có nạp độc lập với game-config. Khi thay đổi ánh sáng, giữ `@avoria/game-client/environment` và component `Segmented` độc lập để tránh kéo logic thành phố vào Lab.

### Vải, bộ màu và xuất đồ

- Vải là hai ảnh lặp theo mét (màu trung tính, sần) cộng màu đỉnh `Đường may`, không bake cả món. Thêm món mới thì chọn loại vải trong bảng `USE` của `fabric22.py`, không dựng noise bằng node vì GLB không mang theo.
- Driver ô nhuộm cần hệ số thì phải là `SCRIPTED`; kiểu `AVERAGE` bỏ qua biểu thức mà không báo lỗi. Đo lại màu sau driver, không chỉ đọc giá trị trong node.
- Đầu ra gồm `nam/`, `nu/` và `wardrobe-<nam|nu>.generated.ts`. Sau khi chép, đặt hai file generated vào `packages/game-config/src/wardrobe/`, chạy Prettier cho thư mục đó và tăng `VERSION` trong `packages/game-client/src/avatar/OutfitParts.tsx`. Không sửa tay file sinh ra. Món mới cần thêm nhãn ở `packages/game-config/src/wardrobe/catalog.ts` và bộ màu; `wardrobe-catalog.spec.ts` báo nếu thiếu.
- Morph được ghi thưa kiểu float. Không đổi sang số nguyên 16 bit: `useGLTF` của drei dùng `three-stdlib`, bản này đọc sai morph thưa kiểu số nguyên và làm vỡ hình khi morph chạy.
- `hands.ts` đưa hướng lòng bàn tay của base về giống male_01 trước khi retarget. Clip chỉ xoay thêm từ tư thế nghỉ, nên base mới có tay nghỉ khác hướng sẽ lệch ở mọi động tác nếu bỏ bước này.
- Mỗi material mang `extras.dye`: `slot` và `gain`, hoặc `layers` với ảnh phân vùng R chỉ thêu, G ngọc hay chỉ tơ, B chuyển sắc (đi nhờ ô metallicRoughness, xuất không mất dữ liệu). Đồ có màu nằm sẵn trong ảnh dùng `photo`: mỗi vùng tách theo sắc độ (`ZONES` trong exporter) được nhuộm theo độ sáng của ảnh.
- Phụ kiện: bật bằng thuộc tính bool `01 …`, điều kiện tóc và áo nằm trong driver `hide_viewport` và tự thành luật `needs` trên web. Món cùng vị trí phải khai ở `AREA` trong `catalog.ts`. Khi fit, cho lún nhẹ vào tóc và áo ở mặt khuất, chỉ tính lỗi khi có phần lộ ra mặt ngoài; đòi không chạm tuyệt đối sẽ làm món lơ lửng.
- Món đội đầu chỉ làm một cỡ theo hộp sọ, không phóng to theo tóc: thêm shape key `Ép · <món>` cho mọi kiểu tóc bằng hàm `press` trong `phukien-20261222/dau/build.py`. Kiểu tóc mới phải chạy lại hàm này.
- Đọc vị trí món đang ẩn bằng `matrix_parent_inverse @ matrix_basis`; `matrix_local` của món ẩn bị cũ. Luôn soi lại trong Lab, không tin riêng số đo trong Blender.
- Bộ màu nằm ở `packages/game-config/src/wardrobe-palettes.json`, khóa là tên ô nhuộm trong Blender.
- Khi đo hai lớp vải đâm nhau, dùng tam giác từ mesh đã biến dạng (`calc_loop_triangles`). BVH dựng từ mặt bốn cạnh chia tam giác khác lúc hiển thị nên bỏ sót lỗi.

## Kiểm tra bằng mắt và kết thúc

- Xác minh server local thuộc đúng checkout. Thử trước, nghiêng, sau, từ dưới lên và cận nách hoặc đế giày. Dùng cùng góc, mức zoom, ánh sáng và `t` để đối chiếu. So Material Preview với Nắng trưa và kiểm WebGL2 bằng `?webgl` nếu có.
- Xem dáng nghỉ, đi, chạy, ngồi và động tác ảnh hưởng lớn đến món đó. Với tay áo ưu tiên `driving`, `waving`, `hai_khe`, `watering`, `digging`, `vault`. Với quần và giày chú ý hông, gối, gót khi chạy, ngồi và nhảy. Xem cả lúc chuyển pose. Kiểm đổi liên tiếp giữa ngắn, dài và tháo đồ.
- Lưu ảnh hoặc đường dẫn tái hiện và số đo riêng theo base. Nếu có lỗi, ghi clip, giây, bên trái/phải của nhân vật và vùng vải. Sửa cục bộ rồi kiểm tra lại đúng trường hợp cũ trước khi kết luận.
