# SIM-003 · Mô phỏng kinh tế v3

Phase P1 · Chạy 30 ngày, seed `SIM-003-v3`. [ADR-041 / PD-16](https://app.notion.com/p/414c49753825819eb965d7f3989fec9c) · [Notion 27 mục L](https://app.notion.com/p/415c49753825815fba9cd72f8c7b6845)

## Kết luận

Tiêu chí chính là Normal đạt Lv 20 trong 11–16 ngày. Tiêu chí phụ là Hardcore về đích sớm hơn Normal ít nhất 2 ngày. Sau mốc Lv 20, đánh giá Xu tích lũy theo số bậc xe đã mua và cấp cùng giá của xe kế tiếp. Phần tiền còn lại có thể dành cho bậc Showroom tiếp theo.

Baseline dùng xe đạp Lv 5 giá 0 Xu. Mô phỏng xét mua xe trả Xu tại Tiệm xe và Showroom sau các khoản đầu tư sinh lời trong mỗi lượt, giữ lại vốn mua hạt giống cho các ô đất. Lộ trình theo giá trong config là `ebike` → `motorbike` → `adventure` → `car` → `jeep` → `muscle` → `sedan_ev` → `suv` → `sport` → `supercar` → `coupe` → `classic`. Xe kế tiếp phải đủ cấp và đủ giá cộng vốn dự phòng. Mỗi lần mua dùng một thao tác chuẩn. Chi phí nhiên liệu, sạc và lợi ích di chuyển nằm ngoài mô hình.

“Xu dư sau mua xe” là số dư ví thực tế ngày 30, gồm 200 Xu khởi tạo. “Xu dư trước mua xe” cộng lại khoản “Mua xe” vào số dư đó trong cùng lượt chạy. Bảng đối chiếu bên dưới chạy riêng với Showroom tắt để đo cả thay đổi dòng tiền do quyết định chi tiêu.

| Archetype | Ngày đạt Lv 20 | Tổng thu Xu | Tổng chi Xu | Ví cuối ngày đạt Lv 20 | Cấp ngày 30 | Xe đã mua (ngày) | Chi mua xe | Xu dư trước mua xe | Xu dư sau mua xe | Xe kế tiếp | So với mục tiêu |
| --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: | --- | --- |
| Casual | — | 89.420 | 82.154 | — | 18 | `ebike` (N13) | 5.000 | 12.466 | 7.466 | `motorbike` · Lv 16 · 20.000 Xu | Không có ngưỡng |
| Normal | 15 | 385.304 | 332.122 | 0 | 30 | `ebike` (N8), `motorbike` (N19), `adventure` (N24) | 75.000 | 128.382 | 53.382 | `car` · Lv 25 · 60.000 Xu | Lv 20: Đạt |
| Hardcore | 11 | 478.979 | 426.475 | 54 | 34 | `ebike` (N13), `motorbike` (N16), `adventure` (N20), `car` (N26) | 135.000 | 187.704 | 52.704 | `jeep` · Lv 28 · 150.000 Xu | Sớm hơn Normal: Đạt |

- Normal còn 0 Xu cuối ngày đạt Lv 20. Từ đó đến ngày 30, ví tăng ròng 123.382 Xu trước khi tính chi mua xe trong giai đoạn này. Khoản mua xe sau ngày đạt mốc là 70.000 Xu và ví còn 53.382 Xu.
- Hardcore còn 54 Xu cuối ngày đạt Lv 20. Từ đó đến ngày 30, ví tăng ròng 187.650 Xu trước khi tính chi mua xe trong giai đoạn này. Khoản mua xe sau ngày đạt mốc là 135.000 Xu và ví còn 52.704 Xu.

## Kịch bản PD-16 với xe đạp 800 Xu

Baseline dùng giá 0 Xu từ domain vehicles. Kịch bản này đặt giá mua xe đạp theo PD-16, dùng cùng seed và chính sách chơi để đo cả tác động của việc thiếu vốn sớm.

| Archetype | Ngày đạt Lv 20 | Tổng thu Xu | Tổng chi Xu | Ví cuối ngày đạt Lv 20 | Cấp ngày 30 | Xe đã mua (ngày) | Chi mua xe | Xu dư trước mua xe | Xu dư sau mua xe | Xe kế tiếp | So với mục tiêu |
| --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: | --- | --- |
| Casual | — | 92.579 | 82.260 | — | 18 | `ebike` (N14) | 5.000 | 15.519 | 10.519 | `motorbike` · Lv 16 · 20.000 Xu | Không có ngưỡng |
| Normal | 14 | 384.389 | 330.920 | 18 | 30 | `ebike` (N15), `motorbike` (N18), `adventure` (N25) | 75.000 | 128.669 | 53.669 | `car` · Lv 25 · 60.000 Xu | Lv 20: Đạt |
| Hardcore | 11 | 475.177 | 427.647 | 59 | 34 | `ebike` (N14), `motorbike` (N16), `adventure` (N21), `car` (N26) | 135.000 | 182.730 | 47.730 | `jeep` · Lv 28 · 150.000 Xu | Sớm hơn Normal: Đạt |

## Đối chiếu hai kịch bản trước khi mô hình hóa Tiệm xe và Showroom

Hai lượt đối chiếu giữ nguyên chính sách SIM-003 cũ và giá xe đạp tương ứng. Dư Xu thuần bằng tổng thu trừ tổng chi.

| Kịch bản | Archetype | Ngày đạt Lv 20 | Tổng thu Xu | Tổng chi Xu | Dư Xu thuần | Ví cuối ngày đạt Lv 20 | Ví ngày 30 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline | Casual | — | 97.896 | 80.769 | 17.127 | — | 17.327 |
| Baseline | Normal | 14 | 402.065 | 265.394 | 136.671 | 595 | 136.871 |
| Baseline | Hardcore | 11 | 477.433 | 291.639 | 185.794 | 54 | 185.994 |
| PD-16 | Casual | — | 95.294 | 78.614 | 16.680 | — | 16.880 |
| PD-16 | Normal | 14 | 405.950 | 267.452 | 138.498 | 18 | 138.698 |
| PD-16 | Hardcore | 11 | 482.739 | 295.781 | 186.958 | 59 | 187.158 |

Chênh lệch dư Xu thuần của PD-16 so với Baseline trong lượt đối chiếu là Casual -447 Xu, Normal 1.827 Xu, Hardcore 1.164 Xu.

## Mốc hằng ngày của baseline

XP là tổng XP đã nhận. Story là số bước đã nhận thưởng.

| Ngày | Casual Lv / XP / Ví / Story | Normal Lv / XP / Ví / Story | Hardcore Lv / XP / Ví / Story |
| ---: | ---: | ---: | ---: | ---: |
| 1 | Lv 2 / 150 / 310 / 1 | Lv 5 / 1.495 / 64 / 5 | Lv 8 / 2.889 / 16 / 5 |
| 2 | Lv 3 / 590 / 366 / 3 | Lv 10 / 5.655 / 0 / 6 | Lv 11 / 10.001 / 15 / 7 |
| 3 | Lv 5 / 1.162 / 351 / 5 | Lv 10 / 8.543 / 15 / 7 | Lv 11 / 14.426 / 28 / 9 |
| 4 | Lv 6 / 1.957 / 811 / 5 | Lv 11 / 14.007 / 21 / 9 | Lv 12 / 21.833 / 452 / 9 |
| 5 | Lv 8 / 2.898 / 1 / 6 | Lv 12 / 21.606 / 2 / 11 | Lv 14 / 33.410 / 17 / 11 |
| 6 | Lv 9 / 3.774 / 1 / 7 | Lv 13 / 28.724 / 15 / 13 | Lv 15 / 44.233 / 17 / 11 |
| 7 | Lv 10 / 5.277 / 2 / 9 | Lv 14 / 36.990 / 18 / 14 | Lv 16 / 51.548 / 19 / 13 |
| 8 | Lv 10 / 7.064 / 14 / 9 | Lv 15 / 46.265 / 17 / 14 | Lv 16 / 58.975 / 15 / 14 |
| 9 | Lv 11 / 10.041 / 1 / 10 | Lv 16 / 50.659 / 4 / 14 | Lv 18 / 72.942 / 99 / 14 |
| 10 | Lv 11 / 11.412 / 1 / 10 | Lv 16 / 59.669 / 12 / 14 | Lv 18 / 85.188 / 998 / 14 |
| 11 | Lv 11 / 14.254 / 762 / 10 | Lv 17 / 68.047 / 18 / 14 | Lv 20 / 102.579 / 54 / 14 |
| 12 | Lv 12 / 17.469 / 2.072 / 10 | Lv 18 / 77.199 / 18 / 14 | Lv 21 / 119.434 / 4.098 / 14 |
| 13 | Lv 12 / 20.657 / 0 / 10 | Lv 18 / 85.895 / 16 / 14 | Lv 22 / 135.442 / 3.071 / 14 |
| 14 | Lv 12 / 22.234 / 4 / 10 | Lv 19 / 96.768 / 177 / 14 | Lv 22 / 151.533 / 539 / 16 |
| 15 | Lv 13 / 23.848 / 11 / 10 | Lv 20 / 113.048 / 0 / 16 | Lv 24 / 177.231 / 12.714 / 17 |
| 16 | Lv 13 / 27.760 / 1.086 / 10 | Lv 21 / 125.257 / 1 / 17 | Lv 24 / 195.739 / 2.152 / 18 |
| 17 | Lv 14 / 31.311 / 836 / 10 | Lv 22 / 137.118 / 6.166 / 20 | Lv 25 / 219.617 / 19.535 / 20 |
| 18 | Lv 14 / 34.775 / 2.052 / 10 | Lv 22 / 152.011 / 13.174 / 20 | Lv 26 / 239.957 / 29.905 / 20 |
| 19 | Lv 14 / 38.297 / 3.776 / 10 | Lv 23 / 167.793 / 1.881 / 20 | Lv 27 / 259.215 / 39.813 / 20 |
| 20 | Lv 15 / 41.905 / 3.993 / 10 | Lv 24 / 183.994 / 8.953 / 20 | Lv 28 / 279.506 / 587 / 20 |
| 21 | Lv 15 / 45.037 / 60 / 10 | Lv 25 / 200.695 / 16.330 / 20 | Lv 28 / 301.227 / 13.440 / 20 |
| 22 | Lv 15 / 48.079 / 501 / 10 | Lv 25 / 217.439 / 26.952 / 20 | Lv 29 / 319.715 / 22.993 / 20 |
| 23 | Lv 16 / 51.161 / 1.765 / 10 | Lv 26 / 232.173 / 39.055 / 20 | Lv 30 / 341.416 / 35.002 / 20 |
| 24 | Lv 16 / 54.983 / 4.580 / 10 | Lv 27 / 246.351 / 515 / 20 | Lv 30 / 360.846 / 45.118 / 20 |
| 25 | Lv 16 / 58.038 / 5.098 / 10 | Lv 27 / 258.275 / 7.287 / 20 | Lv 31 / 379.251 / 56.173 / 20 |
| 26 | Lv 17 / 61.270 / 3.743 / 10 | Lv 28 / 274.391 / 16.433 / 20 | Lv 32 / 401.341 / 9.695 / 20 |
| 27 | Lv 17 / 64.054 / 4.937 / 10 | Lv 28 / 291.197 / 27.858 / 20 | Lv 32 / 420.299 / 19.021 / 20 |
| 28 | Lv 17 / 66.921 / 4.957 / 10 | Lv 29 / 306.724 / 35.560 / 20 | Lv 33 / 439.869 / 30.741 / 20 |
| 29 | Lv 17 / 70.824 / 8.500 / 10 | Lv 29 / 321.967 / 45.222 / 20 | Lv 33 / 459.372 / 41.558 / 20 |
| 30 | Lv 18 / 73.548 / 7.466 / 10 | Lv 30 / 337.572 / 53.382 / 20 | Lv 34 / 478.760 / 52.704 / 20 |

## Thu Xu theo nguồn

Chợ Trời P2P là tiền chuyển từ người mua tới người bán. Phí Chợ Trời là phần Xu rời khỏi nền kinh tế.

| Hạng mục | Casual | Normal | Hardcore |
| --- | ---: | ---: | ---: |
| Bò Sữa | 0 | 3.815 | 6.930 |
| Chợ Trời (P2P) | 1.262 | 1.650 | 2.119 |
| Cá Đồng | 600 | 5.820 | 7.740 |
| Câu cá | 505 | 11.600 | 29.070 |
| Cây Cam | 225 | 9.810 | 15.165 |
| Cây Khế | 4.095 | 10.200 | 12.375 |
| Cây Táo | 3.750 | 7.920 | 11.820 |
| Cây Vàng | 0 | 4.200 | 4.200 |
| Cốt truyện | 840 | 4.240 | 4.240 |
| Gà | 255 | 945 | 3.825 |
| Heo Thịt | 6.480 | 22.800 | 27.360 |
| Làm thêm | 0 | 4.891 | 6.960 |
| Món nấu | 0 | 0 | 100 |
| Mốc khai hoang | 1.020 | 2.460 | 2.460 |
| Nông sản | 56.091 | 243.874 | 290.977 |
| Vịt | 576 | 1.764 | 4.878 |
| Điểm danh | 1.050 | 1.050 | 1.050 |
| Đơn VIP | 45 | 3.204 | 2.160 |
| Đơn thường | 12.626 | 45.061 | 45.550 |

## Chi Xu theo nguồn

| Hạng mục | Casual | Normal | Hardcore |
| --- | ---: | ---: | ---: |
| Cám và thính | 2.950 | 12.200 | 17.300 |
| Cây giống ăn quả | 4.000 | 4.000 | 4.000 |
| Hạt giống | 38.060 | 156.350 | 182.005 |
| Mua xe | 5.000 | 75.000 | 135.000 |
| Mồi câu | 40 | 640 | 1.560 |
| Mở ô đất | 14.500 | 27.825 | 27.825 |
| Nhận nuôi chó | 300 | 300 | 300 |
| Nâng cấp chó | 0 | 3.000 | 3.000 |
| Nâng nhà | 8.000 | 8.000 | 8.000 |
| Phân bón | 0 | 0 | 250 |
| Phí Chợ Trời | 74 | 92 | 115 |
| Thức ăn chó | 480 | 540 | 560 |
| Tiệm tiện lợi | 0 | 765 | 870 |
| Trang phục/preset | 1.200 | 1.200 | 1.200 |
| Vật nuôi: Bò Sữa | 0 | 200 | 200 |
| Vật nuôi: Cá Đồng | 80 | 80 | 80 |
| Vật nuôi: Gà | 50 | 50 | 50 |
| Vật nuôi: Heo Thịt | 3.360 | 11.520 | 13.800 |
| Vật nuôi: Vịt | 60 | 60 | 60 |
| Xây/nâng cấp chuồng: Bò Sữa | 0 | 8.000 | 8.000 |
| Xây/nâng cấp chuồng: Cá Đồng | 2.500 | 13.000 | 13.000 |
| Xây/nâng cấp chuồng: Gà | 300 | 2.600 | 2.600 |
| Xây/nâng cấp chuồng: Heo Thịt | 1.200 | 6.700 | 6.700 |

## XP theo nguồn

| Hạng mục | Casual | Normal | Hardcore |
| --- | ---: | ---: | ---: |
| Bò Sữa | 0 | 7.000 | 10.850 |
| Cá Đồng | 900 | 7.800 | 10.100 |
| Câu cá | 390 | 6.670 | 16.505 |
| Cây Cam | 80 | 2.960 | 4.880 |
| Cây Khế | 1.650 | 3.510 | 4.470 |
| Cây Táo | 1.260 | 2.700 | 4.320 |
| Cây Vàng | 0 | 2.800 | 2.800 |
| Cốt truyện | 820 | 3.340 | 3.340 |
| Giúp vườn | 280 | 1.180 | 3.000 |
| Gà | 1.530 | 3.780 | 7.650 |
| Heo Thịt | 1.890 | 6.650 | 7.980 |
| Nấu ăn | 140 | 3.645 | 5.305 |
| Thu hoạch | 61.130 | 275.025 | 382.790 |
| Vịt | 1.764 | 3.996 | 7.578 |
| Đơn VIP | 84 | 2.052 | 1.467 |
| Đơn thường | 1.630 | 4.464 | 5.725 |

## ADR-031 và mức sử dụng các hệ thống

| Archetype | TL món tự nấu | TL Tiệm tiện lợi | TL nông sản sống | Đỉnh TL ăn/ngày | Đơn thường | Đơn VIP | XP giúp vườn | Xu làm thêm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Casual | 0 | 0 | 0 | 0 | 40 | 1 | 280 | 0 |
| Normal | 1.071 | 1.020 | 233 | 128 | 75 | 20 | 1.180 | 4.891 |
| Hardcore | 2.214 | 1.160 | 1.404 | 200 | 85 | 13 | 3.000 | 6.960 |

- Mốc Lv 20 cần 100.965 XP. Tổng thưởng config của chuỗi story là 3.340 XP và 4.240 Xu. Story trong mô phỏng đòi giao vật phẩm và hoàn thành mục tiêu theo thứ tự. Thao tác nói chuyện, ngồi ghế và mở nhật ký được tính theo phút chơi ở mức gần đúng.
- Thể lực ăn được cắt theo trần 200 TL/ngày và tiêu hóa 30 giây/TL. Tiệm tiện lợi tối đa 3 bữa/ngày. Món tự nấu dùng hàng trong kho, sau khi giữ phần dành cho đơn VIP. Buff và trần món mua từ quán người chơi chưa có số được chốt trong config P1.
- Câu cá dùng bảng xác suất theo giờ Việt Nam và mua từng gói mồi. EV cá ngoài giờ hiếm xấp xỉ 36.8 Xu/lượt trước tiền mồi. Làm thêm mô hình hóa nghề phụ quán theo thời lượng ca, trần 240 Xu/ngày và 0 XP.
- Lịch phiên cố định theo giờ Việt Nam gồm Casual 25 phút/2 phiên, Normal 75 phút/4 phiên, Hardcore 195 phút/5 phiên. Tỷ trọng thời gian làm ruộng, số lượt giúp vườn/câu/làm thêm và nhịp mở ô là giả định hành vi, có thể xem trong `scenario.ts`. Mô hình giả định đủ vườn bạn cho trần giúp vườn và thu phí Thể lực mỗi lượt theo config chăm sóc.
- Mô hình giả định bán thành công tối đa một lô P2P mỗi ngày ở giá sàn. Cây trồng dùng thời gian khô, sâu/cỏ và héo theo config. Mỗi loài có một con đang nuôi và chuồng chung dùng một máng. Mô hình giản lược sức chứa túi, nghỉ ghế, nhu cầu No bụng/Tâm trạng và các hoạt động ngoài phạm vi SIM-003.

## Đề xuất kiểm lại trong Admin

- Giữ giá cây và thưởng đơn trong lượt kiểm tiếp theo. Đo thời gian Normal tích đủ 60.000 Xu cộng vốn dự phòng và đạt Lv 25 để mua `car`. Sau đó theo dõi số dư khi người chơi đi tiếp qua các bậc Showroom trước khi đề xuất chỉnh nguồn thu.
