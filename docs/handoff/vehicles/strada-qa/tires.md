# STR-15 · Lốp và hư hỏng trong mô phỏng

Nghiên cứu ngày 21/12/2026, chưa áp dụng vào game. Đề xuất giữ nguyên cảm giác lái hiện có. Khi kết hợp hai ảnh hưởng thử nghiệm, quãng phanh tăng khoảng 1,10 m ở 36 km/h. Một xe dừng an toàn trên đường khô có thể vượt vạch nếu giữ nguyên thời điểm phanh.

## Phép thử có thể lặp lại

Dùng hàm công khai `driveInput` từ `@avoria/game-client/drive-input` trên Node 24.18.0 Windows, đóng gói tạm bằng esbuild. Xe Hatchback gốc, `vehicleSpeed("car", 100)` cho 14 m/s. Đặt tốc độ đầu 10 m/s, hướng và lái ban đầu bằng 0, bước 1/60 giây. Giữ S và cộng distance đến khi velocity ≤ 0,05 m/s. Đo riêng tốc độ xoay bằng yaw của một bước chia cho thời gian bước khi giữ W và A, tốc độ đầu 10 m/s, lái ban đầu bằng 1.

Chỉ trong phép thử, truyền cùng hệ số m vào brakeDistanceMul và slipMul. Khô dùng 1, ướt giả định 1,10, hỏng giả định 1,20, kết hợp bằng phép nhân. Không có va chạm, drift, vật cản hay nâng cấp. Đây là phép thử độ nhạy với tham số, chưa mô phỏng nhiệt lốp hoặc độ sâu nước.

| Tình huống | m | Bước phanh | Thời gian (s) | Quãng đường (m) | Xoay (rad/s) | CPU (ms/100.000 lần) |
|---|---:|---:|---:|---:|---:|---:|
| Khô, nguyên vẹn | 1,00 | 41 | 0,683 | 3,345 | 0,819 | 281 |
| Ướt | 1,10 | 46 | 0,767 | 3,688 | 0,776 | 328 |
| Khô, hỏng | 1,20 | 50 | 0,833 | 4,031 | 0,737 | 281 |
| Ướt và hỏng | 1,32 | 55 | 0,917 | 4,443 | 0,695 | 250 |
| Sửa và trở lại đường khô | 1,00 | 41 | 0,683 | 3,345 | 0,819 | 250 |

CPU đo bằng process.cpuUsage, cộng user và system, trung vị 9 lượt sau một lượt làm nóng. Mỗi lượt gọi 100.000 lần với W và A, tốc độ 5 + (i mod 6) m/s, cộng yaw để dùng kết quả. Dao động giữa hai hàng có cùng hệ số cho thấy chưa đủ căn cứ phân biệt chi phí từng hệ số. Chưa tính đồ họa, mạng, tích lũy hao mòn hay lưu dữ liệu. Đã kiểm tra tự động quãng phanh tăng so với khô và trở về đúng giá trị gốc khi phục hồi.

## Điều kiện trước khi thử trong game

1. Hệ số thời tiết lấy từ trạng thái server theo vùng và thời điểm. Hư hỏng chỉ có thể phát sinh từ va chạm server xác minh được. Không tin giá trị lực va chạm, hỏng hóc hay số mét client gửi. Không tính lỗi do máy chủ điều chỉnh vị trí, vào lại phiên, dịch chuyển sân thi hoặc do xe nền chỉ client nhìn thấy.
2. Giữ nguyên giới hạn vận tốc, gia tốc, quỹ thời gian, tuyến và kiểm va chạm trong movement.ts. Hiện server nhận vị trí và hướng, không đủ thông tin để khẳng định người lái đã nhấn phanh lúc nào. Không phạt theo quãng phanh suy đoán. Nếu cần ép giảm độ bám, phải thiết kế kiểm tra điều khiển và thử lại mạng dồn gói trước.
3. Khi sửa, chỉ xóa phần ảnh hưởng của hỏng hóc. Mưa còn thì hệ số thử quay về 1,10. Giữ bậc nâng cấp và tách dữ liệu theo chủ xe. Xem [giao dịch chăm sóc xe](care.md). Không đổi lượt thi hoặc xe mẫu.
4. Chưa duyệt phí, migration, giá trị cấu hình hay tác động lên người chơi. Trước khi mở cần đo thiết bị thật, thử cùng tuyến khô và ướt, phục hồi giữa phiên, chặn xử lý va chạm lặp và xác nhận kiểm thử jitter không sinh hiệu chỉnh.
