# Bó vỉa Hà Nội và sân sát hạch B

## Kiểm tra mặt trên và thành bên sau e64f91ec

[Ảnh cận cảnh hai bên nút giao Hàng Trống và Lê Thái Tổ](junction-close.jpg) · WebGPU, Cao, 1920 × 1080, 12 giờ Việt Nam. Trong lab city, đặt camera tại (12, 24) theo tọa độ bản đồ, cao 1,35 m, hướng về (16,97, 39,55), góc nhìn dọc 65°. Màu sọc nối liền qua cạnh trên và thành bên ở cả hai mép đường.

Mọi đỉnh dùng khoảng cách ngắn hơn theo hai chiều từ đầu vòng. Kiểm thử dải dài 10 m, rộng 0,18 m đối chiếu UV ở hai đầu mặt trên và thành quay về. Các ảnh và số đo bên dưới thuộc phiên bản e64f91ec trước khi bỏ thuộc tính bù pha. Không đo lại FPS trong lần sửa này.

## Đo lại sau rà soát d9e0e74c

Chrome WebGPU, máy chủ dev, 1440 × 900, 12 giờ Việt Nam. Trong /lab/city chọn Thấp, DPR 0,735. Hai ảnh mỗi điểm dùng cùng camera, xe và người đi đường. Cột trước dùng MeshStandardMaterial xám ban đầu, cột sau dùng sọc TSL mới.

| Vị trí | Trước | Sau | Trung vị ms/khung xám → sọc | FPS quy đổi | Trung vị chênh lệch từng cặp |
| --- | --- | --- | --- | --- | --- |
| [Lối ra cầu Thê Húc](bridge.json) · ?at=255,-299 | [Ảnh](bridge-before.jpg) | [Ảnh](bridge-after.jpg) | 22,075 → 22,550 | 45,3 → 44,3 | +2,15% |
| [Nút giao](junction.json) · ?at=16.97,48 | [Ảnh](junction-before.jpg) | [Ảnh](junction-after.jpg) | 20,450 → 20,725 | 48,9 → 48,3 | +0,56% |
| [Phố cổ](old.json) · ?at=-31,-450 | [Ảnh](old-before.jpg) | [Ảnh](old-after.jpg) | 15,875 → 16,275 | 63,0 → 61,4 | +0,76% |

Tạm dừng cập nhật R3F trong bản đo, giữ nguyên cảnh và chỉ hoán đổi vật liệu trên 111 mesh bó vỉa. Chạy 15 khung làm nóng mỗi vật liệu rồi đo 16 cặp tại mỗi điểm, đảo thứ tự sau mỗi cặp. Mỗi lượt bỏ 4 khung đầu và đợi hàng đợi WebGPU hoàn thành. Dùng performance.now đo 20 lần render liên tục đến khi GPUQueue.onSubmittedWorkDone hoàn tất. Mỗi dòng JSON lưu mã cặp, trạng thái sọc, tổng ms và [DPR, số mesh bật hiển thị].

FPS quy đổi bằng 1.000 chia trung vị ms/khung. Chênh lệch là trung vị của 100 × (ms sọc / ms xám − 1) theo cặp. Đây là tốc độ dựng cùng một cảnh, không bao gồm cập nhật gameplay hay giới hạn tần số màn hình. Lượt cũ đo HUD ở các thời điểm giao thông khác nhau nên không dùng để quy chi phí cho sọc.

## Đối chứng tại đầu cầu

Lượt 16 cặp vượt 2% ở đầu cầu nên đo thêm 36 bộ ba cho từng phiên. Trong mỗi bộ, đổi giữa MeshStandardMaterial xám (0), MeshStandardNodeMaterial xám (2) và TSL sọc (1). Chạy đủ 6 hoán vị, mỗi hoán vị 6 lần. Các cột chênh lệch dùng trung vị của tỷ lệ trong từng bộ, không lấy tỷ lệ của hai trung vị độc lập.

| Phiên | Khung mỗi lượt | Xám / Node xám / sọc (ms mỗi khung) | Node xám so với xám | Sọc so với Node xám | Sọc so với xám |
| --- | --- | --- | --- | --- | --- |
| [Tự chọn](bridge-control.json) | 20 | 5,075 / 5,125 / 5,300 | −0,54% | +4,49% | +1,08% |
| [NVIDIA Turing](bridge-long.json) | 60 | 3,908 / 4,267 / 4,025 | +1,85% | −2,51% | −0,82% |
| [Intel Gen 9](bridge-intel.json) | 40 | 18,663 / 18,200 / 18,375 | −0,50% | +0,14% | −0,60% |

Chrome có thể chọn GPU khác nhau. Ba điểm ban đầu và phiên tự chọn chưa ghi mã GPU. Hai phiên dài kiểm tra navigator.gpu.requestAdapter() trong trang, riêng phiên Intel dùng cờ ép GPU tiết kiệm điện. Không so thời gian tuyệt đối giữa các phiên. Mức tăng trên 2% so với xám gốc không lặp lại ở ba phiên đối chứng. Mức chênh giữa hai vật liệu Node cũng đổi dấu. Chưa có bằng chứng về chi phí tăng ổn định do chuyển vật liệu hay tính sọc. Không suy ra FPS khi chơi tăng từ các giá trị âm.

## Vị trí và cách tô

- Dùng 13 nút giao lớn và đỉnh bó vỉa gần đầu cầu Thê Húc nhất, cách đầu cầu khoảng 49 m qua quảng trường đi bộ. Mỗi đỉnh được sơn khi cách ít nhất một tâm dưới 25 m. Shader lấy ngưỡng 0,5 sau nội suy mặt nạ, nên ranh giới trên cạnh dài là xấp xỉ.
- Độ dài tích lũy theo thứ tự đỉnh quyết định sọc 0,5 m, kể cả khi rẽ vuông góc. Các bản sao cùng vị trí trên vòng dùng chung UV. Bù pha khi nội suy qua mặt trên rộng 18 cm và cạnh khép vòng. Giữ nguyên lô vẽ.
- Sân B tại /lab/driving-ground?license=B&view=course giữ nguyên 652 khối viền của d9e0e74c. Xem [trước](yard-before.jpg) và [sau](yard-after.jpg).
- Chưa đo WebGL2 hoặc thiết bị di động. Chờ PO duyệt ảnh trước khi gộp.
