# Phố cổ và Hồ Gươm · 23/12/2026

Mỗi WebP có bản bbf32146 ở trên và 531fd8c6 ở dưới. Tham khảo [ảnh Hàng Đào](https://baotintuc.vn/anh/tim-lai-net-tham-nau-noi-pho-hang-ke-cho-trong-nhung-ngay-ha-noi-chong-dich-covid19-20200404121858041.htm) và [ảnh Hồ Gươm](https://cellphones.com.vn/sforum/anh-ho-hoan-kiem).

- Hàng Gai và Hàng Đào có sân lát, ghế, sạp và bồn hoa. Giữ khu vực đài phun nước thoáng theo test bảo vệ bán kính 32 m.
- Đinh Tiên Hoàng có hai dãy 5 căn, cửa hàng mở, ngõ giữa 6 m và sân sau. Sân Cảm Tử Quân chừa lối vào tượng. Tổng cộng 22 bồn có va chạm trong game-config.
- Ngõ nhỏ có cửa gỗ, cửa cuốn, mái ngói, lan can và cây. Tràng Tiền xen kệ hàng với cửa vòm. Dùng instancing cho chi tiết gần, ô gốc cây và xe. Mặt hồi dài vẫn có mảng ít chi tiết, nhất là ảnh 02 và 05.
- Tháp Rùa và gò cỏ lớn gấp 1,7 lần, giữ nguyên tâm. Màu nước thay đổi theo Fresnel. Bóng tháp, cầu và dải cây là hiệu ứng mô phỏng. Lộc vừng đỏ còn góc cạnh khi nhìn sát.

## Quét và lối đi

Sau khi build hai package, chạy `pnpm --dir apps/realtime exec tsx ../../docs/handoff/city/pho-co-ho-guom-2026-12-23/scan.mjs` từ gốc. [Script](scan.mjs) xếp hạng các vùng đất đi được, lưới 2 m trong 25 m từ tim đường xe, loại ô gần cây và đồ phố. Tên phố gắn với điểm mẫu, có thể thuộc đường giao nhau. Cột width ước lượng cạnh ô vuông lớn nhất trong vùng.

Tổng diện tích mẫu 116.396 → 114.452 m². Vùng sân Hàng Gai 1.348 → 1.040 m², sân Cảm Tử Quân 816 → 552 m² và dải phía đông Đinh Tiên Hoàng 1.316 → 316 m², lấy phần liên thông lớn nhất còn lại. Chưa lấp hết. Vùng lớn nhất 11.784 m² chạy quanh rìa bản đồ, bề rộng mẫu 6 m. Hai dải 2.492 và 2.020 m² sát đường bao phía đông và nam, sân trạm sạc và công viên còn giữ nguyên.

## Ảnh và thời gian render

Áp dụng cách chia khu, kiểm tra tầm mắt và chừa lối của Build 3D Game Rooms. Dùng mesh hiện có và geometry Three.js, không cần Blender. Không có Browser plugin khả dụng nên chạy Chrome qua Playwright trên lab cổng 3210. Gắn tạm Sky, Sun, lightAt, fog và thông số QUALITY của GameCanvas vào lab. Mắt 1,8 m, FOV 40°, DPR 1, 960×540, 09:30 hoặc 19:30. Camera ghi theo x,y,z,tx,ty,tz. Mặc định Trung, dòng thấp dùng Thấp. Không gồm toàn bộ gameplay và postprocessing.

WebGPU NVIDIA Ampere. Tạm dừng tự render của R3F nhưng giữ clock. Mỗi góc đo 9 lô × 16 lần renderer.render liên tục sau khi khởi tạo, đợi GPU queue.onSubmittedWorkDone trước và sau mỗi lô, chia thời gian cho 16. Lấy trung vị 7 lô cuối. Đây là thời gian render gồm CPU và GPU, không đo bằng rAF. Đếm draw calls và tam giác ở frame chụp. Thời gian từ điều hướng tới frame vượt 300.000 tam giác ở Hàng Gai là 2,82 → 3,86 giây ban ngày, 3,03 → 4,23 giây ban đêm và 2,90 → 4,19 giây mức Thấp. Một lượt dev, có chờ 2,5 giây và dò mỗi 0,5 giây.

| Ảnh | ms/khung | Draw calls | Tam giác | Camera |
|---|---:|---:|---:|---|
| [Hàng Gai](00.webp) | 1.65 → 1.99 | 240 → 251 | 816089 → 911335 | 35,1.8,-438,68,5,-431 |
| [Hàng Đào](01.webp) | 2.92 → 2.73 | 553 → 561 | 917195 → 1018278 | 26,1.8,-495,31,4,-469 |
| [Phố cổ phía tây](02.webp) | 1.68 → 1.76 | 243 → 256 | 824003 → 920289 | -5,1.8,-454,19,4,-450 |
| [Ngõ nhỏ](03.webp) | 2.39 → 3.68 | 415 → 418 | 845509 → 875304 | -137,1.8,-194,-132,3,-187 |
| [Trong ngõ](04.webp) | 1.12 → 1.46 | 136 → 142 | 598274 → 645133 | -137,1.8,-194,-145,3,-208 |
| [Tràng Tiền](05.webp) | 2.66 → 2.29 | 361 → 361 | 783655 → 845958 | 316,1.8,336,280,4,324 |
| [Lê Thái Tổ](06.webp) | 1.81 → 3.99 | 242 → 246 | 759814 → 689377 | 47,1.8,157,43,4,179 |
| [Tháp Rùa](07.webp) | 2.25 → 2.49 | 382 → 380 | 740743 → 685866 | 55,1.8,15,134,4,42 |
| [Lộc vừng](08.webp) | 1.98 → 2.03 | 335 → 337 | 844953 → 795110 | 44,1.8,-212,39,2,-205 |
| [Sân Cảm Tử Quân](09.webp) | 2.95 → 3.43 | 559 → 567 | 1020076 → 1006329 | 280,1.8,-327,280,3,-299 |
| [Đinh Tiên Hoàng](10.webp) | 2.17 → 3.01 | 421 → 437 | 891585 → 914765 | 298,1.8,-208,310,4,-179 |
| [Cầu Thê Húc](11.webp) | 1.28 → 1.69 | 171 → 174 | 821455 → 770992 | 214,1.8,-249,187,2,-280 |
| [Hàng Gai tối](12.webp) | 1.69 → 1.94 | 241 → 252 | 817475 → 910090 | 35,1.8,-438,68,5,-431 |
| [Tháp Rùa tối](13.webp) | 2.04 → 2.39 | 382 → 382 | 739952 → 684296 | 55,1.8,15,134,4,42 |
| [Thê Húc tối](14.webp) | 1.31 → 1.68 | 172 → 176 | 825901 → 779393 | 214,1.8,-249,187,2,-280 |
| [Dãy cửa hàng mở](15.webp) | 1.31 → 1.60 | 182 → 198 | 885996 → 843452 | 298,1.8,-146,310,4,-177 |
| [Lối kè](16.webp) | 1.38 → 1.64 | 175 → 182 | 753440 → 710059 | 89,1.8,175,92,2,184 |
| [Ngõ nhỏ thấp](17.webp) | 2.12 → 2.01 | 411 → 414 | 800694 → 839743 | -137,1.8,-194,-132,3,-187 |
| [Hàng Đào thấp](18.webp) | 4.38 → 2.73 | 548 → 557 | 885731 → 996247 | 26,1.8,-495,31,4,-469 |
| [Tràng Tiền tối](19.webp) | 2.06 → 2.04 | 362 → 363 | 785828 → 848000 | 316,1.8,336,280,4,324 |
| Hàng Đào từ xa | 3.14 → 3.01 | 549 → 562 | 893460 → 983481 | 22,1.8,-505,27,4,-480 |
| Hàng Gai thấp | 1.41 → 2.04 | 235 → 247 | 792942 → 897621 | 35,1.8,-438,68,5,-431 |
| Tràng Tiền thấp | 1.94 → 1.93 | 359 → 358 | 783498 → 838320 | 316,1.8,336,280,4,324 |
| Tháp Rùa thấp | 3.61 → 2.04 | 382 → 379 | 740696 → 677169 | 55,1.8,15,134,4,42 |
| Sân tượng đài thấp | 2.67 → 3.03 | 555 → 563 | 991996 → 977687 | 280,1.8,-327,280,3,-299 |

### Kiểm tra lại các góc nặng

Lượt ngắn có nhiễu, riêng ảnh 06 dao động từ 1,89 tới 4,52 ms trong cùng một lần đo. Đổi thứ tự chạy, đo bản mới trước rồi bản gốc, mỗi góc 25 lô × 32 khung và bỏ hai lô đầu. Dưới đây vẫn ghi theo thứ tự gốc → mới.

| Góc | ms/khung | Thay đổi |
|---|---:|---:|
| Hàng Gai | 1,856 → 1,438 | −22,6% |
| Hàng Đào từ xa | 2,847 → 2,784 | −2,2% |
| Sân Cảm Tử Quân | 3,769 → 3,028 | −19,7% |
| Ngõ nhỏ | 2,375 → 2,194 | −7,6% |
| Hàng Đào | 3,300 → 2,863 | −13,3% |
| Đinh Tiên Hoàng | 2,519 → 2,141 | −15,0% |
| Hàng Đào Thấp | 2,894 → 2,266 | −21,7% |
| Sân Cảm Tử Quân Thấp | 3,728 → 2,797 | −25,0% |

Đo thêm ba góc cùng 25 lô × 32 khung, chạy bản gốc trước. Lê Thái Tổ 1,319 → 1,372 ms (+4,0%), trong ngõ 1,228 → 0,962 ms (−21,6%), cầu Thê Húc 1,088 → 1,128 ms (+3,7%).

Góc nặng nhất của lượt dài là sân Cảm Tử Quân. Đạt ngưỡng không chậm quá 5% ở góc đó trong lượt này. Thứ tự chạy và tải khác trên máy ảnh hưởng đáng kể. Chưa thể kết luận nhanh hơn trong game hay trên mobile.

## Kiểm tra

- `pnpm exec vitest run packages/game-client packages/game-config/test/hanoi packages/game-config/test/shipper --maxWorkers=2` đạt 788/788 trong 126 file. Có cảnh báo Three.js CJS deprecated.
- `pnpm --filter @avoria/game-config --filter @avoria/game-client typecheck` đạt. Cả hai package build bằng `tsc -b` và đã chạy lại với `--force`. Lệnh `lint` cả hai chỉ chạy `process.exit(0)`. Đã kiểm tra diff và 20 liên kết WebP 960×1080.
- Đối chiếu 162 vị trí ở hai bản, gồm 65 POI, 28 điểm khám phá, 4 cổng và 65 điểm dừng xe. Giữ nguyên tọa độ và cả 162 đều đi được. Test loang riêng kiểm tra lối từ lòng đường đến 10 mặt tiền và sân sau. Chưa chơi trọn chuyến giao hàng qua realtime.
- Không thêm dependency, migration hoặc thay đổi quy tắc gameplay. Cần cập nhật đồng thời client và server dùng game-config để va chạm khớp nhau. Không tìm thấy phố Tạ Hiện trong dữ liệu hiện tại.

**Có gì mới** · Dạo phố cổ dưới tán cây, ghé những hàng quán mới trên phố Đinh Tiên Hoàng và ngắm Tháp Rùa soi bóng giữa Hồ Gươm.
