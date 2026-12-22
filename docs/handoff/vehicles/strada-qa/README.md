# STR-07 · Đo xe ngày 21/12/2026

**Chưa đủ điều kiện nâng mức chi tiết.** Ở phố mức Thấp, 11 ô tô cho 19–52 FPS, 709–756 lệnh vẽ cả cảnh. Thiết bị tự hạ độ phân giải. Chưa thể quy chênh lệch cho riêng xe vì thời gian chạy, mật độ cảnh và tải máy thay đổi. Giữ xe thử ở lab.

Chrome headless Windows, Next dev, WebGPU 1280 × 720, không khóa xung hay cô lập tiến trình. [Video xe thể thao](drive.webm) ghi riêng để tránh tính chi phí ghi vào mẫu đường thử. [Phố nhìn ngoài](city-car-out.jpg) và [ghế lái](city-car-in.jpg). Không có điện thoại thật, số VRAM hoặc ngân sách phát hành theo thiết bị. Cần đo lại trên bản production, cùng phần cứng, cùng lộ trình và đối chiếu ngân sách trước khi phát hành.

## Đường thử và phố

Trong bảng, mỗi ô ghi **FPS / p95 ms / lệnh vẽ / tam giác / heap JS MiB**. Đường thử dùng `/lab/vehicles?strada=1&drive=1`, chọn xe theo thứ tự, đổi góc bằng V. Sau 650 ms và GC, bỏ 6 khung, lấy 60 khoảng rAF, p95 theo hạng 57. Đọc renderer.info cuối lượt. Mỗi vòng đi qua 11 xe, xe đã xem được giữ lại. Hai cột đầu và cuối của từng góc là lần đầu và lần thứ ba trên cùng bản mã.

Phố dùng `/lab/city`, khởi tạo Thấp, thêm 12 xe Hatchback từ xa qua lệnh remotes quanh vị trí xuất phát. Đọc sự kiện fps gần nhất sau 5,5 giây ở mỗi góc, kiểm driverView, không ép GC. Dùng xe đứng tại chỗ, giao thông nền vẫn chạy. Heap gồm cả trang. Đây là một mẫu bổ sung sau khi lượt đầu ở Trung chưa ổn định, không dùng các giá trị 0 lúc khởi động. Hai lượt cuối trùng một phần thời gian quay video ở trình duyệt khác.

| Xe           | Góc     | Đường thử lần 1              | Đường thử lần 3              | Phố Thấp                        |
| ------------ | ------- | ---------------------------- | ---------------------------- | ------------------------------- |
| car          | Ngoài   | 91 / 24.9 / 44 / 16795 / 82  | 95 / 16.8 / 44 / 16795 / 96  | 40 / 75.1 / 722 / 903814 / 426  |
| car          | Ghế lái | 30 / 83.3 / 26 / 70385 / 86  | 53 / 33.5 / 36 / 99942 / 96  | 31 / 49.9 / 732 / 973498 / 455  |
| jeep         | Ngoài   | 104 / 16.7 / 48 / 19773 / 85 | 64 / 25.8 / 48 / 19773 / 96  | 37 / 66.5 / 728 / 905068 / 441  |
| jeep         | Ghế lái | 57 / 33.3 / 37 / 101137 / 85 | 47 / 33.5 / 27 / 71580 / 96  | 52 / 33.4 / 739 / 976146 / 458  |
| muscle       | Ngoài   | 97 / 24.7 / 37 / 21949 / 87  | 67 / 25.2 / 37 / 21949 / 96  | 44 / 41.7 / 713 / 907970 / 479  |
| muscle       | Ghế lái | 59 / 25.1 / 23 / 72164 / 87  | 46 / 33.4 / 23 / 72164 / 96  | 31 / 41.7 / 738 / 978762 / 485  |
| fullsize_suv | Ngoài   | 94 / 24.7 / 54 / 20429 / 88  | 75 / 17.5 / 54 / 20429 / 96  | 42 / 50.0 / 734 / 909278 / 465  |
| fullsize_suv | Ghế lái | 46 / 41.6 / 34 / 99994 / 93  | 60 / 33.2 / 24 / 70437 / 96  | 44 / 33.4 / 746 / 978477 / 463  |
| sedan_ev     | Ngoài   | 95 / 25.0 / 36 / 11995 / 90  | 65 / 25.1 / 36 / 11995 / 96  | 26 / 50.0 / 714 / 899967 / 469  |
| sedan_ev     | Ghế lái | 55 / 33.1 / 24 / 70028 / 90  | 53 / 33.3 / 34 / 99585 / 96  | 31 / 66.5 / 746 / 976361 / 500  |
| suv          | Ngoài   | 99 / 16.8 / 40 / 12298 / 91  | 90 / 16.8 / 40 / 12298 / 96  | 46 / 41.6 / 721 / 899137 / 492  |
| suv          | Ghế lái | 57 / 32.9 / 35 / 99725 / 91  | 49 / 33.3 / 35 / 99725 / 96  | 40 / 33.4 / 748 / 976435 / 467  |
| sport        | Ngoài   | 91 / 17.0 / 36 / 19395 / 93  | 77 / 24.8 / 36 / 19395 / 97  | 28 / 41.9 / 712 / 904032 / 487  |
| sport        | Ghế lái | 46 / 41.8 / 25 / 71613 / 98  | 50 / 33.4 / 25 / 71613 / 96  | 20 / 66.6 / 749 / 980703 / 509  |
| supercar     | Ngoài   | 99 / 16.7 / 36 / 17740 / 94  | 89 / 16.9 / 36 / 17740 / 96  | 33 / 75.0 / 712 / 904379 / 500  |
| supercar     | Ghế lái | 59 / 33.1 / 25 / 71287 / 95  | 57 / 33.4 / 25 / 71287 / 96  | 26 / 66.6 / 747 / 981551 / 521  |
| supercar_ev  | Ngoài   | 92 / 24.6 / 32 / 20458 / 94  | 62 / 27.6 / 32 / 20458 / 96  | 21 / 99.6 / 709 / 910049 / 516  |
| supercar_ev  | Ghế lái | 55 / 25.0 / 33 / 102223 / 94 | 55 / 33.4 / 23 / 72666 / 96  | 22 / 100.0 / 745 / 982773 / 559 |
| coupe        | Ngoài   | 96 / 16.9 / 36 / 12043 / 95  | 100 / 16.9 / 36 / 12043 / 97 | 30 / 108.2 / 713 / 899548 / 549 |
| coupe        | Ghế lái | 56 / 33.4 / 24 / 69696 / 95  | 56 / 33.3 / 24 / 69696 / 97  | 25 / 99.7 / 752 / 978750 / 570  |
| classic      | Ngoài   | 99 / 16.8 / 33 / 12677 / 95  | 91 / 16.9 / 33 / 12677 / 96  | 19 / 124.9 / 710 / 998941 / 560 |
| classic      | Ghế lái | 64 / 32.9 / 32 / 44704 / 95  | 65 / 25.0 / 32 / 44704 / 96  | 19 / 124.9 / 756 / 953300 / 580 |

Cuối mỗi vòng đường thử, heap sau GC lần lượt 95, 96, 96 MiB, geometry đều 384, texture 40, 41, 42. Cần chạy dài hơn để xác định nguyên nhân tăng texture. Heap phố chưa GC tăng trong lúc tải nhiều mẫu, chưa thể kết luận có rò. Các phép đo này không chứng minh các cabin từ xa đều được tải đúng lúc.

## Phòng trưng bày

`/lab/vehicles?strada=1`, cùng máy, rAF và cách đo trên, yêu cầu vẽ lại mỗi khung vì lab dùng chế độ theo nhu cầu. So trước và sau khi bật Sơn và kính mới. Byte GLB từ encodedBodySize của trình duyệt. Mẫu thiếu công tắc chỉ có một phép đo. Không gán kết quả ghế lái hoặc phố của xe hiện hành cho mẫu mới.

| GLB           |    Byte | Gốc                          | Sơn và kính mới             |
| ------------- | ------: | ---------------------------- | --------------------------- |
| car_hatchback |   57303 | 91 / 24.8 / 33 / 7413 / 60   | 120 / 8.6 / 33 / 7413 / 60  |
| sedan_ev      |   88369 | 120 / 8.6 / 25 / 2613 / 61   | 120 / 8.7 / 25 / 2613 / 60  |
| suv           |   88340 | 120 / 8.7 / 29 / 2916 / 61   | 120 / 8.5 / 29 / 2916 / 61  |
| fullsize-suv  |  509868 | 116 / 9.0 / 43 / 11047 / 62  | 119 / 8.7 / 43 / 11047 / 62 |
| jeep          |   82366 | 111 / 16.4 / 37 / 10391 / 62 | 120 / 8.6 / 37 / 10391 / 62 |
| coupe         |   85403 | 120 / 8.6 / 25 / 2661 / 61   | 120 / 8.5 / 25 / 2661 / 61  |
| classic       |   94079 | 120 / 8.5 / 22 / 3295 / 61   | 106 / 16.6 / 22 / 3295 / 61 |
| muscle        |  153220 | 104 / 16.7 / 26 / 12567 / 61 | 118 / 8.7 / 26 / 12567 / 62 |
| sport         |   79179 | 120 / 8.9 / 25 / 10013 / 62  | 118 / 8.8 / 25 / 10013 / 62 |
| supercar      |   51985 | 120 / 8.5 / 25 / 8358 / 62   | 120 / 8.5 / 25 / 8358 / 62  |
| supercar_ev   |  138707 | 120 / 8.5 / 21 / 11076 / 61  | 120 / 8.5 / 21 / 11076 / 62 |
| falco         |  133020 | 118 / 8.5 / 9 / 10604 / 62   | 118 / 8.6 / 9 / 10604 / 62  |
| falco-detail  | 1223676 | 79 / 25.2 / 7 / 161863 / 66  | —                           |
| falco-cabin   |  951481 | 74 / 25.1 / 3 / 92743 / 64   | —                           |
| corsa         |   89907 | 120 / 8.6 / 7 / 8695 / 62    | —                           |
| strale        |   98319 | 120 / 8.6 / 7 / 10291 / 62   | —                           |
| livia         |  156675 | 116 / 8.6 / 7 / 14833 / 62   | —                           |
| rocca         |  165283 | 114 / 8.6 / 7 / 15249 / 62   | —                           |
| borgo         |  139086 | 118 / 8.9 / 7 / 14749 / 62   | —                           |
| sedan-four    |  106573 | 120 / 8.6 / 16 / 4483 / 62   | —                           |

[STR-14 · Phương án chăm sóc xe](care.md) · [STR-15 · Lốp và hư hỏng](tires.md)

## STR-13 · Đối chiếu mẫu

[Ảnh thân xe và ghế lái](views.jpg) · [Sơn gốc và sơn thử](finish.jpg) · [Các mẫu chờ duyệt](samples.jpg)

Mỗi cặp trong hai bảng đầu đọc từ trái qua phải, từ trên xuống. Thứ tự là Hatchback, Jeep, Muscle, SUV cỡ lớn, Sedan điện, SUV vuông, Thể thao, Siêu xe, Ô tô điện cao cấp, Coupe bạc và Xe cổ 1936. Ảnh ghế lái từ VehiclePreview ở 1366 × 768. Mỗi lần xem đều đóng hộp thoại trước khi đổi xe. Đã thấy vô-lăng trong 11 góc lái. Chưa đối chiếu từng khớp bàn tay khi đánh lái.

Ảnh mẫu chờ duyệt theo hàng, cùng góc showroom trừ ảnh cabin.

| Trái | Giữa | Phải |
|---|---|---|
| Falco R nhẹ | Falco R chi tiết | Khoang lái Falco R |
| Corsa 6S | Strale 82 | Livia Turismo |
| Rocca Q4 | Borgo Furgone | Sedan EV bốn cửa |

Các bản Falco là biến thể của một mẫu. Sedan EV bốn cửa là thử nghiệm trên xe cũ. Tiếp tục giữ các mẫu trong lab, không gán mã kinh doanh, cấp hoặc giá. [Nguồn và quyền sử dụng](../strada-lab.md).

Đóng lần lượt 11 mẫu sau khi xem ghế lái và ép GC cho heap JS 49 → 62 MiB. Mở lại cùng Hatchback sáu lần ở 375 px cho 48, 48, 48, 49, 50, 50 MiB. Cần soi heap và VRAM qua lượt dài hơn trước khi kết luận về rò bộ nhớ.

## Ảnh 360° và check-in

[Hộp xem ở 375 px](preview375.jpg) · [PNG tải từ xe](car.png) · [Ảnh phố thu nhỏ](check-in.jpg)

Chrome WebGPU tải được PNG với góc xe hiện tại và ảnh nhóm không có HUD. Mức Thấp không tạo canvas trong hộp xem. Chrome ép WebGL2 và gây mất context bằng WEBGL_lose_context trên Hatchback trả về WebP rộng 512 px. Dấu Avoria trong khung gỗ do ChatGPT Image tạo cho dự án.
