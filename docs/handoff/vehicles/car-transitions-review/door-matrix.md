# Kiểm tra cửa lái ngày 14/12/2026

Ảnh chẩn đoán trước khi sửa khoang lái. Playwright chạy Chrome với Three.js và GLB trong public. Mỗi hàng là một preset theo thứ tự các cột dưới đây. Năm ảnh trong hàng lần lượt là lên xe ở 0, 0,65, 1,07 và 1,79 giây rồi xuống xe ở 0,91 giây. Cột thứ tư ẩn cửa để xem ghế. Các khung cửa mở lấy góc −57°. Cảnh riêng tái hiện căn chiều cao, lọc kênh bàn chân và ngón tay, dịch hông và tọa độ ghế, chưa chạy RiderRig hoặc máy chủ.

Bảng ghi khoảng cách theo mm giữa điểm cao nhất của nhân vật và mặt ngoài mui theo tia thẳng đứng qua xương đầu ở giây 1,79. Giá trị âm cảnh báo nguy cơ xuyên mui. Tia đơn không chứng minh độ hở của cả đầu hoặc của toàn bộ clip.

| Xe và ảnh | male_01 | male_02 | female_01 | female_02 |
| --- | ---: | ---: | ---: | ---: |
| [jeep](before-jeep.jpg) | 256 | 282 | 226 | 266 |
| [muscle](before-muscle.jpg) | -97 | -54 | -112 | -63 |
| [fullsize_suv](before-fullsize_suv.jpg) | 205 | 232 | 176 | 215 |
| [sedan_ev](before-sedan_ev.jpg) | -10 | 16 | -40 | -1 |
| [suv](before-suv.jpg) | 445 | 472 | 416 | 455 |
| [sport](before-sport.jpg) | -329 | -300 | -356 | -315 |
| [supercar](before-supercar.jpg) | -303 | -275 | -331 | -291 |
| [supercar_ev](before-supercar_ev.jpg) | -172 | -144 | -200 | -160 |
| [coupe](before-coupe.jpg) | -159 | -131 | -188 | -147 |

## Ghế thấp, mui nguyên bản và cửa bên phải

Ảnh mới giữ nguyên thứ tự hàng. Cột cuối là xuống bên phải, nhìn từ phía cửa đối diện. Cột thứ tư ẩn cửa để xem bên trong. Sáu xe có clip riêng gồm Muscle, Sedan EV, Sport, Supercar, Supercar EV và Coupe. Đệm ghế, vô lăng, hông và chân điều chỉnh theo khoang. Giữ nguyên mui và kính. Fullsize SUV dùng sơn xám than sáng hơn. Supercar giảm độ kim loại để giữ màu cam trong bóng râm.

Dùng Blender 5.3 chạy `scripts/split-car-driver-doors.py` với `-- <thư mục GLB từ a4f8d200> <thư mục xuất riêng> --finish`, sau đó dựng clip bằng `scripts/build-car-transitions.py`. Cả 11 GLB xe qua glTF Validator với 0 lỗi. Classic có cảnh báo định dạng ảnh, Supercar EV có cảnh báo tạo tiếp tuyến. Dữ liệu texture, vật liệu trong GLB và bánh xe đã so với bản gốc. Màu sơn được chỉnh khi hiển thị.

Mỗi ô ghi khoảng hở nhỏ nhất theo mm trên 25 khung từ 30 đến 54 của clip lên xe, 30 fps. Quét đỉnh nhân vật từ y = 0,8 m và x ≤ 0,62 m trong hệ tọa độ xe. So với mặt trên của lưới xe chiếu thẳng đứng trên ô 5 mm, chỉ xét bề mặt cao hơn 0,93 m. Phạm vi khác phép đo một tia trước sửa.

| Xe và ảnh | male_01 | male_02 | female_01 | female_02 |
| --- | ---: | ---: | ---: | ---: |
| [supercar_ev](after-supercar_ev.jpg) | 92 | 121 | 46 | 105 |
| [jeep](after-jeep.jpg) | 254 | 279 | 217 | 263 |
| [muscle](after-muscle.jpg) | 113 | 143 | 49 | 121 |
| [sedan_ev](after-sedan_ev.jpg) | 78 | 108 | 40 | 90 |
| [fullsize_suv](after-fullsize_suv.jpg) | 196 | 222 | 156 | 206 |
| [suv](after-suv.jpg) | 444 | 469 | 404 | 453 |
| [sport](after-sport.jpg) | 79 | 107 | 28 | 88 |
| [supercar](after-supercar.jpg) | 75 | 105 | 28 | 87 |
| [coupe](after-coupe.jpg) | 94 | 123 | 48 | 107 |

Khoảng hở nhỏ nhất trong vùng đo là 28 mm trên Sport và Supercar với female_01. Phép chiếu mặt ngoài chưa xác nhận lót trần, trụ cửa ngoài vùng đo, tiếp xúc bàn tay và bàn chân trong mọi khung hình.
