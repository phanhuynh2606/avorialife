# Kế hoạch giảm thời gian vào phố trên WebGL

Ngày lập: 11/12/2026. Trạng thái: kế hoạch thực hiện, chưa chứng nhận kết quả tối ưu.

## Mục tiêu và hiện trạng

- Mục tiêu đầu tiên: vào phố lần đầu **dưới 30 giây** trên Chrome riêng dùng WebGL2, đồng thời không tăng khựng khi quay camera, đi lại và tới cửa tiệm. Đây là mục tiêu cần kiểm chứng, không phải cam kết đã đạt.
- Trace gần nhất ghi **57.344,2 ms** từ sự kiện tải đầu tiên đến lúc đóng màn chờ. Đây là một mẫu tải phố, chưa phải baseline cố định chất lượng hay số đo hợp lệ cho tuyến sân B → phố. Xem [trace](measurements-manual-progress.json) và [báo cáo](README.md).
- Sửa tiến độ 62% → 64–78% chỉ giúp hiển thị đúng công việc; không tính là cải thiện thời gian tải.
- Chuẩn bị thêm pool mesh ngoài góc nhìn đã tránh được một đợt compile khi tới tiệm may trong pilot, nhưng có thể kéo dài màn chờ. Không bỏ việc chuẩn bị này mà chưa kiểm tra khựng khi di chuyển.

## 1. Đo baseline có thể lặp lại

1. Dùng một Chrome riêng, cùng máy/GPU, kích thước cửa sổ và mức đồ họa; cố định DPR/render scale trong các mẫu so sánh. Ghi phiên bản trình duyệt, backend và điều kiện cache.
2. Chạy ba mẫu vào phố lần đầu với phiên trình duyệt mới; phân biệt cache HTTP với cache tài nguyên/shader của game. Đo ba mẫu quay lại phố trong cùng phiên và báo cáo riêng.
3. Ghi các mốc tải tệp, dựng hình học/nhân vật, compile shader, chuẩn bị buffer/texture và warm-up/GPU hoàn tất. Công việc chạy song song phải thể hiện phần chồng lấn, không cộng thời gian thành tổng giả.
4. Ghi tổng thời gian, trung vị, mẫu chậm nhất, long task, khoảng ngắt rAF và lỗi console/GPU. Chạy profiler ở lượt chẩn đoán riêng; lượt so sánh thời gian không bật CPU profiler.

Chỉ chạy một lượt GPU tại một thời điểm; không chạy benchmark đồng thời với cửa sổ người dùng đang chơi. Export vào thư mục riêng, không ghi đè chunk của tab đang mở. Nếu máy đang có tác vụ GPU khác, ghi lượt đo không đủ điều kiện và chạy lại lúc rảnh.

## 2. Sửa phần tốn thời gian nhất

Sau baseline, báo cáo phần chiếm thời gian chính và cách sửa dự kiến trước khi chỉnh code.

- Nếu compile chiếm phần lớn: tìm lượt compile lặp trên cùng đối tượng, shader/material biến thể không cần thiết hoặc tài nguyên bị tạo lại giữa các khu. Dùng cache sẵn có của renderer trước; không quay lại cách lọc đại diện shader làm bỏ chuẩn bị buffer của mesh khác.
- Nếu upload/tạo buffer chiếm phần lớn: tìm geometry/texture/instance được dựng hoặc đưa lên GPU lại dù có thể dùng chung; xác định ownership và thời điểm giải phóng trước khi tái sử dụng.
- Nếu tải tệp hoặc dựng cảnh chiếm phần lớn: xử lý đúng asset/công việc đo được, ưu tiên luồng tải và worker hiện có.
- Chỉ thay đổi phần có bằng chứng, từng thay đổi một rồi đo lại. Không hạ chất lượng hình ảnh để đạt số thời gian. Không thêm cache giữ tài nguyên vô hạn hoặc sửa nội bộ Three khi chưa chứng minh cần thiết.

Điểm đọc đầu tiên: `SceneWarmup.tsx`, `hooks/use-precompiled.ts`, `world.tsx`, các nhóm mesh/NPC tải muộn và hook cache dữ liệu trong `packages/game-client/src/`. Dùng harness hiện có ở thư mục này; chỉ mở rộng phép đo khi thiếu bằng chứng.

## 3. Kiểm tra trước/sau và hồi quy chuyển khu

1. So baseline và candidate trên cùng điều kiện, ba mẫu mỗi loại; lưu dữ liệu thô, phiên bản source và bảng thời gian từng giai đoạn. Nếu cần kết luận tốt hơn main, đo main riêng với cùng kịch bản, không lấy trace cũ khác điều kiện thay thế.
2. Sau khi vào phố, quay camera, đi tới các pool ngoài góc nhìn ban đầu và đi tới tiệm may; ghi long task/rAF từ lúc di chuyển đến sau khi hết màn chờ. Không chỉ đo khoảng sau màn chờ.
3. Kiểm tra tất cả cửa tiệm/phòng, cầu thang và bốn cổng phố ở cả hai chiều theo danh sách tuyến hiện có; dùng handler gameplay thật. Kiểm tra riêng vào/ra tiệm may, Tiệm Gội Đầu, showroom, sảnh và sân sát hạch.
4. Chạy hồi quy WebGPU, mức Thấp và bật/tắt hậu kỳ để phát hiện lỗi target/shadow hoặc mất cảnh. Không gộp FPS bị giới hạn do tab nền vào kết luận hiệu năng.
5. Lặp ít nhất năm vòng phố ↔ khu khác, đo heap sau GC và tài nguyên GPU theo vòng trong phiên đo riêng. Báo rõ nếu bộ nhớ tiếp tục tăng; không đánh đồng giải phóng target với hết rò heap.

## Điều kiện kết thúc và bàn giao

- Mục tiêu dưới 30 giây chỉ được ghi đạt khi cả ba mẫu vào phố lần đầu dưới ngưỡng trong điều kiện đo đã công bố. Báo riêng kết quả quay lại phố.
- So sánh cả thời gian tải và khựng khi di chuyển; không chấp nhận việc giảm màn chờ bằng cách đẩy các đợt đơ sang lúc chơi. Báo P95, long task và mẫu tệ nhất, kể cả khi không đạt.
- Các tuyến kiểm tra hoàn tất, không có lỗi GPU/console mới do thay đổi; ghi rõ trường hợp không kiểm tra được. Chưa đạt thì nêu nguyên nhân còn lại và bước tiếp theo, không tuyên bố hết khựng.
- Chạy test hồi quy liên quan, typecheck, formatting và build. Bộ test toàn repo gần nhất có ba timeout ở Economy Sim/Caro/Cờ Thú; giữ chúng là vấn đề mở, không sửa timeout để làm xanh thay đổi đồ họa.
- Cập nhật báo cáo và changelog tiếng Việt theo kết quả đã kiểm chứng. Không thay luật gameplay, không cần migration hoặc cập nhật Notion 27 cho riêng tối ưu renderer.

Commit kế hoạch không bao gồm các thay đổi implementation đang nằm trong working tree. Chưa triển khai thêm tối ưu theo kế hoạch này.
