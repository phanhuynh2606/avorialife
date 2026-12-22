# Khựng khi chuyển khu

## Vào lại khu đã ghé ngày 22/12/2026

Trước đây mỗi lần đổi khu đều biên dịch lại toàn bộ shader. Khi gỡ cảnh, Three.js r186 xoá pipeline không còn vật nào dùng. Tên buffer trong WGSL lại lấy theo bộ đếm toàn cục (`NodeBuffer_<id>`), nên cùng một shader ở lần dựng sau ra mã khác. Lần thứ hai ra phố có 366/367 đoạn mã trùng cấu trúc nhưng chỉ 127 đoạn trùng từng ký tự.

`retain-pipelines.ts` đánh số buffer theo từng shader và giữ pipeline khi gỡ cảnh. Chỉ áp dụng cho WebGPU.

Bản build production chạy local, Edge headless 1366 × 800, một tài khoản, cùng phiên. Thời gian màn chờ (ms) ở lần vào lại, sau khi đã ghé cả hai khu:

| GPU | Khu | Trước | Sau |
|---|---|---:|---:|
| Intel UHD | Về vườn | 4.466 / 4.539 | 1.346 / 1.418 |
| Intel UHD | Ra phố | 6.341 / 6.219 | 4.397 / 4.376 |
| NVIDIA GTX 1650 Ti | Về vườn | 5.983 | 1.504 |
| NVIDIA GTX 1650 Ti | Ra phố | 6.809 | 4.407 |

Số shader tạo lại ở lần vào lại giảm từ 67 xuống 0 (vườn) và từ 359 xuống 2–6 (phố). Lần đầu vào mỗi khu gần như không đổi. Ảnh vườn và phố ở lần vào thứ hai không thấy khác biệt.

Phần còn lại:

- Ra phố còn khoảng 1,9 giây CPU ở bước chuẩn bị đường phố vì Three.js dựng lại mã cho từng cụm InstancedMesh. Muốn bỏ hẳn phải giữ cảnh phố trong bộ nhớ khi về vườn.
- Trên Intel UHD, cả hai bản đều có khung 63–94 ms trong 4 giây đầu sau khi vào khu. Trên NVIDIA chỉ có tối đa một khung 63 ms.
- WebGL2 vẫn chạy nhưng không nhanh hơn. Chưa đo trên điện thoại thật.

## Vào phố và tiếp đất ngày 15/12/2026

### Production trước bản sửa avatar

Chrome WebGPU 1280 × 900 tại `xomvuon.online/play`, bản `8cea1b08`, nhân vật xuất hiện trước showroom. Xóa HTTP cache, bấm đăng nhập rồi giữ D khi màn chờ tắt. Mất 11.635 ms đến khi minimap cho thấy nhân vật di chuyển, khoảng frame lớn nhất 1.091 ms. Ba lần tải lại đã đăng nhập lần lượt mất 15.851 / 11.346 / 10.904 ms, khoảng frame 1.276 / 1.249 / 1.143 ms. Các lượt này có thời tiết, cache và tài khoản khác local.

Một lần chạy riêng có CPU profiler ghi nhận task 1.189 ms, 502/905 mẫu trong cửa sổ ước lượng đi qua `getVertexPosition` của thao tác đo chân. Không dùng lần đó để so thời gian. Mỗi clip từng nhân lại ma trận cho từng đỉnh giày ở mỗi mẫu. Hiện tính trước tọa độ theo từng xương, chỉ chiếu lên trục Y khi đo và dùng lại danh sách đỉnh theo geometry. Không giảm tần suất mẫu hoặc bỏ bớt đỉnh. Dùng lại cách tính Three.js nếu trọng số morph thay đổi.

### Local WebGPU

Trên `localhost:3000/play`, đăng nhập sẵn, cùng Chrome 1280 × 900 và checkpoint (166,3 / 887,39), không pet, rời trang trước mỗi lượt. Không xóa cache giữa ba lượt. Dùng phím D trong 300 ms khi màn chờ biến mất. Mốc cuối là frame đầu tiên tọa độ trên minimap thay đổi. Các giá trị tính bằng ms, không bật CPU profiler.

| Chỉ số | 8cea1b08 | Sau sửa |
| --- | --- | --- |
| Màn chờ | 8978 / 8865 / 8802 | 8166 / 7952 / 7985 |
| Mở trang tới di chuyển | 9056 / 8923 / 8854 | 8286 / 8007 / 8040 |
| Khoảng frame lớn nhất khi tải | 1272 / 1217 / 1230 | 272 / 233 / 242 |
| Long task lớn nhất khi tải | 1253 / 1213 / 1226 | 253 / 228 / 224 |
| JS heap sau khi di chuyển (MiB) | 418 / 756 / 453 | 401 / 392 / 383 |

Trong 3 giây sau cả sáu lượt không có long task. JS heap không ép GC, số mẫu chưa đủ để đánh giá rò rỉ. Bản đo sau đã bao gồm sửa mặt tiền, trước thay đổi WebGL2 và mép cổng Đông Hồ.

### Nền cửa hàng

[Nhân vật và mèo trước showroom trên /play local](showroom-2026-12-15.png). Sân thật cao 220 mm, nền lối đi bên dưới 75 mm. Đối chiếu GLB ngoại thất bằng ray từ trên xuống trên lưới 10 cm, lọc điểm đi được, so với cao độ chân (ngưỡng 12 mm). Sửa nền thú y, tiệm may, chợ trời, nhà văn hóa, quán ăn vặt, tiệm gội đầu, tiệm xe đạp và trung tâm sát hạch. Hai chòi câu không bị thấp trong mẫu. Ghế, chậu và xe trưng bày trước tiệm xe đạp không tính là nền. Quét đường theo tâm các polygon đi được phát hiện chỗ lối vào cổng Đông Hồ đè lên vỉa hè cao hơn 70 mm. Các phép quét không bao quát toàn bộ lưới tam giác hoặc mọi động tác.

Quét lại tâm 879 đoạn đường, 3.109 vỉa hè, 2.192 lối đi và 1.004 ngõ đi được, không còn điểm hụt trong mẫu.

### Local WebGL2

[Dữ liệu 6 lần mở trang WebGPU và 28 lần chuyển khu WebGL2](play-2026-12-15.csv). Cùng cách đi và cách đo như ngày 14, Chrome 1280 × 900, ép fallback. Khi có KHR_parallel_shader_compile, chia phần biên dịch phố thành bốn nhóm chạy đồng thời. Giới hạn lượt vẽ mới ở 4 ms mỗi frame, không thể ngắt một lệnh WebGL đang chạy. So với nhóm fallback-play ngày 14, khác phiên và không kiểm soát được cache shader. Bảng ghi ms hiện màn chờ lần đầu / lặp lại.

| Khu | Ra phố trước | Ra phố sau | Vào khu trước | Vào khu sau |
| --- | --- | --- | --- | --- |
| Showroom | 17535 / 13479 | 7138 / 8160 | 2317 / 1534 | 2296 / 1432 |
| Cung Giải Trí | 15061 / 13266 | 6837 / 6850 | 930 / 437 | 2856 / 575 |
| Vườn | 17749 / 16215 | 7640 / 7563 | 3686 / 1754 | 4210 / 2051 |
| Thú y | 16944 / 17024 | 6884 / 6716 | 1162 / 1736 | 1267 / 1130 |
| Tiệm may | 14609 / 15615 | 7265 / 6780 | 558 / 492 | 2313 / 574 |
| Tiệm gội đầu | 15905 / 14302 | 6694 / 6766 | 453 / 489 | 522 / 524 |
| Chợ trời | 15208 / 17018 | 6469 / 6505 | 609 / 539 | 666 / 610 |

Trong 12 lượt từ phòng ra phố có đo phím, trung bình từ giữ S tới minimap đổi sau phím đi ngang giảm 16.557 → 8.006 ms. Không thu input hay heap cho vườn. Cả 28 lượt không có long task trong 3 giây sau tải, khoảng frame sau tải tối đa 42 ms. JS heap tối đa 944 MiB, chưa ép GC hoặc đo GPU. Chiều vào Cung, tiệm may và vườn chậm hơn trong mẫu. Vào thú y vẫn có khoảng frame 322 / 369 ms trong lúc tải. Một lần trace riêng ghi nhận getProgramParameter chờ 177 ms ngay sau linkProgram.

### Kiểm tra bổ sung sau khi sửa Shiba

Gắn bộ đếm riêng trong phiên chẩn đoán WebGL2 xác định lệnh chờ shader đồng bộ thuộc SkinnedMesh 7.559 đỉnh trong dog.glb. Shiba dùng FarmAnimal còn ba loài khác trong phòng dùng AnimatedPet. Cho Shiba gọi usePrecompiled như các loài còn lại. Những lượt có gắn bộ đếm hoặc profiler không nằm trong CSV.

- Thú y WebGL2 sau sửa (webgl2-shiba) có đủ thú tại khu trưng bày. Chiều vào chờ 1.350 / 1.000 ms, khoảng frame 304 / 358 ms. Chiều về 7.013 / 6.823 ms. Một lần đo CPU riêng khi quay lại vẫn có khoảng frame 359 ms nhưng long task lớn nhất chỉ 58 ms. Chưa xác định hết nguyên nhân chờ frame.
- Cổng Bắc, Đông Hồ và Nam (webgl2-gates) đều qua đủ hai vòng. Lần đầu từ vườn ra phố ghi nhận long task sau tải lần lượt 90 / 97 / 77 ms, lần sau không có. Lúc mở trang riêng để đặt checkpoint có khoảng frame tới 416 ms trong nhóm đo sảnh WebGL2 và 401 ms trên WebGPU ở lượt B cũ. Các lần mở trang này xóa HTTP cache, tách khỏi thời gian chuyển khu.

### Sân sát hạch trên /play local

Tài khoản QA cách ly có xe đúng hạng và snapshot ở bước SAFETY, tạo từ cấu hình trong repo. Mở trang trước cổng, bấm Vào sảnh, giữ W tới khi nút Ra sân bật, bấm vào sân, đi S về sảnh. Mỗi sân hai vòng liên tục. Xác minh nút hoạt động, đổi khu và quay lại. Sảnh và sân không có minimap như phố nên không suy ra thời gian tới khi di chuyển từ bảng. Đơn vị ms màn chờ lần đầu / lặp lại.

| Sân | WebGPU vào | WebGPU về | WebGL2 vào | WebGL2 về |
| --- | --- | --- | --- | --- |
| A1 | 419 / 385 | 362 / 367 | 2443 / 2459 | 699 / 685 |
| B | 505 / 435 | 368 / 366 | 1028 / 951 | 648 / 647 |
| B đời trước | 470 / 422 | 366 / 368 | 975 / 940 | 647 / 610 |

Không có long task trong 3 giây sau 24 lượt sảnh ↔ sân. WebGL2 riêng A1 tốn 2.128 / 2.110 ms ở bước chuẩn bị shader. Chưa có đối chứng cho sân, chưa kiểm tra bài thi từ đăng ký đến nhận bằng.

### Sân cũ đi trực tiếp từ phố

Snapshot A1 lịch sử dùng sharedCourseA1, xe máy đã lên ở vòng trước cổng. Trước khi sửa, bấm Bỏ lượt thi trong sân cũ khiến server chuyển sang FAILED nhưng người chơi còn ở bãi trống. Hook useDrivingExam đã bỏ đường thi khi hết lượt mà không yêu cầu rời sân. Sân này không có trạm trả xe như sân mới. Giữ đường thi tới lúc rời sân và phát leaveInterior sau khi có kết quả cuối ở DRIVING_LEGACY.

Sau sửa, hai lượt độc lập mỗi backend, mỗi lượt tạo lại trạng thái chuẩn bị thi vì bỏ thi kết thúc lượt. WebGPU vào sân 487 / 468 ms, về phố 6.006 / 5.887 ms. WebGL2 vào 613 / 468 ms, về 7.615 / 7.455 ms. Bốn lần đều trở về đúng (125,15 / 898,21), không có long task trong ba giây sau tải. Chưa chạy đến đích để kiểm chứng trường hợp thi đỗ.

### Đối chiếu phạm vi hai ngày

[Ngày 14](play-2026-12-14.csv) có 152 lượt và [ngày 15](play-2026-12-15.csv) có 89 lượt, gồm cả mẫu trước sửa. Đối chiếu INTERIORS với tuyến /play gồm showroom, Cung Giải Trí và hai cầu thang, thú y, tiệm may, tiệm gội đầu, chợ trời, sảnh sát hạch, ba sân qua sảnh và sân cũ trực tiếp. Hàng Hành nằm ngay trong phố. Bốn cổng vườn được đo riêng. WebGL2 vào sảnh có số nhưng chiều từ sảnh thẳng ra phố chỉ có WebGPU trong hai CSV. Không gộp các bản để tính một tốc độ chung.

Ngày 15, khoảng frame sau tải lớn nhất 99 ms, long task lớn nhất 97 ms, cửa sổ 3 giây. Chấp nhận còn khựng trong lúc tải theo trao đổi với chủ dự án. Chưa đo bộ nhớ GPU, chơi dài trên thiết bị yếu hay xác nhận bản mới trên Production.

### Bổ sung chiều sảnh → phố và kiểm tra bộ nhớ

[20 lượt bổ sung](lobby-heap-2026-12-15.csv) trên bản local cuối, Chrome 1280 × 900, WebGL2 ép fallback trước, sau đó WebGPU (NVIDIA Ampere). Mỗi backend dùng một context, năm vòng liên tục không tải lại trang. Bấm E, chọn Trung tâm sát hạch, bấm Vào sảnh check-in rồi giữ S để ra phố. Đo sau khi màn chờ tắt 3 giây, sau đó mới gọi HeapProfiler.collectGarbage và Runtime.getHeapUsage. Hai vòng WebGL2 đầu còn có hướng dẫn tân thủ. Kiểm tra ảnh sau vòng cuối thấy đúng nhân vật ở cửa, có minimap và lời nhắc E.

| Backend | Vào sảnh, trung vị ms | Về phố, trung vị ms | Khoảng frame sau tải lớn nhất, ms | JS heap ở phố sau GC từng vòng, MiB |
| --- | --- | --- | --- | --- |
| WebGL2 | 731 | 6646 | 38 | 71,8 / 73,4 / 74,5 / 75,8 / 76,8 |
| WebGPU | 1064 | 9530 | 73 | 64,2 / 65,0 / 65,6 / 66,2 / 66,6 |

JS heap tăng 5,0 MiB trên WebGL2 và 2,4 MiB trên WebGPU từ vòng 1 đến vòng 5. Chưa thấy mức ổn định, chưa phân biệt được cache và rò rỉ. Màn chờ WebGPU khi về phố dài hơn loạt ngày 14 (4.074 / 3.694 ms), riêng bước avoria-city-prepare mất 2.003–2.217 ms ở năm lần về. Chưa xác định nguyên nhân, hai phiên khác điều kiện GC và cache. Không dùng loạt kiểm tra bộ nhớ để tính mức cải thiện trước/sau.

## Nghiệm thu tại localhost:3000/play ngày 14/12/2026

Đo trên trang chơi đăng nhập, với API, realtime, PostgreSQL và Redis riêng ở máy local. Chrome 1280 × 900, cùng tài khoản cấp 50. Cả hai lần dùng bản xuất Next.js không gắn probe lab. Cùng server web lần lượt phục vụ `5af7e874` và bản sửa 8 nhóm WebGPU, ngân sách vẽ ấm mới 4 ms khi ra phố. [Dữ liệu từng lượt /play](play-2026-12-14.csv) tách khỏi mọi lượt lab. Không suy ra tốc độ Production từ bảng này.

Trước mỗi cặp khứ hồi, rời trang, đặt checkpoint nhân vật thử ở vị trí hợp lệ trước cửa, xóa HTTP cache trong phiên test và tải lại /play. Không xóa cache giữa hai vòng. Tại phố bấm E, trong phòng đi W rồi S qua cửa ra. Tại cổng Hàng Trống dùng Về vườn rồi đi S qua cổng. Không tính khởi động trang. Thời gian dưới đây là ms giữa hai frame đầu quan sát thấy và hết màn chờ `.ls`.

| Tuyến WebGPU | Gốc lần 1 | Gốc lần 2 | Sửa lần 1 | Sửa lần 2 |
| --- | ---: | ---: | ---: | ---: |
| Phố → vườn | 2400 | 1846 | 2450 | 1776 |
| Vườn → phố | 8671 | 8406 | 4639 | 4480 |
| Phố → showroom | 1272 | 902 | 2473 | 1075 |
| Showroom → phố | 8287 | 15256 | 8367 | 4183 |
| Phố → Cung Giải Trí | 834 | 304 | 837 | 304 |
| Cung Giải Trí → phố | 7302 | 7247 | 4090 | 4050 |
| Phố → thú y | 771 | 597 | 675 | 566 |
| Thú y → phố | 10118 | 14573 | 4065 | 4078 |
| Phố → tiệm may | 663 | 485 | 601 | 477 |
| Tiệm may → phố | 10941 | 14598 | 4177 | 4001 |
| Phố → tiệm gội đầu | 461 | 416 | 436 | 407 |
| Tiệm gội đầu → phố | 10733 | 15139 | 4589 | 4173 |
| Phố → chợ trời | 642 | 423 | 563 | 435 |
| Chợ trời → phố | 9990 | 12986 | 4784 | 4349 |

Màn chờ 14 lần về phố giảm trung bình từ 11.018 xuống 4.573 ms. Chiều còn lại tăng từ 858 lên 934 ms, chủ yếu ở showroom. Lần đầu rời showroom vẫn mất 8.367 ms, riêng chuẩn bị phố 5.342 ms. Khoảng frame lớn nhất khi tải của 28 lượt giảm từ 365 xuống 246 ms. Ngoài bảng còn một lần về vườn đầu phiên sau tạo nhân vật có khoảng frame 320 ms. Không kết luận hết khựng khi tải.

Trong 12 lượt từ phòng ra phố mỗi bản, từ trước khi giữ S đến lúc minimap đổi vị trí sau phím A hoặc D trung bình 12.482 → 5.630 ms. Mốc này gồm cả đi bộ tới cửa, chuyển tối, màn chờ và độ trễ gửi phím. `keyToMapMs` đo từ keydown tới frame thấy tọa độ minimap thay đổi. Không có phép đo này cho tuyến vườn. `loadingGapMs` và `afterGapMs` lấy khoảng frame trên 30 ms kết thúc trong màn chờ và trong 3 giây sau đó. `afterTaskMs` lấy long task giao cửa sổ sau tải. 0 nghĩa là không ghi nhận vượt ngưỡng. `heapMiB` là JS heap chưa ép GC. Hai vòng mỗi tuyến chưa đủ để kết luận về rò rỉ hoặc p95. Không kiểm soát cache shader, CPU nền hoặc thời tiết game.

### Đối chứng WebGL2 trong /play

Chrome tắt WebGPU trong phiên QA, xác nhận `avoria-webgl-prepare` khi tải phố. Đo 28 lượt mỗi bản, cùng checkpoint và thao tác như WebGPU. Đã thay 8 lượt đối chứng showroom và vườn trùng lúc Blender chạy bằng hai vòng mới cho từng địa điểm. Thứ tự chạy khác nhau, bản sửa đo trước bản gốc. Không gộp số liệu hai backend.

| Chỉ số WebGL2 (ms) | 5af7e874 | Bản sửa |
| --- | ---: | ---: |
| Màn chờ về phố, trung bình 14 lượt | 19.382 | 15.709 |
| Màn chờ rời phố, trung bình 14 lượt | 1.641 | 1.193 |
| Giữ S tới minimap di chuyển ở phố, trung bình 12 lượt | 19.996 | 16.557 |
| Khoảng frame lớn nhất khi tải | 489 | 437 |
| Khoảng frame lớn nhất trong 3 giây sau tải | 96 | 65 |

Ở cả hai bản, khoảng frame tệ nhất là lần đầu vào thú y. Không có long task trong cửa sổ 3 giây sau tải ở 56 lượt WebGL2. JS heap lớn nhất khi rời phòng là 532 → 951 MiB, sau đó giảm về 417 MiB ở cuối chuỗi bản sửa. Chưa tách GC và bộ nhớ GPU, chưa loại trừ hồi quy bộ nhớ. Hai bảng so sánh chuyển khu dùng GLB Cung Giải Trí trước khi sửa lan can.

### Cầu thang trong Cung Giải Trí

Đi bằng phím theo thứ tự 1 → 2 → 3 → 2 → 1 hai vòng trong cùng phiên. Cả ba nhóm dùng mã chuyển cảnh mới. Thời gian trước khi thấy màn chờ phụ thuộc đoạn đi bộ và vị trí dừng chụp ảnh, chỉ so thời gian màn chờ.

| GLB và backend | Lượt đầu theo thứ tự trên (ms) | Lặp lại (ms) | Trung bình (ms) |
| --- | --- | --- | ---: |
| Cũ, WebGPU (`stairs-play`) | 444 / 379 / 75 / 75 | 74 / 74 / 81 / 82 | 161 |
| Mới, WebGPU (`stairs-final`) | 469 / 417 / 76 / 136 | 122 / 118 / 124 / 236 | 212 |
| Mới, WebGL2 (`stairs-gl`) | 382 / 354 / 77 / 77 | 76 / 84 / 77 / 75 | 150 |

Chưa xác định nguyên nhân tăng 51 ms trên WebGPU. Trong 24 lượt, không ghi nhận khoảng frame trên 30 ms khi màn chờ hiện, sau đó có một lượt 62 ms. [Ảnh WebGPU](../../city/cung-giai-tri-visual-review/runtime/lan-can-play-webgpu.png) và [ảnh WebGL2](../../city/cung-giai-tri-visual-review/runtime/lan-can-play-webgl2.png) trích vùng tay vịn tầng 2. Kiểm tra bốn vị trí mỗi backend khi đi lên, không thấy mặt đồng xuyên mặt gỗ như bản cũ. Chưa kiểm tra mọi góc trong game.

### Các tuyến bổ sung trên bản sửa WebGPU

Hai vòng tại từng cổng, bấm Về vườn rồi đi qua cổng vườn. Tại Trung tâm sát hạch, bấm E, chọn Trung tâm sát hạch, tính từ lúc bấm Vào sảnh check-in, sau đó giữ S để ra phố. Đơn vị ms màn chờ.

| Điểm | Rời phố lần 1 / 2 | Về phố lần 1 / 2 |
| --- | ---: | ---: |
| Bắc | 2.554 / 1.859 | 5.596 / 7.067 |
| Đông Hồ | 2.551 / 1.827 | 4.209 / 4.111 |
| Nam | 2.415 / 1.853 | 3.962 / 3.977 |
| Sảnh sát hạch | 916 / 591 | 4.074 / 3.694 |

Chưa đo đối chứng hoặc WebGL2 cho 16 lượt này. Cổng Bắc có khoảng frame 134 ms sau khi về phố. Chưa đo chuyển vào sân khi có lượt thi đang hoạt động trong /play. Dữ liệu CSV gồm 112 lượt đối chứng bảy tuyến, 24 lượt đổi tầng và 16 lượt bổ sung. Chưa triển khai lên Production.

## Chẩn đoán lab ngày 14/12/2026

Các bảng local bên dưới dùng môi trường lab để phân tích render và sàng lọc thay đổi. Chỉ dùng bảng /play trên để đánh giá trải nghiệm người chơi local.

Trong lượt chẩn đoán ngay sau khi rời showroom, 516 đối tượng mất 5.854 ms chuẩn bị, trong đó khoảng 4.676 ms chờ `GPUDevice.createRenderPipelineAsync`. Three r186 đợi pipeline của từng đối tượng trong một lần `compileAsync`. Chia các đối tượng thành bốn nhóm cho phép GPU xử lý nhiều yêu cầu cùng lúc. Vẫn chờ tất cả các nhóm, dùng cùng camera, đèn và render target. Khi chạy song song, thời gian chờ từng pipeline có thể chồng lấn.

### So sánh Local

Chrome, RTX 3060, 1280 × 900, DPR 0,977, Trung, WebGPU. Dùng `cac-tuyen` với `SCENE_BENCH_PORTAL=walk`, hai vòng qua showroom và Cung Giải Trí, `SCENE_BENCH_NO_CPU_PROFILE=1`. Trước là `5af7e874`, sau là thay đổi trong `use-precompiled.ts`. Cả hai dùng probe. Đơn vị ms từ sự kiện ra cửa đến tắt màn chờ.

| Về phố từ | Vòng | Trước | Sau | Riêng chuẩn bị phố sau sửa |
| --- | ---: | ---: | ---: | ---: |
| Showroom | 1 | 12.250 | 9.661 | 6.738 |
| Cung Giải Trí tầng 1 | 1 | 13.141 | 6.779 | 3.430 |
| Cung Giải Trí tầng 2 | 1 | 13.687 | 6.409 | 3.085 |
| Showroom | 2 | 13.036 | 6.854 | 3.497 |
| Cung Giải Trí tầng 1 | 2 | 13.403 | 6.424 | 3.065 |

Năm lượt về phố giảm trung bình 44,9% theo tổng thời gian. Tất cả năm cặp đạt điều kiện CPU nền và visibility. Điều kiện môi trường và số đối tượng nhìn thấy có thể thay đổi giữa hai lần chạy. Vòng thứ hai kết thúc ở tầng 2. Trong 21 lượt sau sửa gồm cả chiều vào và cầu thang, không có lỗi GPU được probe ghi nhận hoặc long task trên 100 ms trong 3 giây sau tắt màn chờ. Khoảng frame sau tải lớn nhất 55,5 ms. **Trong** màn chờ vẫn có khoảng frame tới 382 ms khi vẽ ấm, cần đo riêng bước này. Bộ đếm GPU sau lần thứ hai từ showroom ra phố là 447 MiB ở cả hai bản. Đây chưa phải phép kiểm tra rò rỉ dài hạn.

### Các tuyến và giới hạn phép đo

[Số liệu từng lượt](measurements-2026-12-14.csv) dùng tên thư mục trong cột `set`. Hai nhóm `5af-first` và `5af-final` tương ứng trước và sau thay đổi WebGPU. Nhóm `qa-gl-rooms` đo showroom và ba tầng Cung Giải Trí bằng WebGL2. Các nhóm còn lại dùng cùng bản sau, trừ trường hợp ghi riêng bên dưới. Mỗi nhóm chạy trong phiên Chrome riêng. Lượt đầu của một tuyến có thể dùng lại tài nguyên từ tuyến trước.

- `gate0` (WebGPU), `gl-gate0` (WebGL2) và gate1–3 lần lượt qua Hàng Trống, Bắc, Đông Hồ và Nam. Mỗi cổng đi phố → vườn → phố → vườn. Trên WebGPU cả 12 lượt đều ghi nhận nhân vật di chuyển sau tải. Vườn → phố mất 4,27–5,72 giây. Trên WebGL2 tại cổng Bắc, sau khi tắt màn chờ 1,4 giây, một task 879 ms trùng với bốn lần dựng ShadowMaterial cho cụm cây đào. Các mesh này đã được chuẩn bị cho màu, chưa có trong lượt vẽ bóng.
- `shops` đi hai vòng qua thú y, tiệm may, tiệm gội đầu và chợ trời. WebGPU từ bốn cửa hàng về phố mất 3,82–4,25 giây. Một số frame khi tải vượt 400 ms. Trên WebGL2, tiệm gội đầu và chợ trời có task 364 và 362 ms sau màn chờ khi dựng bóng mặt tiền. Hàng Hành trong bài này là cảnh riêng mở bằng lab. Trên bản chơi, khu này nằm trong phố.
- `WebGPU-exams` là lần **lỗi** trước khi sửa key. Khi trở lại sảnh liên tiếp từ các sân, số sự kiện thoát trong một lượt tăng tới 6. Lần vào sân cũ ở vòng hai lại ra phố, nên chỉ có 14 mẫu. Trong `GameCanvas.tsx`, DrivingGround và MPlayer dùng trùng key. Tách key của sân để React gỡ đúng cảnh cũ. `WebGL2-exams` sau sửa đi hết 23 lượt qua sảnh, sân cũ, B, A1 và B v2. Mỗi lượt qua cửa ra có đúng một sự kiện. Chỉ 6/23 mẫu đủ điều kiện so tốc độ.
- `WebGPU-memory` đi 5 vòng phố ↔ vườn. Từ lần về phố đầu đến cuối, bộ đếm GPU 384 → 388 MiB, JS heap sau GC 70 → 76 MiB. Ba mẫu cuối vượt ngưỡng CPU nền. Chưa thể kết luận về rò rỉ dài hạn.

`via` phân biệt đi qua cổng, cửa và chọn trực tiếp trong lab. `exits` đếm leaveInterior. `loadMs` kết thúc khi màn chờ tắt, `prepareMs` chỉ tính bước precompile. `loadingFrameMs` lấy khoảng frame lớn nhất kết thúc trong màn chờ. `afterFrameMs` lấy frame nằm trọn trong 3 giây kế tiếp. `afterTaskMs` chỉ tính task do probe ghi nhận bắt đầu sau màn chờ. Số 0 không có nghĩa là mọi frame đều mượt. `moved` là quãng đường trong phép thử điều khiển qua cổng, để trống khi chưa thử. Các cột bộ nhớ lấy mẫu cuối mỗi lượt, chỉ nhóm memory chủ động GC. Loại `eligible=false` khỏi so sánh tốc độ vì CPU nền, visibility hoặc cấu hình đo. Không gộp số liệu lab với Production.

### Đo điều khiển và bóng cửa hàng

Đặt `SCENE_BENCH_INPUT=1` cùng `SCENE_BENCH_PORTAL=walk`, `SCENE_BENCH_RECORD_ALL=1`, không bật ảnh tĩnh. Sau khi nhận sự kiện tắt màn chờ, CDP nhấn W và nhả khi vị trí đổi trên 2 cm. Probe kiểm tra vẫn ở đúng khu sau 3 giây. Lượt thử thất bại nếu W bị chặn, cần xem lại hướng đứng và vật cản. Cột `dispatchMs` đo từ lúc tắt màn chờ đến sự kiện keydown, gồm độ trễ quan sát của script. `keyStepMs` tính từ keydown tới frame quan sát được bước di chuyển. `firstStepMs` đo từ sự kiện chuyển khu đến bước đầu tiên, bao gồm cả độ trễ công cụ. Đây là mốc đã quan sát được phản hồi, không xác định chính xác frame sớm nhất có thể nhận phím.

Các nhóm `qa-input-<backend>-tree` và `qa-input-<backend>-door` cùng có thay đổi cho cây. Nhóm door bổ sung tải sớm các mặt tiền có cửa hoặc cho phép đi vào trong bán kính 40 m. Mỗi nhóm đi hai vòng qua thú y, tiệm may, tiệm gội đầu và chợ trời theo thứ tự đó. 64 lượt đủ điều kiện. Bảng chỉ tính 8 lượt về phố mỗi nhóm, thời gian trung bình tính bằng ms. Cột cuối đếm lượt có task trên 300 ms bắt đầu sau tắt màn chờ.

| Backend | Bản | Đến tắt màn chờ | Đến bước đầu | Frame dài nhất sau tải | Lượt khựng |
| --- | --- | ---: | ---: | ---: | ---: |
| WebGL2 | tree | 16.994 | 17.053 | 479 | 7/8 |
| WebGL2 | door | 16.753 | 16.803 | 56 | 0/8 |
| WebGPU | tree | 3.848 | 3.908 | 28 | 0/8 |
| WebGPU | door | 3.918 | 3.990 | 28 | 0/8 |

Chỉ bật tải sớm cho WebGL2. Giữ nguyên cơ chế ưu tiên cổng sát hạch ở cả hai backend. Đây là so sánh theo thứ tự tree rồi door. Chênh lệch nhỏ về thời gian trung bình có thể do cache và tải máy. Ảnh tiệm gội đầu và chợ trời sau khi ra cửa ở hai bản giống nhau. Góc nhìn ở chợ trời vẫn sát sau đầu nhân vật. Nhóm `qa-input-WebGPU` đo thêm 21 lượt showroom và Cung Giải Trí, chỉ 7 lượt cuối đủ điều kiện tốc độ. Nhóm `qa-input-gates` đi 3 lượt qua cổng Hàng Trống. Cả 24 lần đều ghi nhận chuyển động.

### Xác nhận bản có điều kiện WebGL2

61/61 lượt `qa-verify-*` đủ điều kiện, không có lỗi GPU được ghi nhận. Trong 3 giây sau tải, không có task bắt đầu sau màn chờ dài hơn 300 ms. Trong màn chờ còn khoảng frame tới 382 ms. Các lần đổi sân bắt đầu bằng chọn cảnh trong lab, kiểm tra cửa ra thật.

| Nhóm | Lượt | Frame dài nhất sau tải (ms) | Từ W tới bước đầu, lớn nhất (ms) |
| --- | ---: | ---: | ---: |
| Cửa hàng WebGL2 | 16 | 49 | 131 |
| Cửa hàng WebGPU | 16 | 90 | 55 |
| Sát hạch WebGPU | 23 | 56 | 30 |
| Cổng Bắc WebGL2 | 3 | 257 | Đi theo đích |
| Cổng Bắc WebGPU | 3 | 83 | Đi theo đích |

11 lần ra cửa sát hạch đều phát một sự kiện. WebGL2 ở cổng Bắc không ghi nhận dựng bóng cây đào sau khi tắt màn chờ. Ở cửa hàng, bóng mặt tiền được dựng trước khi tắt màn chờ trên WebGL2 và dựng sau đó trên WebGPU. Thời gian từ cửa về phố còn 15,40–18,21 giây trên WebGL2 và 3,95–9,15 giây trên WebGPU. Chẳng hạn ở thú y, lần đầu về phố trên WebGPU có cùng 528 đối tượng và 4 lượt compile với nhóm input-WebGPU-tree nhưng bước chuẩn bị mất 6.480 thay vì 1.778 ms. Chưa xác định nguyên nhân dao động. Kết quả này giới hạn khả năng khái quát từ một cặp đo.

### Đo riêng thời gian chờ WebGPU

Bật `SCENE_BENCH_PIPELINE=1` để ghi thời điểm gọi và hoàn tất `createRenderPipelineAsync` và `popErrorScope` ngoài bài bộ nhớ. `summarize.mjs` tính `webGpuPreparation.pipelinePendingMs` bằng độ dài hợp các khoảng chờ trong bước chuẩn bị. JavaScript có thể làm việc khác cùng lúc, vì vậy số này không phải thời gian CPU bị chặn hay thời gian thực thi trên GPU.

Các nhóm `qa-pipeline-4a`, `8a`, `8b`, `4b` chạy lần lượt 4, 8, 8, 4 nhóm biên dịch. Mỗi lần mở phiên mới, đi một vòng qua showroom, thú y, tầng 1 Cung Giải Trí và tiệm gội đầu, có thử W. Cả 32 lượt đủ điều kiện. Bảng tính trên 8 lượt về phố mỗi cấu hình, đơn vị ms.

| Số nhóm | Chuẩn bị TB | Có yêu cầu đang chờ TB | Tắt màn chờ TB | Bước đầu TB | Frame dài nhất trong bước chuẩn bị |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 4 | 1.747 | 1.655 | 4.024 | 4.106 | 63 |
| 8 | 1.463 | 1.357 | 3.738 | 3.825 | 77 |

Không tái hiện lượt chuẩn bị trên 6 giây trong phép đo này. Frame dài nhất của cả màn chờ vẫn lên tới 347 ms, nằm ngoài bước precompile. Ở lần đầu rời thú y của 4a, sau precompile có một loạt ShadowMaterial được dựng trong lượt vẽ ấm và khoảng frame 312 ms, không có task trên 100 ms tương ứng.

### Các lượt chẩn đoán

- `tree1` kiểm tra lại cổng Bắc sau khi bật frustum culling cho cụm thân và cành có giới hạn khoảng cách. Tính lại vùng bao khi tập instance đổi, kể cả khi dùng lại slot cũ. WebGL2 không còn dựng bóng cây đào trong trace sau tải. Cả hai backend đều đi được qua cổng và trở lại. Cả 6 mẫu có CPU nền cao, không dùng để so thời gian. Chưa kiểm tra khi tiến sát cây đào.
- `WebGPU-key-exams` sau tách key hoàn thành 23 lượt, 11 lần qua cửa ra đều có duy nhất một sự kiện thoát. Bộ đếm renderObjects ở sảnh nằm trong khoảng 34–48. Ảnh sảnh sau sân B v2 khớp WebGL2. Chỉ 2 mẫu đạt điều kiện đo tốc độ. Bản này cũng có thử nghiệm nạp sớm mặt tiền gần cửa.
- Hai nhóm `qa-WebGL2-door` và `qa-WebGPU-door` thử đặt `streetEntrance: exterior.doorWidth !== undefined || !!exterior.walkIn` trong HanoiLandmarks, sau thay đổi tree1. Cả 8 lượt về phố từ bốn cửa hàng WebGL2 đều dựng bóng mặt tiền trước khi tắt màn chờ, sớm hơn mốc tắt 656–1.400 ms. Trên bản trước, bóng xuất hiện sau mốc tắt 612–1.078 ms. Cả 40 mẫu của hai backend đều vượt ngưỡng CPU nền nên đã đo lại riêng bằng phím W như bảng trên.
- `WebGL2-memory` trên cùng bản thử door đi 5 vòng. Qua 5 lần về phố, GPU lần lượt 381, 385, 380, 385, 385 MiB, JS heap sau GC 71, 73, 74, 75, 76 MiB. Không có detached instance. Probe tích luỹ dữ liệu nên chưa tách được phần tăng heap của game. Ba lượt đầu về phố có task sau tải 449, 357 và 408 ms, không trùng lần dựng shader nào trong trace. Cả 10 lượt đều vượt ngưỡng CPU nền.

## Đo lại ngày 14/12/2026

Production [trang chơi](https://xomvuon.online/play), phiên đã đăng nhập, Chrome 1280 × 900, WebGPU. Đo từ frame đầu thấy `.ls` đến frame đầu hết màn chờ bằng requestAnimationFrame. Cột chuẩn bị phố lấy từ `performance.measure("avoria-city-prepare")` trong `use-precompiled.ts`. Mỗi dòng là một lượt, đơn vị ms. Chưa xác minh SHA của bản deploy.

| Chuyển khu | Màn chờ | Chuẩn bị phố | Số đối tượng | Khoảng frame dài nhất từ lúc bắt đầu thao tác đến hết màn chờ |
| --- | ---: | ---: | ---: | ---: |
| Phố → vườn | 5.215 | — | — | 284 |
| Vườn → phố | 12.331 | 9.251 | 557 | 307 |
| Phố → showroom qua cửa | 5.557 | — | — | 188 |
| Showroom → phố qua cửa | 10.901 | 8.501 | 532 | 325 |
| Phố → showroom bằng E | 1.101 | — | — | 137 |
| Showroom → phố qua cửa lần 2 | 12.089 | 9.710 | 532 | 328 |

Trong 3 giây sau mỗi lần tắt màn chờ, PerformanceObserver không ghi nhận long task trên 50 ms. Khoảng frame dài nhất trên 50 ms là 98 ms khi ra phố từ vườn. Khoảng cách giữa frame có thể bao gồm thời gian chờ GPU hoặc trình duyệt. Chưa phân bổ toàn bộ thời gian chuẩn bị phố cho shader. Sau lần thứ hai từ showroom về phố, phím di chuyển làm thay đổi vị trí trên bản đồ.

Local lab tại `5af7e874`, WebGPU Trung, đi qua cửa và cầu thang. 18/21 mẫu đạt điều kiện CPU nền và visibility của script. Từ sự kiện vào cửa đến hết màn chờ, showroom → phố mất 12.250 và 13.036 ms, Cung Giải Trí tầng 1 → phố mất 13.141 và 13.403 ms. Mốc đầu khác Production. [Bảng Claude Code đã đối chiếu](claude-route-samples.md) là số liệu lịch sử riêng.

Rà soát lifecycle ngày 11/12: hai effect `registerScenePass` ở Post/HangHanhPost đã trả cleanup ngầm; `scene-pass-lifecycle.spec.ts` xác nhận bỏ target sau unregister và cleanup cũ không xoá đăng ký thay thế. HangHanhPost đã chuyển sang `useDispose`; `dispose-lifecycle.spec.ts` chạy lại setup–cleanup–setup như StrictMode và kiểm tra thay pipeline. Nhật ký người chơi được viết lại theo hành vi cụ thể, không khẳng định giảm bộ nhớ khi heap còn là mục mở. `player.tsx` đã khôi phục BOM, không còn diff riêng ở file này.

Gói Hàng Hành hiện tại: **10.219.564 byte buffer (~9,746 MiB)**. Hook nay áp trần **24 MiB lúc chạy trên mọi thiết bị**, bằng ngân sách thấp nhất của cache phố, và xoá promise đã hoàn tất để không giữ gián tiếp gói vượt trần. Gói hiện tại vẫn được giữ trong phiên. Bốn test cache kiểm tra dùng chung worker, fallback, đúng ngưỡng và vượt ngưỡng; không khẳng định sửa cache này đã giải quyết heap tăng trong vòng cũ.

### Bổ sung sau phản hồi đứng ở 78%

Đã dừng các vòng benchmark GPU khi người chơi báo đứng hình. Cửa sổ Chrome thủ công riêng, cùng WebGL2, đi từ sân B mới ra phố hoàn tất sau khoảng **48,05 giây** và trở lại khoảng 31–32 FPS, không ghi nhận lỗi GPU. Đây vẫn là thời gian tải dài, không phải chứng nhận đã đạt mọi tiêu chí hiệu năng.

Trace xác nhận tiến độ dựng dữ liệu cũ đã đạt **78% trước khi bắt đầu biên dịch shader**, trong khi shader cũng dùng khoảng 64–78%. Vì thanh chỉ tăng, toàn bộ bước shader bị che, có thể giữ dòng “0/1 tệp” cũ. `createPreparationProgress` nay kết thúc ở **62%**; `SceneWarmup` báo bước đồ hoạ từ **64%** cả khi đang chờ các mô hình nạp muộn. Test ghép hai bộ tiến độ kiểm tra khoảng shader còn hiển thị được và sự kiện asset muộn không đẩy lùi trạng thái.

Đã phát hiện thiếu cleanup thật: trong three r186, `RenderPipeline.dispose()` chỉ huỷ material của fullscreen quad, không huỷ các node sở hữu target. Hai Post nay giữ danh sách ScenePass/AO/RTT/Bloom; FXAA dùng RTT tạo tường minh và được huỷ cùng pipeline. Cleanup dùng `useDispose`, đợi các compile đã bắt đầu kết thúc qua `waitForSceneCompiles`, rồi huỷ node. Bốn test gọi **component Post thật với node Three thật** xác nhận từng nhánh thường/AO-FXAA/Bloom đều huỷ pass; test concurrent compile kiểm tra cả thành công và thất bại trước khi cho phép retirement. Trong lượt thủ công sân B → phố chỉ còn một texture `output` sống, target của pass trước đã được dọn. Chưa chứng nhận lại heap sau GC qua năm vòng trên bản này.

[Vòng 33 tuyến chỉ chuẩn bị trong góc nhìn](measurements-preparation-view-only.json) đã qua cửa/cầu thang nhưng **không đạt về khựng**: lượt tiến tới tiệm may có khoảng ngắt rAF **11.562,5 ms**, mất **23.424,7 ms** để tới cổng. Trace ghi hơn 100 shader mới ở góc nhìn khác, chủ yếu từ pool instance cây/đồ vỉa hè. Bản sửa chuẩn bị cả pool bị culling che; pilot Thú y → phố → tiệm may đưa thời gian tiếp cận tiệm may về **1.765,9 ms**, ngắt rAF **281,7 ms**. Đây là pilot, không phải A/B ba mẫu so main. Thời gian chờ WebGL có thể tăng vì trả chi phí chuẩn bị trước khi cho đi lại; không thay mức hình ảnh.

Vòng đo sau cleanup pass đã được dừng theo phản hồi người chơi; không đánh dấu phần chưa chạy là đạt. Không chạy benchmark GPU đồng thời với cửa sổ chơi thủ công. Bản kiểm tra kế tiếp dùng thư mục export riêng để không xoá các chunk mà tab đang mở có thể còn cần tải.

Lượt xác nhận riêng ở export mới: [trace Chrome WebGL2](measurements-manual-progress.json) ghi bước dựng phố kết thúc ở 62%, đồ hoạ đi qua 64–78%, rồi warm-up 79–98% và đóng màn chờ. Tổng khoảng **57,34 giây** từ sự kiện tải đầu tiên; sau đó đọc được 31 FPS ở scale thích ứng 0,80, không có lỗi console ngoài cảnh báo Clock deprecated. Điều kiện chờ ban đầu chưa chứng nhận phòng đã sẵn sàng nên chỉ dùng lượt này xác nhận tiến độ tải phố, không dùng làm số thời gian sân → phố hay A/B hiệu năng.

### Chuẩn bị đủ mesh ngày 11/12

Lượt compile chung dùng scene thật, giữ đèn, quan hệ cha/con và vật liệu. Mọi mesh đã chọn đều được chuẩn bị shader và buffer. Đã bỏ bộ chọn đại diện theo cấu trúc shader khỏi `precompile`, vì nó cũng bỏ qua việc chuẩn bị buffer/node của các mesh khác trong mô hình nạp muộn. Three r186 đã có cache shader và tự nhường luồng trong `compileAsync`; không cần bộ lọc trùng xấp xỉ của game. Test mới kiểm tra hai mesh NPC có shader giống nhau nhưng geometry riêng đều được chuyển cho renderer, cùng bốn ca lọc góc nhìn và lifecycle đã có.

Truy dấu các frame 130–150 ms lặp lại cho thấy mesh `hanoi-ambient-npc_lp4.glb` được build shader lần đầu khi đang vẽ; không có build async trước đó cho cùng mesh/material. `HanoiAmbient` và `NpcRideDrivers` nay dùng `usePrecompiled` trên cả nhóm/batch thật, chờ chuẩn bị xong rồi mới hiện và cập nhật instance. Nhóm được giữ đúng identity trong suốt lượt chuẩn bị, rồi thay cùng bộ model khi GLTF nạp muộn hoàn tất.

Lượt chuẩn bị WebGL còn chọn cả sprite, đường và điểm, thay vì chỉ mesh. Đây là phần thiếu ở nhãn tên/sprite: trace Thú y có một build `SpriteMaterial` trong task 683 ms sau compile. Không quy toàn bộ 683 ms cho riêng sprite khi chưa có profile CPU chi tiết. Các test đã bổ sung renderable ngoài mesh, chặn hiện/cập nhật nhóm nền khi chưa sẵn sàng, và ràng buộc kết quả thành công của compile để assertion trong mock không bị nhánh fallback nuốt mất.

Đo riêng khóa ánh sáng trên phố: 14.784 lần tính lại mất khoảng 78,9 ms trong toàn lượt; ở các frame dài khoảng 156 ms, phần này chỉ khoảng 1,7–2,3 ms. Không thay cơ chế cache khóa đèn dựa trên giả thuyết chưa đúng. Bản đo dùng bộ đếm theo frame, không thêm logic đo này vào production.

### Thử nghiệm gom compile đầu tiên (đã thay thế)

Đo Chrome thật trên Intel UHD, cùng nhánh trước/sau thay cách compile, profiler tắt, CPU nền trước/trong dưới 20%. Bảng dưới là **bản thử vẫn lọc mesh trùng shader, không phải bản cuối**, và **không phải A/B toàn nhánh so với main**.

| Phố WebGL Trung, lần vào đầu   | Trước (1 mẫu) |         Sau (3 cửa sổ Chrome mới) |
| ------------------------------ | ------------: | --------------------------------: |
| Mesh trong góc nhìn            |           241 |                               241 |
| Lần compile của bước chuẩn bị  |           241 |                                 1 |
| Thời gian bước chuẩn bị shader |   17.570,6 ms | 13.350,8 / 13.412,0 / 13.533,2 ms |
| Tổng thời gian chuyển khu      |   28.187,5 ms | 23.937,0 / 24.155,5 / 24.186,2 ms |
| Ngắt khung hình sau màn chờ    |      156,5 ms |          156,5 / 156,2 / 156,7 ms |
| Task CPU lớn nhất khi chờ      |        296 ms |                244 / 344 / 207 ms |

Trong mẫu trước, 241 lượt duyệt bổ sung để gom đèn chỉ mất **51,3 ms**, còn tổng gửi compile đồng bộ mất **725,2 ms**. Vì vậy không quy 17,57 giây chờ cho riêng việc gom đèn. Bản thử compile một lượt trên scene thật và chọn đại diện shader trên cả cảnh; tổng gửi compile ở mẫu sau đầu tiên là **10,4 ms**. Vật liệu ngoài tập chọn được khôi phục đồng bộ trước khi trả điều khiển cho vòng vẽ. Khi mở rộng tuyến, bản thử có task 687 ms ở Thú y sau bước compile, nên số giảm 17,57 → 13,35–13,53 giây không được dùng để khẳng định bản cuối đã nhanh hơn.

Có cải thiện lặp lại ở bước shader, nhưng task CPU 344 ms trong một lượt warm-up vẫn được giữ nguyên trong báo cáo; không kết luận mọi đợt khựng đã hết. Test hồi quy kiểm tra nhiều loại vật liệu, mesh con còn trong góc nhìn khi mesh cha bị loại, cảnh huỷ khi compile thất bại, và chuẩn bị mesh ngoài góc nhìn trong nhà.

[Số đo và thống kê gửi compile](measurements-lifecycle-shader.json) còn ghi showroom WebGL: 4.415,9 ms tải, task CPU lớn nhất 274 ms, ngắt khung hình sau màn chờ 31,9 ms. Chuỗi lab WebGPU Hàng Hành → vườn → Hàng Hành lần lượt 5.002 / 3.948 / 2.938 ms; không ghi nhận lỗi GPU. Đây là lựa chọn cảnh lab, không phải cổng gameplay ngoài phố. Lệnh đầu thử đi từ Hàng Hành về vườn bằng bộ tìm cổng bị assertion vì cảnh này không có cổng vườn; đã chạy lại đúng dạng lựa chọn lab và không đưa lượt lỗi harness vào số liệu.

Trên bản production đã gỡ probe, dùng UI thật để đổi Trung → Thấp → Trung → Thấp ở Hàng Hành, chuyển về phố khi đang Thấp, đổi Trung → Thấp ở phố rồi vào lại Hàng Hành. Cảnh vẫn vẽ, không có lỗi console được ghi nhận. Tab Orca ở nền bị giới hạn nhịp vẽ, nên không dùng FPS của lượt này làm số hiệu năng. Test StrictMode ở trên là mô phỏng lifecycle của hook; lượt trình duyệt là production, không phải chứng nhận dev StrictMode.

Kiểm tra ngày 11/12:

Lượt toàn repo cuối: `pnpm test --testTimeout 120000 --maxWorkers 1` hoàn tất trong **807,50 giây**: **235 file qua, 3 file lỗi, 20 bỏ qua; 1.585 test qua, 3 timeout, 98 bỏ qua**. Timeout nằm ở Economy Sim xuất báo cáo (giới hạn riêng 30 giây), Caro 50 seed (30 giây), Cờ Thú 20 seed (60 giây); các giới hạn riêng không bị CLI 120 giây ghi đè. Không sửa các test/module mô phỏng này trong tác vụ chuyển cảnh; không coi full suite là đạt. `pnpm lint` trả 0 nhưng các script hiện đều no-op.

Xác nhận cuối sau sửa tiến độ/cleanup pass: lệnh Vitest chọn 9 file (`scene-progress`, `precompile-webgl`, `post-pass-disposal`, `scene-pass-warmup`, `scene-pass-lifecycle`, `dispose-lifecycle`, `ambient-readiness`, `hang-hanh-cache`, `city-lab-transitions`) với `--maxWorkers 1 --testTimeout 30000` qua **37/37 test**. `pnpm typecheck` qua 13 workspace; build game-client và web production qua sau khi gỡ probe. Prettier các helper/test mới và script đo qua; `git diff --check` cùng kiểm tra áp probe qua. Lượt full test trước đó có 1 timeout Economy Sim (1.572 qua, 98 bỏ qua), vì vậy không gọi lượt đó là toàn bộ đạt.

- `pnpm test --testTimeout 30000 --maxWorkers 4`: 231 file qua, 1 file có 1 test Caro timeout, 20 file bỏ qua; 1.566 test qua, 98 bỏ qua. Lượt này chạy cùng build.
- `pnpm exec vitest run packages/domain/test/minigame/caro.spec.ts --testTimeout 120000 --maxWorkers 1`: chạy lại sau build, **19 test qua trong 17,42 giây**, gồm ca mô phỏng 50 ván trước đó timeout. Không sửa luật hay test Caro.
- `pnpm typecheck`: qua 13 workspace. `pnpm lint`: qua, nhưng các script lint hiện đều là no-op.
- `pnpm --filter @avoria/assets-manifest build`, `pnpm --filter @avoria/game-client build`, `pnpm --filter @avoria/web build`: qua trên source production đã gỡ probe.
- `git apply --check docs/handoff/client/scene-stall/probe.patch`: qua; `player.tsx` và `next.config.ts` sạch. Handler vào/ra phòng thật vẫn được giữ.
- Không có migration hay thay đổi luật gameplay, không cần đồng bộ Notion 27. Không commit, push hoặc deploy.

> **Đính chính sau phản hồi không ra được tiệm may:** các hook benchmark trước đây tự thêm xử lý `openCityPoi`/`leaveInterior` cho cửa hàng vào trang lab. Source lab thực tế chỉ xử lý rời Hàng Hành, nên số đo trước không chứng minh thao tác ra cửa hàng của người chơi hoạt động. Đã sửa handler thật cho mọi phòng, thêm test hồi quy và bỏ phần thay hành vi khỏi `probe.patch`. Các JSON cũ chỉ giữ để điều tra tải/render, không dùng làm chứng nhận luồng vào/ra. Xem [kiểm tra tiệm may bằng điều khiển bình thường](../../city/tailor-shop/README.md).

## Bản sửa khựng sau phản hồi ngày 10/12

Đã sửa nguyên nhân của các khoảng đứng hình dài sau màn chờ. `queue.onSubmittedWorkDone()` chỉ đợi các lệnh đã gửi trước lúc gọi; trước đây vòng render vẫn gửi thêm khung hình trong khi đợi nên GPU còn việc sau khi màn chờ đóng. Nay dừng gửi khung hình, giữ nguyên camera/nhân vật khi chờ GPU, rồi mới tiếp tục và báo sẵn sàng. Chế độ tắt hậu kỳ cũng đi qua cùng cổng render, tránh đường vẽ mặc định bỏ qua warm-up.

Showroom dùng lượt compile không vẽ của chính các mesh/material/camera/render target trong PMREM, chờ shader liên kết xong rồi mới chạy bộ lọc thật. Không đổi thuật toán, độ phân giải hoặc cường độ môi trường. Giữ một môi trường đã lọc cho mỗi renderer. Tệp HDR của preset lobby được đưa vào assets-manifest và phục vụ cùng game, giữ nguyên SHA-256; bỏ lần tải ngoài đã đo tới 12,65 giây. Nguồn và CC0 ở [CREDITS](../../../../apps/web/public/textures/environments/CREDITS.md). Readiness còn chờ mọi nhóm xe hiển thị đã commit; WebGL trong nhà chuẩn bị cả mesh ngoài góc nhìn ban đầu.

### Số đo trước/sau

Chrome thật, Intel UHD, tắt CPU profiler. Cột ngắt khung hình đo trong 3 giây sau khi đóng màn chờ, không gộp với thời gian tải.

| Tuyến                                     |      Trước |        Sau |
| ----------------------------------------- | ---------: | ---------: |
| Sân B mới → sảnh                          |   2.313 ms |      94 ms |
| Sân cũ → phố                              |   1.687 ms |      63 ms |
| Sảnh → phố, lượt đầu trong chuỗi          |   1.657 ms |      32 ms |
| Hàng Hành riêng trong lab                 |   1.219 ms |      63 ms |
| Vườn → phố lần đầu, cổng Hàng Trống       |   1.625 ms |     156 ms |
| Showroom WebGL, CPU task lớn nhất khi chờ | 599–799 ms | 268–277 ms |

- [33 lượt theo tuyến và pilot phố lạnh](measurements-gpu-drain-routes.json): chuỗi 33 lượt có khoảng ngắt khung hình lớn nhất 125 ms, CPU task lớn nhất 153 ms, không ghi nhận lỗi GPU. Có một mẫu cầu thang CPU nền 21,8%, được giữ nguyên và không đánh dấu đủ điều kiện CPU; lần lặp lại cùng chiều cầu thang trong chuỗi có CPU nền phù hợp.
- [Bốn cổng, cả hai chiều](measurements-drained-gates.json): 12 bước được lưu riêng. Chiều vườn → phố sau một lượt phố trong cùng phiên: 9,09–9,96 giây, khoảng ngắt khung hình 63–156 ms; chiều về vườn 125–188 ms. Không có CPU task >173 ms khi chờ, không ghi nhận task >100 ms trong cửa sổ sau màn chờ và không có lỗi GPU.
- [Showroom bản cuối](measurements-showroom-final.json): ba cửa sổ Chrome WebGL2 mới, lần lượt 5.480,5 / 5.481,7 / 5.574,5 ms; CPU task lớn nhất 277 / 268 / 273 ms; sau màn chờ 32,3 / 38,9 / 31,9 ms. CPU nền trước/trong cả ba đều dưới 20%. WebGPU: 3.162,4 ms, task 149 ms, sau màn chờ 31,8 ms.
- [Thấp và Cao](measurements-drained-quality.json): ra phố lần đầu lần lượt 12,28 và 17,07 giây; CPU task lớn nhất 201/224 ms; khoảng ngắt khung hình sau màn chờ 125/250 ms. Không có lỗi GPU; đường trực tiếp không hậu kỳ đã được chạy thực tế.

Các số đo này xác nhận sửa các đợt khựng dài đã nêu; không có nghĩa mọi khung hình đều 16 ms hoặc toàn bộ tiêu chí ban đầu đã được chứng nhận. Heap JavaScript tăng trong vòng cũ chưa được kết luận đã hết; ma trận A/B ba mẫu đầy đủ so main và chuỗi ẩn/hiện vẫn là các mục riêng. Chưa dùng lab để chứng nhận API/realtime có đăng nhập.

Mã thử đã được gỡ khỏi source production; `git apply --check docs/handoff/client/scene-stall/probe.patch` xác nhận patch áp dụng lại được và không thêm handler thay hành vi cửa ra. Kiểm tra cuối:

- `pnpm --filter @avoria/assets-manifest build`, `pnpm --filter @avoria/game-client build`, `pnpm --filter @avoria/web build`: qua; bản production không có probe.
- `pnpm exec vitest run apps/web packages --testTimeout 30000 --maxWorkers 4`: **177 file, 1.166 test qua**.
- `pnpm typecheck`: qua toàn bộ 13 workspace.
- Prettier các helper/test thay đổi và `git diff --check`: qua. Lint game-client/web qua nhưng script hiện là no-op.
- Không có migration, thay đổi luật gameplay hoặc số liệu economy nên không cần đồng bộ quy tắc Notion 27. Không commit, push hoặc deploy trong lượt sửa này.

## Nhật ký trước bản sửa GPU drain

## Vòng kiểm tra mở rộng ngày 10/12

Phạm vi hiện tại gồm bốn cổng nối phố–vườn, sảnh và các sân sát hạch, Hàng Hành, showroom, cả ba tầng Cung Giải Trí, thú y, tiệm may, tiệm gội đầu và chợ trời. Điểm vào phòng, cửa ra và chiều lên/xuống cầu thang được kiểm tra riêng; không gộp mọi lượt vào phòng thành một mẫu phố–vườn.

**Chưa đạt toàn bộ tiêu chí hết khựng.** [33 lượt theo tuyến của bản sửa](measurements-routes-verified.json) đã hoàn tất, không ghi nhận lỗi GPU, CPU nền trước/trong mỗi lượt dưới 20%, tắt CPU profiler. Tác vụ CPU lớn nhất là 253 ms, nhưng có khoảng ngắt rAF sau màn chờ tới 2.313 ms. `verified` ở tên tệp chỉ xác nhận đã chạy qua tuyến, không chứng nhận hiệu năng.

| Tuyến/cảnh, WebGPU Trung                 |        Chờ tải | Khoảng ngắt khung hình lớn nhất trong 3 giây sau màn chờ |
| ---------------------------------------- | -------------: | -------------------------------------------------------: |
| Sân B mới → sảnh sát hạch                |      6,54 giây |                                                2,31 giây |
| Sân cũ → phố                             |     14,54 giây |                                                1,69 giây |
| Sảnh sát hạch → phố, lần đầu trong chuỗi |     13,79 giây |                                                1,66 giây |
| Sảnh → sân B mới                         |      5,60 giây |                                                1,38 giây |
| Hàng Hành, lựa chọn trong lab            |      9,54 giây |                                                1,22 giây |
| Showroom, qua cổng POI                   |      6,49 giây |                                                   125 ms |
| Cầu thang 1↔2 và 2↔3                     | 0,35–0,66 giây |                                             khoảng 32 ms |

[Bốn cổng và lượt cầu thang/cửa hàng đo riêng](measurements-gates-stairs.json): chiều về vườn qua Hàng Trống/Bắc/Đông Hồ/Nam lần lượt 3,26/2,79/2,85/2,70 giây; CPU dài nhất 138/112/121/136 ms. Khoảng ngắt khung hình sau màn chờ tương ứng 406/250/313/313 ms. Vì vậy cũng chưa kết luận mọi cổng đã mượt.

[Chiều ra phố đo riêng ở từng cổng](measurements-city-gates.json), cùng thứ tự Hàng Trống/Bắc/Đông Hồ/Nam: chờ tải 16,02/16,33/14,91/15,59 giây; CPU dài nhất 215/233/245/222 ms; khoảng ngắt khung hình sau màn chờ 1.625/1.594/1.719/1.531 ms. Cả bốn đi được hai chiều, nhưng chiều ra phố đều còn khựng. Đây là một mẫu cho mỗi cổng, chưa phải ba mẫu A/B theo tiêu chí ban đầu.

[Năm vòng bộ nhớ](measurements-memory-verified.json): từ vòng hai, vườn giữ 162 geometry/63 texture/209 render object; phố khoảng 309–311 geometry/104 texture/326–330 render object, không còn instance đã rời scene. Heap sau GC vẫn tăng: vườn 55,11→58,60 MiB và phố 65,36→69,26 MiB từ vòng hai đến năm. Chưa đạt chứng nhận bộ nhớ; cần truy dấu retained heap thay vì chỉ đếm tài nguyên GPU.

[Thử nghiệm WebGL chuẩn bị toàn bộ mesh trong phòng](measurements-webgl-preparation.json) vẫn mất 9,36 giây ở showroom, task 607/418 ms, nên đã bị rút cùng test riêng của thử nghiệm. Bản cuối giữ lọc frustum; profile trước đó xác định PMREM/GGX tạo phản chiếu HDR chặn trong `getProgramParameter`, và shader bánh xe còn được tạo ở lượt vẽ. Không dùng pilot 210 ms để khẳng định WebGL đã đạt. Các phép đo WebGPU ở trên không phụ thuộc nhánh thử WebGL đã rút.

Giới hạn phạm vi: Hàng Hành không còn cổng POI trong `city.tsx` và được dựng trực tiếp trên bản đồ phố; cảnh Hàng Hành riêng và sân cũ vẫn được kiểm tra như cảnh lab. Các tuyến được ghi rõ `lab-selection`, `poi-portal`, `room-door` hoặc `stairs`. Chưa kiểm tra độ trễ API/realtime của `/play` có đăng nhập; không coi lựa chọn lab là bằng chứng đã chạy menu sát hạch thật.

Các lượt khảo sát ban đầu có trong [66 lượt theo tuyến](measurements-routes-discovery.json) và [30 lượt WebGL2 theo cảnh](measurements-webgl-discovery.json). Đây là dữ liệu tìm nguyên nhân, **không phải chứng nhận bản cuối**: vòng sau bật thêm observer lỗi GPU đã phát hiện binding dùng `ShadowDepthTexture` bị huỷ khi rời phòng. Cờ `certificationEligible` trong các bảng JSON chỉ kiểm tra điều kiện CPU/profiler/visibility, không có nghĩa mọi tiêu chí phát hành đã qua.

Những thay đổi đang kiểm chứng:

- Dựng hình và pixel Hàng Hành trong worker chung, giữ nguyên dữ liệu đã tác giả hoá; test so sánh toàn bộ thuộc tính hình, vị trí và hash pixel, cùng phép chuyển buffer thực. Một gói cố định trong phiên được kiểm tra nhỏ hơn 24 MiB.
- Chặn yêu cầu mô hình NPC chưa được phát hành. Tiệm gội đầu trước đó yêu cầu `npc_chi_ngan.glb` không tồn tại và không kết thúc màn chờ; phần phòng/quầy vẫn giữ nguyên.
- Giải phóng geometry/texture do component sở hữu, buffer instance và bản ghi renderer của model nhân bản. Chỉ huỷ geometry không đủ trong Three r186: renderer giữ `RenderObject` đến khi object hoặc material phát sự kiện dispose. Geometry/material/texture GLTF dùng chung được giữ lại.
- Giữ identity và shadow map của hai nguồn sáng ngoài trời khi vào phòng, tắt chúng bằng visibility; tránh binding trỏ đến depth texture đã bị huỷ.
- Chờ công việc WebGPU đã submit trước khi kết thúc màn chờ; nhánh WebGL chuẩn bị shader theo các tác vụ nhỏ và góc nhìn thực tế. [Pilot showroom trước khi lọc frustum](measurements-webgl-async-pilot.json) giảm task lớn nhất từ 799 xuống 210 ms và thời gian chuyển từ 9,8 xuống 3,8 giây; chưa dùng một pilot để kết luận mọi cảnh đã đạt.

Harness hiện có `cac-canh` (hai lượt qua danh mục cảnh) và `cac-tuyen` (vào/ra theo quan hệ phòng–phố, sảnh–sân, tầng kề nhau). Với `SCENE_BENCH_PORTAL=walk`, tuyến phòng dùng GatePortal, cửa phòng và sự kiện cầu thang thật khi có; các lựa chọn sảnh/sân hoặc cảnh chỉ có trong lab được ghi `entryMethod: "lab-selection"`. Các thao tác realtime/API có đăng nhập chưa được thay bằng kết quả giả.

`SCENE_BENCH_GATE=0..3` chọn cổng, `SCENE_BENCH_SCENES` lọc mã cảnh để chạy lại phần bị gián đoạn, `SCENE_BENCH_TOUR_VISITS` chọn số vòng. `SCENE_BENCH_RECORD_ALL=1` lưu riêng từng bước của một chuỗi thay vì chỉ bước cuối. Mỗi mẫu bo-nho vẫn chạy năm vòng phố–vườn nhưng tắt lưu chi tiết NodeBuilder để dữ liệu chẩn đoán không làm tăng heap. Số geometry/texture, render object còn sống, instance đã rời scene và heap sau GC đều được ghi.

Kiểm tra mã: `pnpm typecheck` qua toàn bộ 13 workspace; `pnpm exec vitest run apps/web packages --testTimeout 30000 --maxWorkers 4` qua 172 file/1.156 test trước khi rút thử nghiệm WebGL. Sau khi rút thử nghiệm và test của nó, chạy lại `precompile-webgl.spec.ts` và `warm-render-budget.spec.ts`: 5/5 qua. Build game-client và web production không có probe đã qua. Lint hai package qua nhưng script hiện là no-op. Không có migration hoặc thay đổi luật gameplay nên không cần đồng bộ Notion 27. `probe.patch` đã cập nhật, gỡ khỏi source phát hành và kiểm tra áp dụng lại bằng `git apply --check`.

Còn phải làm trước khi chứng nhận: trace GPU/compositor ở các khoảng ngắt rAF nêu trên, giải quyết WebGL PMREM/shader còn chặn, truy retained heap, rồi chạy lại ma trận ba mẫu A/B, đồ họa Cao và chuỗi ẩn/hiện. Chưa đánh dấu task hoàn tất và chưa push/deploy.

Các đoạn phía dưới là nhật ký của các bản trước, không mô tả trạng thái kiểm chứng cuối của bản hiện tại.

## Nhật ký các vòng trước

**Trạng thái WIP** · Chưa đạt tiêu chí 300 ms. Hai commit `a22e355d` (worker) và `dc98e96c` (màn chờ) đã sẵn để review. Cần xử lý các shader còn thiếu trong khung vẽ ấm và kiểm lại thời gian vào vườn trước khi gộp. Các mẫu dùng bản production export tại máy đo, qua `GameCanvas` và `GatePortal` trong lab.

**Vòng tiếp theo 10/12 — chưa được gộp:** [17 mẫu A/B đã hoàn tất trước khi Orca khởi động lại](measurements-followup-v1.json) thuộc candidate `4d0b2d25`, so với main `65d6f495`. Phần lớn mẫu có CPU nền vượt 20%; chỉ dùng so sánh dưới tải theo chỉ dẫn bổ sung của điều phối. Vườn candidate có một mẫu 269 ms nhưng tổng 13.087 ms, vẫn quá mức tăng cho phép. Phố lần hai đã tái dùng worker data (11,1 ms nhận dữ liệu cache, so với 10.552 ms CPU dựng lần đầu), nhưng GPU geometry ở hai lần vào phố tăng từ 899 lên 1.699; chưa đạt kiểm tra bộ nhớ.

Candidate kế tiếp giảm queue compile bằng cách chọn một mesh đại diện cho cấu trúc material/attribute/bone giống nhau (giữ riêng instanced/batched và các biến thể shader), giữ Fog cùng identity khi đổi màu/khoảng nhìn, và không mở khu khi renderer còn promise compile. Ngân sách warm-up cũng nhận biết cache miss thực qua callback NodeBuilder, thay vì tin rằng family đã vẽ một lần sẽ luôn trúng cache. Tiến độ byte và geometry được cộng chung, nên geometry về trước không làm mất tiến độ tải nhân vật. Chưa có số chứng nhận cho candidate này.

Vòng thử tiếp theo cho thấy compile toàn cảnh vẫn làm tổng vườn tăng: 8.100 ms, thử 3 batch song song còn 7.681 ms, so với main mới đo 3.862 ms. Phương án hiện tại bỏ lượt compile toàn cảnh lặp với lượt vẽ ấm: renderer dựng đúng shader/pass đang cần trong các khung vẽ có ngân sách **16 ms cho công việc mới**. Vẫn giữ precompile cho model nạp riêng, chờ chúng xong trước khi vẽ ấm, rồi yêu cầu 4 khung đầy đủ không bỏ nhóm nào. Xóa timer và helper deadline không còn dùng; tiến độ 78–92% dựa trên nhóm đã thực sự xử lý. Pilot vườn: **3.637 ms**, task lớn nhất **205 ms**, không thấy task >100 ms sau màn; main đối chứng: **3.861,5 ms / 841 ms**. CPU nền pilot tăng từ 19,0% trước lượt lên trung bình 24,1% trong lượt, nên đây vẫn chưa là chứng nhận đủ tải rảnh.

## Bằng chứng và nguyên nhân

### Vòng a88ccfe4: số đo không dùng để chứng nhận

[16 lượt đã hoàn tất](measurements-followup-v2.json) so `a88ccfe4` với main `65d6f495`. Phố lạnh: candidate 17,4–19,5 giây, main 21,9–22,6 giây. Candidate vẫn có hai task dựng cảnh khoảng 0,8–1,1 giây, nên chưa đạt trần 300 ms. CPU nền về sau lên 80–94%; dừng các lượt còn trong hàng đợi sau lượt đang chạy. Các lượt này thiếu cờ `--disable-renderer-backgrounding` và lịch sử visibility/rAF, vì vậy không dùng để chứng nhận, kể cả những lượt có CPU trung bình dưới 20%.

Harness mới ghi số rAF, từng thay đổi `document.visibilityState`, `navigationStart` và có đủ ba cờ chống background/occlusion theo hướng dẫn điều phối. `certificationEligible` yêu cầu cả tải CPU phù hợp lẫn thông tin visibility; dữ liệu cũ không tự được nâng thành số chứng nhận. Đặt `SCENE_BENCH_ALLOW_OCCLUSION=1` để kiểm tra tải khi tab/cửa sổ ẩn bằng Chrome thông thường, không dùng ba cờ đó.

[Profile dựng phố](city-construction-profile.json) được đo riêng với CPU profiler, CPU nền khoảng 81%, chỉ dùng tìm hàm gây nghẽn. Task đầu nằm chủ yếu trong `HanoiDetails` → `planSidewalkLife`, kiểm tra khoảng trống đi bộ và cây; task tiếp theo gồm `HanoiSigns`, atlas chữ và hình đạo cụ. Tách nguyên thuật toán lập vỉa hè sang `sidewalk-plan.ts`, chạy bằng tác vụ mới của worker chung và giữ dữ liệu qua các lần vào phố. Các lớp detail được gắn từng khung hình; readiness của phố chờ cả geometry, toàn bộ nhóm detail và texture cây. Bảy test vỉa hè hiện có đã chạy và đạt sau khi tách; package game-client build đạt. Chưa có số đo hiệu năng cho thay đổi này.

Pilot tiếp theo sau khi chỉ chuyển vỉa hè: 18.122 ms, task đầu 660 ms; các lớp sau 253/293/117 ms, warm-up 177 ms. Profile riêng tiếp theo (CPU nền 18,2%, bật profiler) xác định task đầu còn 854 ms inclusive trong bố trí cây, trong đó 526 ms là khởi tạo walkability lần đầu cho phép kiểm tra khoảng trống của cây. Chuyển cả bố trí cây và vật cản ghế sang cùng tác vụ detail worker. Giữ nguyên thuật toán và vị trí; chưa chứng nhận hiệu năng cho bước này.

Pilot sau khi chuyển cây: task mount đầu còn 201 ms, nhưng khởi tạo collision cache bị dời sang dựng ghế/đạo cụ (707 ms) và còn task biển chữ 511 ms, dưới CPU nền 30,5%. `use-city-walk-ready.ts` chuẩn bị riêng ba cache hiện có (cột đèn, mặt phố, collider) qua các lượt chờ trước khi gắn detail, tránh gộp khởi tạo vào factory đạo cụ. Không đổi quy tắc va chạm hoặc số liệu cấu hình. Đây là candidate cuối cho vòng A/B kế tiếp, không phải tuyên bố đã đạt.

### Điều tra tiếp 10/12: khóa cache lượt vẽ ấm

Mẫu chẩn đoán mới qua GatePortal, WebGPU Trung, tắt CPU profiler: vườn **8.034,5 ms**, task lớn nhất khi chờ **341 ms**. CPU toàn máy **54,77%**, chỉ dùng xác định nguyên nhân, không phải số chứng nhận. Sau khi compile hoàn tất vẫn có **45** lần build đồng bộ, tổng **207,8 ms** trong lượt vẽ ấm: 35 không có cùng cặp object/material trong compile trước (gồm shadow override); 10 có context và lighting khác. [Từng build, object/material, pass, khóa và lần compile trước](garden-key-audit.json). Script `audit-builds.mjs INPUT OUTPUT` tái tạo đối chiếu; cần đọc nhóm dùng chung shader trước khi coi “không có cùng object/material” là chưa compile cấu trúc tương ứng.

Đã xác nhận trong Three r186: `RenderContexts.get` đưa call depth vào khóa, `Renderer.compileAsync` dùng depth 0, còn scene pass chạy bên trong fullscreen quad nên render ở depth 1 (context ID quan sát được 0 và 2). Ngoài ra `precompile` ép mọi object visible, kể cả đèn ẩn; lighting key lúc compile không trùng lúc render. ShadowNode bỏ qua updateBefore khi `_isPreCompiling`, nên compile cảnh chính chưa dựng các shadow override. ContactShadows của dự án là mesh instanced, không phải một render pass riêng. Chưa sửa deadline trong lượt điều tra này.

Phát hiện lỗi probe: `sceneBenchWalkAfter` ưu tiên đi +Z. Từ chỗ về vườn (z=21), hướng này đi lại vào cổng phố (z≈25). Mẫu `avoria-scene-key-audit/vuon-1-1.json` ghi `enterCity` sau khi tắt màn vườn khoảng 2,3 giây. Vì cửa sổ phục hồi là 3 giây, một số task “sau vườn” có thể thuộc lần dựng phố kế tiếp. Chưa đủ bằng chứng quy task 1.250 ms cho texture Canvas của vườn; phải đo lại với đường đi tránh cổng và kiểm không có sự kiện chuyển khu thứ hai trong cửa sổ phục hồi.

Sửa runtime đang kiểm: vẽ scene pass trước fullscreen quad để dùng cùng depth/context với compile; tăng `info.calls` trước compile để vô hiệu cache đèn r186 theo call ID (compileAsync vốn không tăng); không bật đèn ẩn khi compile. Sau hai sửa đầu, mẫu chẩn đoán không còn nhóm build do đổi context/lighting, chỉ còn 27 build chưa có cùng object/material trước đó, tổng 91,1 ms. Mẫu này CPU 82,35%, không dùng chứng nhận thời gian.

Các nhóm dùng chung material giữa các ô phố: contact (basic, vertex color), cửa sổ thường (roughness 0,38, metalness 0,08), cửa sổ sáng (roughness 0,4, emissive theo đêm), mặt tiền (roughness 0,85), bó vỉa (màu cố định), bó vỉa dải phân cách (vertex color), cây bụi dải phân cách (vertex color) và atlas biển hiệu. Trước đó JSX trong `ChunkedMesh` tạo material riêng cho mỗi ô; nay mỗi nhóm giữ một material, cập nhật `emissiveIntensity` của nhóm cửa sáng. Không gộp các texture khác nhau hoặc các cấu trúc node khác nhau chỉ vì cùng lớp material. Three r186 đã giảm giá trị màu/số thông thường thành cấu trúc tương đương trong shader cache; số material không đồng nghĩa số shader độc lập.

Giới hạn cache worker: một biến thể phố chính, **192 MiB desktop / 24 MiB touch hoặc Thấp**. Dữ liệu thực đo là **150.602.666 byte**, nên desktop giữ được còn touch/Thấp bỏ cache sau khi giao cho cảnh hiện tại. Chưa giữ GPU geometry/material qua unmount. Khi vườn ổn định 3 báo cáo FPS (≥30 FPS, p95≤40 ms), desktop Trung/Cao có thể dựng dữ liệu phố; bỏ qua saveData và dừng/bỏ kết quả khi FPS giảm hơn 20%. Cần phép đo FPS và 5 vòng bộ nhớ bên dưới trước khi coi preload đã đạt.

Pixel lát nền và phong hóa nhà được chuyển sang worker; [SHA-256 pixel của main](surface-pixel-hashes.json) được tạo trực tiếp từ nguồn `65d6f495` với Canvas giả chỉ ghi ImageData. Test `city-surface-pixels.spec.ts` xác nhận tất cả mảng pixel mới trùng byte, không đổi hướng hay cách tạo CanvasTexture ở client. Tab ẩn giữ màn chờ cho tới khi trở lại và vẽ đủ các nhóm; không phát ready chỉ vì tab bị ẩn. Dữ liệu preload dùng đúng biến thể `street` như phố, tránh dựng/cache nhầm biến thể overview.

Tiến độ tải nhân vật dùng ProgressEvent có sẵn của GLTFLoader, tổng hợp byte của model và bốn thư viện động tác được preload. Chỉ báo tỷ lệ byte khi biết Content-Length của tất cả tệp; thiếu kích thước thì dùng số tệp hoàn thành từ LoadingManager. Không fetch lần hai và không giữ thêm GLB ArrayBuffer. Test `avatar-asset-progress.spec.ts` kiểm tỷ lệ byte, giữ callback cũ và tránh bọc loader hai lần; `/lab/preset` đã chụp và xem nhân vật sau thay đổi.

Kiểm tra sau sửa: `pnpm typecheck` qua; build game-client và web qua. `pnpm exec vitest run apps/web packages --testTimeout 30000 --maxWorkers 2`: 1.127 test qua, 1 Caro timeout. Chạy riêng `packages/domain/test/minigame/caro.spec.ts --testTimeout 60000 --maxWorkers 1`: 19/19 qua (21,44 giây). `pnpm lint` qua (các workspace hiện dùng lệnh lint no-op). Test tiến độ byte thêm sau lượt toàn bộ: 1/1 qua. Chưa coi các số đo hiệu năng WIP dưới đây là chứng nhận đạt.

- Bản gốc `65d6f495` đã có cache từ `1aee14d9`. Ba lượt đầu ra phố có một long task dựng cảnh dài **3.414–5.319 ms**. CDP quy nhiều thời gian trong task này về hàm nhiễu và vòng lặp tạo pixel trong `hanoi-surfaces.ts`, tạo vân tường trong `nha-ong.ts` và đo chữ biển hiệu qua `measureText`. Lượt đầu về vườn đo được một task dựng cảnh **919 ms**, có nhiều thời gian ở thao tác hình học và thu gom rác.
- Lượt đầu ra phố #1 có hai task **718 ms** và **1.142 ms**, trong đó các lời gọi đồng bộ `NodeBuilder.build` chiếm khoảng **616 ms** và **1.045 ms**. Chúng bắt đầu trước lần gọi `precompile` toàn cảnh, lần gọi đó xuất hiện ở khoảng 38.007 ms tính từ khi mở tài liệu. `Post` đã bắt đầu vẽ trong thời gian chờ hình học. Một số lời gọi `compileAsync` sớm đến từ các mô hình riêng.
- Three.js r186 thực sự có `buildAsync` và nhường luồng giữa các đối tượng trong `compileAsync`. Giả thuyết mọi bước dựng node của `compileAsync` đều đồng bộ không khớp với mã phiên bản này. Lần vẽ trực tiếp vẫn gọi `NodeBuilder.build` khi thiếu trạng thái node. Lượt bỏ qua chờ sau timeout cũng có thể đi vào đường vẽ đó.
- Cache pipeline có thể lệch nếu target chưa chạy `PassNode.setup`; mức Trung dùng MSAA 4 mẫu và mức Cao dùng 0 mẫu cho scene pass. Chưa đo đủ khóa cache của hai đường để quy toàn bộ phần còn lại cho target, đèn, bóng hay fog. Thay material JSX mỗi lần mount cũng chưa được xác nhận là nguyên nhân chính. Cache node dùng thuộc tính vật liệu và ngữ cảnh, trong khi đối tượng instanced có UUID trong khóa.

## Thay đổi

### Chuẩn bị khi trang ẩn

`preparation-frame.ts` dùng khung kế tiếp hoặc tối đa 100 ms cho chuyển cảnh và gắn nhóm; khi `document.hidden`, dùng MessageChannel và gộp lô geometry/detail để tránh hàng trăm timer bị Chrome giảm nhịp. `CanvasResizeObserver` bổ sung lần đo đầu cho R3F `useMeasure`, vì notification native không tới khi mở trang đã ẩn. Vòng render vẫn dừng khi ẩn; không báo vẽ xong hoặc tắt màn chờ bằng timeout.

Thử Chrome thật không dùng ba cờ chống occlusion: bản chưa có observer fallback giữ 12%, renderer chưa mount sau hơn 240 giây; bản mới mount renderer và chuẩn bị tới 78% lúc khoảng 8,9 giây dù tab vẫn ẩn. [Snapshot sau 60 giây](hidden-initial-preparation.json) xác nhận renderer đã mount và 0 draw, không có lỗi. **Chưa đạt chứng nhận hiện lại trong 3 giây**: cửa sổ thử vẫn báo `document.hidden = true` sau activate/bringToFront và Orca restore, nên harness dừng thay vì giả lập trang hiện. Chưa kiểm đủ `/play` có đăng nhập hoặc chuỗi ẩn/hiện. Bảy test helper/observer đã chạy và đạt; game-client và web build đạt.

- Dùng worker dựng cảnh hiện có làm đầu vào chung cho hình phố, pixel mặt đường, hình vườn và ngõ. Pixel và thuộc tính lưới đi qua buffer chuyển quyền sở hữu. Hình phố gắn theo lô, độc lập với nhịp vẽ 3D trong lúc màn chờ che canvas, và vườn, ngõ vẫn được dùng lại trong phiên. Một bản thử với nhiều entry worker nhận kết quả vườn khi gửi yêu cầu cho phố trong bản Turbopack. Worker chung chọn tác vụ theo loại thông điệp.
- Giữ lượt vẽ `Post` đến khi cảnh đủ dữ liệu và bước chuẩn bị shader hoàn tất hoặc chạm timeout. Chuẩn bị samples và loại texture của scene pass trước lần biên dịch. Luồng khung hình dùng để gắn hình thành phố vẫn chạy. Khi shader quá hạn, game tiếp tục dùng các khung hình vẽ ấm và có đường thoát nếu tab ẩn.
- Màn chờ nhận phần trăm từ mốc hồ sơ, dữ liệu vườn hoặc kết nối phố, nhân vật, hình học, callback biên dịch và khung hình đã vẽ. Mỗi lượt chỉ phát số nguyên tăng dần. Mốc 100% đến sau khi vẽ đủ khung hình. Một lượt mới bỏ kết quả từ lượt cũ.
- Ảnh nền phố, vườn và khu sát hạch có đường tải và giải mã trước khi dựng cảnh, với thời gian chờ tối đa 400 ms. Khi chơi, trình duyệt có thể chuẩn bị ảnh của khu ngoài trời còn lại nếu người chơi không bật chế độ tiết kiệm dữ liệu. Có tám chuyện Hà Nội cho màn chờ phố, sau phần nhiệm vụ và gợi ý.

## Máy đo và cách chạy lại

Chrome **158.0.8127.108** cửa sổ thật, Windows build **26300**, Intel Core i7-10750H, Intel UHD Graphics driver **31.0.101.2125**. Mỗi lượt dùng hồ sơ Chrome mới, cửa sổ **1280 × 900**, DPR thiết bị **1**, đồ họa **Trung** trừ khi ghi khác. Bridge nhận `rendererInfo.backend = "WebGPU"`. Chrome báo adapter Intel Gen 9 và bộ điều hợp phần cứng, không dùng SwiftShader. NVIDIA GTX 1650 Ti hiện diện trên máy nhưng Chrome chọn Intel.

`probe.patch` thêm điểm đo cục bộ cho lab và renderer. Áp patch trong checkout cần đo, sau đó dựng lại package và web export. Dùng node 24 và phục vụ thư mục export trên localhost.

```powershell
git apply docs/handoff/client/scene-stall/probe.patch
pnpm --filter "@avoria/web..." build
python -m http.server 39817 --bind 127.0.0.1 --directory apps/web/out
```

Chạy từ terminal khác. Dùng thư mục đầu ra mới cho mỗi bản và mức đồ họa. Tập lệnh đo bốn tình huống, mỗi tình huống ba lượt mặc định. Một lượt bắt đầu bằng khu đối diện, chạy các lượt chuyển trước đó nếu cần và chỉ ghi CDP Profiler cho lượt chuyển cần đo. `PerformanceObserver` giữ mọi long task trên 100 ms. Các file JSON kèm khoảng thời gian và hàm lấy mẫu nhiều nhất. File `.cpuprofile` mở được trong Chrome DevTools.

```powershell
node docs/handoff/client/scene-stall/measure.mjs http://127.0.0.1:39817/lab/city.html "$env:TEMP/avoria-scene-baseline"
node docs/handoff/client/scene-stall/measure.mjs http://127.0.0.1:39817/lab/city.html "$env:TEMP/avoria-scene-cao" 3 Cao
node docs/handoff/client/scene-stall/measure.mjs http://127.0.0.1:39817/lab/city.html "$env:TEMP/avoria-scene-webgl" 1 Trung WebGL2 pho-1
node docs/handoff/client/scene-stall/measure.mjs http://127.0.0.1:39817/lab/city.html "$env:TEMP/avoria-scene-memory" 1 Trung WebGPU bo-nho
```

Để lưu ảnh theo các khoảng phần trăm thật, đặt `SCENE_BENCH_CAPTURE_PROGRESS=1`. Đặt `SCENE_BENCH_WIDTH=375` và `SCENE_BENCH_HEIGHT=812` cho khung hẹp. Từng lượt xuất JSON chứa cả lần đổi trạng thái và lần ảnh nền được đánh dấu đã giải mã. Các mốc nhảy nhanh hơn vòng lấy mẫu có thể không có ảnh. Đo ảnh riêng với lượt lấy số hiệu năng để CDP chụp ảnh không ảnh hưởng thời gian chuyển cảnh.

`probe.patch` đã gọi hàm chuẩn bị ảnh nền của `/play`. Áp thêm `background-probe.patch` sẽ trùng import.

Để đo cả chiều ra phố và cầu thang, chạy trong một terminal riêng. Bỏ dòng `SCENE_BENCH_SCENES` để lấy toàn bộ danh sách phòng. Đối chiếu `entryMethod` vì `lab-selection` chỉ chuyển cảnh trực tiếp trong lab.

```powershell
$env:SCENE_BENCH_PORTAL = "walk"
$env:SCENE_BENCH_SCENES = "showroom_oto,khu_tro_choi@1,khu_tro_choi@2,khu_tro_choi@3"
node docs/handoff/client/scene-stall/measure.mjs http://127.0.0.1:39817/lab/city.html "$env:TEMP/avoria-rooms" 1 Trung WebGPU cac-tuyen
```

Đặt `SCENE_BENCH_PORTAL=walk` để dùng vòng chuyển cảnh thật hoặc `SCENE_BENCH_PORTAL=run` để giữ Shift khi ra phố. Probe đặt nhân vật ở điểm tiếp cận cách vòng 4,4 m, sau đó đặt đích để bộ điều khiển trong game đi bộ hoặc chạy. Mốc 0 lấy từ chính sự kiện `enterCity` hoặc `returnFarm`. Mốc màn chờ dùng khung rAF sau khi lớp phủ được gắn vào DOM, có ít nhất một cơ hội vẽ ở giữa. Sau khi tắt màn, probe điều khiển nhân vật đi tiếp và lấy khoảng cách giữa các rAF trong ba giây. Đặt `SCENE_BENCH_NO_CPU_PROFILE=1` để đo đối chứng chỉ với long-task observer và rAF.

Máy đo không có PostgreSQL, Redis, Docker hoặc WSL local. Cấu hình sẵn có trỏ đến DB dev dùng chung. API gọi seed config và quét quan hệ hôn nhân khi khởi động, còn realtime gọi `recoverOpenMatches()` để hoàn các ván Xu chưa kết thúc. Các tác vụ đó có thể ghi ngoài tài khoản tester. Chúng tôi dùng GatePortal trong lab, chưa đo được `joinZone` và `snapshot`.

## Kết quả

| Tình huống WebGPU Trung |  Gốc tổng thời gian (ms) |  Sau tổng thời gian (ms) | Gốc long task lớn nhất khi chờ (ms) | Sau long task lớn nhất khi chờ (ms) |
| ----------------------- | -----------------------: | -----------------------: | ----------------------------------: | ----------------------------------: |
| Phố lần đầu             | 29.176 / 27.580 / 36.184 | 25.252 / 22.599 / 21.666 |               3.414 / 3.563 / 5.319 |               4.534 / 2.757 / 3.118 |
| Vườn lần đầu            |    3.965 / 3.763 / 3.778 |            9.504 / 6.955 |                     919 / 770 / 807 |                           386 / 604 |
| Phố lần hai             | 29.705 / 32.299 / 29.179 |                        — |               2.495 / 1.431 / 1.516 |                                   — |
| Vườn lần hai            |   10.922 / 3.954 / 2.914 |                        — |                     508 / 512 / 474 |                                   — |

Lượt vườn lần hai #3 ở bản gốc còn task 567 ms sau khi tắt màn. Mẫu vào vườn ở bản sau vượt giới hạn tăng 20%. [Dữ liệu từng long task đã đo](measurements.json).

Ảnh phố mức Trung cùng vị trí xuất phát Cổng Hàng Trống cho thấy mặt đường, vỉa hè và vật thể tĩnh ở cùng vị trí. Hai lượt có ánh nắng khác nhau theo giờ máy, và ảnh chụp khi mô hình nền vẫn đang nạp. Cặp ảnh này chưa đủ để kết luận toàn bộ cảnh giữ nguyên. [Trước](pho-trung-truoc.png), [Sau](pho-trung-sau.png).

| Qua vòng thật, bản sau                         | Màn chờ được vẽ (ms) | Tổng (ms) | Long task lớn nhất lúc chờ (ms) | Long task lớn nhất sau (ms) | Khung dài nhất trong 3 giây sau (ms) |
| ---------------------------------------------- | -------------------: | --------: | ------------------------------: | --------------------------: | -----------------------------------: |
| Đi bộ ra phố lần đầu                           |                   70 |    19.672 |                           2.254 |                           — |                                   67 |
| Đi bộ về vườn lần đầu                          |                   56 |     6.752 |                             551 |                         652 |                                  666 |
| Giữ Shift ra phố lần đầu, tắt CDP CPU Profiler |                  131 |    19.722 |                           3.422 |                           — |                                    8 |

Mẫu đi bộ ra phố có khoảng **2.115 ms** từ chạm vòng tới khi worker bắt đầu. Worker dựng 730 phần trong **5.962 ms** CPU, và trả kết quả sau **6.708 ms** tính từ lúc khởi động. Gắn lưới mất thêm **1.758 ms**, chia 180 lát CPU, lát dài nhất **1,9 ms**. Bước biên dịch chạm hạn **2.502 ms** kể từ khi bắt đầu, sau đó lần vẽ ấm còn task đồng bộ **2.254 ms**. Từ lúc bắt đầu vẽ ấm tới lúc màn chờ tắt là **6.574 ms**. Trình duyệt nhận khoảng **5,17 MB** tài nguyên trong cửa sổ đo, phần lớn chạy đồng thời với các bước khác. Các GLB xe cuối cùng về trong khoảng **46 ms** sau khi được yêu cầu. Không cộng thời gian từng yêu cầu tài nguyên vào tổng vì chúng chồng lấp.

Mẫu giữ Shift tắt CDP CPU Profiler vẫn mất **19.722 ms** và có task lớn hơn **3 giây**. So với một lượt đi bộ bật profiler, chênh lệch tổng là **50 ms**. Sự khác nhau về thao tác và số mẫu chưa đủ để quy 50 ms này cho profiler. Sau khi về vườn, task **652 ms** có nhiều mẫu trong hàm tạo texture Canvas 2D và thu gom rác. Chưa có đủ bằng chứng hiệu năng hoặc bộ nhớ để dựng trước khu còn lại khi người chơi ở gần vòng, nên bản này chỉ tải trước ảnh nền.

Thời gian hiển thị phần trăm trong hai lượt đi bộ qua vòng, tính bằng ms từ các sự kiện có giá trị phần trăm. Số 0 ở một khoảng nghĩa là luồng chuyển qua khoảng đó bằng một mốc hoàn thành thực tế.

| Khu | 0–9% | 10–19% | 20–29% | 30–39% | 40–49% | 50–59% | 60–69% | 70–79% | 80–89% | 90–98% | 100% |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Phố | 0 | 8.807 | 301 | 234 | 871 | 107 | 136 | 2.618 | 0 | 6.452 | 122 |
| Vườn | 0 | 119 | 0 | 0 | 407 | 0 | 0 | 1.584 | 916 | 1.428 | 2.278 |

Ảnh nền phố ở probe gốc xuất hiện khoảng **2,37 giây** sau khi chạm vòng. Probe này chưa gọi hàm chuẩn bị ảnh của `/play`. Kết quả giúp tái hiện hiện tượng nền bị trễ khi scene bắt đầu dựng ngay sau hai khung hình, chưa chứng nhận điều kiện 500 ms của luồng mới.

## Thử nghiệm WIP về hạn biên dịch

Thay hạn cố định bằng **2,5 giây không có tiến triển**, với **trần 8 giây**. Chỉ callback báo thêm đối tượng đã biên dịch mới gia hạn. Sáu test tập trung về tiến độ, hạn chờ và ảnh nền đã qua.

| Đi bộ qua vòng, WebGPU Trung | Màn chờ được vẽ (ms) | Tổng (ms) | Task lớn nhất lúc chờ (ms) | Task lớn nhất sau (ms) | Tải CPU toàn máy trung bình | Material / biến thể node đã dựng |
| ---------------------------- | -------------------: | --------: | -------------------------: | ---------------------: | --------------------------: | -------------------------------: |
| Phố lần đầu                  |                  166 |    37.248 |                      4.145 |                      — |                       77,8% |                        125 / 207 |
| Vườn lần đầu                 |                  145 |    10.261 |                        841 |                  1.250 |                       84,2% |                         76 / 132 |

Ở phố, shader vẫn có tiến triển sau mốc 2,5 giây. Trần cứng kích hoạt ở **8.021 ms**, rồi `NodeBuilder.build` vẫn gây task **2.698 ms** trong lúc vẽ ấm. Ở vườn, compile kết thúc trước timeout nhưng lượt vẽ ấm vẫn có task 841 ms. Số biến thể là khóa cache node duy nhất quan sát được trong khoảng đo, chưa phải số pipeline GPU duy nhất. Hai mẫu chạy khi CPU tải cao, chưa đủ làm số chứng nhận. Dữ liệu không cho thấy kéo dài deadline giải quyết khựng.

Ở mẫu phố thử nghiệm, ảnh đã giải mã và được gắn lớp hiển thị sau khoảng **205 ms** kể từ lúc chạm vòng. Mốc khung của probe đến muộn hơn trong lúc main thread bận, nên chưa xác nhận ảnh thực sự được vẽ trong 500 ms.

Việc tiếp theo là tách các lần dựng shader đồng bộ còn lại khi vẽ ấm, đo riêng các nhóm vật thể khi màn chờ đang che cảnh và xác nhận ảnh đầy đủ trước khi mở điều khiển. Cần kiểm lại phần texture Canvas 2D nạp muộn khi vào vườn. Chỉ thử dựng trước khu khác sau khi có số liệu FPS và bộ nhớ trên máy đại diện. Claude tiếp tục kiểm tra WebGL2, đổi preset, tab ẩn/hiện, ảnh hai kích thước và số đo qua `/play` trên môi trường thử nghiệm cô lập.

## Kiểm tra và phần còn thiếu

- `pnpm install --frozen-lockfile`, `pnpm --filter @avoria/database prisma:generate` và build các package đã chạy thành công.
- `pnpm typecheck` đã qua. `pnpm --filter @avoria/web build` đã qua, kèm cảnh báo `metadataBase` có sẵn.
- `pnpm exec vitest run apps/web packages --testTimeout 30000 --maxWorkers 4` có 1.119 test qua và một test Cờ Caro vượt mốc 30 giây. Chạy lại riêng Cờ Caro cùng test chuyển lưới, phần trăm và chuyện Hà Nội với `--maxWorkers 1` đã qua 31/31 test.
- Bản sau chưa đủ mẫu cho bốn trường hợp. Phần còn lại bàn giao cho Claude gồm ảnh Trung/Cao cùng góc, WebGL2, đổi preset, ẩn rồi mở lại tab và `gl.info.memory` qua 5 lượt đổi qua lại.
- Chưa đo được mốc 500 ms vẽ ảnh nền từ cache lạnh và mức chờ trên mạng Fast 4G. Chưa có đủ ảnh tại các mốc 10%, 50%, 90% ở hai viewport. Không có thay đổi cơ chế gameplay hay dữ liệu bền vững.
- Theo lượt bàn giao rút gọn, không chạy lại bộ test toàn bộ, build production sau khi bỏ probe hoặc các phép kiểm trình duyệt mở rộng sau thử nghiệm deadline. Bản build đo từ lab thành công, và các test tập trung mới đã chạy.
