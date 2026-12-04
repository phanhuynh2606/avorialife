# Mô phỏng đầu game cấp 1–10

Chạy từ gốc repo bằng `pnpm --filter @avoria/game-config build` rồi `pnpm --filter @avoria/economy-sim sim --early-game`.

Dùng config mặc định trong checkout và seed cố định của economy-sim. “Phút” là thời gian chơi cộng dồn, “giờ” là thời gian thực kể từ lần vào game đầu tiên, gồm cả khoảng nghỉ giữa các phiên. Ba hồ sơ chơi giữ lịch Casual, Normal và Hardcore của mô phỏng hiện có.

| Cấp | Casual | Normal | Hardcore |
| ---: | ---: | ---: | ---: |
| 1 | 0 phút / 0 giờ | 0 phút / 0 giờ | 0 phút / 0 giờ |
| 2 | 12,8 phút / 12 giờ | 6,3 phút / 0,1 giờ | 6,3 phút / 0,1 giờ |
| 3 | 26,3 phút / 24 giờ | 21,3 phút / 5 giờ | 13,8 phút / 0,2 giờ |
| 4 | 50 phút / 48 giờ | 36 phút / 10 giờ | 27,8 phút / 0,5 giờ |
| 5 | 62,7 phút / 60 giờ | 50 phút / 14 giờ | 36,5 phút / 0,6 giờ |
| 6 | 76 phút / 72 giờ | 52,8 phút / 14 giờ | 46,3 phút / 4 giờ |
| 7 | 90,7 phút / 84,1 giờ | 76 phút / 24 giờ | 75,5 phút / 8 giờ |
| 8 | 102 phút / 96 giờ | 95,5 phút / 29 giờ | 78,8 phút / 8,1 giờ |
| 9 | 125,8 phút / 120 giờ | 101,5 phút / 29,1 giờ | 106,5 phút / 12 giờ |
| 10 | 132 phút / 120,1 giờ | 119,7 phút / 34,2 giờ | 151,3 phút / 16 giờ |

## Xu mỗi giờ chơi trước khi đạt cấp 10

Mẫu số là tổng giờ chơi của từng hồ sơ. Trồng trọt gồm tiền bán nông sản, đơn thường của trang trại và hoàn giá nông sản từ Shipper, đã trừ tiền hạt giống. Nấu ăn ghi tiền bán món, chưa trừ giá trị nguyên liệu. Mô hình cho phép nấu thêm một phần đem bán nếu còn nguyên liệu. Câu cá trừ chi phí nguyên gói mồi đã mua. Shipper chỉ tính cước và thưởng chuyến đầu sau phí đăng ký. Dọn rác cấp 3 trả 40 Xu/ca. Tiền bán Chợ Trời sau phí tính vào nguồn tạo ra hàng. Tiền nhiệm vụ và điểm danh nằm ngoài bảng.

| Hồ sơ | Trồng trọt | Nấu ăn | Câu cá | Shipper Đạp | Làm thêm |
| --- | ---: | ---: | ---: | ---: | ---: |
| Casual | 816 | 64 | 132 | 209 | 18 |
| Normal | 165 | 146 | 271 | 80 | 120 |
| Hardcore | 313 | 109 | 105 | 0 | 48 |

- Casual đạt cấp 10 sau 132 phút chơi. Các nguồn XP lớn nhất là Thu hoạch (2.850), Cốt truyện (390), Đơn thường (320), Shipper Đạp (260).
- Normal đạt cấp 10 sau 119,7 phút chơi. Các nguồn XP lớn nhất là Thu hoạch (3.155), Câu cá (375), Cốt truyện (290), Đơn thường (263).
- Hardcore đạt cấp 10 sau 151,3 phút chơi. Các nguồn XP lớn nhất là Thu hoạch (3.565), Nấu ăn (235), Cốt truyện (220), Câu cá (170).

## Cân bằng và giới hạn

- Câu cá ở hồ sơ Normal kiếm 271 Xu/giờ chơi, cao hơn trồng trọt (165 Xu/giờ).
- Câu cá thường có kỳ vọng 32,5 Xu ròng/lượt nếu bán được cá. Với 15 giây thao tác ngoài thời gian chờ phao, trần lý thuyết là 4.776 Xu/giờ và từ cấp 4 lên 10 chỉ bằng câu mất khoảng 77 phút câu liên tục trước giới hạn Thể lực, di chuyển và kéo hụt. Đây là kịch bản dễ vượt nhịp trồng trọt nhất. Đo tỷ lệ kéo thành công và hiệu suất hồi Thể lực trước khi cân chỉnh thêm.
- Người chơi nhận xe đạp giá 0 Xu ở cấp 5 và trả 100 Xu khi đăng ký nghề. Số dư khi vừa lên cấp 5 trong ba lượt mô phỏng là Casual 396 Xu, Normal 368 Xu, Hardcore 280 Xu. Mô phỏng tối đa một chuyến thành công mỗi phiên, chỉ giao nông sản có sẵn, cộng 90 giây tiếp cận và thao tác vào thời gian chạy xe. Trần cước là 60 Xu/chuyến, chưa tính hoàn giá hàng và thưởng chuyến đầu.
- Mô hình giả định hoàn thành ca dọn rác trong toàn bộ thời gian ca, kéo cá đúng lúc và còn người mua ở Chợ Trời. Cần đo thời gian, tỷ trọng XP và số Xu từ cá bằng telemetry trước khi cân chỉnh thêm.
