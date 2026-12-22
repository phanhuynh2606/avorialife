# Highvale T9 · 21/12/2026

## Production · xomvuon.online/play

Bản đối chiếu main `262e5452`. [SHA-256 của sáu chunk](deploy9.json) khớp khi tải lại. Chunk `42dev2hbcnllg.js` có paintedCurb, không còn curbOffset. Tin đầu trong `2hfbbpn6re_pf.js` khớp main. Có dấu hiệu rainSeed, QCVN và audioWorklet trong bundle. Không thấy SHA Git công khai để xác minh tuyệt đối.

Chrome riêng 1280×800, Intel UHD driver 31.0.101.2125, ưu tiên tiết kiệm điện, chặn service worker, kiểm backend thực tế và ẩn navigator.gpu cho nhóm WebGL2. Hai nick mới cấp 1. Đo từ điều hướng tới khi màn tải vườn biến mất, từ lúc hiện tới lúc ẩn màn tải phố. Lấy mẫu rAF 8 giây sau 0,7 giây ổn định. Cột gửi và nhận tính từ đầu màn tải phố, số âm nghĩa là sớm hơn. Worker trả 755 phần mỗi lượt.

| Backend / lượt | Vườn ms | Phố ms | Gửi ms | Nhận ms | FPS vườn / phố | p95 ms vườn / phố | Khung >50 ms vườn / phố |
| -------------- | ------: | -----: | -----: | ------: | -------------- | ----------------- | ----------------------- |
| GPU 1          |    9213 |  12876 |  -7205 |    -420 | 31,3 / 49,1    | 56,5 / 37,1       | 36 / 2                  |
| GPU 2          |    8727 |  11349 | -13963 |   -9905 | 31,3 / 52,4    | 55,9 / 19,6       | 29 / 0                  |
| GPU 3          |    7893 |  12952 | -13771 |   -8538 | 30,7 / 46,1    | 56,7 / 38,1       | 38 / 8                  |
| GL 1           |   11254 |  17215 | -24942 |  -18548 | 37,0 / 52,6    | 39,4 / 19,8       | 4 / 2                   |
| GL 2           |    9093 |  12959 |  +2677 |   +6746 | 53,3 / 51,4    | 20,6 / 20,4       | 0 / 0                   |
| GL 3           |    8852 |  10592 |   +804 |   +4794 | 53,4 / 53,2    | 19,4 / 19,6       | 0 / 0                   |

**Ra phố dưới 15 giây** đạt 3/3 WebGPU (trung vị 12,876 giây), 2/3 WebGL2 (12,959 giây). GL 1 vượt dù worker xong sớm. GL 2 và 3 chỉ gửi sau khi bắt đầu chuyển cảnh. Cần tách thời gian chờ tài nguyên và biên dịch khi đo tiếp. DPR tự đổi, số draw call vườn GL từ 443 xuống 183. Chưa đủ căn cứ đổi DPR, bóng hoặc thu hẹp precompile.

[Lượt GL 2](run9-1-2.json) ghi 11 lỗi CORS kèm 11 ERR_FAILED, gồm retention, inventory và quests/weekly. Lượt này đo lại sau gián đoạn. Năm lượt khác không có lỗi console. [Kiểm lại hai nick](checks9.json) cho HTTP 200, không thấy vi phạm CSP. Cả hai đều trả danh sách xe rỗng. Chưa kích hoạt worklet trên production. Xe đạp và xe điện không phát tiếng động cơ theo engineSound.

[Dữ liệu tổng hợp](summary9.json) theo thứ tự backend, lượt, cảnh, ms tải, FPS, p95 ms, số khung trên 50 ms, trung vị draw calls, geometry, texture, heap JS MiB, DPR, lỗi cả lượt (lặp ở hai cảnh), gửi và nhận worker ms. Tệp run9-0-* là WebGPU và run9-1-* là WebGL2. Ảnh [vườn GPU](run9-0-1-farm.jpg), [phố GPU](run9-0-1-city.jpg), [vườn GL](run9-1-1-farm.jpg), [phố GL](run9-1-1-city.jpg).

## Local · hai cửa sổ Chrome cùng phố

API 4169, realtime 4269, web dev 3169, PostgreSQL 17 riêng (81 migration) và Redis riêng. Hai nick QA cấp 50 đã qua tân thủ, 100.000 Xu, có áo mưa, xe máy và ô tô đầy nhiên liệu hoặc pin. Chỉ thay phản hồi thời tiết trong trình duyệt local thành RAINY khi thử xe. Không ghi DB production.

- Người quan sát thấy chân chuyển động khi [xuống xe máy](off90.jpg) và [rời yên](off91.jpg), [lên xe](on91.jpg) và [ngồi lại](on92.jpg). Áo mưa ẩn lúc chuyển động, hiện khi [đã dừng](stop9.jpg). Góc sau không thấy xuyên rõ, áo che một phần chân nên chưa xác nhận điểm chạm đất. Thấy [mở cửa xuống](doorOut3.jpg), [bước lên](doorIn3.jpg) và [đóng cửa](seated9.jpg) ở ô tô.
- Đo Web Audio bằng AnalyserNode. Lượt đầu phát hai oscillator khi blob đang nạp. Lên lại xe máy, AudioWorkletNode có tín hiệu đỉnh 1,478 trước gain. Khi chủ động cho addModule lỗi ở cửa sổ thứ hai, hai OscillatorNode có đỉnh 0,9989 và 0,9982. Đây là đo tín hiệu, chưa nghe bằng tai.
- Next dev cảnh báo cập nhật AssetProgress trong khi render Raincoat, GlbVehicle và StreetTreePart. Cần rà đường báo tiến độ chung trước khi sửa. Chưa thấy cảnh báo này trong sáu lượt production.

## Sân hạng B · local

Đặt hai nick ở pha SAFETY, có A1, chưa có B. Đi từ cửa trung tâm qua sảnh, nhận xe, dừng ở vạch rồi bấm thắt dây. Playwright phát WASD tự động theo vị trí xe. Máy chủ tự chấm. Không kiểm phần lý thuyết hoặc cảm giác lái tay. Nhật ký lấy mẫu khoảng 5 Hz, mỗi dòng gồm ms, x, z, yaw radian, chặng điều khiển, đoạn đường và phím đang giữ.

- [Lượt lùi](positive9.json) qua [bắt đầu lùi](reverse9.jpg), [trong ô](parked9.jpg) và [đích](finish9.jpg) sau khoảng 149 giây. Prisma đọc drivingExamAttempt trả PASSED / passed. Player nhận B.
- [Lượt tiến](negative9.json) chạy quá ô, [quay đầu](forward9.jpg), [tiến vào](negative9.jpg) và [bị đánh trượt](rejected9.jpg). Prisma trả FAILED / no_reverse.

## Lối hẹp và việc cần kiểm tiếp

- Phố Hai Bà Trưng, Hatchback hướng gần π, trời mưa. Tại x 122,30 và z 901,00 bấm B hai lần riêng biệt đều thấy [hoạt ảnh](wallCar9.jpg) rồi [trở về đi bộ](wallEnd9.jpg). Cần kiểm tra đồng bộ vị trí đỗ, khoảng trống và phản hồi từ máy chủ. Chưa xác định nguyên nhân. Ở x 123,49 và z 900,44 [lên được](alley9.jpg), [xuống sát tường](alleyExit9.jpg) về x 122,16 và z 901,07, đi tiếp tới z 899,98. Góc sau bị khuất một phần.
- Production khoảng 01h26–01h36 ngày 21/12 giờ Việt Nam. Gọi resolveWeatherAt từ packages/domain/dist/weather.js cho các khung 00–03, 03–06, 06–09 lần lượt CLOUDY, SUNNY và RAINY. Khung mưa kế tiếp 06–09 cùng ngày.
- PO cần cấp xe máy có xăng, ô tô, áo mưa và điều kiện thi cho nick QA qua Admin để kiểm âm thanh thực, CSP blob, đồng bộ hai tab và lái tay trên production. Còn thiếu đo chạy quanh Hồ Gươm 2 phút × 3 lượt mỗi backend, WebGL2 khi mưa và thiết bị di động CPU chậm 4 lần. Chưa kết luận đạt toàn bộ T9.
