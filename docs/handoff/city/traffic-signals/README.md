# Đèn giao thông Hà Nội · 21/12/2026

Chrome WebGL2 trên máy tính tại `/lab/city?at=307,-332&gl=1`, ẩn bảng điều khiển lab. Hai ảnh chụp khác thời điểm. Đèn treo trên làn vào, vạch dừng trắng nằm trước vạch đi bộ.

[PC 1280 × 760 · xanh](signal1280.jpg) · [Khung nhìn 375 × 812 · đỏ](signal375.jpg)

Bản đồ hiện có 8 ngã tư đủ điều kiện, 32 vạch dừng. Kiểm tra tự động dùng vị trí thế giới, đối chiếu lòng đường sau khi đổi về tọa độ bản đồ. Server nội suy thời điểm cắt vạch giữa hai mẫu hợp lệ trên cùng xe trong cùng lượt vào phố.

Admin chỉnh chu kỳ và ngưỡng trong Shipper → Đèn giao thông, mức trừ tại phần chấm sao. Mặc định mỗi trục xanh 30 giây, vàng 3 giây, cả hai đỏ 2 giây trước khi đổi trục. Khi đang chạy đơn, qua vạch lúc đỏ với tốc độ trên 2 m/s trừ 0,3 phần an toàn. Không phạt vàng hoặc đi ra khỏi giao lộ.

Chưa thử trên điện thoại thật hoặc chạy đơn qua realtime với hai trình duyệt.

## Xe nền chờ đèn

[PC 1280 × 760](npc1280.jpg) · [Khung nhìn 375 × 812](npc375.jpg)

Chrome WebGL2, `/lab/city?at=304.4,-323&gl=1`. Bản thử cục bộ đặt hai ô tô và một xe máy trên làn 313, cố định thời điểm ở giây 46 của chu kỳ mặc định và chạy 400 bước mô phỏng 50 ms trước khi chụp. Đầu xe cách vạch 0,5 m và khoảng trống giữa hai xe liên tiếp là 0,65 m. Đã gỡ thiết lập chụp thử.

Bản chạy thật dùng chung pha với đèn 3D. Xe có đầu đã qua vạch chạy tiếp. Xe chưa qua dừng khi vàng hoặc đỏ và đi tiếp khi xanh nếu phía trước đã trống. Khi lập đường, 26 vạch được gắn vào làn và 6 vạch vào đoạn nối. Mỗi xe chỉ đọc đoạn hiện tại, đoạn nối đã chọn và làn tiếp theo.
