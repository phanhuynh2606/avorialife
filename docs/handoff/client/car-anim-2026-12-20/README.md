# Lên xuống Hatchback và Cub

Điều phối viên duyệt hướng chuyển động ngày 20/12. Bản sau đã thêm lấy đà, cúi đầu và nhịp dừng khi chạm ghế.

- [Trước](before.jpg) và [sau](after.jpg) dùng nữ 01. Đọc từng hàng từ trái sang phải, lần lượt lên ô tô, xuống ô tô, lên Cub và xuống Cub.
- [Nữ 02](female_02.jpg), [nam 01](male_01.jpg), [nam 02](male_02.jpg) dùng cùng góc máy. Không thấy tay chân xuyên rõ ở các khung đã xem. Cửa và yên che một phần cơ thể. Blender kiểm tra thêm khoảng hở với trần và sàn khi ngồi trong Hatchback cho cả bốn mẫu.
- [Chống chân trên Cub](ik-female_01.jpg) dùng mã IK của RiderRig với vị trí ghi đông và gác chân của Cub khi lái thẳng. Hàng trên tăng tốc, hàng dưới giảm tốc. Đã xem cả bốn preset.

## Nhịp

Ô tô dài 2,4 giây. Khi lên, cửa mở từ khung 10 đến 24, nhân vật ngả ra sau, cúi đầu ở khung 31, chạm ghế ở khung 39, thu chân rồi đóng cửa từ khung 54 đến 66. Khi xuống, cửa mở từ khung 7 đến 21, người lái dồn lực ở khung 36, đứng lên rồi đóng cửa từ khung 53 đến 65. Tốc độ 30 khung/giây. Xe Classic giữ cửa mở lâu hơn. Xe máy dùng 72 khoảng ở 48 khung/giây, chân phải vòng qua yên.

## Phạm vi

Dựng lại bằng `blender -b --python-exit-code 1 -P scripts/build-car-transitions.py -- --export-only`. Ảnh Chrome CDP dùng cảnh Three.js riêng và các GLB của game. Chưa thử trong phố với hai tab, mưa, hẻm, tường và âm thanh thực tế. Chưa kiểm tra từng khung trên mọi tổ hợp xe và nhân vật.
