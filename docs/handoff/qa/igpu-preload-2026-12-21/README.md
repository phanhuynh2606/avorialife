# Dựng sẵn phố trên Intel Gen-9 ngày 21/12/2026

[Task và tiêu chí](https://app.notion.com/p/43cc49753825811da7c9fddec35ff257) · [Production ngày 20/12](../loading-2026-12-20/README.md)

**Đạt ngưỡng local 4/5 lượt dưới 15 giây**, trung vị 13,34 giây. Không sửa mã vì phố dùng tiếp worker đang dựng. Cần đo lại trên phiên đăng nhập thật để xác nhận toàn tuyến.

## WebGPU khi máy rảnh trước lượt đo

Chọn CPU toàn máy dưới 30% trong 3 giây trước khi mở trang làm điều kiện đo, không thay đổi ngưỡng trong game. Thời gian tính bằng ms so với click.

| Lượt | CPU trước | CPU cả lượt | Gửi city | Nhận parts | Gắn xong | Hết chờ |
|---|---|---|---|---|---|---|
| 1 | 15% | 49% | 417 | 5020 | 5576 | 13337 |
| 2 | 24% | 67% | −6872 | −522 | 2012 | 14825 |
| 3 | 20% | 48% | 362 | 4697 | 5224 | 12950 |
| 4 | 29% | 44% | 249 | 4380 | 4907 | 11965 |
| 5 | 22% | 66% | 395 | 6168 | 6818 | 17059 |

Chỉ lượt 2 đủ ba mẫu liên tiếp từ 30 FPS và p95 khung hình tối đa 40 ms. Listener nhận parts trước cổng 522 ms nhưng mốc hoàn tất preload ghi sau cổng 157 ms. Bốn lượt khác không bắt đầu dựng ở vườn. Lượt 5 còn chờ 10,24 giây sau khi gắn hình học. Chưa xác định nguyên nhân phần chờ này.

## Cách đo

Bản export production local tại `e5547be3`, Chrome headless qua CDP, hồ sơ riêng, tắt rasterizer phần mềm, Intel Gen-9, CPU 1×, 1366 × 768, mức Trung. Dùng chung trình duyệt, mỗi lượt một context mới, chặn service worker. Đo CPU toàn máy qua chênh lệch thời gian idle và tổng thời gian của mọi lõi trong Node từ trước khi mở trang đến hết màn chờ phố.

Trên vườn mẫu /play, đợi canvas ở giữa màn hình, hết `.ls` và thêm 8 giây. Máy chủ thử nghiệm chỉ sửa JS trong phản hồi local để nút đo đặt điểm xuất phát mặc định và chuyển thẳng sang city. Đo từ click đến rAF đầu tiên không còn `.ls` sau khi màn chờ xuất hiện. Không gồm đi bộ, đăng nhập hay chờ realtime. Không so trực tiếp với 27,8 giây trên production.

## Đối chứng khi còn việc đang dựng

Nhóm A chạy bình thường, cả năm lượt chỉ gửi yêu cầu city sau cổng. Nhóm B gọi hàm bắt đầu dựng của hook sau 6 giây ở vườn nếu chưa có yêu cầu, đợi thêm 2 giây rồi bấm. Đây là phép thử chủ động, không phải bản sửa. Mốc gửi và nhận là thời gian so với click, đơn vị giây. CPU là trung bình cả lượt. Các nhóm chạy nối tiếp, tải nền khác nhau.

| Lượt | A CPU | A nhận | A hết chờ | B CPU | B gửi | B nhận | B hết chờ |
|---|---|---|---|---|---|---|---|
| 1 | 59% | 5,02 | 13,34 | 65% | −2,66 | 2,10 | 11,88 |
| 2 | 52% | 4,31 | 13,73 | 63% | −2,20 | 2,92 | 14,22 |
| 3 | 68% | 8,09 | 21,63 | 61% | −3,82 | 0,73 | 18,44 |
| 4 | 73% | 7,10 | 21,76 | 85% | −2,26 | 5,95 | 21,11 |
| 5 | 57% | 8,01 | 17,77 | 80% | −2,26 | 5,55 | 15,74 |

Cả 5 lượt B chỉ gửi một yêu cầu city. Mốc `hanoi-geometry-preloaded` xuất hiện **sau** click với cùng `buildMs` như `hanoi-geometry-worker`. Trung vị nhận dữ liệu sau 2,92 giây so với 7,10 giây ở A. Trung vị hết chờ 15,74 so với 17,77 giây. Cả hai nhóm đạt 2/5 dưới 15 giây. Không suy ra bảo đảm về thời gian từng lượt từ hai nhóm này.

Vườn và phố cùng dùng HANOI_MAP, street và ambient bật. Khi phố yêu cầu dữ liệu, `loadHanoiGeometry` trả lại cùng resource, đánh dấu demanded và dừng hẹn giờ hết hạn. Cleanup của hook ở vườn chỉ bỏ đăng ký và hủy lịch chưa chạy. Worker vẫn có thể bị hủy trước khi phố nhận nếu hai mẫu FPS liên tiếp thấp hơn 80% mốc ban đầu. Không thấy lần gửi lại nào trong đối chứng.
