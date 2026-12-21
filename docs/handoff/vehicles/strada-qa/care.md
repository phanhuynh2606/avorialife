# STR-14 · Phương án chăm sóc xe

Nghiên cứu ngày 21/12/2026, chờ duyệt. Đề xuất thử rửa xe tự nguyện trước vì có thể đo nhu cầu bằng số lần xem trước và xác nhận mà vẫn giữ nguyên khả năng lái. Chưa áp dụng giá, phí, thay đổi dữ liệu hay cơ chế hao mòn.

| Dịch vụ | Lợi ích dự kiến | Cần lưu nếu triển khai | Điều kiện từ chối |
|---|---|---|---|
| Rửa | Xóa bụi trang trí, giữ màu và phụ kiện | Mốc quãng đường lần rửa gần nhất | Xe sạch |
| Sửa | Khôi phục tình trạng nếu sau này có hư hỏng được xác minh | Mức hư hỏng theo xe | Không có hỏng hóc, va chạm chỉ do client báo |
| Bảo dưỡng | Xóa nhắc bảo dưỡng theo quãng đường | Mốc công-tơ-mét lần bảo dưỡng | Chưa đến hạn hoặc xe đang trong lượt thi |

Không khóa xe khi người chơi thiếu Xu. Không thu tiền thật, không phạt thời gian ngoại tuyến. Tách tác động của lốp khỏi bậc nâng cấp đã mua. Trước khi duyệt sửa và bảo dưỡng cần có bằng chứng về nguyên nhân hỏng, phục hồi và lợi ích cụ thể.

## Mô phỏng dòng Xu

Kịch bản giả định 100 người, mỗi người tham gia rửa hai lần, sửa trung bình 0,2 lần và bảo dưỡng 0,5 lần một tuần. Ký hiệu R, S, B là Xu mỗi lần. Dùng lần lượt 10, 50, 40 làm số thử để so độ nhạy. Đây chỉ là giả định tính toán, chưa đề xuất giá bán. Mỗi người tham gia tiêu 2R + 0,2S + 0,5B = 50 Xu/tuần.

| Tỷ lệ tham gia | Lượt rửa / sửa / bảo dưỡng | Chỉ rửa, Xu/tuần | Cả ba, Xu/tuần |
|---|---|---:|---:|
| 0% | 0 / 0 / 0 | 0 | 0 |
| 50% | 100 / 10 / 25 | 1.000 | 2.500 |
| 100% | 200 / 20 / 50 | 2.000 | 5.000 |

Với toàn bộ nhóm tham gia, tăng 1 Xu mỗi lượt rửa, sửa hoặc bảo dưỡng lần lượt hút thêm 200, 20 hoặc 50 Xu mỗi tuần. Chưa có dữ liệu về thu nhập khả dụng, tần suất lái hoặc tỷ lệ chấp nhận. Cần so tỷ lệ chi trên thu nhập theo cấp và theo nhóm xe trước khi đặt giá. Hiện tại thu 0 Xu.

## Lưu trữ và giao dịch nếu được duyệt

- PlayerVehicle dùng khóa (playerId, kind). Schema hiện chưa có công-tơ-mét hay tình trạng hỏng. Cần migration bổ sung và mặc định an toàn cho xe đã mua nếu quyết định lưu lâu dài. Không tận dụng fuelM làm quãng đường vì đổ xăng, sạc và xe không dùng nhiên liệu làm sai kết quả.
- Tích lũy quãng đường do server duyệt, ghi theo đợt có mã chống lặp thay vì ghi từng khung. Ba bộ đếm 64 bit và một mức hỏng 32 bit tốn 28 byte dữ liệu thô mỗi xe, khoảng 2,8 MB cho 100.000 xe trước căn chỉnh, nhật ký và chỉ mục. Chỉ thêm trường thực sự dùng.
- Client gửi loại dịch vụ, xe và khóa chống lặp. Server kiểm chủ sở hữu từ phiên, trạng thái dừng tại điểm dịch vụ, tình trạng xe, phiên bản cấu hình được công bố và số dư. Báo lại khi báo giá đổi. Khóa xe và ví trong cùng giao dịch, ghi sổ Xu và kết quả dịch vụ một lần. Gửi lại cùng yêu cầu phải trả kết quả cũ. Nếu lỗi thì hoàn tác cả hai.
- Cấu hình dịch vụ qua game-config và Admin trước khi bật. Khi tắt, giữ lịch sử, ngừng thu phí và cho lái bình thường. Thử đồng thời hai tab, mất mạng sau khi trừ Xu, dùng xe người khác, đổi giá, xe sạch, thiếu Xu và lỗi ghi sổ.
