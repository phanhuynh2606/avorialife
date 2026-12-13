# Hồ Gươm và Tràng Tiền · 14/12/2026

## Giảm khựng khi quay xe qua quảng trường

Trace WebGPU phát hiện tạo pipeline cho Đắc Nguyệt Lâu, gỗ sơn đỏ và các mesh khác khi camera quay về hồ lần đầu. `SceneWarmup` gọi `precompileSceneMeshes` một lần trước khi mở cảnh thành phố. Cả WebGPU và WebGL2 chuẩn bị khung nhìn hiện tại, các nhóm instance kể cả khi ẩn, và các mesh lân cận theo bounding sphere trong tọa độ thế giới kể cả sau lưng camera. Bỏ qua mesh thường bị ẩn. Giới hạn khoảng cách theo sương mù và tầm landmark mức Cao (260 m). Thử mở tới 415 m làm tăng từ 321 lên 393 mesh mà không cải thiện P99 trên vòng chạy nên không dùng. Khi chỉ chuẩn bị mesh gần camera, trace ghi nhận tạo thêm hai pipeline ở khung 304 trên lộ trình 540 khung. Bổ sung nhóm instance và toàn bộ khung nhìn ban đầu đã loại được lần tạo pipeline này trong lượt kiểm tra.

So sánh local cùng bản đồ, trước và sau bước chuẩn bị mesh lân cận, trước khi thêm nhóm instance, thứ tự mới/cũ/cũ/mới. Chrome WebGPU mức Trung, viewport 1100 × 700, DPR trình duyệt 1, canvas rộng 1314 px. Lab tại (73, −410), camera cao 4 m quay quanh đài phun bán kính 13 m trong 180 khung hình. Đo khoảng cách giữa callback requestAnimationFrame. Ngưỡng đếm khựng là trên 50,5 ms để loại sai số ở ba chu kỳ 60 Hz.

| Chỉ số | Trước | Sau |
| --- | --- | --- |
| Thời gian từ mở lab đến khi điều khiển được camera | 11,70 và 11,16 giây | 12,61 và 12,12 giây |
| FPS trung bình | 54 và 54 | 57 và 57 |
| P99 | 117 và 100 ms | 50 và 50 ms |
| Khung vượt ngưỡng | 3 và 3 | 0 và 0 |

Có 45 khung ổn định góc nhìn trước vòng thử. Khi nhảy từ camera lab trên cao xuống sát đường, PerformanceObserver vẫn ghi nhận khung 357–383 ms trong giai đoạn này. Đây là điểm hạn chế khi đổi góc đột ngột. Thử thêm đường liên tục từ tầm lái xe cao 6,5 m, đi 120 khung tới vòng xuyến rồi 420 khung ôm trọn vòng. P99 giảm từ 33 còn 17 ms, hai bản cùng khoảng 59 FPS. Đây là camera chạy tự động trong lab, chưa đo trên điện thoại thật hoặc Production.

### Bản cuối sau khi bổ sung nhóm instance

Đo ở tầm lái xe với lộ trình liên tục 540 khung như trên, mỗi trường hợp mở context Chrome mới. Mỗi hàng là một lượt. Tổng cộng 1.620 mẫu. Không tính lúc mở lab và không chuyển đột ngột từ camera trên cao. Thời gian mở bao gồm tải trang, tài nguyên, chuẩn bị cảnh và bật camera thử nghiệm.

| Local | Mở lab | FPS | P99 | Chậm nhất | Khung trên 50 ms |
| --- | --- | --- | --- | --- | --- |
| WebGPU ngày | 13,65 s | 60 | 17 ms | 17 ms | 0/540 |
| WebGPU đêm | 13,24 s | 60 | 17 ms | 17 ms | 0/540 |
| WebGL2 ngày | 25,02 s | 60 | 17 ms | 17 ms | 0/540 |

Trên cùng tuyến ban ngày, lượt WebGPU trước khi sửa mất 11,32 s để mở lab. Đổi lại thời gian chuẩn bị dài hơn khoảng 2,3 s, tránh được khựng quan sát thấy ở lần quay đầu. Không suy rộng sang mọi GPU. Ảnh và mẫu thời gian từng khung nằm trong `test-results/roundabout/{day,night,gl}.{jpg,json}` trên máy QA. Script local `drive-check.cjs` cần Playwright, Chrome, sharp và bản export web. Bộ test 758/758 đạt trong 130 file, build và typecheck đạt. Lint của ba workspace là script rỗng.

## Góc vào Đinh Tiên Hoàng cạnh điểm đón

- Bo phần vỉa hè nhô ra bằng đường cong trong `fountainLoop`. Mặt đường và va chạm dùng chung các tam giác lồi. Nới thêm 0,32 m tại đầu cung vì góc SUV đã vượt mép khi thử cua bán kính 8,7 m. Thu ô xanh từ 14 × 9 m còn 9 × 7 m. Giữ mốc dịch vụ (73, −410), tâm ô (73, −413,5) và điểm khám phá (64, −418).
- Chỉ đường từ (51, −425) tới ô đón xe giảm từ 83 xuống 37 m. Khoảng cách tính tới chỗ dừng trên phố, chưa tính đi bộ vào ô. Cung mới đi được hai chiều và không đổi quy tắc ở các trục có dải phân cách.
- `visit_square` vẫn tham chiếu `quang_truong`. Kiểm tra cả mốc dịch vụ, tâm ô và điểm khám phá. Test realtime xác minh ghi dấu ở vị trí server. Chưa chạy nhận thưởng sự kiện bằng PostgreSQL.
- So ảnh [Thanh Niên ngày 31/10/2026](https://thanhnien.vn/ngam-ho-guom-mua-thu-2026-tu-tren-cao-den-nhung-goc-pho-quen-185261030161549553.htm) để dựng dãy Coffee Club, cửa vòm, ban công, biển và tầng lùi tại lô 536 và 546. Nhịp cửa, kích thước biển và chi tiết mái là ước lượng. Tận dụng atlas và dùng chung UV, index khi gộp các khối mặt tiền.
- `hanoi-skyline.spec.ts` bổ sung 120 bước ôm cua hai chiều cho mỗi loại xe ngoài 520 bước dưới đây. Vitest đạt 757/757 test trong 130 file với `--maxWorkers=4 --testTimeout=15000`. Build và typecheck ba workspace đạt. Lint chỉ chạy script rỗng.

### Kiểm tra local tại vòng xuyến trước khi sửa warm-up

Chrome WebGPU, mức Trung, viewport 1100 × 700, DPR trình duyệt 1, camera đi quanh tâm ở bán kính 13 m. Đo khoảng cách giữa các callback requestAnimationFrame trong lab. Không phải lượt lái xe đăng nhập.

| Phép đo | Trước | Sau |
| --- | --- | --- |
| Vòng đầu, 180 khung mỗi lượt, thứ tự ABBA | 54 và 54 FPS | 53 và 54 FPS |
| P99 vòng đầu | 100 ms | 100 ms |
| Đã chạy qua một vòng, 360 khung đo | 60 FPS, P99 17 ms | 60 FPS, P99 17 ms |
| Khung trên 50 ms sau khi tải | 0/360 | 0/360 |

ABBA đo trước bước nới mép 0,32 m cuối cùng. Lượt riêng trên bản cuối có bật PerformanceObserver ghi nhận 5/180 khung trên 50 ms ở vòng đầu. Chưa xác định nguyên nhân tất cả các khung chậm. Lượt 360 khung đo trên bản cuối, canvas rộng 1314 px ở cả hai bản. Ảnh QA local nằm trong `test-results/roundabout` (git bỏ qua).

## Điều chỉnh vòng xuyến sau khi chụp bộ 22 góc

Đông Kinh Nghĩa Thục giữ tâm và mép vạch trong ở bán kính 9,35 m. Bán kính ngoài tăng từ 14 lên 16,35 m để dành 7 m mặt đường cho hai quỹ đạo xe. Bổ sung hai dải nối với Đinh Tiên Hoàng và Lê Thái Tổ, dời cột điện về phía bắc và thay vạch chữ V bằng vạch phân làn đứt. Đây là kích thước phục vụ điều khiển trong game. Giữ nguyên tốc độ, góc lái, tuyến NPC và điểm đón xe.

Test trong `hanoi-skyline.spec.ts` dùng `moveCityVehicle` với kiểm tra bó vỉa, sedan điện, SUV và xe máy. Mỗi xe đi hai vòng bán kính 11,4 và 14,4 m và một đường cong từ Đinh Tiên Hoàng sang Lê Thái Tổ. Kiểm tra bốn góc thân xe trên mặt đường qua 520 bước mỗi xe. Không mô phỏng các xe khác trong luồng giao thông.

## Đối chiếu hình khối ngày 14/12

Ở 12/18 góc ban ngày trong báo cáo 13/12, dưới 10% pixel đổi rõ sau khi thu ảnh về 275 × 175 và lấy chênh lệch tuyệt đối trung bình ba kênh RGB lớn hơn 20/255. Nguyên nhân chính là nhiều lô vẫn giữ chiều cao nhà nền 8 m hoặc bị ẩn. Chỉ số này bao gồm chuyển động, bóng và quá trình tải.

- Trong bản đồ, 25 lô dùng `render_height` từ [OpenFreeMap 15/11/2026](https://tiles.openfreemap.org/planet/20261115_080022_pt/14/13009/7212.pbf), © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Hai dãy gộp 280 và 330 ước lượng theo [ảnh Thanh Niên](https://thanhnien.vn/ngam-ho-guom-mua-thu-2026-tu-tren-cao-den-nhung-goc-pho-quen-185261030161549553.htm). Đây là chiều cao thân nhà trước lan can, tum và các chi tiết trang trí. `hanoi-houses.ts` không cộng tầng ngẫu nhiên cho các lô này.
- Mở lại sáu lô 530, 531, 540, 542, 547 và 549. Chỉnh mép tường để tránh lối Nguyễn Xí và các cạnh chung bị trùng. [International Centre, 17 Ngô Quyền](https://officespace.vn/toa-nha/international-centre/) dùng trụ sáng, tầng kính cao, hai hàng cửa nhỏ trên cùng và biển ở mặt Ngô Quyền. Cạnh góc vẫn vát. Gỡ nhà trang trí và collider trước sảnh. Các lô 537 và 544 tiếp tục chừa ngõ Lê Lai. Vị trí [SAVINA](https://savina.com.vn/) ở 44 Tràng Tiền dùng mẫu mặt phố, chưa tái hiện chi tiết cửa hàng.
- Đài phun nước di chuyển từ (61,5, −426,1) tới (49, −411,2) theo polygon nước thứ hai. Co hai trục ngang của GLB còn 70%, cập nhật ghế và mặt va chạm mưa. Dải nhựa và vạch sơn bao quanh dùng bán kính ước lượng. Mặt đường, vỉa hè và vị trí cột điện dùng chung dữ liệu. Không thêm tuyến xe NPC. Vùng đón xe dời từ (60, −410) tới (73, −410), điểm khám phá tới (64, −418). Giữ mã POI, dấu và luật nhận thưởng.
- Ngoài vùng chơi, chạy `python scripts/hanoi-skyline.py <tile.pbf>` với tile trên, Python có Shapely 2 và mapbox-vector-tile. Kết quả gồm 42 khối cao với hộp xoay theo cạnh bao, giữ diện tích xấp xỉ, và 242 cụm mái thấp gộp theo khoảng cách, dùng 5 m ở nền xa. Các khối không có collider. Kính và ô sáng phía xa dùng mặt phẳng thay cho hộp kín.
- So sánh Local bằng `/lab/city` ở chế độ Từ trên xuống. Playwright điều khiển cùng CameraControls qua `setLookAt` trong bản lab, với cùng camera cho từng cặp 1100 × 700, ban ngày và ban đêm. HTML ngày 14/12 có bản đồ 27 lô và 22 góc. Ảnh tư liệu theo khu vực có thể dùng lại ở nhiều góc. Chưa có ảnh khảo sát từng mặt nhà hay dữ liệu đo cao thực địa. Giữ riêng góc đối chứng ở Plaza và nhà thờ.
- Build, typecheck các workspace game-config, game-client và web. Vitest theo lệnh 13/12 bên dưới, với `--maxWorkers=3 --testTimeout=15000`, đạt 755 test trong 130 file. Lint vẫn là script rỗng. Kiểm tra các tuyến 509, 510, 515, 563 và 665 ở bước tối đa 0,5 m. Không cần migration. Client và server phải cùng phiên bản dữ liệu vị trí.

### Đo lại ngày 14/12

Trong 22 góc mới, 17 góc ban ngày vượt ngưỡng 10% pixel đổi rõ. Bộ góc này chọn theo các lô cần đối chiếu, khác bộ 18 góc ban đầu. Không thể so hai tỷ lệ để suy ra mức cải thiện toàn bản đồ. Đã mở HTML trong Chrome ở chiều rộng 375 và 1440 px, kiểm tra giải mã 132 ô ảnh (88 ảnh game và 44 lần hiển thị ảnh tham chiếu), phóng to và đổi buổi.

Cùng một Chrome, WebGPU Trung, DPR 1,195, Scale 1,00, chụp bản trước rồi bản sau. Mỗi ô là trước → sau. Cả 12 mẫu báo P95 16,8 ms.

| Góc             | FPS     | Draw calls | Tam giác          | Stutter |
| --------------- | ------- | ---------- | ----------------- | ------- |
| Vòng xuyến ngày | 60 → 60 | 160 → 192  | 664687 → 992727   | 2 → 4   |
| Vòng xuyến đêm  | 60 → 61 | 190 → 160  | 951143 → 685825   | 0 → 0   |
| Ngô Quyền ngày  | 60 → 59 | 253 → 287  | 657797 → 962745   | 0 → 0   |
| Ngô Quyền đêm   | 60 → 60 | 272 → 289  | 871067 → 969272   | 0 → 0   |
| Qua hồ ngày     | 60 → 59 | 353 → 382  | 663918 → 1039678  | 0 → 0   |
| Qua hồ đêm      | 60 → 60 | 381 → 382  | 1037026 → 1038142 | 0 → 0   |

Số tam giác và draw calls dao động theo lúc tải cảnh. Một lượt đo quanh mức 60 FPS chưa chứng minh bảo toàn hiệu năng, đặc biệt khi chuyển camera tới vòng xuyến. Chưa kiểm tra thiết bị di động thật hay phiên chơi đăng nhập.

## Mốc 13/12 · Phạm vi

Bản đồ đi bộ giữ biên cũ. Khối ở xa chỉ phục vụ góc nhìn, không mở rộng vùng di chuyển. Dãy cửa hàng có biển và tủ trưng bày minh họa. Không dùng ảnh báo chí làm texture.

| Khu vực                                            | Căn cứ                                                                                                                                                                                                                   | Cách dựng                                                                                                                                  |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Bờ Tây nhìn qua Tháp Rùa, Bưu điện và quảng trường | [Thanh Niên, 31/10](https://thanhnien.vn/ngam-ho-guom-mua-thu-2026-tu-tren-cao-den-nhung-goc-pho-quen-185261030161549553.htm)                                                                                            | Tách lớp cây, mái thấp và cao ốc. Dùng kích thước khối từ dữ liệu bản đồ thay vì suy số tầng từ ảnh.                                       |
| Tràng Tiền, Hàng Khay, Hàng Bài                    | [Phố Tràng Tiền ngày 06/12](https://thanhnien.vn/thu-tuong-sec-an-kem-trang-tien-pho-ha-noi-va-dao-pho-co-18526120701001381.htm)                                                                                         | Chọn cạnh quay ra tim phố, kiểm tra cạnh lộ trước khi thêm kính, diềm, biển, bồn cây và lan can. Giữ nguyên chiều cao tầng của lô hiện có. |
| Plaza, Nhà thờ Lớn                                 | [Văn Hóa, đăng 09/12](https://beta.baovanhoa.vn/giang-sinh-ve-som-tren-nhung-con-pho-ha-noi.html), [VOV, đăng 12/12](https://vov.vn/du-lich/cuoi-tuan-dao-pho-ha-noi-tan-huong-khong-khi-don-giang-sinh-post1357633.vov) | Viền sáng theo cột và gờ, kính tròn nhà thờ, hắt sáng theo atlas. Phần chính của GLB và hệ thống tải theo khoảng cách được giữ lại.        |
| Vườn hoa, Cảm Tử Quân và các tượng                 | [VTV, 21/11](https://vtv.vn/khai-mac-ngay-van-hoa-viet-nam-2026-tai-ha-noi-ron-rang-dieu-hanh-di-san-quanh-ho-hoan-kiem-100261121104847071.htm)                                                                          | Tăng độ phủ cây, giữ khoảng trống quanh rễ đa, thêm ánh hắt trên bệ. Không dựng sân khấu sự kiện thành công trình cố định.                 |
| Thê Húc, Ngọc Sơn, Kem Tràng Tiền                  | [Znews, 24/11](https://lifestyle.zingnews.vn/tac-cau-the-huc-post1698713.html)                                                                                                                                           | Ánh hắt đỏ trên cầu, độ sáng thấp hơn trên sàn. Cửa hàng có biển xanh và ba cửa vòm.                                                       |

## Hình học và kiểm tra vị trí

Nguồn [OpenFreeMap 14/13009/7212 ngày 15/11/2026](https://tiles.openfreemap.org/planet/20261115_080022_pt/14/13009/7212.pbf), © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), OpenMapTiles. Cùng hệ tọa độ với `scripts/import-osm-vector-tile.py`, bbox 105.8490 21.0245 105.8558 21.0330, shift 145.47 -55.66. Tách từng polygon trước khi lấy tâm, bỏ phần hide_3d. Chọn 12 khối phía đông và tây nam, bao gồm cụm văn phòng gần Trần Quang Khải và các khối khách sạn ở khu Metropole, Meliá. Dùng hộp bao theo trục và render_height từ tile, không xác nhận tên hay số tầng từng tháp. Cửa sổ và màu vật liệu là diễn họa. Không thay đổi camera far để tải cả thành phố.

[Thông tin ngừng bán ở 35 Tràng Tiền](https://tuoitre.vn/kem-trang-tien-dung-ban-tai-so-35-trang-tien-sau-gan-70-nam-10026090421262331.htm) dẫn tới nhiều cơ sở. Chọn 18 Hàng Bài theo ảnh tháng 11. [Tọa độ tham khảo của địa chỉ](https://hanoi.worldplaces.me/vi/review/91004233-si-cuisine-and-mixology-18-hang-bai.html) là 21.02443, 105.85295. Vị trí này rơi vào đường vành đai bổ sung trong game. Dùng hai lô 938 và 939 phía tây Hàng Bài, giữ va chạm theo lô và đặt điểm dừng tại (205, 408), lệch khoảng 17 m. Trả lô 496 về hình gốc. Mã dấu, điều kiện nhận danh hiệu, bán kính và kiểm tra vị trí ở server giữ nguyên. Không cần migration.

## Kiểm tra Local

Chạy bản export của apps/web tại /lab/city?at=x,y bằng Chrome WebGPU, 1100 × 700, Trung, DPR 1.195. So tại 12 giờ và 21 giờ Việt Nam, tắt HUD. Một số ảnh thật khác tiêu cự hoặc chỉ minh họa khu vực lân cận. Xe cộ, thời điểm tải GLB và bóng đổ có thể thay đổi giữa hai ảnh.

| Góc                            |    x |    y | Bước xoay |
| ------------------------------ | ---: | ---: | --------: |
| Bờ tây nhìn qua Tháp Rùa       |   44 |    5 |         5 |
| Tràng Tiền Plaza               |  252 |  318 |         4 |
| Rạp Công Nhân nhìn về hồ       |  385 |  351 |         1 |
| Dọc phố Tràng Tiền             |  322 |  331 |         5 |
| 18 Hàng Bài                    |  212 |  402 |         2 |
| Hàng Khay                      |  150 |  291 |         4 |
| Bưu điện Hà Nội                |  250 |  176 |         5 |
| Đông Kinh Nghĩa Thục           | 61.5 | -418 |         0 |
| Đầu phố Hàng Đào               |   40 | -460 |         2 |
| Cầu Thê Húc                    |  217 | -278 |         1 |
| Đảo Ngọc Sơn                   |  156 | -283 |         0 |
| Tượng đài Lý Thái Tổ           |  353 |   85 |         5 |
| Tượng đài Cảm Tử Quân          |  285 | -307 |         0 |
| Nhà thờ Lớn                    | -145 |  -73 |         2 |
| Sân tượng Đức Mẹ               | -173 |  -78 |         2 |
| Dọc đường Lê Thái Tổ           |   44 |    5 |         0 |
| Từ góc Plaza nhìn dọc trục phố |  252 |  318 |         5 |
| Sảnh 45 Tràng Tiền             |  251 |  282 |         5 |

Để lặp góc chụp, cuộn 360 tại (850, 400), kéo từ đó đến (850 − 98 × bước xoay, 342) trong 18 bước. Chờ cảnh ổn định rồi kiểm tra từ tầm người. Cơ chế tránh che nhân vật có thể làm mất một phần tán ở sát camera.

### Kết quả đo trên máy phát triển

Mỗi ô ghi giá trị trước → sau. Đây là ảnh chụp bộ đếm ở từng góc, chịu ảnh hưởng của streaming, xe cộ và tải máy. Ảnh trước mở riêng từng buổi, ảnh sau chuyển từ ngày sang đêm trên cùng cảnh. Chênh lệch số tam giác giữa hai lần tải không phản ánh riêng chi phí của thay đổi. Lớp nền luôn thêm ba draw call. Viền kiến trúc dùng tối đa một draw call cho từng GLB được trang trí khi xuất hiện.

| Vị trí                        |       FPS |     P95 ms | Draw calls |          Tam giác | Khựng |
| ----------------------------- | --------: | ---------: | ---------: | ----------------: | ----: |
| Bờ tây nhìn qua Tháp Rùa ngày | 120 → 137 |   14 → 8.1 |  421 → 386 |  1226238 → 824374 | 0 → 0 |
| Bờ tây nhìn qua Tháp Rùa tối  | 143 → 144 |  7.1 → 7.1 |  422 → 387 |  1234164 → 825758 | 0 → 0 |
| Tràng Tiền Plaza ngày         | 142 → 144 | 7.1 → 13.9 |  141 → 198 |  691519 → 1208433 | 0 → 0 |
| Tràng Tiền Plaza tối          | 144 → 143 |  7.2 → 7.1 |  191 → 198 | 1132121 → 1168640 | 0 → 0 |
| 18 Hàng Bài ngày              | 137 → 137 | 34.7 → 7.4 |  238 → 206 |  1019253 → 610259 | 0 → 0 |
| 18 Hàng Bài tối               | 132 → 131 | 41.7 → 7.1 |  202 → 248 |  584056 → 1014208 | 1 → 0 |
| Hàng Khay ngày                | 144 → 144 |  7.1 → 7.5 |  183 → 155 |  1266734 → 859148 | 0 → 0 |
| Hàng Khay tối                 | 144 → 145 |  7.2 → 7.2 |  191 → 157 |  1277208 → 860558 | 0 → 0 |
| Cầu Thê Húc ngày              | 133 → 143 |  7.7 → 7.2 |  186 → 190 |   913738 → 956163 | 0 → 0 |
| Cầu Thê Húc tối               | 144 → 144 |  7.2 → 7.2 |  224 → 191 |  1479332 → 957551 | 0 → 0 |
| Đảo Ngọc Sơn ngày             | 144 → 144 |  7.2 → 7.2 |  196 → 201 | 1363225 → 1404684 | 0 → 0 |
| Đảo Ngọc Sơn tối              | 144 → 144 |  7.3 → 7.1 |  196 → 201 | 1363328 → 1406048 | 0 → 0 |

Trên 12 mẫu ghép cặp, trung vị FPS là 143,5 → 144 và trung vị của các giá trị P95 là 7,2 → 7,2 ms. Riêng Plaza ban ngày, hai lần đo lại ở 198 draw call có P95 bằng 14,0 ms. Mẫu trước ở 141 draw call và 691.519 tam giác. Mẫu sau cùng khoảng tải ở 149 draw call và 727.292 tam giác cho P95 bằng 7,2 ms. Trong một lần đứng yên khác, 5 mẫu cách nhau 1,6 giây cho 144 FPS, 148–198 draw call và P95 7,1–7,2 ms. Chưa thể quy chênh lệch cho một nguyên nhân duy nhất.

WebGL2 tại (44, 5) hiển thị được cả hai buổi, P95 lần lượt 7,6 và 7,7 ms.

### Kiểm thử

- `pnpm exec vitest run packages/game-client/test packages/game-config/test apps/realtime/test/hanoi-discovery.spec.ts apps/web/test/discovery-book.spec.tsx --maxWorkers=4` đạt 754 test trong 130 file. Đã kiểm tra lại hash terrazzo sau khi đổi mẫu lát. Các hash bề mặt khác giữ nguyên.
- Build và typecheck cho game-config, game-client và web đạt. Script lint của ba workspace chỉ gọi process.exit(0). Prettier kiểm tra các file TypeScript mới và fixture pixel.
- Không thay cơ chế nhận dấu, không ghi lại lịch sử cũ. Đã cập nhật mục Dạo phố Tràng Tiền ở [Cẩm nang 27](https://app.notion.com/p/415c49753825815fba9cd72f8c7b6845).
- Chưa đo trên thiết bị di động thật hoặc Production. Không dùng những lần chụp chạy song song làm benchmark.
