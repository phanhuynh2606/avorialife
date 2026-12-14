# Đối chiếu 16 tuyến path cảnh quan trong lab Hoàn Kiếm

**Kết quả ngày 2026-11-27.** Bản nguồn của lab và bản đã ghép đều cho cùng 16 ID, cùng hình học và thuộc tính. Các tuyến dài tổng cộng 385,32 m, chia thành 13 cụm theo kết nối tim đường. Cả 48 đoạn thuộc 16 tuyến đều đạt `createPreviewWalk().clear`. Giữ hiện trạng cả 16 tuyến.

## Cách đọc

- Dùng Shapely 2.2.0 để rà các tim đường trên snapshot và trên kết quả `planHanoiPreview`. Từ mọi tuyến ngoài nhóm đi bộ, lan qua các cặp tim cách nhau tối đa 0,07 m, theo ngưỡng ở bước kiểm tra miệng ngõ của [generator](../../../../scripts/hanoi-lab-access.py). Lọc `kind: path` ngoài tập đã tới. Lặp lại với 0,05 m cũng cho cùng 16 ID. Ở ngưỡng 0,12 m còn 13 ID.
- Tọa độ local theo mét `[X, Z]`. Cột ô tham chiếu dùng điểm giữa theo chiều dài tuyến đối chiếu với `boundsXZ` trong [blocks.csv](blocks.csv). Hai mã ô trên cùng hàng nghĩa là các hộp bao chồng tại điểm giữa. Khoảng hở đo từ cả tim tuyến đến tim tuyến gần nhất trong tập đã nối, vì vậy ID gần nhất có thể là một `path`. Tên phố dùng để định vị.
- Kiểm tra khả năng đi dọc tim với đúng hàm va chạm của lab. Trong phép đối chiếu bổ sung bằng `buildRoadGraph` với `walk.clear`, cả 12 tuyến ngoài cụm Thê Húc có mọi đỉnh tới được một cạnh phố. Đồ thị có quy tắc nối đầu đoạn dưới 2,5 m và lượng tử hóa nút. Bốn tuyến thuộc cụm `204 / 455 / 456 / 711` thông theo tim và nối nhau, nhưng đồ thị chưa nối cụm này ra phố. Kết quả đồ thị áp dụng cho dữ liệu lab đưa vào phép kiểm tra.

## Danh sách theo ID

| ID | Đầu → cuối `[X, Z]` | Dài (m) | Ô tham chiếu | Tim đã nối gần nhất (ID / m) | Hiện trạng |
|---:|---|---:|---|---|---|
| 47 | [229.89, 211.23] → [236.58, 212.35] | 6,78 | HK-023 | 85 / 0,082 | Ven hồ, phía Đinh Tiên Hoàng |
| 149 | [35.92, −1.69] → [37.03, −9.50] | 19,78 | HK-023, HK-027 | 58 / 0,084 | Ven Lê Thái Tổ, chạm thảm cỏ #92 |
| 204 | [212.05, −278.16] → [208.15, −278.16] | 3,90 | HK-023 | 470 / 0,560 | Đầu phía đông cụm cầu Thê Húc |
| 205 | [213.73, −272.59] → [245.50, −251.96] | 39,09 | HK-023 | 164 / 0,265 | Trong công viên #30, phía Đinh Tiên Hoàng |
| 219 | [260.55, −283.18] → [214.28, −284.29] | 46,45 | HK-023 | 164 / 0,130 | Ven thảm cỏ #15 và #16, phía Đinh Tiên Hoàng |
| 228 | [272.25, −248.06] → [280.61, −215.73] | 34,16 | HK-023 | 223 / 0,153 | Trong công viên #30, phía Đinh Tiên Hoàng |
| 229 | [277.83, −251.96] → [250.51, −247.50] | 29,93 | HK-017, HK-023 | 232 / 0,080 | Phần lớn nằm trong công viên #30, phía Đinh Tiên Hoàng |
| 337 | [470.68, 112.02] → [470.68, 109.23] | 2,79 | HK-029 | 334 / 0,335 | Đoạn ngắn trong công viên #0, phía Lê Thạch |
| 338 | [469.57, 120.93] → [469.57, 120.93] | 27,80 | HK-029 | 339 / 0,207 | Vòng khép kín trong công viên #0, phía Lê Thạch |
| 355 | [495.77, 213.46] → [498.75, 214.37] | 3,12 | HK-029, HK-030 | 354 / 0,200 | Đoạn ngắn trong công viên #9, phía đường ven khu |
| 446 | [21.98, −448.16] → [21.98, −447.05] | 1,11 | HK-004, HK-009 | 453 / 0,511 | Mẩu đường mang tên Phố Hàng Gai, gần tim phố cùng tên |
| 455 | [162.45, −282.62] → [159.66, −283.18] | 2,85 | HK-023 | 470 / 50,358 | Đầu phía tây cụm cầu Thê Húc, tiếp giáp vòng #456 |
| 456 | [159.66, −283.18] → [159.66, −283.18] | 114,06 | HK-023 | 470 / 52,082 | Vòng khép kín trên lớp polygon nước #0, thuộc cụm cầu |
| 481 | [248.84, −225.76] → [243.83, −226.88] | 5,13 | HK-023 | 249 / 0,198 | Trong công viên #30 sát hồ, phía Đinh Tiên Hoàng |
| 518 | [498.75, 106.53] → [496.32, 106.44] | 2,43 | HK-029 | 309 / 0,245 | Đoạn ngắn trong công viên #0, phía đường ven khu |
| 711 | [208.15, −278.16] → [162.45, −282.62] | 45,92 | HK-023 | 470 / 4,460 | Nhịp chính cầu Thê Húc, nối #204 với #455 |

Khoảng hở nhỏ nhất từ cụm Thê Húc tới mạng tim là 0,560 m giữa #204 và #470. Hai số đo lớn tại #455 và #456 là khoảng cách trực tiếp của từng tuyến tới mạng tim, dù cả hai nối gián tiếp với #204 qua #711. Ưu tiên ghi nhận cụm này như một lối tiếp cận khu hồ cần dữ liệu riêng nếu có đợt rà kết nối sau.

## Kiểm chứng

- Snapshot đọc tại HEAD `a6e6621`, từ [hanoi-preview.json](../../../../apps/web/public/maps/hanoi-preview.json) và [hanoi-access.generated.json](../../../../packages/game-config/src/hanoi-access.generated.json). So sánh dữ liệu trước và sau khi ghép xác nhận #212, #214 và mọi building mang cờ `big` đều bằng nhau.
- `pnpm --filter @avoria/game-config build` thành công. Lần chạy test đầu dùng `dist` cũ và hỏng 4 test. Sau khi build lại, `pnpm exec vitest run hanoi` đạt 126/126 test trong 15 file. Quét riêng toàn cảnh đã ghép cho kết quả 816 tuyến, 666 tuyến đi bộ và 1.251/1.251 đoạn đi bộ đạt `walk.clear`.
- Phạm vi bằng chứng là kiểm tra dữ liệu và va chạm tự động. Ảnh camera và lượt WASD thuộc các mục nghiệm thu riêng của Plan.
