# Chơi thử giữa game ngày 23/12/2026

Edge qua Playwright, 1366×768 và 375×812. Tài khoản mới trên DB cục bộ 15533, đánh dấu xong tân thủ, đặt cấp và 500 Xu nhân số cấp để thử giao diện. Không dùng số dư này để suy ra tốc độ kiếm Xu. Mỗi lần vào lại đặt cấp đã xem thấp hơn một bậc.

Ở cả hai cỡ và cả năm cấp đã mở Nhiệm vụ, Túi, Bếp, Đơn hàng, Chợ trời, Cửa hàng, Vườn & Thú, Lán Xe và Bản Đồ. Trên màn hình nhỏ vào qua Điện thoại. Đã đọc nội dung từng bảng bằng Playwright. Không mua bán với tài khoản của người khác.

| Cấp | Định làm gì | Kết quả và chỗ vướng |
| --- | --- | --- |
| 3 | Xem đơn, tìm nguyên liệu nướng bánh cho Bà Tư | 6 đơn, 2 lượt đổi, chưa đủ hàng. Bếp hiện mã trứng, sữa và cá khi chưa có bản ghi vật phẩm. Đã bổ sung tên từ cấu hình khi máy chủ chưa trả tên. |
| 5 | Xem cây khế, tìm xe đạp miễn phí | Vườn & Thú có Cây Khế. Lán Xe gọi cửa hàng khác tên bản đồ. Bấm Chỉ đường ngay trong vườn chỉ nhận lời nhắc ra phố. Đã sửa thẻ cấp và thêm nút Ra phố và chỉ đường tại vườn nhà. |
| 8 | Xem chợ và giá lúa mì | Cấp 5 có thể xem, cấp 8 hiện nút Mua · 5 Xu với tin bán thử. API cũ chỉ trả số sạp và tin bán, mở chợ làm mất cả màn chơi. Đã kiểm tra dữ liệu trước khi hiển thị. |
| 10 | Đọc thẻ nâng nhà, kho, chuồng, phân bón và nhiệm vụ mini-game | Thẻ dài vẫn thấy Đã hiểu ở 375 px. Túi đang dùng 1/30 ô, khác kho nhà 40 ô. Cửa hàng có mục Phân bón. |
| 12 | Dựng chuồng và cho ăn | Dựng chuồng gà 300 Xu, mua gà 50 Xu, cám 50 Xu. Dựng chuồng bò 1.500 Xu, mua bò 200 Xu, cỏ khô 150 Xu. Đã thử đổ cám trước khi mua gà và mua bò trước khi đổ cỏ. Cả hai cập nhật tại chỗ. |

## Thao tác có thưởng

- Cấp 12, thêm 12 Lúa Mì vào túi thử để nướng bánh và giao đơn. Dùng 3 bó nướng bánh, 3 bó giao đơn số 6. Bảng đổi từ 0/6 sang 1/6, báo +23 Xu và +19 XP. Nhận bánh xong có thể trả nhiệm vụ cho Bà Tư và nhận 40 Xu.
- Đặt điểm trở lại phố theo tọa độ Khu Câu Cá trong bản đồ hiện tại. Mua 10 mồi giá 20 Xu. Lần đầu không kéo kịp, có báo cá sổng. Lần sau ở 375×812, giật và giữ nhả bằng phím cách, câu được Cá Rô Đồng 0,35 kg, hiện +17 XP và kỷ lục cá nhân.
- Cả hai chuồng bắt đầu đếm ngược sau khi có thức ăn. Chưa đợi hết 20 phút lấy trứng hay 40 phút lấy sữa.

## Kiểm tra sau sửa

- Từ vườn cấp 5 mở Lán Xe, bấm Ra phố và chỉ đường trên màn hình dọc. Đã đặt điểm trở lại phố sát cửa hàng để kiểm tra chọn đích và nhận xe, chưa đi hết tuyến từ điểm xuất phát mặc định. Đã thấy thông báo tới cửa hàng, nhận xe miễn phí, lên xuống xe và đạp trên đường ở 20 km/h.
- Trên màn hình dọc, Bật nghe che tốc độ. Sau khi chỉnh CSS, đồng hồ kết thúc ở y = 206,5 px, nút bắt đầu ở y = 223 px. Xuống xe thì nút về vị trí cũ. Thử trực tiếp quy tắc CSS trên bản chạy sau build.
- Bếp không còn mã có dấu gạch dưới trong danh sách nguyên liệu. Giả lập một phản hồi chợ cũ chỉ có số sạp và tin bán, bấm Thử lại với API hiện tại đã thấy hàng mà không tải lại trang.
- Ảnh đối chiếu trong cùng thư mục tạm gồm `garage5*` và `garagePost*`, `foodPre*` và `foodPost*`, `retry*` và `marketOk*`, `cyclingm.jpg` và `voiceAfter.jpg`. Xem thêm `bikeGo.jpg`, `caught.jpg`, `delivered.jpg`.

Không đề xuất đổi giá, thưởng, cấp hay luật từ lượt thử này. Cấp và vật phẩm đã được đặt trước nên chưa đo thời gian tiến cấp tự nhiên. Chưa thử nâng nhà hay đợi hết chu kỳ nuôi.

## Tái hiện

Web trước sửa dùng out-night4 trên cổng 14602. Playwright chuyển yêu cầu trang từ origin được phép 14102 sang 14602. API 14100 trả dữ liệu chợ cũ. Biên dịch riêng API hiện tại vào thư mục tạm, chạy trên 14600 để kiểm tra chợ và các bảng, dùng chung realtime 14101. Ảnh và nội dung bảng trong thư mục tạm `scratchpad/mid` của phiên 837048420934, các tệp `pre*`, `run*`, `garage5*`, `feeding*`, `cowFed*`.
