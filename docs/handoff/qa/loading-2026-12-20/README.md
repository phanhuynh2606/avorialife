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

## Sau 66240c7b

**NVIDIA Turing đạt cả ba tiêu chí trong 5/5 lượt ở mỗi mức CPU. Intel Gen-9 chưa đạt khi ra phố ở 1×.** Trên Intel, trung vị khoảng rAF lớn nhất ở vườn đạt 291 ms, nhưng hai lượt vẫn vượt 300 ms. Không có kết quả Intel 4× mới để kết luận cho nhóm đó.

Đo ngày 20/12/2026 sau khi bản tin production hiện “Màn chờ vào vườn bớt khựng khi chuẩn bị động tác của nhân vật.” Đợt này gồm 32f92906 và 66240c7b theo thông tin triển khai. Áp dụng [cách đo trên](#cách-đo), Chrome WebGPU 1366 × 768, mức Trung, 5 lượt mỗi nhóm. Mỗi ô mới ghi **trung vị (nhỏ nhất–lớn nhất)**. Đơn vị thời gian là ms.

### Đối chiếu với 70947feb trên Intel Gen-9

| Chỉ số 1× | Trước, trung vị 3 lượt | Sau, 5 lượt | Kết quả sau |
|---|---:|---:|---|
| Vườn, hết màn chờ | 9437 | 14627 (8701–16965) | Không có ngưỡng riêng |
| Vườn, rAF lớn nhất | 432 | 291 (164–674) | Đạt theo trung vị, 3/5 lượt ≤300 |
| Phố, hết màn chờ | 10985 | 27758 (17099–29284) | Chưa đạt, 0/5 lượt <15000 |
| Phố, rAF lớn nhất | 285 | 529 (332–629) | Chưa đạt, 0/5 lượt ≤300 |

Lần trước có 2/3 lượt Intel 1× hoàn tất dựng sẵn phố trước khi qua cổng, lần này 0/5. Một mẫu tải CPU toàn máy trong nhóm này là 87%. Không thể tách ảnh hưởng của tải máy và dựng sẵn để quy chênh lệch cho hai thay đổi mã nguồn.

### NVIDIA Turing

| Chỉ số | 5 lượt | Kết quả |
|---|---:|---|
| Vườn 1×, hết màn chờ | 7358 (7264–8342) | Không có ngưỡng riêng |
| Vườn 1×, rAF lớn nhất | 157 (135–169) | Đạt 5/5 |
| Phố 1×, hết màn chờ | 9761 (9152–10552) | Đạt 5/5 |
| Phố 1×, rAF lớn nhất | 216 (213–232) | Đạt 5/5 |
| Phố 4×, số tác vụ >50 ms trong 8 giây đầu | 0 (0–4) | Đạt 5/5 |

Khi chuyển sang nhóm 4×, một lượt hết thời gian chờ và một lượt mất kết nối với Chrome trước khi thu đủ dữ liệu. Không tính hai lượt dở dang. Sau khi mở lại, game báo NVIDIA Turing thay cho Intel Gen-9. Đo đủ 5 lượt 4× rồi thêm 5 lượt 1× trên NVIDIA. Dùng lại cache trong từng phiên. Không đối chiếu khác GPU với 70947feb. Cả 10 lượt NVIDIA đều có dấu mốc dựng sẵn trước cổng. Số 0 ở cột tác vụ sau tải chỉ áp dụng cho cửa sổ 8 giây, không bao gồm lúc dựng phố.

### Dữ liệu từng lượt

Đơn vị ms, trừ số lượt và số tác vụ. Cột cuối là thời điểm ghi nhận `hanoi-geometry-preloaded` so với lần nhấn S cuối. Dấu — nghĩa là không ghi nhận mốc.

| GPU và CPU | Lượt | Vườn hết chờ | Vườn rAF max | Phố hết chờ | Phố rAF max | Phố >50 ms trong 8 giây | Dựng xong so với S |
|---|---:|---:|---:|---:|---:|---:|---:|
| Intel Gen-9 1× | 1 | 8701 | 164 | 17099 | 332 | 0 | — |
| Intel Gen-9 1× | 2 | 14627 | 487 | 28976 | 629 | 0 | — |
| Intel Gen-9 1× | 3 | 16965 | 674 | 29284 | 525 | 0 | — |
| Intel Gen-9 1× | 4 | 15294 | 291 | 27758 | 568 | 0 | — |
| Intel Gen-9 1× | 5 | 10501 | 206 | 22853 | 529 | 0 | — |
| NVIDIA Turing 4× | 1 | 26673 | 893 | 33078 | 1007 | 4 | -11308 |
| NVIDIA Turing 4× | 2 | 24035 | 726 | 31406 | 895 | 0 | -11881 |
| NVIDIA Turing 4× | 3 | 28239 | 816 | 32152 | 1100 | 0 | -10426 |
| NVIDIA Turing 4× | 4 | 21225 | 824 | 33505 | 972 | 0 | -10556 |
| NVIDIA Turing 4× | 5 | 21059 | 600 | 30129 | 832 | 0 | -11293 |
| NVIDIA Turing 1× | 1 | 8342 | 169 | 9862 | 219 | 0 | -25754 |
| NVIDIA Turing 1× | 2 | 7292 | 136 | 9761 | 232 | 0 | -26099 |
| NVIDIA Turing 1× | 3 | 7264 | 135 | 10552 | 213 | 0 | -25846 |
| NVIDIA Turing 1× | 4 | 7358 | 165 | 9463 | 215 | 0 | -25695 |
| NVIDIA Turing 1× | 5 | 7382 | 157 | 9152 | 216 | 0 | -25003 |
