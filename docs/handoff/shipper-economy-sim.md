# SIM-003 v3 · Kinh tế Crab

Chạy lại bằng `pnpm economy:sim --shipper`. Dùng mặc định repo. Mục 28.7 chưa có chỉ tiêu Xu/ngày riêng cho Crab.

Cùng giờ bắt đầu 13:00 Việt Nam, giữ nguyên cấp và so sánh ca chuyên Shipper với ca chuyên trồng. Ca 4 giờ kết thúc lúc 17:00, ca 8 giờ kết thúc lúc 21:00. Kịch bản mưa liên tục kiểm tra thu nhập khi được hưởng hệ số thời tiết cả ca.

Shipper lấy tuyến đủ cấp từ bộ sinh của game, đạp xe ở cấp 5 và 10, dùng xe máy đủ cấp ở cấp 18 và 30, giả định tất cả đơn thường đạt 5 sao. Thời gian gồm quãng đón giả định bằng nửa tuyến giao, hai thao tác 15 giây theo v3, chờ món và chờ lời mời. Lãi trừ phí app và xăng/điện theo tuyến giao, loại giá hàng hoàn lại và các khoản một lần. Thu nhập thực tế còn phụ thuộc mật độ đơn, đơn VIP, tình huống, đường vòng, pin/xăng và thao tác của người chơi.

Trồng trọt dùng số ô đã mở đủ ở mỗi cấp, năng lượng đầy đầu phiên và hồi tự nhiên, hành động 15 giây, giá/xuất lượng/hạt giống và vấn đề ô từ config. Chọn cây đơn canh có lãi ròng cao nhất trong ca, bán ngay và trừ tiền giống. Đất để khô trong ca khô và được tưới tự động trong ca mưa. Mô hình chỉ tính trồng và thu hoạch.

| Cấp | Giờ | Thời tiết | Xe | Đơn | Crab ròng Xu/ngày | Trồng trọt ròng Xu/ngày | Xu/giờ đơn 1–15 | Xu/giờ đơn 16–30 | Xu/giờ từ đơn 31 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 5 | 4 | Khô | Xe đạp | 123 | 2.694 | 1.225 · Dâu Tây | 2.000 | 885 | 413 |
| 5 | 4 | Mưa | Xe đạp | 123 | 2.694 | 1.225 · Dâu Tây | 2.000 | 885 | 413 |
| 5 | 8 | Khô | Xe đạp | 240 | 4.215 | 1.750 · Dâu Tây | 2.000 | 885 | 393 |
| 5 | 8 | Mưa | Xe đạp | 240 | 4.215 | 1.625 · Dâu Tây | 2.000 | 885 | 393 |
| 10 | 4 | Khô | Xe đạp | 106 | 2.473 | 3.075 · Cốm Làng Vòng | 1.766 | 877 | 346 |
| 10 | 4 | Mưa | Xe đạp | 106 | 2.473 | 3.075 · Cốm Làng Vòng | 1.766 | 877 | 346 |
| 10 | 8 | Khô | Xe đạp | 209 | 3.812 | 5.460 · Cốm Làng Vòng | 1.766 | 877 | 340 |
| 10 | 8 | Mưa | Xe đạp | 209 | 3.812 | 5.730 · Cốm Làng Vòng | 1.766 | 877 | 340 |
| 18 | 4 | Khô | Xe cub cổ | 82 | 24.309 | 4.020 · Cốm Làng Vòng | 16.093 | 7.103 | 3.152 |
| 18 | 4 | Mưa | Xe cub cổ | 82 | 28.266 | 4.215 · Cốm Làng Vòng | 18.592 | 8.265 | 3.696 |
| 18 | 8 | Khô | Xe cub cổ | 175 | 38.632 | 6.135 · Cốm Làng Vòng | 16.093 | 7.103 | 3.418 |
| 18 | 8 | Mưa | Xe cub cổ | 175 | 44.858 | 6.105 · Cốm Làng Vòng | 18.592 | 8.265 | 3.977 |
| 30 | 4 | Khô | Xe phượt | 86 | 30.418 | 4.020 · Cốm Làng Vòng | 21.574 | 11.089 | 4.066 |
| 30 | 4 | Mưa | Xe phượt | 86 | 35.347 | 4.215 · Cốm Làng Vòng | 24.862 | 12.928 | 4.752 |
| 30 | 8 | Khô | Xe phượt | 189 | 44.917 | 6.135 · Cốm Làng Vòng | 21.574 | 11.089 | 3.791 |
| 30 | 8 | Mưa | Xe phượt | 189 | 52.146 | 6.105 · Cốm Làng Vòng | 24.862 | 12.928 | 4.409 |

## Cảnh báo cân bằng

- Cấp 5, 4 giờ, khô · Shipper vượt trồng trọt 1.469 Xu/ngày.
- Cấp 5, 4 giờ, mưa · Shipper vượt trồng trọt 1.469 Xu/ngày.
- Cấp 5, 8 giờ, khô · Shipper vượt trồng trọt 2.465 Xu/ngày.
- Cấp 5, 8 giờ, mưa · Shipper vượt trồng trọt 2.590 Xu/ngày.
- Cấp 18, 4 giờ, khô · Shipper vượt trồng trọt 20.289 Xu/ngày.
- Cấp 18, 4 giờ, mưa · Shipper vượt trồng trọt 24.051 Xu/ngày.
- Cấp 18, 8 giờ, khô · Shipper vượt trồng trọt 32.497 Xu/ngày.
- Cấp 18, 8 giờ, mưa · Shipper vượt trồng trọt 38.753 Xu/ngày.
- Cấp 30, 4 giờ, khô · Shipper vượt trồng trọt 26.398 Xu/ngày.
- Cấp 30, 4 giờ, mưa · Shipper vượt trồng trọt 31.132 Xu/ngày.
- Cấp 30, 8 giờ, khô · Shipper vượt trồng trọt 38.782 Xu/ngày.
- Cấp 30, 8 giờ, mưa · Shipper vượt trồng trọt 46.041 Xu/ngày.
