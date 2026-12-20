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

## Kiểm tra lại trên nhánh ccu-1000 từ 18399088

Gateway, API và bộ phát là các tiến trình Node riêng trên cùng máy. Giữ nguyên lưới, nhịp đồng bộ 150 ms, tải HTTP và hạn ACK 5 giây. Gateway có bộ hẹn giờ voice 350 ms, bot không bật mic. `join95` đo từ lúc mở kết nối tới snapshot đầu, gồm bắt tay, xác thực và vào vùng. `lag95` và `lagMax` đo vòng lặp gateway bằng `monitorEventLoopDelay`, `botMax` đo ở bộ phát, đơn vị ms. `frames` đếm sự kiện Socket.IO, `messages` đếm vị trí trong các sự kiện.

### Nguyên nhân và thay đổi

- Từ 100 lên 300 rồi 1.000 CCU, ô đông nhất có 4, 4 và 8 người. Từ vị trí ban đầu, mỗi lệnh có trung bình 1,88, 4,23 và 13,34 người nhận trong 9 ô AOI, trừ chính người gửi. Tỷ số thực nhận/gửi còn chịu ảnh hưởng của lệnh bị từ chối, hàng đợi và việc gộp vị trí.
- Khi lấy mẫu tạm mỗi 3.000 lần chỉnh tốc độ, có gói đã chờ 8.222 ms nhưng chỉ cách lần xử lý trước 0–1 ms. Quỹ thời gian còn khoảng 4 ms, trong khi đi 0,25 m cần 71 ms ở tốc độ 3,2 m/s với dung sai 10%. Máy chủ đã tích lũy tối đa 0,5 giây dư và giới hạn tổng 1,5 giây. Giữ các trần, kiểm tra đường đi và đồng hồ máy chủ. Chỉ dùng giờ gửi của bot để chẩn đoán.
- Mỗi vị trí trước đây tạo một lượt gửi riêng tới từng người gần đó. Client mới gửi `batchMoves: true` khi vào vùng. Gateway gửi tối đa một mảng `player:moved` mỗi cửa sổ 40 ms cho từng người quan sát, giữ vị trí mới nhất của từng người di chuyển và kiểm tra lại phạm vi trước khi gửi. Client cũ vẫn nhận từng vị trí. Lệnh đến vẫn được kiểm tra riêng. Chat giữ nguyên kiểm duyệt, ghi log và ACK.
- Bài cũ đóng socket rồi mở mới đồng loạt một lần, tắt retry. Bài mới đóng kết nối Engine.IO của cả nhóm, để Socket.IO tự nối lại như web, gửi lại `zone:join` với cùng khóa phiên. Thời gian chờ bắt đầu ở 500 ms, nhân đôi với jitter 50%, trần tăng từ 1 lên 8 giây. Mỗi lần bắt tay giới hạn 2,5 giây. Chỉ tính thành công nếu nhận snapshot trong 15 giây. `forced close` là ngắt chủ động. Chưa xác định tầng mạng gây lỗi WebSocket khi mở 1.000 kết nối cùng lúc.

### Đối chứng cùng cơ chế nối lại

Hai lượt liên tiếp dùng cổng riêng trong khi soak đang chạy. Giữ retry và khóa phiên ở cả hai lượt. Lượt đầu dùng `server.ts` và `area-of-interest.ts` từ 18399088, tắt nhận mảng. Lượt sau bật gộp trên mã mới. Đơn vị thời gian là ms.

| Mức         | Lag gateway p95 / max | Max bộ phát | Vào vùng p95 |    Sự kiện → vị trí |     Speed / gửi |   ACK | Nối lại | Snapshot p95 |
| ----------- | --------------------: | ----------: | -----------: | ------------------: | --------------: | ----: | ------: | -----------: |
| 1.000 trước |             722 / 947 |          87 |          372 |   775.611 → 775.611 | 27.746 / 99.000 |  0/10 |   1.000 |        5.886 |
| 1.000 sau   |               59 / 98 |          69 |          367 | 168.837 → 1.269.230 |      0 / 97.000 | 10/10 |   1.000 |        3.760 |

Retry khôi phục đủ phiên ngay cả khi gateway cũ có 1.424 lần thử lỗi, nhưng vẫn hết hạn ACK và chỉnh tốc độ. Khi gộp, số sự kiện gửi giảm 78% dù nhận được nhiều vị trí hơn. Không suy ra thời gian từng bước kiểm duyệt, lưu chat hay mức tải tối đa từ phép đo này.

### Kết quả chạy lại

`pnpm qa:soak` giữ 100/100 trong 600,017 giây, không ngắt ngoài ý muốn, không chỉnh trong 378.600 lệnh, ACK 379/379. P95 di chuyển 48 ms, API 19,6 ms (5.485 thành công, 0 lỗi), CPU 12%, nối lại 100/100 trong 769 ms. Chạy cùng Vitest, build và hai lượt đối chứng ở cổng khác, trước khi bổ sung kiểm tra ô và trạng thái cưỡi xe của người gửi lúc phát mảng.

`pnpm qa:load` chạy riêng trước và sau. Mỗi mức đều có 10 lần gửi chat. P95 di chuyển chỉ tính từ lúc gateway xử lý đến khi nhận, có tính thời gian chờ gộp. Đơn vị thời gian là ms.

| CCU         | Lệnh gửi |  Speed | ACK |  CPU | Vào vùng p95 | Di chuyển p95 | API p95 |     Nối lại |
| ----------- | -------: | -----: | --: | ---: | -----------: | ------------: | ------: | ----------: |
| 100 trước   |    9.400 |      0 |  10 |  15% |          601 |             2 |    48,1 |           — |
| 300 trước   |   28.200 |      0 |  10 |  44% |          100 |             6 |    34,4 |           — |
| 1.000 trước |   99.000 | 26.467 |   0 | 114% |          337 |            24 |    25,7 |   232/1.000 |
| 100 sau     |    9.500 |      0 |  10 |  15% |          603 |            51 |    29,4 |           — |
| 300 sau     |   28.200 |      0 |  10 |  30% |           99 |            49 |    28,4 |           — |
| 1.000 sau   |   97.000 |      0 |  10 | 117% |          357 |            78 |    46,0 | 1.000/1.000 |

Ở 1.000 CCU, trước có 768 lỗi WebSocket trong 3.375 ms. Sau vẫn có 236 lần thử lỗi nhưng đủ snapshot trong 3.643 ms (p95 3.584 ms). Gateway ghi nhận 166.563 sự kiện mang 1.280.392 vị trí ở phía nhận, lag p95/max 60/94 ms, bộ phát max 58 ms, RSS 525 MiB. Không có ngắt ngoài ý muốn hay lỗi HTTP.

CPU vẫn hơn một lõi và p95 phân phối vị trí tăng ở cả ba mức. Cần đo tiếp trên máy phát riêng, có mic và tải kéo dài ở 1.000 CCU trước khi công bố sức chứa production.
