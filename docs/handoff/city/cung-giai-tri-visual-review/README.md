# Phương án nâng cấp Cung Giải Trí

## Nội thất trong game

Cả `/play` và City Lab dùng cùng cảnh `GameHallRoom`. [Asset runtime](../../../../apps/web/public/models/game-hall/) gồm một GLB Meshopt cho mỗi tầng và hai bản đồ màu WebP dùng chung cho bàn. GLB chứa kiến trúc, tường vôi có vân, ốp gỗ, sàn gạch, quầy, ghế chờ, chụp đèn, biển và cầu thang. Các bàn tương tác, NPC và ghế người chơi được dựng tại runtime từ dữ liệu game.

Khi làm lại hình học, dùng Blender 5.3 chạy `build-review.py`, mở `cung-giai-tri-review.blend` và chạy `build-interior-floors.py`. Mở bản `cung-giai-tri-3-tang.blend` vừa tạo và chạy `export-hall-runtime.py`. Dùng lại texture trong `runtime/texture-source` hoặc tạo lại bằng `python make-runtime-textures.py`. [Số liệu xuất GLB](runtime/export-report.json).

Ngày 14/12/2026, GLB cũ tại đầu thang tầng 2 cho cùng tọa độ x = 38,3125 m ở mặt bên cột đồng và tay vịn gỗ. Bộ lọc Meshopt mặc định 12 bit làm tròn theo bước 31,25 mm ở vị trí này. Bản mới dùng 18 bit trong phạm vi xuất ba tầng, bỏ cột trùng đầu thang, tách nẹp, dầm và khung cửa. Mặt cột ở x ≈ 38,303 m, mặt gỗ ở x ≈ 38,325 m. Kiểm tra lại bằng `vitest run hall-rails` khi đổi Blender hoặc nén lại GLB. Ba file tăng tổng cộng 266.148 byte, giữ 10 vật liệu mỗi tầng.

City Lab đã tải đủ ba tầng trên WebGPU và WebGL2. Ở góc xuất hiện, mức Trung ghi 91 draw calls và 141–144 nghìn tam giác mỗi tầng. Số lượt vẽ ở ảnh hiện trạng cũ là 166. Đây là ảnh và đếm lượt vẽ tại một góc đứng yên, chưa phải phép đo FPS khi đi bộ. [Tầng 1 trong game](runtime/tang-1-gpu.png) · [Tầng 2 trong game](runtime/tang-2-gpu.png) · [Tầng 3 trong game](runtime/tang-3-gpu.png)

Kiểm thử trình duyệt giả lập vị trí bằng bridge rồi bấm E ở quầy và bàn Tỷ Phú. Cả hai mở đúng đối tượng. Mô phỏng bước tới đỉnh thang, lên chiếu và qua cửa cho kết quả tầng 1 → 2 → 3. Phép thử này chạy với City Lab và dùng một người chơi.

`pnpm exec vitest run packages/game-config/test/hall-stairs.spec.ts packages/game-client/test/hall-seats.spec.ts apps/realtime/test/interior-room.spec.ts` chạy qua 13 bài kiểm tra. [Cẩm nang người chơi](https://app.notion.com/p/415c49753825815fba9cd72f8c7b6845) đã cập nhật phần nhận diện tầng và cách qua cửa ở chiếu tới.

## Bản duyệt nội thất cả ba tầng

[Mở tệp Blender ba tầng](cung-giai-tri-3-tang.blend). Chọn cảnh theo tên tầng ở thanh trên cùng. Ba tầng là ba cảnh riêng, theo cách game nạp từng tầng khi người chơi đi hết một nhịp thang.

| Tầng | Nhận diện và đường đi |
| --- | --- |
| 1 | Đỏ rượu vang. Từ cửa có quầy anh Phúc bên trái, ghế chờ bên phải, trục thảm tới Tỷ Phú và thang lên tầng 2. |
| 2 | Xanh ngọc. Chiếu nghỉ phân biệt lỗ thang xuống tầng 1 và nhịp lên tầng 3, mỗi nhịp có lan can và nẹp mũi bậc. [Ảnh cầu thang](renders/chieu-nghi-tang-2.png) |
| 3 | Xanh chàm. Biển tầng cạnh điểm đến từ cầu thang. Cụm bàn, quầy và ghế chờ dùng cùng ngôn ngữ gỗ và đồng. |

Mỗi tầng có 16 vị trí bàn, biển phân khu, quầy và ghế chờ. Vị trí và chiều rộng cầu thang lấy từ cấu hình game. Hai giếng thang ở tầng 2 và 3 được cắt vào sàn bằng Boolean Exact. [Kiểm tra số bàn và nhịp thang](renders/kiem-tra-3-tang.json)

Hai nhịp đi lên kết thúc ở chiếu tới dài 1,8 m. Tay vịn chạy qua bậc cuối sang lan can ngang, sàn tiếp tục qua cửa vào hành lang 3,2 m rồi rẽ trái vào sảnh đệm cùng cao độ. Bản Blender minh họa lộ trình nhìn thấy khi đi lên. Điểm chuyển cảnh thực tế trong game cần được đối chiếu khi tích hợp.

Bàn trên cả ba tầng dùng vân gỗ có hướng, mép bo nhẹ và độ bóng thấp. Viền bàn tròn dùng 48 cạnh, mặt nỉ có vân sợi, còn bàn vuông dùng hai loại gỗ khảm. [Số bàn đã kiểm tra](renders/kiem-tra-vat-lieu-ban.json)

[Mặt bằng tầng 1](plans/tang-1.svg) · [Mặt bằng tầng 2](plans/tang-2.svg) · [Mặt bằng tầng 3](plans/tang-3.svg)

Lệnh dựng lại bản duyệt dùng Blender 5.3, mở `cung-giai-tri-review.blend` và chạy `build-interior-floors.py`.

## Bản dựng Blender để duyệt

- [Mặt bằng tầng 1](plans/lower-room.svg), [mặt bằng trần](plans/reflected-ceiling.svg) và [mặt đứng cửa chính](plans/front-elevation.svg) chiếu từ mesh Blender.
- [Tệp Blender có thể chỉnh sửa](cung-giai-tri-review.blend) và [kết quả kiểm hình học](renders/model-check.json).

Phòng dùng sàn gạch đất nung, dầm gỗ và chụp đèn đồng cao hơn mặt bàn. Mảng tường cuối sảnh ốp gỗ sẫm và sơn đỏ rượu vang, với chữ nổi **TỶ PHÚ**, nan gỗ hai bên và ánh sáng rọi tập trung. Cửa chính được cắt xuyên tường bằng Boolean Exact, rộng 3,04 m, cao 3,17 m, tường dày 0,30 m. Bản dựng lấy 16 tâm bàn trực tiếp từ cấu hình game. Quầy, ghế chờ và cầu thang dựng theo bố cục tầng 1.

Bản dựng này để duyệt hình khối và vật liệu. Đèn Blender là đèn dựng hình. Cầu thang đang thể hiện hướng đi và độ cao của nhịp tầng 1. Việc xuất GLB, chiếu sáng trong Three.js, kiểm va chạm và đo hiệu năng khi đi bộ thuộc lượt tích hợp runtime.

Phạm vi duyệt là lối vào và trục chính của tầng 1. Phòng hiện có kích thước 40 × 30 m, gồm 16 bàn, quầy anh Phúc và cầu thang lên tầng 2. Bàn Tỷ Phú ở cuối trục giữa làm điểm nhìn từ cửa. Các bàn, ghế, quầy, cầu thang và vùng tương tác giữ nguyên tọa độ trong đợt này.

## Bố cục đề xuất

| Từ cửa nhìn vào | Thay đổi |
| --- | --- |
| Ngay cửa | Khung gỗ sẫm và gạch đỏ trầm làm rõ ngưỡng vào. Giữ bề rộng hình học khoảng 3 m giữa hai trụ và thể hiện hai cánh kính đang mở trong bản dựng. |
| Chính giữa | Giữ trục thảm đỏ hiện có và thêm hai đường viền chìm trên sàn. Giữ hành lang khả dụng rộng 2 m ở đoạn giữa hai bàn tròn. |
| Bên trái | Làm nổi quầy anh Phúc bằng biển hiện có và một mảng gỗ sáng. Người mới có thể nhận ra điểm mở sảnh chung ngay khi vào. |
| Bên phải | Giữ dãy ghế chờ và lối tới chân cầu thang, hướng chỉ dẫn về bên phải từ gần cửa. |
| Cuối trục | Dùng tường đỏ trầm và đèn trang trí màu ấm để bàn Tỷ Phú nổi bật. Ánh sáng nền đủ đọc biển và đường đi. |

Bố cục có trục giữa nhưng hai bên phục vụ mục đích khác nhau. Các nét dẫn đường nằm trên sàn để không thêm vật cản hoặc chặn camera. Hình ảnh duyệt thể hiện chất liệu và thứ tự điểm nhìn. Kích thước thi công lấy từ cấu hình và mesh hiện có.

[Ảnh tham chiếu chất liệu và ánh sáng](images/concept.png)

Ở góc chụp hiện trạng, HUD ghi 166 draw calls và 135.487 tam giác trên cả hai chế độ ở mức Trung. Đây là một mẫu ở góc camera đứng yên trong tab Orca, chưa có số đo p95 theo tuyến di chuyển.

## Số liệu của bản thử trước tích hợp

Mở `/lab/city?room=khu_tro_choi&floor=1` để xem nội thất hiện tại. Đổi `floor` thành 2 hoặc 3, hoặc thêm `&gl=1` để chạy WebGL2. Bảng bên dưới ghi lại số liệu của bản thử trước khi chuyển sang GLB.

Cửa kính mở vào trong, vẫn có mặt giới hạn riêng để camera ở phía trong sảnh. Trục thảm có viền, quầy dùng màu gỗ sáng hơn, bàn Tỷ Phú sáng hơn các bàn trống. Bảng trạng thái hiện khi bàn có người hoặc khi người chơi đến gần.

| Góc xuất hiện, mức Trung | Draw calls | Tam giác |
| --- | ---: | ---: |
| Hiện trạng | 166 | 135.487 |
| Bản thử, WebGPU và WebGL2 | 159 | 135.453 |

Các phép đo trên dùng một góc cố định. Việc đo p95 khi di chuyển và kiểm tra mở sảnh qua realtime trong `/play` còn chờ lượt xác nhận trước khi áp dụng chính thức.

## Tiêu chí kiểm tra bản dựng

- Từ điểm xuất hiện thấy được hướng tới bàn Tỷ Phú, quầy anh Phúc, biển lối ra và hướng lên cầu thang khi quay sang phải.
- Đi từ cửa tới quầy, bàn chơi và chân cầu thang. Kiểm tra bấm **E** tại quầy và ít nhất một bàn trong game.
- So sánh trước và sau tại cùng camera và cùng tuyến di chuyển trong `/lab/city?room=khu_tro_choi&floor=1`, trên WebGPU và WebGL2. Ghi FPS, p95 frame time, draw calls và số tam giác. Mục tiêu là không tăng số đèn đổ bóng, chi phí render và tải asset phải nằm trong ngân sách xác định từ baseline.
- Dùng vật liệu và hình khối hiện có làm nền. Ngân sách mua asset đề xuất là 0 credit.

[Cấu hình bàn và lối đi](../../../../packages/game-config/src/interiors.ts) · [Khung phòng](../../../../packages/game-client/src/interior/shell.tsx) · [Mô hình Cung Giải Trí](../../../../packages/game-client/src/interior/game-hall.tsx)
