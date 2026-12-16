# Rà soát giao diện và phố Hà Nội ngày 16/12/2026

Chrome local, Playwright, web export từ nhánh main sau `b7866f79`, tài khoản thử riêng và API, realtime, Redis, PostgreSQL local. Trình duyệt mô phỏng cảm ứng khi đo HUD. PO đã duyệt phần máy thật trước đợt này. Không đo lại benchmark tổng thể.

## Điều khiển và HUD

ChatGPT Image tạo 16 biểu tượng riêng trong cùng một bảng 4 × 4. Sharp tách từng ô và xuất WebP trong suốt. Vô lăng và đế joystick 256 px, các biểu tượng khác 128 px. Dùng nhãn Rẽ trái và Rẽ phải cho trình đọc màn hình.

Trước sửa, Radio và thẻ chặng cùng bắt đầu ở (98, 12) khi chạy đơn ở 375 px. Sau sửa, mở Điện thoại, nhận đơn Crab ở Trạm Thu Mua, đóng điện thoại và lên xe. Khi có thẻ chặng, Radio chỉ hiện khi mở chi tiết tốc độ. Đã chạm mở, đóng và kiểm tra trạng thái ở cả hai chiều.

| Ảnh | Đáy HUD trên | Đỉnh nút lái | Khoảng giữa |
| --- | ---: | ---: | ---: |
| [375 × 812](finalhud-hud375.jpg) | 92 | 744 | 80,3% |
| [812 × 375](finalhud-hud812.jpg) | 76 | 315 | 63,7% |

Đo theo [MOB-04](../../mobile/mob-04/README.md), lấy khoảng cách giữa hai cụm chia cho chiều cao. Nút ngữ cảnh ở sát điểm nhận hàng vẫn xuất hiện trong vùng này. Cả hai số đo dùng kiểu lái nút bấm mặc định.

## Bến Sen

[Trước](fish-bait.jpg) · [Sau](fishQA-bait.jpg) · [Giằng dây](fishQA-reel.jpg) · [Kết quả](fishQA-result.jpg) · [Rời chòi](fishQA-outside.jpg).

Mua mồi, quăng, giật, giữ và nhả ở 375 px. Nhận Cá Chép 0,59 kg và 28 XP. Khi câu, ẩn NPC tại đúng chòi để bảng tên và nón không che phao hay khuôn mặt người chơi. Rời chòi thì Ông Năm hiện lại. Huy hiệu vàng đi cùng tên hạng do API trả về, huy hiệu tím đánh dấu kỷ lục cá nhân. Không thêm hạng hay quy tắc thưởng.

## Camera và màu cảnh

Từ (64 / 625,5) tại quán Bà Tư, kéo chuột để nhìn xuống, zoom gần và giữ W tới (64 / 624,63). Xem [trước khi tiến](tea-before.jpg), [tại vạch](tea-line.jpg) và [sau phím R](tea-reset.jpg). Không gặp tóc che khung hình. Đây là thao tác Playwright, còn thiếu bước thử tay ghi trong AC.

Chọn từng bộ lọc qua Cài đặt → Đồ họa & Chơi. Kiểm tra giá trị lưu trên máy và ảnh bằng Chrome 1280 × 800. Màu cảnh thay đổi, chữ và nút HUD vẫn rõ. Canvas giữ nguyên khi đổi màu ở lượt Bà Tư. Không đo chi phí FPS riêng.

| Chế độ Chrome | Mặc định | Nắng Hà Nội | Phim xưa |
| --- | --- | --- | --- |
| Có WebGPU | [Ảnh](tea-default.jpg) | [Ảnh](tea-sunny.jpg) | [Ảnh](tea-film.jpg) |
| Tắt WebGPU để thử WebGL2 | [Ảnh](gl-default.jpg) | [Ảnh](gl-sunny.jpg) | [Ảnh](gl-film.jpg) |

## Xuống xe

Tải lại /play tại ngách 750 và sát tiệm hoa. Dùng phím B với xe Sport. Playwright đưa hai xe đạp mô phỏng vào phía nhận của WebSocket bằng player:spawn và player:moved. Khi cả hai cửa bị chặn, game báo [Đỗ xe chỗ thoáng hơn](alley-blocked.jpg). Khi xe phía đối diện rời chỗ, nhân vật xuống ở cửa còn trống, gửi player:move với riding=false. Điểm đáp ở [ngách](alley-exit.jpg) là (356,17 / 71,95), ở [tiệm hoa](exit2-exit.jpg) là (73,52 / 497,52). Đây là kiểm tra client với vật cản mô phỏng. Xem thêm [hai tài khoản và kiểm tra bản đồ](../ui-2026-12-15/README.md#xuống-xe-trong-ngách).

## Nông trại

Đo từ sự kiện openPlot của game đến khung hình đầu có bảng ô đất trong DOM, sau khi vườn đã sẵn sàng. Hai tài khoản trước sửa mất 334,5 và 305,9 ms ở lần đầu. Sau khi tải trực tiếp component cùng trang chơi, hai lượt đầu mất 9,5 và 10,1 ms. Phép đo không bao gồm thời gian tải trang.

Với một hạt lúa mì, mở [luống trống](fixfarm-plot.jpg), mua một hạt ở cửa hàng, xác nhận lượng hạt trong DB tăng từ một lên hai. Sau khi nhân vật đi đến luống và gieo, mở [luống đang trồng](fixfarm-growing.jpg) và [mua phân](fixfarm-fert.jpg). Ba POST mua hạt, gieo, mua phân trả 201, kho có một phân bón. Hai phiên, mỗi phiên ba vòng vườn → phố → vườn bằng bridge. Theo dõi getContext('webgpu') và danh tính canvas, mỗi phiên chỉ thấy một context trên cùng canvas. Chưa đo bộ nhớ GPU dài hạn.

## Điện thoại và danh sách

Mở lần lượt 21 ứng dụng tại 375 × 812, không có pageerror. Góp ý là liên kết ngoài, không tính vào 21 ứng dụng. Nhận thư và nhận quà ngày đầu qua giao diện, hai POST trả 201. [Tải lại](claim-reload.jpg) cho thấy cả hai badge đã tắt, số thư chưa nhận là 0/1. Không kiểm mọi thao tác ghi trong 21 ứng dụng.

[Điện thoại](phone-launcher.jpg) hiện 21 ứng dụng. Mua hạt trong Cửa hàng trả 201, mở Túi thấy hai hạt. Nhận đơn Crab bằng giao diện thật. Với danh sách dài, chỉ thay phản hồi GET ở trình duyệt bằng 137 hàng thử, không ghi dữ liệu mẫu vào máy chủ. MutationObserver ghi được 24 → 48 → 72 → 96 → 120 → 137 mục ở cả ba bảng. Từ đợt đầu đến đợt cuối mất 216 ms ở Túi, 293 ms ở Cửa hàng và 215 ms ở HTX. Không suy ra FPS từ các số này.

## Phố Hà Nội

Lab city ở mức Trung, Chrome WebGPU. Tải chín GLB thành công, mỗi mẫu có một InstancedMesh. Dữ liệu ambientJoint có bốn trục bánh trên từng mẫu npc_lp2/3/4/7/8/9/10, hai trên bicycle và ebike. Material có phép xoay bánh. Xe được chọn ngẫu nhiên theo mẫu và giữ sơn gốc. Chưa đổi màu riêng từng xe cùng mẫu.

Đếm 18 người đi bộ, kiểm tra tọa độ thay đổi sau 1,6 giây và xem [vỉa hè](walker1.jpg), [sát cửa hàng](walker2.jpg). Mức Thấp không bật giao thông nền. Các test hình học đối chiếu làn xe, đường đi bộ, footprint nhà và chiều rộng đường render. Không có giao lấn vượt ngưỡng kiểm thử. Chưa thể kết luận hết nhấp nháy ở mọi góc camera hay draw call bằng bản trước.

## Kiểm tra tự động

Các nhóm Vitest dưới đây không trùng file. Tổng 256 bài qua trong 22 file.

```powershell
pnpm exec vitest run packages/game-client/test/hanoi-streaming.spec.ts apps/web/test/mobile-drive-controls.spec.tsx apps/web/test/vehicle-radio.spec.tsx apps/web/test/shipper-panel.spec.ts apps/web/test/fishing-panel.spec.tsx apps/web/test/color-preset.spec.tsx packages/game-client/test/bicycle-dismount.test.ts packages/game-client/test/player-camera.spec.ts --maxWorkers=2
pnpm exec vitest run packages/game-client/test/ambient-vehicles.spec.ts packages/game-client/test/ambient-traffic.spec.ts packages/game-client/test/ambient-readiness.spec.ts packages/game-client/test/hanoi-geometry-build.spec.ts apps/web/test/hanoi-building-overlap.spec.ts apps/web/test/hanoi-roads.spec.ts apps/web/test/phone-events.spec.ts apps/web/test/phone-panel.spec.ts --maxWorkers=2 --testTimeout=45000
pnpm exec vitest run packages/game-config/test/hanoi-ambient-paths.spec.ts packages/game-config/test/hanoi-street-layout.spec.ts packages/game-config/test/hanoi-world.spec.ts apps/web/test/farm-visit-steal.spec.ts packages/game-client/test/city-surface.spec.ts --maxWorkers=2 --testTimeout=50000
pnpm exec vitest run apps/web/test/play-plot-overlay.spec.tsx --maxWorkers=1
```

## Nghiệm thu tám task trên main

Đợt sau dùng Chrome và Playwright trên bản export của `104d22a4`, chạy từ `apps/web/out` ở cổng loopback riêng. [Bảng Tasks](https://app.notion.com/p/1d3ee261266e478bba597a54c00bf5e1) chứa tiêu chí và kết luận từng mục.

### Local

- **Nhà và nền đường.** Trên cùng bản đồ, so bản bỏ qua phép cắt mesh với bản có cắt. Chiếu tam giác lên XZ rồi kiểm giao với hợp các vùng lòng đường thu vào 0,1 m. Có 44 tam giác nhà và 180 tam giác mặt tiền giao trước khi cắt, còn 0 sau khi cắt. [Năm vị trí, trái tắt và phải bật](review-roads.jpg) theo thứ tự (31.644, -487.261), (-61.966, -454.376), (28.176, -473.173), (-68.552, -465.899), (-64.660, -459.451). Mặt trước ban công biến mất ở hàng 2 và 4. [Hai đoạn xe đạp](review-lake.jpg) trên Lê Thái Tổ và Đinh Tiên Hoàng, mỗi đoạn ở Thấp rồi Cao, không gặp tường chắn. Mỗi lượt chỉ đi khoảng 9 m, chưa loại trừ nhấp nháy ở góc khác.
- **Chi phí cắt.** Chrome WebGPU 1280×800, Trung, seed 1209, `/lab/city?at=-11,-469`. Lấy `detail.buildMs` của `hanoi-geometry-worker` ở context mới theo thứ tự AB, BA, AB. A giữ nguyên bước tạo mặt nạ nhưng trả ngay geometry đầu vào của `createRoadMeshCut` trong bộ nhớ. B chạy code gốc. A mất 1.649,5 / 1.698,7 / 1.662,2 ms, B mất 2.487,8 / 2.440,4 / 2.494,9 ms. Trung vị tăng 49,7%, vượt giới hạn 5%. Cả sáu lượt cùng 755 phần hình học. Draw calls biến động nên chưa kết luận riêng. Nên kiểm tra vòng lặp cắt từng tam giác ở `road-cut.ts` trước.
- **Áo mưa.** [Nam và nữ tại Hàng Trống](review-rain-street.jpg) khi đứng, đi, chạy, đi xe đạp và xe máy. Lab truyền thời tiết mưa và preset qua props. Cảnh chỉ gắn thân 969 hoặc 960 đỉnh, thiếu mũ 338 đỉnh. `raincoat.tsx` tạo một SkinnedMesh từ thân. Blender kiểm cả thân và mũ, báo điểm xuyên ở 6/6 thân khi đi và chạy, không báo trên mẫu lái. GLB tăng từ 71.900 byte ở `5b89519b` lên 213.356 byte, vượt mức 30%. Cần kiểm lại cả người chơi từ xa.
- **Giao thông và xe NPC.** Thấp không tạo nhóm ambient. Cao có 13 ô tô, 22 xe hai bánh và 32 người đi bộ sau khi tải. Còn thiếu lựa chọn Tắt, Ít, Nhiều độc lập với chất lượng đồ họa. Xe có texture dùng màu instance trắng, hai xe cùng mẫu giữ cùng sơn.
- **Shipper.** Test chấm sao và ghi lỗi theo đơn đạt. Phố chưa cung cấp trạng thái đèn và vạch dừng cho server. Lỗi đèn đỏ trong sân sát hạch không áp dụng được cho đơn Shipper.
- **Mobile UI và MOB-06.** PO đã duyệt trải nghiệm máy thật, còn hoãn đo FPS, độ trễ chạm và nhiệt độ. Kiểm tra riêng bố cục với 12 mục HUD mô phỏng trong `/lab/phone-qa?ride` như chế độ gọn của `/play`. Mở Crab bằng chạm tại 375×812 và 812×375, bằng Enter ở 1280×800. Không tràn ngang. Lab mặc định không truyền `hudApps` nên ở màn hình ngang không kích hoạt layout gọn của game.
- **Bộ lọc.** [Ba preset](review-colors.jpg) ở (-30, -45), seed 1209, mức Trung. Từ trên xuống là WebGPU và WebGL2 ban ngày, rồi hai backend ban đêm. Sau khi ổn định, đổi Mặc định → Nắng Hà Nội → Phim xưa → Mặc định không thay canvas, không tăng số lần tạo shader hoặc pipeline và các mẫu đều ghi 0 stutter. Đối chiếu thêm ảnh HUD ở mục Bà Tư.

### Production

Chrome mở [lab phố](https://xomvuon.online/lab/city?at=-7.56,-27.33) và bản `&gl=1`, mỗi lượt tải 9 GLB xe NPC. [Ba preset trên WebGPU và WebGL2](review-prod-colors.jpg) đều đổi được, các mẫu hiển thị 143–144 FPS trên máy kiểm tra. File `raincoats.glb?v=4` trùng từng byte với Local. Chưa đăng nhập chơi trên Production, chưa xác nhận phiên bản deploy của toàn bộ client.

### Lệnh kiểm tra bổ sung

Build 31 trang và typecheck hai package đạt. Vitest đạt 725/725 trong 134 file, bao gồm nhóm kiểm tra ban đầu. Blender kết thúc với mã 0 dù có điểm xuyên, cần đọc dòng `POKE`.

```powershell
pnpm --filter @avoria/web... build
pnpm --filter @avoria/game-client --filter @avoria/web typecheck
pnpm exec vitest run apps/web/test packages/game-client/test packages/domain/test/shipper-rating.spec.ts packages/game-config/test/hanoi-ambient-paths.spec.ts packages/game-config/test/hanoi-street-layout.spec.ts apps/realtime/test/shipper-runtime.spec.ts --maxWorkers=2 --testTimeout=50000
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b --factory-startup --disable-autoexec --python-exit-code 1 -P scripts/review-raincoats.py
```

## Giao thông theo giờ Việt Nam

Theo quyết định của chủ dự án ngày 16/12, mật độ thay đổi tự động theo giờ thay cho mục 7 về công tắc riêng. Đồ họa Thấp vẫn tắt toàn bộ. `ambientDensity` dùng lịch mặc định của Crab trong `shipper-economy.ts`, không đọc thay đổi giá cước từ Admin. Tỷ lệ do nhóm phát triển chọn là 100% từ 06–09h, 11–13h30 và 17–20h, 35% từ 21–05h, 70% trong các giờ còn lại. Tỷ lệ chỉ thay đổi giới hạn instance phía client. Giờ kết thúc không thuộc khoảng.

Mở web export Local tại `/lab/city.html?at=41.2,-62`, thêm `&gl=1` để thử WebGL2. Gán giờ và phút UTC của Chrome tương ứng từng mốc dưới đây. Sau mỗi 9,2 giây đọc `count` của các InstancedMesh trong `hanoi-ambient`. Cùng một canvas và cùng UUID của nhóm suốt bốn lần đổi giờ ở mỗi lượt. Chuyển về Thấp thì không còn nhóm.

| Mức và backend | 08h | 15h | 23h | 18h |
| --- | --- | --- | --- | --- |
| Trung WebGPU | 7/12/18 | 5/8/13 | 2/4/6 | 7/12/18 |
| Trung WebGL2 | 7/12/18 | 3/8/13 | 2/4/6 | 7/12/18 |
| Cao WebGPU và WebGL2 | 13/22/32 | 9/15/22 | 5/8/11 | 13/22/32 |

Thứ tự là ô tô, xe hai bánh và người đi bộ. Số thực tế có thể thấp hơn giới hạn do điểm sinh hoặc cao hơn tạm thời khi giảm mật độ. Giữ người và xe ở gần hoặc trong tầm nhìn cho đến khi chúng khuất và cách cả camera lẫn người chơi hơn 32 m. Test `ambient-readiness.spec.ts` quay camera về phía xe trước khi chuyển từ 8h sang 23h để kiểm tra điều này.

### Chi phí giao thông trong cảnh đã nạp

Chrome WebGPU 1280 × 800 trên máy phát triển, 12h Việt Nam, seed 1209, cùng vị trí và camera, cố định DPR cho từng mức. Sau khi nạp, lần A tạm ẩn nhóm và bỏ qua callback `useFrame` của `HanoiAmbient` trong trình duyệt, lần B cho chạy lại. Ở mức Thấp cả hai lần đều không có nhóm hay callback. Sau lượt thăm dò 8 khoảng dài có dao động mạnh, đo lại theo thứ tự ABBA BAAB lặp bốn lần, mỗi khoảng đợi 390 ms rồi đo 2,1 giây. P95 lấy trên toàn bộ thời gian khung hình của mỗi điều kiện.

| Mức | DPR | Số khung A/B | P95 ms A/B | FPS trung bình A/B | Draw call A/B |
| --- | ---: | ---: | ---: | ---: | ---: |
| Thấp | 0,827 | 4.743 / 4.667 | 7,1 / 7,1 | 140,39 / 138,00 | 203 / 203 |
| Trung | 1,036 | 4.321 / 4.272 | 13,9 / 13,9 | 127,58 / 126,71 | 204–237 / 211–245 |
| Cao | 1,25 | 2.487 / 2.386 | 41,7 / 41,7 | 73,87 / 70,43 | 239 / 247–248 |

Không quan sát thấy giảm ở P95. Chênh FPS trung bình ở Cao là −4,66%, sát mức 5%. Thấp lệch 2,39 FPS trung bình ngay trên cùng một đường chạy tắt giao thông. Số đo có nhiễu, không dùng để kết luận FPS trên điện thoại hoặc chi phí tải. Không đổi luật va chạm, thưởng hay phạt. Vitest đạt 49/49 trong 7 file.

```powershell
pnpm exec vitest run packages/game-client/test/ambient- packages/game-client/test/hanoi-geometry-build.spec.ts packages/game-client/test/hanoi-streaming.spec.ts packages/game-config/test/hanoi-ambient-paths.spec.ts packages/game-config/test/hanoi-street-layout.spec.ts --maxWorkers=2 --testTimeout=50000
```

## Áo mưa Meshy

[Task nhân vật](https://app.notion.com/p/430c4975382581fd9fb9d9dce5005810) sau lần kiểm tra ở `104d22a4`. Meshy MCP tạo hai mẫu `meshy-t2.5`, mỗi mẫu 5 credit. Hai GLB gốc ở `design/raincoat/` cho phép dựng lại mà không gọi Meshy thêm.

| Dáng | Tệp nguồn | Meshy task |
| --- | --- | --- |
| Đi bộ | `raincoat-walk.glb` | `01a27f0c-2bcb-71e7-a5c7-2a1fcc9a489d` |
| Đi xe | `raincoat-ride.glb` | `01a27f0c-7ce2-7488-8149-46d463299bd8` |

`build-raincoats.py` lấy tiết diện lớp vải ngoài, bỏ phần hình người của mẫu, dựng lại bề mặt quanh sáu preset và đặt sáu khuy theo nẹp. Tay áo kết thúc ở cổ tay để bàn tay lộ ra khi đi và chạy. Khi lái xe, vạt trước phủ tay lái. Xe đạp dùng hình cơ sở, xe điện và xe máy bật morph `RaisedHandlebar`. Cả hai dáng dùng chung `RaincoatHood`, viền sáng và một vật liệu xanh ngọc `OPAQUE` có roughness 0,42. Không có ảnh texture.

`raincoat.tsx` gắn áo và mũ lên xương đang chạy của từng avatar, giữ ma trận bind của áo. `PresetAvatar.tsx` nén tóc bằng `HelmetHair` khi có mũ trùm hoặc mũ bảo hiểm. Tài xế Crab chỉ đội mũ bảo hiểm. Không sửa mesh, trọng số xương hay animation của các nhân vật gốc.

### Kiểm tra GLB Local

- GLB sau Meshopt nặng **84.884 byte**, tăng 18,06% so với 71.900 byte của `5b89519b`, dưới trần 93.470 byte. Giảm 60,21% so với 213.356 byte của `104d22a4`. Dựng lại trong thư mục tạm cho kết quả trùng từng byte. SHA-256 là `0240bb4e243f67f6505efc6babb871c6861e4dee8d8e11d35332e130947b6439`.
- 10 khớp. Tính cả mũ 736 tam giác, đi bộ dùng 2.768 và đi xe dùng 3.014 tam giác, đều dưới 3.200. Khronos `gltf-validator@2.0.0-dev.3.10` trả 0 lỗi, 0 cảnh báo cho cả GLB nén và bản giải nén. Bản nén có hai thông báo mức info do validator chưa hỗ trợ Meshopt. Sau giải nén không còn thông báo.
- Blender 5.3 kiểm tra GLB đã đóng gói trên sáu preset. Mỗi preset có 12 mẫu đứng, 24 đi, 72 chạy và 12 cho từng loại xe đạp, xe điện, xe máy. Không phát hiện đỉnh cơ thể lộ qua vải trên 2 mm trong **864/864** mẫu. Đây là kiểm tra lấy mẫu, có thể bỏ sót giao cắt giữa hai mẫu. Đã xem 36 ảnh Blender ở ba góc cho dáng đi bộ và xe máy.
- Đối chứng trên `male_01` ở đầu clip bằng cách thu thân áo còn 55% theo X và Z trong bộ nhớ. Số đỉnh bị phát hiện lần lượt là 314 khi đi, 328 khi chạy, 284 khi đạp xe và 307 khi lái xe máy. Áo đúng kích thước cho 0 ở cả bốn tư thế.

### Chrome Local

- Trên web export của checkout này, mở `/lab/city.html?at=-7.56,-27.33`, dùng thêm `&gl=1` để thử WebGL2. Playwright truyền preset và thời tiết mưa vào `GameCanvas` trong lab, dùng camera cận và tạm ẩn nhóm xe nền lúc chụp để không che áo. Không thay GLB trong lượt nghiệm thu. Kiểm tra SHA-256 của `raincoats.glb?v=5` trong mỗi phiên.
- Thử WebGPU với `male_01`, `female_02`, `male_01_aodai` và WebGL2 với `female_01`, `male_02`, `female_01_aodai`. Đi bộ, chạy, lên từng loại xe, rẽ, xuống xe rồi chuyển về nắng. Kiểm cả ẩn áo trong ô tô và vào, ra ca Crab trên `male_01`. Trong `/lab/preset.html?p=male_01&clip=walk` và các lượt thay preset, cả sáu nhân vật đều hiển thị khi trời khô mà không tải GLB áo mưa.
- [Hai preset chính](raincoats-meshy.jpg) theo thứ tự đứng, đi, chạy, xe đạp, xe điện, xe máy. [Bốn preset còn lại](raincoats-presets.jpg) gồm nam 02, nữ 02, nam áo dài và nữ áo dài, từ trên xuống. Các cột là đi, chạy nhìn từ sau và rẽ trên xe đạp, xe máy.
- [Người chơi từ xa và chuyển trang phục](raincoats-remote.jpg). Hàng trên là góc nhìn của người quan sát. Hàng dưới là tài xế Crab đi bộ và đi xe, sau đó là nữ và nam khi hết mưa.
- Tạo gateway Local bằng `createRealtimeServer` và ba client Socket.IO, dùng fixture trong bộ nhớ cho tài khoản, checkpoint, ngoại hình và xe. Kiểm `zone:snapshot` với bốn trạng thái, rồi phát lại qua `bridge.send` trong lab và dịch vị trí để chụp. Khi cùng dáng, nhân vật của mình và nhân vật từ xa dùng cùng geometry, cùng giá trị morph tay lái, gắn vào hai bộ xương riêng. Tình trạng trực ca Crab do lab mô phỏng. Chưa thử hai phiên đăng nhập `/play` đồng thời.

### Đối chiếu Production sau Local

Chrome mở [lab phố](https://xomvuon.online/lab/city?at=-7.56,-27.33) và bản [WebGL2](https://xomvuon.online/lab/city?at=-7.56,-27.33&gl=1), cả hai trả HTTP 200, mỗi lượt có một canvas và không có `pageerror`. Lần đầu WebGL2 vẫn đang tải khi chụp. Lượt riêng xác nhận đúng WebGL2 sau khi cảnh lên, đọc được 36 tài nguyên GLB. Đây chỉ là kiểm tra mở cảnh.

`/models/outfits/raincoats.glb?v=4` trả HTTP 200 và 213.356 byte trùng với Git ở `104d22a4`. Production chưa có áo mới. Không đăng nhập, ghi dữ liệu hoặc deploy trên Production.

### Lệnh tái kiểm tra

Từ thư mục gốc đã cài dependency, dùng Blender 5.3 và Node có thể chạy `scripts/city-glb-meshopt.mjs`. Lệnh dựng đầu tiên ghi lại cả `.blend` và GLB. Khi chỉ nghiệm thu, bắt đầu từ lệnh kiểm tra.

```powershell
$blender = 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe'
& $blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P scripts/build-raincoats.py
& $blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P scripts/review-raincoats.py
& $blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P scripts/review-raincoats.py -- --render "$env:TEMP/avoria-raincoats"
pnpm --filter @avoria/web... build
pnpm --filter @avoria/realtime... build
pnpm --filter @avoria/game-client --filter @avoria/web typecheck
pnpm exec vitest run apps/web/test packages/game-client/test packages/game-config/test packages/domain/test/shipper-rating.spec.ts apps/realtime/test/shipper-runtime.spec.ts --maxWorkers=2 --testTimeout=50000
pnpm exec vitest run apps/realtime/test/gateway.spec.ts --maxWorkers=1 --testTimeout=50000
pnpm --filter @avoria/game-client --filter @avoria/web lint
pnpm exec prettier --check packages/game-client/src/hanoi/HanoiAmbient.tsx packages/game-client/src/hanoi/ambient-traffic.ts packages/game-client/test/ambient-readiness.spec.ts packages/game-client/test/ambient-traffic.spec.ts packages/game-client/src/raincoat.tsx packages/game-client/test/raincoat-assets.spec.ts apps/web/src/lib/whats-new.ts
uvx --offline ruff check scripts/build-raincoats.py scripts/review-raincoats.py scripts/raincoat-rig.py
uvx --offline ruff format --check --line-length 118 scripts/build-raincoats.py scripts/review-raincoats.py scripts/raincoat-rig.py
git -c core.safecrlf=false diff --check
```

Build web 31 trang, build realtime và typecheck đạt. Vitest đạt 1.067 test trong 174 file và 48 test gateway chạy riêng. Có cảnh báo về Three.js CJS. Lệnh `lint` của hai package chỉ chạy `process.exit(0)`. Ruff và Prettier đạt trên các file liệt kê. Với `PresetAvatar.tsx` và `city-glb-meshopt.mjs`, kiểm tra Prettier theo vùng sửa để giữ nguyên định dạng cũ ở các phần khác.

### Trạng thái sau khi đối chiếu lại

Trong tám task đã review, Notion ghi nhận ba Done, hai Ready và ba Blocked.

- **Done** gồm [bộ lọc ảnh](https://app.notion.com/p/42fc497538258129935eecf9ed6df39d), [giao thông theo giờ](https://app.notion.com/p/42fc4975382581dd9980ffbc4417d806) và [áo mưa](https://app.notion.com/p/430c4975382581fd9fb9d9dce5005810). Khi nghiệm thu, bản Local đã có giao thông theo giờ và áo mới.
- **Ready** gồm [cắt mesh lấn đường](https://app.notion.com/p/42fc49753825817a8f4efb0d73e5f7ca) với thời gian worker tăng 49,7% so với trần 5% và [xe NPC](https://app.notion.com/p/431c49753825810ab426cc940a54aad7) còn giữ nguyên màu sơn từng mẫu. Có thể tối ưu `road-cut.ts` và đo lại cùng năm camera trước.
- **Blocked** gồm [Epic Mobile UI](https://app.notion.com/p/431c4975382581e397a0f644df79e961) và [MOB-06](https://app.notion.com/p/431c49753825817c916ec3627b6ed900) đang hoãn đo trên điện thoại thật. [Chấm lỗi Shipper](https://app.notion.com/p/42cc4975382581939a2cd2208c0c607e) thiếu dữ liệu trạng thái đèn và vạch dừng trên tuyến.

## Nền quán Bà Tư và Cung Giải Trí

Hai công trình dùng cao độ vỉa hè 22 cm. Dưới quán có lớp cỏ cao 3,7 cm phủ trên nền đất 2 cm. Chậu hoa bên trái nằm trên cỏ nhưng được đặt cùng độ cao với chậu bên phải trên lối lát gạch.

| Góc nhìn trên Chrome Local | Trước | Sau |
| --- | --- | --- |
| Đứng trước Bà Tư | [Khe hở dưới bậc](tea-ground-before.jpg) | [Quán chạm cỏ](tea-ground-after.jpg) |
| Sát mặt cỏ, bên trái quán | [Khe dưới quán 18,3 cm và chậu hoa 3,8 cm](tea-ground-low-before.jpg) | [Đáy quán và chậu cùng cao 3,7 cm](tea-ground-low-after.jpg) |
| Cửa Cung Giải Trí | [Đế hở 20 cm, bậc treo phía trước](hall-ground-before.jpg) | [Đế chạm đất, bậc nằm trên đế](hall-ground-after.jpg) |

### Kiểm tra Local

- Bản web export từ checkout `104d22a4` có thay đổi chưa commit. Chrome 1280 × 800, seed 1209, ban ngày. Mở `/lab/city.html?at=-141,99.5` và thêm `&gl=1` cho WebGL2. Ảnh sát mặt cỏ đặt camera tại (59, 0.19, 625), nhìn về (61.4, 0.12, 622.5). Giữ nguyên GLB, tọa độ ngang, vùng chặn và điểm tương tác.
- Ở cả WebGPU và WebGL2, đợi bản đồ vẽ lại sau mỗi lần đổi Thấp, Trung, Cao. Đo bốn điểm gần góc, tâm và giữa cạnh trước bằng Raycaster. Sáu điểm đều khớp đáy quán 0,037 m. Ở mức Trung, đáy hai chậu lần lượt là 0,037 và 0,075 m. Thử tiến tới vạch bằng W rồi nhấn R. Không đổi vị trí Bà Tư.
- Mở `/lab/city.html?at=469,6`. Camera tại (678.5, 0.25, 533), nhìn về (671, 0.2, 530). Hai backend đều có đáy nhà ở 0,02 m, mặt đế và đáy bậc ở 0,32 m, mặt bậc và đáy thảm ở 0,42 m. Chưa thử máy dùng GPU tích hợp hoặc điện thoại thật.
- Test bản đồ thật dùng lại mesh có sẵn, kiểm tra 8 góc và hai chậu hoa. Trước sửa có 9 vị trí hở, sau sửa cả 10 vị trí đạt. Vitest đạt 195/195 trong 13 file, build 31 trang và typecheck đạt. Ba lệnh lint chỉ trả mã 0. Prettier đạt cho `whats-new.ts`. Bốn file khác đã lệch định dạng ở HEAD, chỉ kiểm phần thêm với đầu ra Prettier để tránh đổi các dòng ngoài phạm vi.

```powershell
pnpm exec vitest run packages/game-client/test/hanoi-geometry-build.spec.ts packages/game-client/test/hanoi-landmarks.spec.ts packages/game-client/test/hanoi-benches.spec.ts packages/game-client/test/city-route.spec.ts packages/game-client/test/street-trees-plan.spec.ts packages/game-client/test/player-camera.spec.ts packages/game-config/test/hanoi-world.spec.ts packages/game-config/test/hanoi-navigation.spec.ts packages/game-config/test/hanoi-street-layout.spec.ts apps/web/test/hanoi-building-overlap.spec.ts packages/game-client/test/hall-seats.spec.ts packages/game-client/test/hall-rails.spec.ts packages/game-client/test/street-tree-trunks.spec.ts --maxWorkers=2 --testTimeout=60000
pnpm --filter @avoria/web... build
pnpm --filter @avoria/game-config --filter @avoria/game-client --filter @avoria/web typecheck
pnpm --filter @avoria/game-config --filter @avoria/game-client --filter @avoria/web lint
git -c core.safecrlf=false diff --check
```

### Đối chiếu Production

Sau Local, mở [quán Bà Tư](https://xomvuon.online/lab/city?at=-141,99.5) và [Cung Giải Trí](https://xomvuon.online/lab/city?at=469,6) trên bản công khai bằng WebGPU và WebGL2. Cả hai backend đều đặt đáy hai công trình ở 0,22 m. Sáu điểm trên cỏ dưới quán ở 0,037 m và bốn điểm dưới Cung Giải Trí ở 0,02 m. Production còn khe 18,3 cm và 20 cm tương ứng. Không đăng nhập, ghi dữ liệu hoặc deploy.

## Chân nhà trên 21 phố và các công trình quanh hồ

Sau khi sửa quán Bà Tư và Cung Giải Trí, kiểm tra thêm 55 nhà và cửa hàng cùng 5 công trình khác. Trong 51 nhà ống có 11 nhà hở toàn bộ phần đáy và 40 nhà hở một phần. Mặt tiền có thể nằm trên vỉa hè cao 22 cm trong khi nền sau nhà chỉ cao 2 cm.

| Nhóm | Số vị trí | Khe lớn nhất trước sửa |
| --- | ---: | ---: |
| Nhà ống trên 21 phố | 51 | 20 cm |
| Báo Hà Nội Mới và Kem Tràng Tiền | 2 | 20 cm |
| Tiệm Cô Mai và tiệm Bờ Nam | 2 | 5,5 cm và 3,8 cm |
| Cột mốc Km 0 và Tháp Bút | 2 | 20 cm và 5,5 cm |
| Tháp Hòa Phong, đài Vua Lê và tượng Cảm Tử Quân | 3 | 1,7 cm |

### Cách kiểm tra chân đế

- Dùng `planHanoiProps()` để lấy ma trận đặt nhà, đọc geometry từ hai mức chi tiết và giải mã GLB bằng `GLTFLoader` với `MeshoptDecoder`. Với hai tiệm, đo bệ đá kê dưới cửa. Vỏ GLB tiệm Cô Mai nằm trên bệ nên chỉ tính một lần.
- Lấy các đỉnh và chia cạnh đáy thành các đoạn dài tối đa 22 cm. Chiếu từng điểm lên tam giác cao nhất của các lớp bề mặt trong `buildHanoiMeshes(HANOI_MAP)`. Tính là hở khi đáy cao hơn mặt đó trên 5 mm. Điểm nằm dưới cỏ hoặc vỉa hè vẫn có nền đỡ.
- Trên Local, 36.166 trong 39.236 điểm bị hở trước sửa, còn 0 sau sửa. Khi thay nhà ống bằng bản ít chi tiết, cả 39.207 điểm đều đạt. Cả hai lần đo đều tìm thấy nền cho mọi điểm. Phép đo chỉ bao phủ 60 vị trí kể trên.
- `extendBuildingBase` hạ các đỉnh đáy xuống cao độ đất. Sáu GLB có mép vát cao khoảng 2–5 cm nên dịch cả mép để tránh kéo dài phần tối dưới đế. Tháp Bút có chân đá tự nhiên nên chỉ hạ đáy. Dùng bản sao cho geometry lưu trong cache và giữ nguyên cửa, bậc, mái, vị trí NPC, vùng tương tác và va chạm.
- Bản kiểm tra tiếp ngày 17/12 dùng `buildKitHouseGeometry` để kê tường bên và tường sau lên bệ ở bốn mẫu nhà lắp ghép. Trước đó, tường và bệ cùng chạm đất trên một mặt phẳng nên chân nhà xuất hiện sọc. Tia ngang sau nhà cắt hai mặt trùng nhau trước sửa và một mặt sau sửa. Kiểm tra cả hai mức chi tiết, mỗi mẫu có 12 tia ở ba cao độ. Số đỉnh và độ cao mái giữ nguyên.
- Sau khi kê tường lên bệ, lấy lại tọa độ đáy ban đầu của các mẫu này, kiểm tra từng điểm trên tam giác đáy của bệ mới rồi đối chiếu với mặt đường. Vì vậy số mẫu trước và sau khớp nhau. Đo độc lập trên các cạnh đáy còn lại cũng cho 0 điểm hở trên 29.816 điểm ở bản chi tiết và 29.787 điểm ở bản ít chi tiết.

### Ảnh chân nhà trên Local

Chrome 1280 × 800, WebGPU mức Trung, 12 giờ Việt Nam, seed 1209. Tọa độ camera và đích nhìn tính theo mét trong không gian Three.js. Mỗi cặp giữ nguyên góc nhìn.

| Vị trí | Camera → đích nhìn | Trước | Sau |
| --- | --- | --- | --- |
| Hàng Quạt, lô 846 | (18.713, 0.3, 60.162) → (17.277, 0.3, 56.342) | [Hở 20 cm và có sọc](ground-hang-quat-before.jpg) | [Bệ kín và liền màu](ground-hang-quat-after.jpg) |
| Báo Hà Nội Mới | (246.842, 0.36, 709.51) → (240.857, 0.32, 707.979) | [Nhìn xuyên dưới tường](ground-bao-ha-noi-moi-before.jpg) | [Đế giữ được mép vát](ground-bao-ha-noi-moi-after.jpg) |
| Tiệm Cô Mai | (107.1, 0.215, 656.15) → (103.781, 0.205, 653.65) | [Đáy bệ hở](ground-co-mai-before.jpg) | [Bệ chạm đất](ground-co-mai-after.jpg) |
| Cột mốc Km 0 | (466.421, 0.36, 704.145) → (469.455, 0.28, 702.356) | [Đế treo trên lối đi](ground-km0-before.jpg) | [Đế nối với lối đi](ground-km0-after.jpg) |

### Kiểm tra bản đồ trên Chrome

- Phục vụ bản export Local `apps/web/out` từ checkout `104d22a4` có phần sửa chưa commit. Dùng bản export lưu trước khi sửa 60 vị trí làm đối chứng. Mở `/lab/city.html?at=-136,-259` và thêm `&gl=1` cho WebGL2.
- Đối chiếu tọa độ và số đỉnh của 51 nhà ống. Mỗi nhà dùng ba tia chiếu sau tường, tổng 153 điểm cho mỗi backend và mức đồ họa. Tất cả đều hở 20 cm trước sửa, cả sáu tổ hợp Thấp, Trung, Cao trên WebGPU và WebGL2 đều hết khe sau sửa. Thử thêm 21 giờ với seed 9827, WebGPU mức Trung cũng đạt 153/153.
- Mở `/lab/city.html?at=42,174`. Kiểm tra bảy GLB và hai tiệm bằng 98 mẫu nền trên mỗi backend. Đáy của chín công trình đều ở 0,02 m. Đi xa đến tượng đài Cảm Tử Quân rồi trở về Báo Hà Nội Mới vẫn dùng đúng mô hình trong cache, cao độ không đổi.
- Vào Phố cổ Hàng Hành rồi trở lại Hà Nội. Theo dõi một geometry chân tòa soạn, tám geometry nhà và hai bệ tiệm. Cả 11 đều phát sự kiện `dispose` đúng một lần, được tạo lại ở đúng cao độ và chỉ có một canvas trên mỗi backend.
- Bốn mẫu nhà có geometry dùng chung với lab nên mỗi mẫu tạo một bản sao phần tường. Bảy GLB chỉ sao chép mesh chạm đáy. Tổng dung lượng mảng thuộc tính và chỉ mục của các bản sao là khoảng 9,52 MiB nếu tải đủ bảy GLB và bốn mẫu chi tiết. Đây là kích thước dữ liệu tính từ geometry, chưa đo mức tăng RAM hay VRAM của tiến trình.
- Giữ camera tại (76, 2.4, 251) nhìn về (66, 2.3, 266), đợi 3 giây rồi lấy 300 khoảng thời gian giữa các lần `requestAnimationFrame`. Cùng kích thước vùng vẽ trước và sau ở từng mức. Bảng dưới chỉ mô tả lần đo trên máy này. Số draw thay đổi theo cảnh, đặc biệt ở WebGPU mức Trung. Chưa kiểm tra GPU tích hợp hoặc điện thoại thật.

| Mức | Vùng vẽ | P95 WebGPU trước → sau | P95 WebGL2 trước → sau | Draw WebGPU trước → sau | Draw WebGL2 trước → sau |
| --- | --- | --- | --- | --- | --- |
| Thấp | 1058 × 661 | 7,3 → 7,3 ms | 7,3 → 7,2 ms | 171 → 171 | 171 → 171 |
| Trung | 1326 × 829 | 7,2 → 7,3 ms | 7,2 → 7,2 ms | 204 → 181 | 180 → 181 |
| Cao | 1600 × 1000 | 7,1 → 7,1 ms | 7,3 → 7,2 ms | 213 → 214 | 213 → 212 |

### Kiểm tra cửa tiệm trên Local

Chạy Chrome WebGL2 trên hai bản web export trước và sau sửa. Bệ của cả hai tiệm có đáy từ 7,5 cm xuống 2 cm, mặt bệ giữ ở 19,5 cm và mép dưới cửa giữ ở 23,5 cm. Mỗi cánh trượt từ cách tâm 0,52 m đến 1,44 m rồi đóng lại khi đi xa.

- Mở `/lab/city.html?at=122,253.4&gl=1`, đi bằng W vào tiệm Bờ Nam rồi lùi bằng S. Mái ẩn khi vào và hiện khi ra trên cả hai bản.
- Mở `/lab/city.html?at=-102,118.6&gl=1` và đi bằng S. Trên cả hai bản, hai cánh mở và người chơi dừng cách Cô Mai khoảng 62 cm. Khi xuất phát trong tiệm tại `?at=-102,125.4&gl=1`, cửa mở và mái ẩn đúng.
- Tại hàng ngang qua NPC ở (-102, 123), kiểm tra `cityWalkable` với bước 1 mm dọc 2,1 m cửa. Khi bỏ riêng NPC trong phép thử, tâm người chơi có thể đi lệch tối đa 55,1 cm. Bán kính va chạm cộng lại là 62 cm, nên không còn lối qua khi NPC đứng đây. Ngày 17/12, PO đồng ý giữ Cô Mai ở vị trí này. Bản sửa chân nhà giữ nguyên điểm tương tác và quy tắc va chạm.

### Lệnh xác minh ngày 17/12

```powershell
pnpm exec vitest run apps/web/test packages/game-client/test packages/game-config/test packages/domain/test/shipper-rating.spec.ts apps/realtime/test/shipper-runtime.spec.ts --maxWorkers=2 --testTimeout=60000
pnpm --filter @avoria/web... build
pnpm --filter @avoria/game-config --filter @avoria/game-client --filter @avoria/web typecheck
pnpm --filter @avoria/game-config --filter @avoria/game-client --filter @avoria/web lint
pnpm exec prettier --check apps/web/src/lib/whats-new.ts
git -c core.safecrlf=false diff --check
```

Vitest đạt 1.068/1.068 test trong 174 file. Build xuất 31 trang, typecheck đạt. Có cảnh báo Three.js CJS và Node thiếu `--localstorage-file`. Ba lệnh lint chỉ chạy `process.exit(0)`. Prettier đạt với nhật ký người chơi và vùng sửa trên năm file game-client. Cả năm file đã lệch định dạng trên `104d22a4`, giữ nguyên các phần ngoài phạm vi.

### Chân nhà trên Production

Sau khi kiểm tra Local, mở [khu nhà ống](https://xomvuon.online/lab/city?at=-136,-259) và [khu Báo Hà Nội Mới](https://xomvuon.online/lab/city?at=42,174) trên bản công khai, lần lượt bằng WebGL2 và WebGPU ở mức Trung. Trên mỗi backend, 153 điểm sau 51 nhà ống vẫn hở 20 cm. Đối chiếu thêm 98 điểm nền ở chín địa điểm còn lại. Mỗi địa điểm vẫn có khe, mức lớn nhất từ 1,7 đến 20 cm đúng như bảng trước sửa. Không đăng nhập, ghi dữ liệu hay triển khai bản mới.

## Kiểm tra sau khi push 80898007

- [CI](https://github.com/phanhuynh2606/avorialife/actions/runs/49868053385), [build image backend](https://github.com/phanhuynh2606/avorialife/actions/runs/49868053896) và Cloudflare Pages của web và Admin đều báo thành công. Workflow backend đã chạy bước gọi Dokploy. Kết quả đó chưa xác nhận phiên bản đang chạy trên máy chủ.
- Đo lại trên Chrome ở mức Trung sau khi web lên Production, bằng WebGPU và WebGL2. Quán Bà Tư chạm cỏ ở cao độ 3,7 cm tại cả sáu điểm. Hai chậu sát mặt cỏ và lối lát gạch. Bốn điểm dưới Cung Giải Trí cùng cao độ 2 cm với đất. Mỗi backend đều hết khe ở 153 điểm sau 51 nhà ống. Tại chín địa điểm còn lại, đáy chạm hoặc nằm dưới bề mặt, cả 98 mẫu nền khớp với Local. Tổng cộng kiểm tra 62 công trình, giữ nguyên vị trí Cô Mai.

### Cache áo mưa

- Lần kiểm tra `/models/outfits/raincoats.glb?v=5` lúc 01:13 giờ Việt Nam diễn ra trước khi Cloudflare phát hành web lúc 01:14. Lúc 01:15, điểm phục vụ Singapore trả `HIT`, `Age: 99` và 213.356 byte ở URL đó. Cùng đường dẫn không có query trả `MISS` và 84.884 byte, khớp file mới. Service worker cũng lưu theo URL đầy đủ.
- Chuyển phiên bản vào `RAINCOATS_MODEL` trong `packages/assets-manifest/src/index.ts`. Dùng tám ký tự đầu SHA-256 của file, lần này là `0240bb4e`. Khi thay GLB, cập nhật cùng lúc phiên bản và đợi web phát hành xong mới kiểm tra URL mới trên Production.
- Test đối chiếu URL thật được truyền cho `useGLTF` với SHA-256 của file đã xuất. Tái hiện thất bại với `?v=5`. Sau khi sửa, `pnpm exec vitest run packages/game-client/test/raincoat-assets.spec.ts apps/web/test/static-assets-worker.spec.ts --maxWorkers=2` đạt 12/12. Chrome Local dùng preset `female_01` và mưa mô phỏng trên lab phố, tải đúng 84.884 byte trùng từng byte với file gốc trên WebGPU và WebGL2. Kiểm tra áo và mũ trùm khi đi bộ, đi xe đạp và xe máy.
