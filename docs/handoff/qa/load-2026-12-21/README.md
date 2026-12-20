# QA-001 · Vòng chơi và tải local ngày 21/12/2026

[Task 65](https://app.notion.com/p/416c4975382581ce9312e5261f6caefd) · Mốc mã a016508d · Windows, i7-10750H 12 luồng, 16 GiB. API, gateway, DB, Redis và bộ phát tải chạy trên một máy. Không bật mic. Nhánh này chưa có thay đổi voice trên main.

## Cách chạy lại

Node 24.18.0, pnpm 11.17.0, Playwright 1.66.1. Đặt `initdb`, `pg_ctl`, `postgres` và `redis-server` trong PATH. Máy thử dùng PostgreSQL 19.0 từ @embedded-postgres/windows-x64 và Redis Windows 8.12.2 MSYS2. Dùng Edge trên Windows hoặc cài Chromium của Playwright trên hệ khác. Cần mạng lần đầu để Next tải font. Dừng Next dev của worktree trước khi chạy.

```sh
pnpm install --frozen-lockfile
pnpm --filter @avoria/database prisma:generate
pnpm --filter "./packages/*" -r build
pnpm --filter @avoria/api build
pnpm --filter @avoria/realtime build
pnpm qa:loop
pnpm qa:loop
pnpm qa:load
pnpm qa:soak
```

Mỗi lệnh QA tự tạo cụm PostgreSQL mới (15533), áp migration, chạy Redis riêng (16480), API (14100), realtime (14101) và Web khi cần (14102). Chỉ dùng 127.0.0.1. Không nhận URL máy chủ từ môi trường. Hãy dùng máy thử riêng vì PostgreSQL cho phép kết nối local bằng trust. Khi kết thúc hoặc assertion lỗi, runner đóng tiến trình và xóa thư mục dữ liệu tạm. Nếu buộc dừng tiến trình cha, kiểm tra tiến trình con và thư mục avoria-qa-* trong thư mục tạm trước khi chạy lại.

## Vòng chơi

Hai lần liên tiếp `pnpm qa:loop` đều đạt. Lần thứ hai Next báo không tải được RSC của /play khi chuyển trang vì bài thử chủ động chặn tải cảnh sau khi xác nhận lưu nhân vật.

Playwright mở /register, kiểm tên, gửi biểu mẫu, tạo nhân vật ở /create và kiểm dữ liệu đã lưu. Từ đây dùng APIRequestContext cùng cookie và Socket.IO để kiểm luồng máy chủ. Chưa kiểm thao tác 3D trong /play, đường đi hoặc bố cục HUD.

- Gieo ba ô lúa, gặt, bán, mua và trồng cà rốt, ăn, nhận đủ năm mốc tân thủ.
- Mua ngô, gieo, tưới sau khi đất khô, thu hoạch, bán. Lúa mì và cà rốt quá ngắn ngày để tưới. Mở thêm một ô, dựng chuồng, mua gà và thức ăn, đổ máng, nâng nhà lên cấp 2.
- Vào phố, nhận xác nhận chat, nhận ca dọn phố có điểm nhặt, bỏ ca, rời phố, kiểm checkpoint và đọc lại vườn. Không kiểm trả thưởng cuối ca.

Fixture chỉ trong DB tạm đặt trời nắng, tua thời điểm cây và công trình, cấp mức mở nhà và 10.000 Xu sau tân thủ, đặt checkpoint tại nơi nhận việc. Không đổi luật chơi hoặc config dùng chung.

## Phương pháp đo

- 1 gateway, kết nối WebSocket có JWT và phiên Redis. Tạo sẵn 1.000 hồ sơ tối thiểu, ghép đôi trên lưới điểm đi được cách 22 m. Không đo thời gian đăng ký. Tăng theo lô 20 đến 100 và 300, rồi 7 lô 100 lên 1.000. Chờ 500 ms sau khi vào vùng, giữ tải mục tiêu 15 giây mỗi mức. Cuối bài đóng đồng loạt và nối lại cùng phiên, tính thành công khi nhận snapshot.
- Mỗi 150 ms theo CITY_SEND_MS, bot đi qua lại 0,25 m. Cứ 10 nhịp có một tin chat cho toàn nhóm. Đếm bản tin di chuyển mà các máy khách lân cận thực nhận. Độ trễ bằng giờ nhận trừ t của gateway trên cùng đồng hồ, không gồm thời gian từ lúc bot gửi tới khi gateway xử lý. CPU từ process.cpuUsage, 100% tương đương một lõi. RSS cuối mức. Redis ops/s tính từ chênh lệch total_commands_processed.
- GET /v1/inventory có xác thực, xoay vòng bot, mục tiêu một lần mỗi 30 giây mỗi người. Soak 100 CCU trong 600 giây dùng GET /v1/world/weather 10 lần/s. API p95 tính từ trước fetch đến khi đọc JSON thành công, lỗi đếm riêng. So với ngưỡng ADR-043 là 200 ms. Không suy rộng sang API ghi hoặc production.

## Kết quả

| CCU      | Thời gian đo (s) |    Gửi → nhận AOI | p50 / p95 di chuyển (ms) |  CPU | RSS MiB | Redis ops/s | Chat ACK | Lỗi / ngắt | Chỉnh vị trí | API thành công / lỗi | API p95 (ms) |
| -------- | ---------------: | ----------------: | -----------------------: | ---: | ------: | ----------: | -------: | ---------: | -----------: | -------------------: | -----------: |
| 100      |           15,011 |    9.400 → 17.672 |                    2 / 6 |  18% |     375 |          45 |    10/10 |      0 / 0 |            0 |               49 / 0 |         28,8 |
| 300      |           15,031 |  28.500 → 120.460 |                   2 / 10 |  52% |     394 |         109 |    10/10 |      0 / 0 |            0 |              142 / 0 |         32,0 |
| 1.000    |           19,941 |  99.000 → 782.131 |                   4 / 31 | 106% |     483 |         282 |     0/10 |     10 / 0 |       31.833 |              395 / 0 |         28,0 |
| 100 soak |          600,012 | 380.700 → 715.716 |                    1 / 5 |  17% |     353 |          54 |  381/381 |      0 / 0 |            0 |            5.639 / 0 |         20,6 |

**API đạt ngưỡng 200 ms ở cả bốn phép đo.** Tải HTTP thực tế thấp hơn mục tiêu khi bộ phát bận. Soak chạy cùng lúc với một số lượt E2E và Vitest trên máy, dùng cổng khác. Ba mức ngắn chạy sau khi soak kết thúc. Số đo gồm cả thời gian đợi gateway trả mẫu CPU cuối. Ở 1.000 CCU, chênh lệch so với 15 giây danh định gần 5 giây. p95 chỉ tính bản tin đã đến, không phản ánh gói bị từ chối hoặc còn trong hàng đợi.

**Realtime chưa ổn định ở 1.000 CCU.** Giữ đủ kết nối trong lượt đo chính nhưng gateway dùng hơn một lõi, số bản tin nhận trên mỗi lệnh gửi tăng từ 1,88 lên 7,90 và khoảng 32% lệnh bị chỉnh vị trí. Sau đóng chủ động, 232/1.000 phiên nhận snapshot, 768 lỗi trong đợt nối lại kéo dài 3.047 ms. Soak nối lại 100/100 sau 627 ms. Lỗi nối lại tính riêng với số ngắt ngoài ý muốn trong bảng.

Lượt thăm dò trước đó với Redis 3.0.503 thiếu ACK chat ngay ở 100 CCU, còn 941/1.000 socket cuối mức cao. Lượt đó chưa có tải HTTP, không dùng để kết luận quan hệ nhân quả giữa phiên bản Redis và ngắt kết nối.

## Đối chứng và việc tiếp theo

Chạy lại sau khi thêm phân loại lỗi. p95 di chuyển ở ba mức lần lượt 6, 10, 26 ms, p95 API 29,3, 33,0, 24,2 ms. Ở 1.000 CCU ghi nhận 27.770 lần chỉnh vì `speed`, 10/10 chat hết hạn ACK 5 giây, CPU 112%, RSS 491 MiB, Redis 318 ops/s. Lần nối lại vẫn có 768 `websocket error` trong 1.768 ms. Chưa tách được lỗi ở hệ điều hành, bộ phát hay gateway.

1. Đo hàng đợi TCP và thời gian bắt tay ở hai đầu. Thử lại trên máy phát riêng, so nối đồng loạt với lùi thời gian theo cấp số nhân có độ ngẫu nhiên.
2. Đo độ trễ vòng lặp Node và số người nhận mỗi ô AOI, so nhịp bot đồng bộ với nhịp lệch pha. Kiểm tra gói đến dồn trước khi cân nhắc gộp cập nhật vị trí. Giữ kiểm tra tốc độ trên máy chủ.
3. Theo dõi thời gian đọc kiểm duyệt, Redis và ghi chat riêng. Chưa kết luận chat mất chỉ từ việc hết hạn ACK. Cần kiểm lại trên main có voice và tải kéo dài ở mật độ cao trước khi xác nhận sức chứa.
