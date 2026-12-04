# Mô phỏng kinh tế vòng đời vật nuôi

## Giả định

- Mô phỏng 120 ngày theo config mặc định trong repo. Chủ động thu và bổ sung thức ăn ngay khi lứa xong, 24 giờ/ngày để đo trần lý thuyết. Kịch bản offline kiểm tra sau mỗi 8 giờ, tức ba lần thu và đổ máng mỗi ngày.
- Dùng `settleBarn` để tính thời gian, cám và số lứa chờ. Thay ngay con đã già hoặc mẻ đã thu. Mỗi slot được cấp đủ cám tại mỗi lần kiểm tra. Gà và vịt dùng chung chuồng nên không cộng hai hàng như hai chuồng độc lập.
- Lãi tính sau vốn giống phân bổ theo số lứa và chi phí cám theo phần từ giá bao. Sản phẩm và thịt tính theo giá bán NPC. Chưa tính vốn xây/nâng chuồng, chênh lệch giá Chợ Trời, món nấu, phí thao tác và giới hạn thể lực. XP là số gốc trước bonus tâm trạng.
- Bảng trồng trọt chọn cây thường có lãi/ô cao nhất tại mỗi cấp và nhịp chơi, dùng hạn chín khi không tưới, quy tắc héo, sản lượng đủ và giá hạt. Cây theo mùa, sâu/cỏ, tưới, phân bón và thể lực nằm ngoài phép so sánh này.

Tái tạo bảng từ gốc repo bằng `pnpm --filter @avoria/game-config --filter @avoria/economy-sim build` rồi `node tools/economy-sim/dist/cli.js --livestock`.

## Chăn nuôi

Các cột theo slot tính cho một con hoặc một mẻ. Hai cột chuồng lấy bậc cao nhất mở được tại cấp của loài và giả sử chuồng đầy.

| Loài | Lv | Slot | Cách thu | Chủ động Xu/h | Chủ động Xu/ngày | Offline Xu/h | Offline Xu/ngày | Chủ động Xu/ngày/chuồng | Offline Xu/ngày/chuồng | XP/ngày/slot chủ động / offline |
| --- | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Gà | 7 | 4 | Sản phẩm + thịt già | 27,5 | 660 | 2,29 | 55 | 2.640 | 220 | 1.080 / 90 |
| Vịt | 7 | 4 | Sản phẩm + thịt già | 29,2 | 700,8 | 3,04 | 73 | 2.803,2 | 292 | 1.036,8 / 108 |
| Bò Sữa | 12 | 4 | Sản phẩm + thịt già | 26,25 | 630 | 4,38 | 105 | 2.520 | 420 | 1.260 / 210 |
| Heo Thịt | 14 | 4 | Bán nguyên | 53,33 | 1.280 | 10 | 240 | 5.120 | 960 | 1.120 / 210 |
| Heo Thịt | 14 | 4 | Lấy thịt/cá | 63,33 | 1.520 | 11,88 | 285 | 6.080 | 1.140 | 1.120 / 210 |
| Cá Đồng | 17 | 4 | Bán nguyên | 40 | 960 | 10 | 240 | 3.840 | 960 | 1.200 / 300 |
| Cá Đồng | 17 | 4 | Lấy thịt/cá | 40 | 960 | 10 | 240 | 3.840 | 960 | 1.200 / 300 |
| Cá Đồng (đề xuất) | 17 | 4 | Bán nguyên | 57,5 | 1.380 | 14,38 | 345 | 5.520 | 1.380 | 1.080 / 270 |
| Cá Đồng (đề xuất) | 17 | 4 | Lấy thịt/cá | 70 | 1.680 | 17,5 | 420 | 6.720 | 1.680 | 1.080 / 270 |

## Trồng trọt cùng cấp

| Lv | Ô đã mở tối đa | Cây chủ động | Xu/h/ô | Xu/ngày/ô | Xu/ngày cả vườn | Cây offline 8 giờ | Xu/h/ô | Xu/ngày/ô | Xu/ngày cả vườn |
| ---: | ---: | --- | ---: | ---: | ---: | --- | ---: | ---: | ---: |
| 7 | 12 | Lúa Mì | 150 | 3.600 | 43.200 | Dâu Tây | 6,25 | 150 | 1.800 |
| 12 | 24 | Lúa Mì | 150 | 3.600 | 86.400 | Nha Đam | 15 | 360 | 8.640 |
| 14 | 28 | Lúa Mì | 150 | 3.600 | 100.800 | Nha Đam | 15 | 360 | 10.080 |
| 17 | 36 | Lúa Mì | 150 | 3.600 | 129.600 | Nha Đam | 15 | 360 | 12.960 |

## Đề xuất ao cá Lv17

Giữ `120` phút, `2` phần thính/mẻ và giá giống 80 Xu. Đề xuất `wholeXu = 215`, `cut.quantity = 4` Cá Tươi × 60 Xu/con và `xpPerCycle = 90`. Đây là số để PO duyệt; config gameplay vẫn dùng số tạm hiện tại.

Ở Lv17, so cùng một slot, cá đề xuất hơn heo 7,8% khi bán nguyên và 10,5% khi bán phần cắt cho NPC trong kịch bản chủ động. Mỗi mẻ cá mất 2 giờ nên ít lượt thay giống hơn heo. Ao bậc 1 có bốn slot, cho tổng lãi thấp hơn chuồng heo bậc 2 sáu slot trong cả hai kịch bản. Khi ao lên bậc 2 ở Lv18, số slot ngang nhau và ao offline đạt 2.070 Xu/ngày bán nguyên hoặc 2.520 Xu/ngày theo giá cá tươi NPC. Đây là mốc cần theo dõi nếu thường xuyên thu mỗi 8 giờ. Lãi/slot offline cao hơn heo do hai loài đều chỉ giữ được một mẻ nhưng cá có lãi/mẻ lớn hơn. XP chủ động khoảng 45 XP/giờ/slot, so với 46,67 của heo.

Ở Lv17, lãi cá offline trên một slot là 345–420 Xu/ngày, quanh mức 360 Xu/ngày của một ô Nha Đam. Ao đầy bốn slot đem về 1.380–1.680 Xu/ngày, còn chuồng heo sáu slot đem về 1.440–1.710 Xu/ngày. Các mức trong bảng là năng suất theo nhịp thu mô phỏng. Sức chứa ao, thể lực và công thao tác ảnh hưởng tổng Xu thực thu.

## Migration và chuyển tiếp

- `20261205140000_livestock_lifecycle` thêm `animals.cycles_done` với mặc định 0 và bảng biên nhận làm thịt. Config Published mới giữ lịch sử và các chỉnh sửa của Admin ngoài các trường thuộc đợt thay đổi. Bếp bổ sung bốn công thức còn thiếu.
- Cá cũ giữ version và thời lượng của lứa đã bắt đầu. Lần nhận sau chuyển đổi trả số Cá Tươi và XP theo version cũ, kể cả khi chọn bán nguyên. Cá cũ vẫn trong ao và chỉ bắt đầu mẻ mới sau khi trả sản phẩm tồn. Các đơn hàng đã sinh vẫn dùng cùng mã Cá Tươi.
- Để triển khai, dừng writer livestock và config, áp dụng migration, khởi động binary mới và làm mới cache Redis Published của `livestock` và `cooking` trước khi nhận lệnh người chơi. Migration thêm cột có default hằng, khóa bảng trong lúc DDL và chỉ cập nhật version cho cá cũ thiếu version đang có lứa hoặc sản phẩm tồn.
- Nếu cần phục hồi, giữ cột, biên nhận và version lịch sử. Sau khi API mới đã xử lý cá hoặc vật nuôi già, dùng bản sửa tiến để giữ tính toàn vẹn của trạng thái. Việc rollback config đổi loại vật nuôi cần kế hoạch chuyển dữ liệu riêng.
