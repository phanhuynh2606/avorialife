# Màn chờ và tải phố trên production ngày 20/12/2026

**Chưa đạt toàn bộ tiêu chí.** Ra phố 1× đạt theo trung vị, nhưng một lượt vượt 15 giây. Màn chờ vườn 1× đứng quá 300 ms cả ba lượt. Phố 4× còn 33 tác vụ dài trong 8 giây đầu.

## Ngày 18/12 → 20/12

| Cảnh | CPU | Hết màn chờ (s) | rAF lớn nhất (ms) | Số tác vụ >300 ms lúc tải | Số tác vụ >50 ms trong 8 giây sau | Kết luận ngày 20/12 |
|---|---|---|---|---|---|---|
| Vườn | 1× | 22,49 → 9,437 | 616 → 432 | 2 → 1 | — → 0 | Chưa đạt rAF ≤300 ms (0/3) |
| Phố | 1× | 30,92 → 10,985 | 1491 → 285 | 6 → 0 | — → 0 | Đạt trung vị cả <15 s và rAF ≤300 ms (2/3) |
| Vườn | 4× | 30,19 → 22,529 | 2816 → 2138 | 6 → 5 | — → 105 | Không có ngưỡng riêng |
| Phố | 4× | 55,20 → 33,960 | 2666 → 1008 | 10 → 8 | 75 → 33 | Chưa đạt <20 (0/3) |

Dấu — ở bảng trên chỉ số liệu cũ chưa công bố cho ngưỡng 50 ms. Số 0 sau tải trong bảng ngày 18/12 dùng ngưỡng 300 ms.

**Dựng sẵn phố có bật.** Chrome báo deviceMemory 16 GiB, mức Trung. Dấu mốc `hanoi-geometry-preloaded` có trước phím S cuối ở 2/3 lượt 1× và 3/3 lượt 4×. Ở 1×, hai lượt có dấu mốc mất 10,985 và 10,569 giây. Lượt thiếu dấu mốc mất 15,135 giây, rAF 369 ms dù không có tác vụ >300 ms. Chưa đủ mẫu để kết luận nguyên nhân. Nên đo riêng các máy không đủ điều kiện dựng sẵn và lấy CPU profile tại đỉnh rAF ở vườn.

## Cách đo

- [Task và tiêu chí](https://app.notion.com/p/43ac4975382581a9bb84f769c1722bb1) và [bảng production ngày 18/12](../../reports/2026-12-18.md). Dùng Chrome headless WebGPU Intel Gen-9, 1366 × 768, Playwright, tài khoản QA có sẵn trên [production](https://xomvuon.online/play). Đo sau khi [xác nhận bản tin](../prod-2026-12-20/00-deploy.jpg) của đợt triển khai 4cd0dccd. Giao diện không cho xác minh SHA trực tiếp.
- Tắt service worker, dùng lại phiên và cache HTTP. Mỗi lượt về vườn rồi tải lại /play khi đã đăng nhập, tính từ navigationStart. Ngày 18/12 lượt vườn 1× đi từ đăng nhập, 4× tải lại. Bảng cũ là từng mẫu, bảng mới là trung vị ba lượt theo từng chỉ số. Khác biệt có thể do cache, tải máy và điểm xuất phát. Không dùng số mô phỏng cổng trên bản export local để đánh giá production.
- CDP Emulation.setCPUThrottlingRate đặt 1× hoặc 4× trước reload. Sau khi vào vườn ít nhất 8 giây, đi S rồi D ở 1×, đọc camera để căn cổng. Đặt lại mức CPU tương ứng ngay trước S cuối, tính thời gian ra phố từ phím này, gồm cả đi bộ. Giữ mức CPU đó qua 8 giây đầu ở phố. Không sửa vị trí hay mô phỏng snapshot.
- requestAnimationFrame lấy performance.now() mỗi khung. Xác định màn chờ qua phần tử `.ls` xuất hiện rồi biến mất. Tính khoảng giữa hai callback từ lúc thấy màn chờ đến khung đầu hết màn chờ. PerformanceObserver đếm longtask theo thời điểm bắt đầu trong từng cửa sổ. Số liệu không đo các khung trước khi thấy màn chờ và không quy nguyên nhân cho một hàm cụ thể.
- Loại các lần căn đường và một cặp 4× phải nhấn S hai lần vì lần đầu chưa tới cổng. Ba lượt 4× chính thức giữ S liên tục tới khi bắt đầu chuyển cảnh.

## Trace tóm tắt

Đơn vị ms, trừ số lượt và số tác vụ sau tải. Hiện, Hết và Cuối khoảng rAF là mốc tương đối từ đầu phép đo. Cột tác vụ liệt kê thời lượng từng tác vụ trên 300 ms theo thứ tự, dấu — nghĩa là không có. Số âm ở cột cuối cho biết phố dựng sẵn xong bao lâu trước khi nhấn S.

| Cảnh | CPU | Lượt | Hiện | Hết | rAF max | Cuối khoảng rAF | Tác vụ >300 ms | >50 ms sau | Dựng xong so với S |
|---|---|---|---:|---:|---:|---:|---|---:|---:|
| Vườn | 1× | 1 | 565 | 8177 | 432 | 2226 | 428 | 0 | — |
| Phố | 1× | 1 | 1362 | 10985 | 271 | 5787 | — | 0 | -3224 |
| Vườn | 1× | 2 | 666 | 9545 | 378 | 2800 | 376 | 0 | — |
| Phố | 1× | 2 | 1398 | 10569 | 285 | 2783 | — | 0 | -3475 |
| Vườn | 1× | 3 | 522 | 9437 | 500 | 2464 | 491 | 0 | — |
| Phố | 1× | 3 | 1353 | 15135 | 369 | 9629 | — | 0 | Không thấy |
| Vườn | 4× | 1 | 511 | 22529 | 1990 | 5275 | 406, 1948, 492, 347, 392, 333 | 105 | — |
| Phố | 4× | 1 | 2112 | 35050 | 1032 | 6261 | 570, 827, 846, 311, 332, 829, 329, 437 | 34 | -5016 |
| Vườn | 4× | 2 | 923 | 23120 | 2138 | 6642 | 761, 2101, 490, 425, 383 | 109 | — |
| Phố | 4× | 2 | 1954 | 33960 | 1008 | 6105 | 591, 883, 860, 314, 343, 535, 844, 310, 409 | 33 | -4934 |
| Vườn | 4× | 3 | 549 | 22183 | 2423 | 5450 | 405, 2333, 491, 427 | 104 | — |
| Phố | 4× | 3 | 2013 | 33595 | 966 | 6028 | 550, 796, 796, 310, 322, 799, 405 | 23 | -5138 |
