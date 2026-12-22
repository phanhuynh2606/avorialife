# Phố cổ và Hồ Gươm · 23/12/2026

Ảnh trên là bản 5fe3c91a, ảnh dưới là bản sửa. Thứ tự ưu tiên sau khi đối chiếu [ảnh Hàng Đào](https://baotintuc.vn/anh/tim-lai-net-tham-nau-noi-pho-hang-ke-cho-trong-nhung-ngay-ha-noi-chong-dich-covid19-20200404121858041.htm) và [ảnh Hồ Gươm](https://cellphones.com.vn/sforum/anh-ho-hoan-kiem).

1. Mặt hồi và nhà ngõ lặp ô kính phẳng. Thêm cửa chớp gỗ, đố cửa, phào có bóng. Sửa bạt rời và thêm cây rủ trên ban công nhà ống.
2. Hồ xanh nhạt, thiếu bóng cầu và tháp, ban đêm mất dấu tháp. Tăng sắc lục, mô phỏng bóng theo góc nhìn, thêm viền đá và cây thấp trên gò, bật ánh ấm cho tháp.
3. Khoảng trống ở Hàng Gai, tường trống bên Tràng Tiền và hàng cây xa vẫn đơn giản. Chưa tìm được Tạ Hiện trong map. Góc 04 và 10 bị biển che một phần.

## Kiểm tra

Dùng nguyên tắc bố cục và kiểm tra lối đi của Build 3D Game Rooms với cảnh hiện có. Không xuất phòng hay prop mới qua Blender. Giữ nguyên đường đi, POI, collider và GLB. Chrome qua Playwright ở /lab/hanoi?traffic=low, thêm &night=1 cho ba góc cuối, 960×540, DPR 1. Chỉ nới maxPolarAngle trong phản hồi JS của trình duyệt để giữ mắt ở 1,8–2 m. Cột camera theo thứ tự #cam=x,y,z,tx,ty,tz.

Mỗi góc lấy 60 khoảng requestAnimationFrame, draw calls và tam giác từ measureHanoiFrame. Script tạm chia thời gian cho 40, bảng đã quy đổi lại theo 60. Một lượt mỗi bản, có giới hạn 60 Hz nên chưa xác định được chi phí GPU dưới 16,67 ms. Vào phố tính từ điều hướng tới frame vượt 800.000 tam giác ở Hàng Đào, ngày 6,09 → 5,58 s và tối 5,13 → 5,35 s. Tải bất đồng bộ có thể làm số mesh khác nhau. Chưa đo preset Thấp trong game đầy đủ.

| Ảnh | ms/khung | Draw calls | Tam giác | Camera |
|---|---|---|---|---|
| [Hàng Đào](00.webp) | 16.67 → 16.67 | 572 → 572 | 887396 → 889448 | 26,1.8,-495,35,4,-482 |
| [Hàng Gai](01.webp) | 16.67 → 16.67 | 420 → 420 | 832216 → 833068 | 35,1.8,-438,53,4,-434 |
| [Ngõ nhỏ](02.webp) | 16.67 → 16.67 | 628 → 628 | 808329 → 810849 | -137,1.8,-194,-132,3,-187 |
| [Đinh Tiên Hoàng](03.webp) | 16.67 → 16.67 | 195 → 195 | 921397 → 925214 | 282,1.8,-309,281,4,-329 |
| [Báo Hà Nội Mới](04.webp) | 16.67 → 16.67 | 259 → 261 | 855065 → 856061 | 40,1.8,174,25,5,155 |
| [Tràng Tiền](05.webp) | 16.67 → 16.67 | 145 → 145 | 484198 → 484198 | 322,1.8,331,350,4,338 |
| [Nhà thờ Lớn](06.webp) | 16.67 → 16.67 | 115 → 115 | 522583 → 522999 | -144,1.8,-74,-176,11,-59 |
| [Tháp Rùa](07.webp) | 16.67 → 16.67 | 386 → 388 | 747780 → 749256 | 61,1.8,15,134,4,42 |
| [Đầu cầu](08.webp) | 16.67 → 16.67 | 210 → 210 | 901580 → 902312 | 217,1.8,-277,162,3,-283 |
| [Cổng đảo Ngọc](09.webp) | 16.67 → 16.67 | 199 → 199 | 830531 → 831453 | 169,2,-282,156,4,-283 |
| [Đài Nghiên](10.webp) | 16.67 → 16.67 | 202 → 202 | 889117 → 889669 | 257,1.8,-270,245,6,-277 |
| [Thê Húc](11.webp) | 16.67 → 16.67 | 177 → 177 | 839211 → 839763 | 214,1.8,-249,187,2,-280 |
| [Hàng Đào tối](12.webp) | 16.67 → 16.68 | 574 → 570 | 888822 → 863656 | 26,1.8,-495,35,4,-482 |
| [Tháp Rùa tối](13.webp) | 16.67 → 16.66 | 386 → 386 | 745312 → 746176 | 61,1.8,15,134,4,42 |
| [Thê Húc tối](14.webp) | 16.66 → 16.67 | 179 → 177 | 833583 → 833523 | 214,1.8,-249,187,2,-280 |
