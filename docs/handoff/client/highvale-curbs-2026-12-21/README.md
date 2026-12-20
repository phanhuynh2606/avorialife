# Bó vỉa Hà Nội và sân sát hạch B

So sánh với main e5547be3 trên Chrome WebGPU, máy chủ dev, khung 1440 × 900, đồng hồ 12 giờ Việt Nam. Chọn Thấp trong /lab/city, DPR 0,735. Ảnh sân B dùng góc nhìn thẳng đứng của lab sát hạch.

| Vị trí | Trước | Sau | Lượt vẽ toàn cảnh | FPS trên HUD | P95 (ms) |
| --- | --- | --- | --- | --- | --- |
| Đường gần lối ra cầu Thê Húc · /lab/city?at=255,-299 | [Ảnh](bridge-before.jpg) | [Ảnh](bridge-after.jpg) | 190 → 190 | 52 → 45 | 32 → 39 |
| Nút giao · /lab/city?at=16.97,48 | [Ảnh](junction-before.jpg) | [Ảnh](junction-after.jpg) | 256 → 258 | 55 → 43 | 32 → 44 |
| Phố cổ · /lab/city?at=-31,-450 | [Ảnh](old-before.jpg) | [Ảnh](old-after.jpg) | 105 → 106 | 61 → 59 | 19 → 26 |
| Sân B · /lab/driving-ground?license=B&view=course | [Ảnh](yard-before.jpg) | [Ảnh](yard-after.jpg) | — | — | — |

## Kiểm tra lô vẽ và vị trí

- So sánh riêng lớp curbs bằng Vitest tạm trên mạng đường thật, bỏ nhà và cây. Chạy buildHanoiMeshes và splitByCell khi bỏ qua curbUV rồi khi dùng UV mới. Cả hai có 111 ô, 12.580 tam giác, trùng tọa độ ô và số đỉnh từng ô. Vẫn một vật liệu cho mỗi lô. TSL tô sọc đỏ trắng dài 0,5 m dọc mép thay vì tạo texture hay chia nhỏ hình học.
- Dùng 13 nút giao đã qua bộ lọc vạch qua đường có đường rộng từ 10 m hoặc đường phân cách hai chiều. Đầu cầu Thê Húc nằm trong quảng trường đi bộ. Đỉnh bó vỉa gần nhất cách đầu cầu khoảng 49 m, tại (254,98, −302,80). Lấy đỉnh đó làm tâm vùng sơn phía cầu. Mỗi đoạn dùng tâm gần trung điểm nhất và bán kính 25 m. Đoạn dài qua nhiều vùng chỉ nhận một tâm. Phố cổ ngoài vùng vẫn giữ màu cũ.
- Sân B QCVN dùng 652 khối trong lô props hiện có, thay ba dải viền ngắn cũ. Dùng chung màu và kích thước với đảo cỏ. Viền theo độ dốc của cầu và chừa lối nhận xe, trả xe cùng ngã tư. Khi thay tuyến QCVN cần cập nhật các điểm viền cùng vạch sơn trong driving-course-lines.ts.
- HUD toàn cảnh gồm xe và người di chuyển. Các lượt sau ghi nhận 0 khung giật nhưng FPS thấp hơn ở cả ba điểm. Đây là số liệu tại thời điểm chụp, chưa cô lập được chi phí GPU của shader. Chưa đo trên thiết bị di động, WebGL2 hoặc chạy trọn bài thi. Chờ PO duyệt ảnh trước khi gộp.
