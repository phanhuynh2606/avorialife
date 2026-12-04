# SIM-003 · Mô phỏng kinh tế v3

Phase P1 · Chạy 30 ngày, seed `SIM-003-v3`. [ADR-041 / PD-16](https://app.notion.com/p/414c49753825819eb965d7f3989fec9c) · [Notion 27 mục L](https://app.notion.com/p/415c49753825815fba9cd72f8c7b6845)

## Kết luận

Tiêu chí chính là Normal đạt Lv 20 trong 11–16 ngày. Tiêu chí phụ là Hardcore về đích sớm hơn Normal ít nhất 2 ngày. Sau mốc Lv 20, đánh giá Xu tích lũy theo số bậc xe đã mua và cấp cùng giá của xe kế tiếp. Phần tiền còn lại có thể dành cho bậc Showroom tiếp theo.

Baseline dùng xe đạp Lv 5 giá 0 Xu. Mô phỏng xét mua xe trả Xu tại Tiệm xe và Showroom sau các khoản đầu tư sinh lời trong mỗi lượt, giữ lại vốn mua hạt giống cho các ô đất. Lộ trình theo giá trong config là `ebike` → `motorbike` → `adventure` → `scooter_ev` → `car` → `jeep` → `muscle` → `fullsize_suv` → `sedan_ev` → `suv` → `sport` → `supercar` → `supercar_ev` → `coupe` → `classic`. Xe kế tiếp phải đủ cấp và đủ giá cộng vốn dự phòng. Mỗi lần mua dùng một thao tác chuẩn. Chi phí nhiên liệu, sạc và lợi ích di chuyển nằm ngoài mô hình.

“Xu dư sau mua xe” là số dư ví thực tế ngày 30, gồm 200 Xu khởi tạo. “Xu dư trước mua xe” cộng lại khoản “Mua xe” vào số dư đó trong cùng lượt chạy. Bảng đối chiếu bên dưới chạy riêng với Showroom tắt để đo cả thay đổi dòng tiền do quyết định chi tiêu.

| Archetype | Ngày đạt Lv 20 | Tổng thu Xu | Tổng chi Xu | Ví cuối ngày đạt Lv 20 | Cấp ngày 30 | Xe đã mua (ngày) | Chi mua xe | Xu dư trước mua xe | Xu dư sau mua xe | Xe kế tiếp | So với mục tiêu |
| --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: | --- | --- |
| Casual | — | 75.138 | 70.395 | — | 16 | `ebike` (N17) | 5.000 | 9.943 | 4.943 | `motorbike` · Lv 16 · 20.000 Xu | Không có ngưỡng |
| Normal | 16 | 381.297 | 337.735 | 15 | 29 | `ebike` (N9), `motorbike` (N20), `adventure` (N25) | 75.000 | 118.762 | 43.762 | `scooter_ev` · Lv 20 · 50.000 Xu | Lv 20: Đạt |
| Hardcore | 9 | 569.435 | 529.607 | 37 | 35 | `ebike` (N11), `motorbike` (N13), `adventure` (N17), `scooter_ev` (N22), `car` (N27) | 180.000 | 220.028 | 40.028 | `jeep` · Lv 28 · 130.000 Xu | Sớm hơn Normal: Đạt |

- Normal còn 15 Xu cuối ngày đạt Lv 20. Từ đó đến ngày 30, ví tăng ròng 113.747 Xu trước khi tính chi mua xe trong giai đoạn này. Khoản mua xe sau ngày đạt mốc là 70.000 Xu và ví còn 43.762 Xu.
- Hardcore còn 37 Xu cuối ngày đạt Lv 20. Từ đó đến ngày 30, ví tăng ròng 219.991 Xu trước khi tính chi mua xe trong giai đoạn này. Khoản mua xe sau ngày đạt mốc là 180.000 Xu và ví còn 40.028 Xu.

## Kịch bản PD-16 với xe đạp 800 Xu

Baseline dùng giá 0 Xu từ domain vehicles. Kịch bản này đặt giá mua xe đạp theo PD-16, dùng cùng seed và chính sách chơi để đo cả tác động của việc thiếu vốn sớm.

| Archetype | Ngày đạt Lv 20 | Tổng thu Xu | Tổng chi Xu | Ví cuối ngày đạt Lv 20 | Cấp ngày 30 | Xe đã mua (ngày) | Chi mua xe | Xu dư trước mua xe | Xu dư sau mua xe | Xe kế tiếp | So với mục tiêu |
| --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: | --- | --- |
| Casual | — | 82.486 | 77.709 | — | 17 | `ebike` (N17) | 5.000 | 9.977 | 4.977 | `motorbike` · Lv 16 · 20.000 Xu | Không có ngưỡng |
| Normal | 15 | 379.758 | 338.620 | 18 | 29 | `ebike` (N15), `motorbike` (N19), `adventure` (N25) | 75.000 | 116.338 | 41.338 | `scooter_ev` · Lv 20 · 50.000 Xu | Lv 20: Đạt |
| Hardcore | 9 | 560.963 | 524.568 | 45 | 35 | `ebike` (N12), `motorbike` (N14), `adventure` (N18), `scooter_ev` (N22), `car` (N27) | 180.000 | 216.595 | 36.595 | `jeep` · Lv 28 · 130.000 Xu | Sớm hơn Normal: Đạt |

## Đối chiếu hai kịch bản trước khi mô hình hóa Tiệm xe và Showroom

Hai lượt đối chiếu giữ nguyên chính sách SIM-003 cũ và giá xe đạp tương ứng. Dư Xu thuần bằng tổng thu trừ tổng chi.

| Kịch bản | Archetype | Ngày đạt Lv 20 | Tổng thu Xu | Tổng chi Xu | Dư Xu thuần | Ví cuối ngày đạt Lv 20 | Ví ngày 30 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline | Casual | — | 87.120 | 77.824 | 9.296 | — | 9.496 |
| Baseline | Normal | 15 | 401.443 | 275.630 | 125.813 | 502 | 126.013 |
| Baseline | Hardcore | 9 | 571.853 | 349.431 | 222.422 | 37 | 222.622 |
| PD-16 | Casual | — | 84.975 | 76.214 | 8.761 | — | 8.961 |
| PD-16 | Normal | 15 | 403.925 | 277.866 | 126.059 | 1.133 | 126.259 |
| PD-16 | Hardcore | 9 | 563.579 | 345.384 | 218.195 | 45 | 218.395 |

Chênh lệch dư Xu thuần của PD-16 so với Baseline trong lượt đối chiếu là Casual -535 Xu, Normal 246 Xu, Hardcore -4.227 Xu.

## Mốc hằng ngày của baseline

XP là tổng XP đã nhận. Story là số bước đã nhận thưởng.

| Ngày | Casual Lv / XP / Ví / Story | Normal Lv / XP / Ví / Story | Hardcore Lv / XP / Ví / Story |
| ---: | ---: | ---: | ---: | ---: |
| 1 | Lv 2 / 156 / 325 / 1 | Lv 5 / 1.146 / 478 / 5 | Lv 10 / 4.636 / 60 / 7 |
| 2 | Lv 3 / 560 / 416 / 3 | Lv 8 / 3.348 / 0 / 6 | Lv 11 / 11.908 / 15 / 8 |
| 3 | Lv 4 / 990 / 444 / 4 | Lv 10 / 7.403 / 17 / 7 | Lv 12 / 20.949 / 1.086 / 8 |
| 4 | Lv 6 / 1.838 / 736 / 5 | Lv 11 / 12.636 / 15 / 8 | Lv 14 / 34.336 / 1.114 / 10 |
| 5 | Lv 8 / 2.818 / 4 / 6 | Lv 12 / 18.762 / 19 / 11 | Lv 16 / 50.655 / 25 / 14 |
| 6 | Lv 9 / 3.848 / 2 / 7 | Lv 13 / 23.816 / 20 / 13 | Lv 17 / 64.523 / 141 / 14 |
| 7 | Lv 10 / 5.093 / 2 / 8 | Lv 14 / 31.253 / 19 / 13 | Lv 18 / 79.781 / 4 / 14 |
| 8 | Lv 10 / 6.226 / 2 / 8 | Lv 14 / 38.308 / 18 / 14 | Lv 19 / 99.140 / 1.536 / 14 |
| 9 | Lv 10 / 7.623 / 2 / 8 | Lv 15 / 46.580 / 17 / 14 | Lv 20 / 117.024 / 37 / 14 |
| 10 | Lv 10 / 8.833 / 4 / 8 | Lv 16 / 51.443 / 17 / 14 | Lv 21 / 134.284 / 4.638 / 14 |
| 11 | Lv 11 / 10.861 / 2 / 8 | Lv 16 / 59.865 / 15 / 14 | Lv 23 / 155.675 / 110 / 15 |
| 12 | Lv 11 / 12.814 / 3 / 8 | Lv 17 / 69.099 / 18 / 14 | Lv 24 / 175.216 / 10.975 / 17 |
| 13 | Lv 12 / 16.190 / 1 / 10 | Lv 18 / 80.721 / 17 / 15 | Lv 24 / 196.465 / 2.214 / 18 |
| 14 | Lv 12 / 18.592 / 4 / 10 | Lv 19 / 88.683 / 15 / 17 | Lv 25 / 216.572 / 12.037 / 18 |
| 15 | Lv 12 / 21.431 / 1.492 / 10 | Lv 19 / 98.196 / 16 / 19 | Lv 26 / 238.782 / 23.420 / 18 |
| 16 | Lv 13 / 24.368 / 1.962 / 10 | Lv 20 / 111.187 / 15 / 20 | Lv 27 / 259.061 / 32.083 / 18 |
| 17 | Lv 13 / 28.014 / 3 / 10 | Lv 21 / 122.224 / 3 / 20 | Lv 28 / 280.006 / 72 / 20 |
| 18 | Lv 13 / 29.050 / 1 / 10 | Lv 21 / 132.626 / 4.213 / 20 | Lv 28 / 300.659 / 13.591 / 20 |
| 19 | Lv 14 / 31.442 / 1 / 10 | Lv 22 / 147.813 / 12.837 / 20 | Lv 29 / 322.419 / 26.728 / 20 |
| 20 | Lv 14 / 32.416 / 4 / 10 | Lv 23 / 163.020 / 15 / 20 | Lv 30 / 341.963 / 36.613 / 20 |
| 21 | Lv 14 / 34.015 / 4 / 10 | Lv 24 / 177.786 / 6.180 / 20 | Lv 30 / 362.565 / 46.049 / 20 |
| 22 | Lv 14 / 35.769 / 475 / 10 | Lv 24 / 193.767 / 15.327 / 20 | Lv 31 / 383.259 / 6.344 / 20 |
| 23 | Lv 15 / 39.406 / 315 / 10 | Lv 25 / 208.870 / 24.181 / 20 | Lv 32 / 404.389 / 16.924 / 20 |
| 24 | Lv 15 / 42.708 / 2.385 / 10 | Lv 26 / 224.102 / 34.311 / 20 | Lv 32 / 423.672 / 25.342 / 20 |
| 25 | Lv 15 / 45.615 / 3.940 / 10 | Lv 26 / 239.228 / 0 / 20 | Lv 33 / 442.535 / 37.597 / 20 |
| 26 | Lv 15 / 48.322 / 3 / 10 | Lv 27 / 248.988 / 3.752 / 20 | Lv 33 / 465.431 / 48.220 / 20 |
| 27 | Lv 16 / 50.394 / 70 / 10 | Lv 27 / 263.570 / 16.776 / 20 | Lv 34 / 484.973 / 4.341 / 20 |
| 28 | Lv 16 / 53.016 / 940 / 10 | Lv 28 / 279.036 / 25.213 / 20 | Lv 34 / 506.733 / 16.560 / 20 |
| 29 | Lv 16 / 55.094 / 2.118 / 10 | Lv 28 / 293.380 / 34.525 / 20 | Lv 35 / 529.418 / 28.900 / 20 |
| 30 | Lv 16 / 58.381 / 4.943 / 10 | Lv 29 / 308.342 / 43.762 / 20 | Lv 35 / 549.732 / 40.028 / 20 |

## Thu Xu theo nguồn

Chợ Trời P2P là tiền chuyển từ người mua tới người bán. Phí Chợ Trời là phần Xu rời khỏi nền kinh tế.

| Hạng mục | Casual | Normal | Hardcore |
| --- | ---: | ---: | ---: |
| Bò Sữa | 0 | 9.635 | 14.435 |
| Chợ Trời (P2P) | 1.099 | 1.058 | 1.525 |
| Cá Đồng | 0 | 16.125 | 25.370 |
| Câu cá | 3.720 | 16.260 | 39.995 |
| Cây Cam | 0 | 9.135 | 18.315 |
| Cây Khế | 4.455 | 10.395 | 13.365 |
| Cây Táo | 2.670 | 7.710 | 13.650 |
| Cây Vàng | 0 | 4.500 | 4.200 |
| Cốt truyện | 840 | 4.240 | 4.240 |
| Gà | 855 | 3.120 | 7.050 |
| Heo Thịt | 5.040 | 22.080 | 31.440 |
| Hoàn giá hàng Shipper | 5 | 5 | 18 |
| Làm thêm | 40 | 5.055 | 7.080 |
| Món nấu | 0 | 0 | 100 |
| Mốc khai hoang | 1.020 | 2.460 | 2.460 |
| Nông sản | 40.117 | 219.913 | 328.271 |
| Shipper Đạp | 260 | 260 | 260 |
| Vịt | 1.578 | 3.333 | 7.667 |
| Điểm danh | 1.050 | 1.050 | 1.050 |
| Đơn VIP | 0 | 3.926 | 5.037 |
| Đơn thường | 12.389 | 41.037 | 43.907 |

## Chi Xu theo nguồn

| Hạng mục | Casual | Normal | Hardcore |
| --- | ---: | ---: | ---: |
| Cám và thính | 2.250 | 12.000 | 18.250 |
| Cây giống ăn quả | 1.500 | 4.000 | 4.000 |
| Hạt giống | 29.345 | 143.030 | 207.065 |
| Mua xe | 5.000 | 75.000 | 180.000 |
| Mồi câu | 240 | 960 | 2.100 |
| Mở ô đất | 12.025 | 27.825 | 27.825 |
| Nhận nuôi chó | 2.500 | 2.500 | 2.500 |
| Nâng cấp chó | 0 | 3.000 | 3.000 |
| Nâng nhà | 8.000 | 8.000 | 8.000 |
| Phân bón | 0 | 0 | 240 |
| Phí Chợ Trời | 65 | 65 | 87 |
| Thức ăn chó | 2.160 | 3.120 | 3.240 |
| Tiệm tiện lợi | 0 | 15 | 30 |
| Trang phục/preset | 1.200 | 1.200 | 1.200 |
| Vật nuôi: Bò Sữa | 0 | 5.200 | 8.000 |
| Vật nuôi: Cá Đồng | 0 | 6.080 | 9.520 |
| Vật nuôi: Gà | 850 | 1.900 | 4.050 |
| Vật nuôi: Heo Thịt | 2.640 | 11.160 | 15.840 |
| Vật nuôi: Vịt | 1.020 | 2.280 | 4.260 |
| Xây/nâng cấp chuồng: Bò Sữa | 0 | 8.000 | 8.000 |
| Xây/nâng cấp chuồng: Cá Đồng | 0 | 13.000 | 13.000 |
| Xây/nâng cấp chuồng: Gà | 300 | 2.600 | 2.600 |
| Xây/nâng cấp chuồng: Heo Thịt | 1.200 | 6.700 | 6.700 |
| Đăng ký Shipper | 100 | 100 | 100 |

## XP theo nguồn

| Hạng mục | Casual | Normal | Hardcore |
| --- | ---: | ---: | ---: |
| Bò Sữa | 0 | 7.000 | 10.920 |
| Cá Đồng | 0 | 6.750 | 10.620 |
| Câu cá | 2.245 | 9.590 | 22.400 |
| Cây Cam | 0 | 2.720 | 5.440 |
| Cây Khế | 1.620 | 3.510 | 4.470 |
| Cây Táo | 900 | 2.580 | 4.560 |
| Cây Vàng | 0 | 3.000 | 2.800 |
| Cốt truyện | 820 | 3.340 | 3.340 |
| Giúp vườn | 280 | 1.180 | 3.000 |
| Gà | 1.500 | 3.405 | 7.230 |
| Heo Thịt | 1.470 | 6.440 | 9.170 |
| Nấu ăn | 284 | 5.100 | 14.037 |
| Shipper Đạp | 85 | 85 | 85 |
| Thu hoạch | 45.985 | 243.530 | 436.490 |
| Vịt | 1.764 | 4.068 | 7.560 |
| Đơn VIP | 0 | 2.562 | 3.135 |
| Đơn thường | 1.428 | 3.482 | 4.475 |

## ADR-031 và mức sử dụng các hệ thống

| Archetype | TL món tự nấu | TL Tiệm tiện lợi | TL nông sản sống | Đỉnh TL ăn/ngày | Đơn thường | Đơn VIP | XP giúp vườn | Xu làm thêm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Casual | 0 | 0 | 0 | 0 | 39 | 0 | 280 | 40 |
| Normal | 1.830 | 20 | 0 | 98 | 62 | 26 | 1.180 | 5.055 |
| Hardcore | 5.836 | 40 | 0 | 200 | 62 | 28 | 3.000 | 7.080 |

- Mốc Lv 20 cần 100.965 XP. Tổng thưởng config của chuỗi story là 3.340 XP và 4.240 Xu. Story trong mô phỏng đòi giao vật phẩm và hoàn thành mục tiêu theo thứ tự. Thao tác nói chuyện, ngồi ghế và mở nhật ký được tính theo phút chơi ở mức gần đúng.
- Thể lực ăn được cắt theo trần 200 TL/ngày và tiêu hóa 30 giây/TL. Tiệm tiện lợi tối đa 3 bữa/ngày. Món tự nấu dùng hàng trong kho, sau khi giữ phần dành cho đơn VIP. Buff và trần món mua từ quán người chơi chưa có số được chốt trong config P1.
- Câu cá dùng bảng xác suất theo giờ Việt Nam và mua từng gói mồi. EV cá ngoài giờ hiếm xấp xỉ 36.8 Xu/lượt trước tiền mồi. Làm thêm mô hình hóa nghề phụ quán theo thời lượng ca, trần 240 Xu/ngày và 0 XP.
- Lịch phiên cố định theo giờ Việt Nam gồm Casual 25 phút/2 phiên, Normal 75 phút/4 phiên, Hardcore 195 phút/5 phiên. Tỷ trọng thời gian làm ruộng, số lượt giúp vườn/câu/làm thêm và nhịp mở ô là giả định hành vi, có thể xem trong `scenario.ts`. Mô hình giả định đủ vườn bạn cho trần giúp vườn và thu phí Thể lực mỗi lượt theo config chăm sóc.
- Mô hình giả định bán thành công tối đa một lô P2P mỗi ngày ở giá sàn. Cây trồng dùng thời gian khô, sâu/cỏ và héo theo config. Mỗi loài có một con đang nuôi và chuồng chung dùng một máng. Mô hình giản lược sức chứa túi, nghỉ ghế, nhu cầu No bụng/Tâm trạng và các hoạt động ngoài phạm vi SIM-003.

## Đề xuất kiểm lại trong Admin

- Giữ giá cây và thưởng đơn trong lượt kiểm tiếp theo. Đo thời gian Normal tích đủ 50.000 Xu cộng vốn dự phòng và đạt Lv 20 để mua `scooter_ev`. Sau đó theo dõi số dư khi người chơi đi tiếp qua các bậc Showroom trước khi đề xuất chỉnh nguồn thu.
