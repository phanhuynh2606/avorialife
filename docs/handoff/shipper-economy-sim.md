# SIM-003 v3 · Kinh tế Crab

Chạy lại bằng `pnpm run economy:sim --shipper`. Dùng mặc định repo.

Mục tiêu PO so thu nhập ròng với trồng trọt cùng cấp, thời lượng và thời tiết. Ca thường 1–2 giờ hướng tới khoảng 2×, ca cấp 30, 8 giờ, mưa liên tục có trần 5×. Cước 15 đơn đầu giữ nguyên. Ca 1 giờ cấp 5 và các ca 1–2 giờ cấp 18, 30 vẫn vượt mục tiêu. Khi chỉ giảm cước sau đơn 15, riêng thu nhập từ 15 đơn đầu đã vượt 2× ở các ca này.

Hai nghề bắt đầu 13:00 giờ Việt Nam. Theo cấu hình hiện tại, từ đơn 31 nhận 10% cước (mốc cũ 20%). Kịch bản mưa liên tục kiểm tra thu nhập khi được hưởng hệ số thời tiết cả ca.

Mốc trước điều chỉnh ở cấp 30, 8 giờ, mưa là 37.137 Xu ròng cho Crab và 6.105 Xu từ trồng trọt (6,08×).

Server dùng cấu hình Published. Môi trường đã có bản Published cần cập nhật bậc cước qua Admin để áp dụng mặc định mới.

Shipper lấy tuyến đủ cấp từ bộ sinh của game, đạp xe ở cấp 5 và 10, dùng xe máy đủ cấp ở cấp 18 và 30, giả định tất cả đơn thường đạt 5 sao. Thời gian gồm quãng đón giả định bằng nửa tuyến giao, hai thao tác 15 giây theo v3, chờ món và chờ lời mời. Lãi trừ phí app và xăng/điện theo tuyến giao, loại giá hàng hoàn lại và các khoản một lần. Thu nhập thực tế còn phụ thuộc mật độ đơn, đơn VIP, tình huống, đường vòng, pin/xăng và thao tác của người chơi.

Shipper bắt đầu đầy Thể lực và No bụng, tiêu 4 Thể lực khi giao mỗi đơn và có hồi tự nhiên theo mức No bụng. Khi thiếu sức nhận đơn, mô hình chọn món có chi phí mỗi điểm thấp nhất ở Tiệm tiện lợi đến giới hạn mua trong ngày, rồi ăn món nấu sẵn đã chuẩn bị. Món nấu được tính theo giá Xu có thể bán, mỗi lần ăn mất 15 giây. Mô hình áp dụng thời gian tiêu hóa và trần hồi Thể lực từ ăn uống; khi chưa thể ăn thì chờ hồi tự nhiên. Chưa tính thời gian nấu hoặc đi mua món.

Trồng trọt dùng số ô đã mở đủ ở mỗi cấp, năng lượng đầy đầu phiên và hồi tự nhiên, hành động 15 giây, giá/xuất lượng/hạt giống và vấn đề ô từ config. Chọn cây đơn canh có lãi ròng cao nhất trong ca, bán ngay và trừ tiền giống. Đất để khô trong ca khô và được tưới tự động trong ca mưa. Mô hình chỉ tính trồng và thu hoạch.

| Kịch bản | Cấp | Giờ | Thời tiết | Xe | Đơn | Phút trước khi mệt lần đầu | Tiền ăn (Xu) | Crab ròng sau tiền ăn (Xu/ngày) | Trồng trọt ròng (Xu/ngày) | Crab / Trồng trọt | Xu/giờ đơn 1–15 | Xu/giờ đơn 16–30 | Xu/giờ từ đơn 31 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Thường | 5 | 1 | Khô | Xe đạp | 28 | 57 | 15 | 1.404 | 375 · Dâu Tây | 3,74× | 2.000 | 830 | — |
| Thường | 5 | 1 | Mưa | Xe đạp | 28 | 57 | 15 | 1.404 | 375 · Dâu Tây | 3,74× | 2.000 | 830 | — |
| Thường | 5 | 2 | Khô | Xe đạp | 60 | 57 | 195 | 1.470 | 700 · Dâu Tây | 2,1× | 2.000 | 852 | 27 |
| Thường | 5 | 2 | Mưa | Xe đạp | 60 | 57 | 195 | 1.470 | 750 · Dâu Tây | 1,96× | 2.000 | 852 | 27 |
| Đối chiếu | 5 | 4 | Khô | Xe đạp | 86 | 57 | 345 | 1.476 | 1.225 · Dâu Tây | 1,2× | 2.000 | 852 | 2 |
| Đối chiếu | 5 | 4 | Mưa | Xe đạp | 86 | 57 | 345 | 1.476 | 1.225 · Dâu Tây | 1,2× | 2.000 | 852 | 2 |
| Đối chiếu | 5 | 8 | Khô | Xe đạp | 98 | 57 | 345 | 1.548 | 1.750 · Dâu Tây | 0,88× | 2.000 | 852 | 12 |
| Đối chiếu | 5 | 8 | Mưa | Xe đạp | 98 | 57 | 345 | 1.548 | 1.625 · Dâu Tây | 0,95× | 2.000 | 852 | 12 |
| Thường | 10 | 1 | Khô | Xe đạp | 26 | — | 0 | 1.353 | 725 · Dâu Tây | 1,87× | 1.766 | 873 | — |
| Thường | 10 | 1 | Mưa | Xe đạp | 26 | — | 0 | 1.353 | 725 · Dâu Tây | 1,87× | 1.766 | 873 | — |
| Thường | 10 | 2 | Khô | Xe đạp | 53 | 61 | 120 | 1.503 | 1.000 · Dâu Tây | 1,5× | 1.766 | 844 | 39 |
| Thường | 10 | 2 | Mưa | Xe đạp | 53 | 61 | 120 | 1.503 | 1.025 · Dâu Tây | 1,47× | 1.766 | 844 | 39 |
| Đối chiếu | 10 | 4 | Khô | Xe đạp | 86 | 61 | 345 | 1.476 | 3.075 · Cốm Làng Vòng | 0,48× | 1.766 | 844 | 2 |
| Đối chiếu | 10 | 4 | Mưa | Xe đạp | 86 | 61 | 345 | 1.476 | 3.075 · Cốm Làng Vòng | 0,48× | 1.766 | 844 | 2 |
| Đối chiếu | 10 | 8 | Khô | Xe đạp | 98 | 61 | 345 | 1.548 | 5.460 · Cốm Làng Vòng | 0,28× | 1.766 | 844 | 12 |
| Đối chiếu | 10 | 8 | Mưa | Xe đạp | 98 | 61 | 345 | 1.548 | 5.730 · Cốm Làng Vòng | 0,27× | 1.766 | 844 | 12 |
| Thường | 18 | 1 | Khô | Xe cub cổ | 22 | — | 0 | 13.187 | 900 · Dâu Tây | 14,65× | 16.093 | 6.989 | — |
| Thường | 18 | 1 | Mưa | Xe cub cổ | 22 | — | 0 | 15.248 | 900 · Dâu Tây | 16,94× | 18.592 | 8.121 | — |
| Thường | 18 | 2 | Khô | Xe cub cổ | 40 | 77 | 45 | 17.023 | 1.080 · Dưa Hấu | 15,76× | 16.093 | 7.042 | 1.289 |
| Thường | 18 | 2 | Mưa | Xe cub cổ | 40 | 77 | 45 | 19.732 | 1.080 · Dưa Hấu | 18,27× | 18.592 | 8.197 | 1.522 |
| Đối chiếu | 18 | 4 | Khô | Xe cub cổ | 81 | 77 | 320 | 19.736 | 4.020 · Cốm Làng Vòng | 4,91× | 16.093 | 7.042 | 1.371 |
| Đối chiếu | 18 | 4 | Mưa | Xe cub cổ | 81 | 77 | 320 | 22.964 | 4.215 · Cốm Làng Vòng | 5,45× | 18.592 | 8.197 | 1.629 |
| Đối chiếu | 18 | 8 | Khô | Xe cub cổ | 98 | 77 | 345 | 21.131 | 6.135 · Cốm Làng Vòng | 3,44× | 16.093 | 7.042 | 758 |
| Đối chiếu | 18 | 8 | Mưa | Xe cub cổ | 98 | 77 | 345 | 24.599 | 6.105 · Cốm Làng Vòng | 4,03× | 18.592 | 8.197 | 898 |
| Thường | 30 | 1 | Khô | Xe phượt | 24 | — | 0 | 16.180 | 900 · Dâu Tây | 17,98× | 21.574 | 10.707 | — |
| Thường | 30 | 1 | Mưa | Xe phượt | 24 | — | 0 | 18.717 | 900 · Dâu Tây | 20,8× | 24.862 | 12.486 | — |
| Thường | 30 | 2 | Khô | Xe phượt | 44 | 71 | 45 | 20.996 | 1.080 · Dưa Hấu | 19,44× | 21.574 | 11.008 | 2.299 |
| Thường | 30 | 2 | Mưa | Xe phượt | 44 | 71 | 45 | 24.353 | 1.080 · Dưa Hấu | 22,55× | 24.862 | 12.838 | 2.709 |
| Đối chiếu | 30 | 4 | Khô | Xe phượt | 85 | 71 | 345 | 24.238 | 4.020 · Cốm Làng Vòng | 6,03× | 21.574 | 11.008 | 1.783 |
| Đối chiếu | 30 | 4 | Mưa | Xe phượt | 85 | 71 | 345 | 28.225 | 4.215 · Cốm Làng Vòng | 6,7× | 24.862 | 12.838 | 2.120 |
| Đối chiếu | 30 | 8 | Khô | Xe phượt | 98 | 71 | 345 | 25.268 | 6.135 · Cốm Làng Vòng | 4,12× | 21.574 | 11.008 | 907 |
| Cày tối đa | 30 | 8 | Mưa | Xe phượt | 98 | 71 | 345 | 29.420 | 6.105 · Cốm Làng Vòng | 4,82× | 24.862 | 12.838 | 1.074 |

## Cảnh báo cân bằng

Không vượt trần ở kịch bản cày tối đa.
