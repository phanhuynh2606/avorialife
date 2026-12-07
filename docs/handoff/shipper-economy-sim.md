# SIM-003 v3 · Kinh tế Crab

Chạy lại bằng `pnpm economy:sim --shipper`. Dùng mặc định repo. Mục 28.7 chưa có chỉ tiêu Xu/ngày riêng cho Crab.

Cùng giờ bắt đầu 13:00 Việt Nam, giữ nguyên cấp và so sánh ca chuyên Shipper với ca chuyên trồng. Ca 4 giờ kết thúc lúc 17:00, ca 8 giờ kết thúc lúc 21:00. Kịch bản mưa liên tục kiểm tra thu nhập khi được hưởng hệ số thời tiết cả ca.

Shipper lấy tuyến đủ cấp từ bộ sinh của game, đạp xe ở cấp 5 và 10, dùng xe máy đủ cấp ở cấp 18 và 30, giả định tất cả đơn thường đạt 5 sao. Thời gian gồm quãng đón giả định bằng nửa tuyến giao, hai thao tác 15 giây theo v3, chờ món và chờ lời mời. Lãi trừ phí app và xăng/điện theo tuyến giao, loại giá hàng hoàn lại và các khoản một lần. Thu nhập thực tế còn phụ thuộc mật độ đơn, đơn VIP, tình huống, đường vòng, pin/xăng và thao tác của người chơi.

Shipper bắt đầu đầy Thể lực và No bụng, tiêu 4 Thể lực khi giao mỗi đơn và có hồi tự nhiên theo mức No bụng. Khi thiếu sức nhận đơn, mô hình chọn món có chi phí mỗi điểm thấp nhất ở Tiệm tiện lợi đến giới hạn mua trong ngày, rồi ăn món nấu sẵn đã chuẩn bị. Món nấu được tính theo giá Xu có thể bán, mỗi lần ăn mất 15 giây. Mô hình áp dụng thời gian tiêu hóa và trần hồi Thể lực từ ăn uống; khi chưa thể ăn thì chờ hồi tự nhiên. Chưa tính thời gian nấu hoặc đi mua món.

Trồng trọt dùng số ô đã mở đủ ở mỗi cấp, năng lượng đầy đầu phiên và hồi tự nhiên, hành động 15 giây, giá/xuất lượng/hạt giống và vấn đề ô từ config. Chọn cây đơn canh có lãi ròng cao nhất trong ca, bán ngay và trừ tiền giống. Đất để khô trong ca khô và được tưới tự động trong ca mưa. Mô hình chỉ tính trồng và thu hoạch.

| Cấp | Giờ | Thời tiết | Xe | Đơn | Phút trước khi mệt lần đầu | Tiền ăn (Xu) | Crab ròng sau tiền ăn (Xu/ngày) | Trồng trọt ròng Xu/ngày | Xu/giờ đơn 1–15 | Xu/giờ đơn 16–30 | Xu/giờ từ đơn 31 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 5 | 4 | Khô | Xe đạp | 86 | 57 | 345 | 1.868 | 1.225 · Dâu Tây | 2.000 | 852 | 149 |
| 5 | 4 | Mưa | Xe đạp | 86 | 57 | 345 | 1.868 | 1.225 · Dâu Tây | 2.000 | 852 | 149 |
| 5 | 8 | Khô | Xe đạp | 98 | 57 | 345 | 2.024 | 1.750 · Dâu Tây | 2.000 | 852 | 83 |
| 5 | 8 | Mưa | Xe đạp | 98 | 57 | 345 | 2.024 | 1.625 · Dâu Tây | 2.000 | 852 | 83 |
| 10 | 4 | Khô | Xe đạp | 86 | 61 | 345 | 1.868 | 3.075 · Cốm Làng Vòng | 1.766 | 844 | 152 |
| 10 | 4 | Mưa | Xe đạp | 86 | 61 | 345 | 1.868 | 3.075 · Cốm Làng Vòng | 1.766 | 844 | 152 |
| 10 | 8 | Khô | Xe đạp | 98 | 61 | 345 | 2.024 | 5.460 · Cốm Làng Vòng | 1.766 | 844 | 84 |
| 10 | 8 | Mưa | Xe đạp | 98 | 61 | 345 | 2.024 | 5.730 · Cốm Làng Vòng | 1.766 | 844 | 84 |
| 18 | 4 | Khô | Xe cub cổ | 81 | 77 | 320 | 23.803 | 4.020 · Cốm Làng Vòng | 16.093 | 7.042 | 2.982 |
| 18 | 4 | Mưa | Xe cub cổ | 81 | 77 | 320 | 27.727 | 4.215 · Cốm Làng Vòng | 18.592 | 8.197 | 3.516 |
| 18 | 8 | Khô | Xe cub cổ | 98 | 77 | 345 | 26.765 | 6.135 · Cốm Làng Vòng | 16.093 | 7.042 | 1.641 |
| 18 | 8 | Mưa | Xe cub cổ | 98 | 77 | 345 | 31.169 | 6.105 · Cốm Làng Vòng | 18.592 | 8.197 | 1.928 |
| 30 | 4 | Khô | Xe phượt | 85 | 71 | 345 | 29.784 | 4.020 · Cốm Làng Vòng | 21.574 | 11.008 | 3.833 |
| 30 | 4 | Mưa | Xe phượt | 85 | 71 | 345 | 34.665 | 4.215 · Cốm Làng Vòng | 24.862 | 12.838 | 4.501 |
| 30 | 8 | Khô | Xe phượt | 98 | 71 | 345 | 31.912 | 6.135 · Cốm Làng Vòng | 21.574 | 11.008 | 1.938 |
| 30 | 8 | Mưa | Xe phượt | 98 | 71 | 345 | 37.137 | 6.105 · Cốm Làng Vòng | 24.862 | 12.838 | 2.271 |

## Cảnh báo cân bằng

- Cấp 5, 4 giờ, khô · Shipper vượt trồng trọt 643 Xu/ngày.
- Cấp 5, 4 giờ, mưa · Shipper vượt trồng trọt 643 Xu/ngày.
- Cấp 5, 8 giờ, khô · Shipper vượt trồng trọt 274 Xu/ngày.
- Cấp 5, 8 giờ, mưa · Shipper vượt trồng trọt 399 Xu/ngày.
- Cấp 18, 4 giờ, khô · Shipper vượt trồng trọt 19.783 Xu/ngày.
- Cấp 18, 4 giờ, mưa · Shipper vượt trồng trọt 23.512 Xu/ngày.
- Cấp 18, 8 giờ, khô · Shipper vượt trồng trọt 20.630 Xu/ngày.
- Cấp 18, 8 giờ, mưa · Shipper vượt trồng trọt 25.064 Xu/ngày.
- Cấp 30, 4 giờ, khô · Shipper vượt trồng trọt 25.764 Xu/ngày.
- Cấp 30, 4 giờ, mưa · Shipper vượt trồng trọt 30.450 Xu/ngày.
- Cấp 30, 8 giờ, khô · Shipper vượt trồng trọt 25.777 Xu/ngày.
- Cấp 30, 8 giờ, mưa · Shipper vượt trồng trọt 31.032 Xu/ngày.
