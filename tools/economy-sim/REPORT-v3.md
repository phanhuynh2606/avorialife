# SIM-003 · Mô phỏng kinh tế v3

Phase P1 · Chạy 30 ngày, seed `SIM-003-v3`. [ADR-041 / PD-16](https://app.notion.com/p/414c49753825819eb965d7f3989fec9c) · [Notion 27 mục L](https://app.notion.com/p/415c49753825815fba9cd72f8c7b6845)

## Kết luận

Baseline kiểm Normal đạt Lv 20 trong 11–16 ngày, dư thuần 5.000–15.000 Xu sau 30 ngày và Hardcore về đích sớm hơn Normal ít nhất 2 ngày. Dư thuần là tổng thu trừ tổng chi; số dư ví cộng thêm 200 Xu khởi tạo.

| Archetype | Ngày đạt Lv 20 | Tổng thu Xu | Tổng chi Xu | Dư Xu thuần | Ví cuối ngày đạt Lv 20 | Ví ngày 30 | So với mục tiêu |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Casual | — | 97.896 | 80.769 | 17.127 | — | 17.327 | Không có ngưỡng |
| Normal | 14 | 402.065 | 265.394 | 136.671 | 595 | 136.871 | Lv 20: Đạt · Số dư thuần: Không đạt |
| Hardcore | 11 | 477.433 | 291.639 | 185.794 | 54 | 185.994 | Sớm hơn Normal: Đạt |

## Kịch bản PD-16 với xe đạp 800 Xu

Baseline dùng giá 0 Xu từ domain vehicles. Kịch bản này đặt giá mua xe đạp theo PD-16, dùng cùng seed và chính sách chơi để đo cả tác động của việc thiếu vốn sớm.

| Archetype | Ngày đạt Lv 20 | Tổng thu Xu | Tổng chi Xu | Dư Xu thuần | Ví cuối ngày đạt Lv 20 | Ví ngày 30 | So với mục tiêu |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Casual | — | 95.294 | 78.614 | 16.680 | — | 16.880 | Không có ngưỡng |
| Normal | 14 | 405.950 | 267.452 | 138.498 | 18 | 138.698 | Lv 20: Đạt · Số dư thuần: Không đạt |
| Hardcore | 11 | 482.739 | 295.781 | 186.958 | 59 | 187.158 | Sớm hơn Normal: Đạt |

Thay đổi dư Xu thuần so với baseline: Casual -447 Xu, Normal 1.827 Xu, Hardcore 1.164 Xu.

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
| 8 | Lv 10 / 7.064 / 14 / 9 | Lv 15 / 46.265 / 1.607 / 14 | Lv 16 / 58.975 / 15 / 14 |
| 9 | Lv 11 / 10.041 / 1 / 10 | Lv 16 / 57.179 / 3 / 15 | Lv 18 / 72.942 / 99 / 14 |
| 10 | Lv 11 / 11.412 / 1 / 10 | Lv 17 / 65.489 / 1 / 15 | Lv 18 / 85.188 / 998 / 14 |
| 11 | Lv 11 / 14.254 / 762 / 10 | Lv 18 / 74.389 / 4 / 18 | Lv 20 / 102.579 / 54 / 14 |
| 12 | Lv 12 / 17.469 / 2.072 / 10 | Lv 18 / 84.221 / 18 / 18 | Lv 21 / 119.434 / 4.098 / 14 |
| 13 | Lv 12 / 20.657 / 2.665 / 10 | Lv 19 / 91.381 / 17 / 19 | Lv 21 / 133.867 / 766 / 14 |
| 14 | Lv 13 / 24.699 / 4.741 / 10 | Lv 20 / 102.799 / 595 / 20 | Lv 23 / 154.416 / 4.837 / 17 |
| 15 | Lv 13 / 28.165 / 6.570 / 10 | Lv 21 / 117.548 / 773 / 20 | Lv 24 / 176.488 / 16.528 / 18 |
| 16 | Lv 14 / 31.696 / 6.625 / 10 | Lv 21 / 132.940 / 7.074 / 20 | Lv 25 / 197.034 / 27.140 / 18 |
| 17 | Lv 14 / 35.210 / 8.085 / 10 | Lv 22 / 146.826 / 14.517 / 20 | Lv 25 / 218.244 / 40.493 / 20 |
| 18 | Lv 14 / 38.914 / 9.999 / 10 | Lv 23 / 162.453 / 22.468 / 20 | Lv 26 / 238.999 / 53.554 / 20 |
| 19 | Lv 15 / 42.296 / 4.298 / 10 | Lv 24 / 178.339 / 31.345 / 20 | Lv 27 / 257.787 / 64.352 / 20 |
| 20 | Lv 15 / 45.223 / 5.110 / 10 | Lv 24 / 195.204 / 38.159 / 20 | Lv 28 / 278.073 / 75.485 / 20 |
| 21 | Lv 15 / 48.810 / 7.940 / 10 | Lv 25 / 212.190 / 47.096 / 20 | Lv 28 / 300.020 / 86.947 / 20 |
| 22 | Lv 16 / 52.047 / 8.278 / 10 | Lv 26 / 228.524 / 56.543 / 20 | Lv 29 / 318.878 / 97.035 / 20 |
| 23 | Lv 16 / 55.639 / 10.459 / 10 | Lv 26 / 243.436 / 68.511 / 20 | Lv 30 / 340.834 / 109.144 / 20 |
| 24 | Lv 16 / 59.149 / 11.906 / 10 | Lv 27 / 258.386 / 77.043 / 20 | Lv 30 / 359.009 / 117.147 / 20 |
| 25 | Lv 17 / 62.417 / 12.051 / 10 | Lv 28 / 274.354 / 89.746 / 20 | Lv 31 / 379.554 / 130.922 / 20 |
| 26 | Lv 17 / 65.529 / 13.011 / 10 | Lv 28 / 290.346 / 100.165 / 20 | Lv 32 / 402.896 / 143.678 / 20 |
| 27 | Lv 17 / 69.143 / 16.115 / 10 | Lv 29 / 305.948 / 108.470 / 20 | Lv 32 / 422.473 / 152.594 / 20 |
| 28 | Lv 17 / 71.230 / 15.539 / 10 | Lv 29 / 321.791 / 118.753 / 20 | Lv 33 / 443.368 / 165.969 / 20 |
| 29 | Lv 18 / 75.186 / 16.780 / 10 | Lv 30 / 336.929 / 128.131 / 20 | Lv 33 / 463.366 / 175.923 / 20 |
| 30 | Lv 18 / 77.439 / 17.327 / 10 | Lv 30 / 352.478 / 136.871 / 20 | Lv 34 / 481.724 / 185.994 / 20 |

## Thu Xu theo nguồn

Chợ Trời P2P là tiền chuyển từ người mua tới người bán. Phí Chợ Trời là phần Xu rời khỏi nền kinh tế.

| Hạng mục | Casual | Normal | Hardcore |
| --- | ---: | ---: | ---: |
| Bò Sữa | 0 | 4.060 | 7.000 |
| Chợ Trời (P2P) | 1.373 | 1.598 | 2.109 |
| Cá Đồng | 720 | 5.940 | 7.560 |
| Câu cá | 620 | 12.255 | 27.580 |
| Cây Cam | 765 | 10.125 | 15.390 |
| Cây Khế | 4.095 | 10.320 | 12.420 |
| Cây Táo | 4.110 | 7.920 | 11.910 |
| Cây Vàng | 0 | 5.100 | 4.200 |
| Cốt truyện | 840 | 4.240 | 4.240 |
| Gà | 315 | 900 | 3.825 |
| Heo Thịt | 6.960 | 22.800 | 27.360 |
| Làm thêm | 0 | 4.891 | 6.960 |
| Món nấu | 0 | 200 | 100 |
| Mốc khai hoang | 1.020 | 2.460 | 2.460 |
| Nông sản | 62.494 | 262.188 | 291.071 |
| Vịt | 612 | 1.728 | 4.878 |
| Điểm danh | 1.050 | 1.050 | 1.050 |
| Đơn VIP | 207 | 2.052 | 1.386 |
| Đơn thường | 12.715 | 42.238 | 45.934 |

## Chi Xu theo nguồn

| Hạng mục | Casual | Normal | Hardcore |
| --- | ---: | ---: | ---: |
| Cám và thính | 3.050 | 12.200 | 17.300 |
| Cây giống ăn quả | 4.000 | 4.000 | 4.000 |
| Hạt giống | 41.310 | 164.705 | 182.360 |
| Mồi câu | 60 | 680 | 1.480 |
| Mở ô đất | 14.500 | 27.825 | 27.825 |
| Nhận nuôi chó | 300 | 300 | 300 |
| Nâng cấp chó | 0 | 3.000 | 3.000 |
| Nâng nhà | 8.000 | 8.000 | 8.000 |
| Phân bón | 0 | 0 | 170 |
| Phí Chợ Trời | 79 | 89 | 114 |
| Thức ăn chó | 480 | 540 | 560 |
| Tiệm tiện lợi | 0 | 645 | 840 |
| Trang phục/preset | 1.200 | 1.200 | 1.200 |
| Vật nuôi: Bò Sữa | 0 | 200 | 200 |
| Vật nuôi: Cá Đồng | 80 | 80 | 80 |
| Vật nuôi: Gà | 50 | 50 | 50 |
| Vật nuôi: Heo Thịt | 3.600 | 11.520 | 13.800 |
| Vật nuôi: Vịt | 60 | 60 | 60 |
| Xây/nâng cấp chuồng: Bò Sữa | 0 | 8.000 | 8.000 |
| Xây/nâng cấp chuồng: Cá Đồng | 2.500 | 13.000 | 13.000 |
| Xây/nâng cấp chuồng: Gà | 300 | 2.600 | 2.600 |
| Xây/nâng cấp chuồng: Heo Thịt | 1.200 | 6.700 | 6.700 |

## XP theo nguồn

| Hạng mục | Casual | Normal | Hardcore |
| --- | ---: | ---: | ---: |
| Bò Sữa | 0 | 7.000 | 10.850 |
| Cá Đồng | 1.100 | 8.000 | 10.100 |
| Câu cá | 460 | 6.895 | 15.475 |
| Cây Cam | 240 | 3.040 | 4.880 |
| Cây Khế | 1.650 | 3.510 | 4.470 |
| Cây Táo | 1.380 | 2.700 | 4.320 |
| Cây Vàng | 0 | 3.400 | 2.800 |
| Cốt truyện | 820 | 3.340 | 3.340 |
| Giúp vườn | 280 | 1.180 | 3.000 |
| Gà | 1.530 | 3.780 | 7.650 |
| Heo Thịt | 2.030 | 6.650 | 7.980 |
| Nấu ăn | 185 | 3.805 | 5.300 |
| Thu hoạch | 64.120 | 289.180 | 387.155 |
| Vịt | 1.764 | 3.996 | 7.578 |
| Đơn VIP | 336 | 1.749 | 1.107 |
| Đơn thường | 1.544 | 4.253 | 5.719 |

## ADR-031 và mức sử dụng các hệ thống

| Archetype | TL món tự nấu | TL Tiệm tiện lợi | TL nông sản sống | Đỉnh TL ăn/ngày | Đơn thường | Đơn VIP | XP giúp vườn | Xu làm thêm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Casual | 0 | 0 | 0 | 0 | 38 | 4 | 280 | 0 |
| Normal | 1.386 | 860 | 176 | 132 | 71 | 17 | 1.180 | 4.891 |
| Hardcore | 2.372 | 1.118 | 1.310 | 200 | 85 | 10 | 3.000 | 6.960 |

- Mốc Lv 20 cần 100.965 XP. Tổng thưởng config của chuỗi story là 3.340 XP và 4.240 Xu. Story trong mô phỏng đòi giao vật phẩm và hoàn thành mục tiêu theo thứ tự. Thao tác nói chuyện, ngồi ghế và mở nhật ký được tính theo phút chơi ở mức gần đúng.
- Thể lực ăn được cắt theo trần 200 TL/ngày và tiêu hóa 30 giây/TL. Tiệm tiện lợi tối đa 3 bữa/ngày. Món tự nấu dùng hàng trong kho, sau khi giữ phần dành cho đơn VIP. Buff và trần món mua từ quán người chơi chưa có số được chốt trong config P1.
- Câu cá dùng bảng xác suất theo giờ Việt Nam và mua từng gói mồi. EV cá ngoài giờ hiếm xấp xỉ 36.8 Xu/lượt trước tiền mồi. Làm thêm mô hình hóa nghề phụ quán theo thời lượng ca, trần 240 Xu/ngày và 0 XP.
- Lịch phiên cố định theo giờ Việt Nam gồm Casual 25 phút/2 phiên, Normal 75 phút/4 phiên, Hardcore 195 phút/5 phiên. Tỷ trọng thời gian làm ruộng, số lượt giúp vườn/câu/làm thêm và nhịp mở ô là giả định hành vi, có thể xem trong `scenario.ts`. Mô hình giả định đủ vườn bạn cho trần giúp vườn và thu phí Thể lực mỗi lượt theo config chăm sóc.
- Mô hình giả định bán thành công tối đa một lô P2P mỗi ngày ở giá sàn. Cây trồng dùng thời gian khô, sâu/cỏ và héo theo config. Mỗi loài có một con đang nuôi và chuồng chung dùng một máng. Mô hình giản lược sức chứa túi, nghỉ ghế, nhu cầu No bụng/Tâm trạng và các hoạt động ngoài phạm vi SIM-003.

## Đề xuất kiểm lại trong Admin

- Dư Xu Normal lệch 121.671 Xu so với biên gần nhất. Bán nông sản trực tiếp góp 262.188 Xu trong 30 ngày. Thử giảm 10% `crops.*.sellXuPerUnit` cho cây Lv 16–20, rồi chạy lại cả ba archetype để đo ảnh hưởng lên bán NPC và đơn hàng. Chạy riêng một lượt với giá cây giữ nguyên và điều chỉnh `orders.xuMultiplier` từ cấu hình hiện tại về gần 1,0 để đo đòn bẩy tiền thưởng đơn.
- Normal còn 595 Xu cuối ngày đạt Lv 20 và tăng thêm 136.276 Xu tới ngày 30. Giữ giá nâng nhà và mở ô đầu game trong lượt thử đầu để tránh siết thêm vốn tận dụng bếp. Nếu lần thử giảm giá cây cuối P1 vẫn còn dư lớn, cần PO duyệt một sink lặp lại sau Lv 20 với mục tiêu thu hẹp chênh lệch đã đo, rồi chạy lại simulator trước khi publish.
