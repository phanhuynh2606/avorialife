# AUDIT — Xe và di chuyển ngoài phố

**Kết quả: 0 P0 · 4 P1 · 2 P2.** Mốc kiểm là main `5f51b65`. Dòng dưới đây trỏ tới bản có sửa.

## P0

Không phát hiện trong phạm vi kiểm.

## P1

### 1. Đọc lại xe có thể hồi nhiên liệu cũ và giữ hình xe đang cất

- **Bằng chứng** — `apps/realtime/src/server.ts:340–397,859–873`, `apps/realtime/src/index.ts:183–199,219–230`.
- **Tái hiện** — Cho xe dùng hết phần nhiên liệu còn lại, giữ lượt ghi DB đang chạy rồi gọi đồng bộ xe. Sau đó chọn cất xe khi đang đứng yên và nhìn từ socket thứ hai.
- **Mong đợi** — Mức nhiên liệu mới phản ánh quãng đường đã đốt, người đứng cạnh thấy nhân vật rời xe ngay.
- **Thực tế** — Gateway xóa số mét chờ ghi trước khi DB trả kết quả. Reload khác thấy hàng đợi rỗng nên đọc số cũ. Đổi xe hoặc sạc lúc đứng yên chỉ cập nhật người sở hữu, người bên cạnh vẫn thấy trạng thái đang lái cho tới gói di chuyển kế tiếp.
- **Đã sửa** — Xếp lượt ghi theo Player, chờ trước khi đọc và bỏ kết quả reload cũ. Phát trạng thái xuống xe qua AOI khi xe bị cất hoặc bắt đầu sạc. Gateway test giữ lượt ghi và kiểm từ hai socket.

### 2. Gateway dùng trần chạy bộ khi dắt xe và bỏ qua cấu hình tốc độ đã publish

- **Bằng chứng** — `apps/realtime/src/server.ts:228–246,700–718`, `apps/realtime/src/index.ts:67–85`, `packages/game-config/src/hanoi-world.ts:81–89`, `packages/game-config/src/world.ts:83–86,133–139`.
- **Tái hiện** — Dùng xe hết xăng và gửi bước ở tốc độ giữa dắt bộ với chạy bộ. Trường hợp khác là Admin publish tốc độ xe mới, client đã áp dụng nhưng realtime vẫn dùng bản mặc định.
- **Mong đợi** — Gateway và client cùng dùng cấu hình tốc độ hiện hành, dắt xe tuân trần đi bộ và ô tô dùng đúng trần xoay.
- **Thực tế** — Gateway lấy max của tốc độ xe với chạy bộ nên trần đi bộ bị bỏ. Nguồn cấu hình publish chỉ được dùng cho nghiệp vụ riêng, còn gateway luôn dùng mặc định và lấy trần xoay hai bánh cho cả ô tô.
- **Đã sửa** — Dùng đúng cap của xe/dắt bộ, tải config xe Published khi vào phố và ở nhịp gia hạn presence, chọn trần xoay theo loại xe. Gateway test kiểm bước 3,3 m sau khi xe cạn bị từ chối vì tốc độ.

### 3. Vị trí cũ ở trạm cho phép nạp sau khi đã đi xa

- **Bằng chứng** — `apps/realtime/src/server.ts:66–76,230–237,798–804`, `apps/api/src/modules/city/vehicle.service.ts:60–69,132–141`, `apps/api/src/common/poi-range.ts:5–38`.
- **Tái hiện** — Đứng trong vùng trạm nạp hoặc điểm bán để presence được ghi, đi ra ngoài mà chưa sang nhịp gia hạn. Gọi thao tác nạp hoặc mua từ giao diện đã mở.
- **Mong đợi** — API biết người chơi đã ra khỏi vùng tương tác và từ chối.
- **Thực tế** — Gateway trước đó chỉ đẩy vị trí theo chu kỳ hoặc khi qua ranh công viên. API còn thấy tọa độ cũ tại trạm.
- **Đã sửa** — Ghi presence lúc qua ranh trạm, tiệm và showroom theo config. Gateway test kiểm một bước ra khỏi trạm cập nhật ngay.

### 4. Hai yêu cầu cứu hộ có thể cùng dùng một lượt miễn phí

- **Bằng chứng** — `apps/api/src/modules/city/vehicle.service.ts:236–267`, `apps/api/src/common/player-state.ts:27–38`.
- **Tái hiện** — Có hai xe cạn nhiên liệu. Gửi hai yêu cầu cứu hộ với key khác nhau và đổi sang xe thứ hai ở giữa hai transaction. Test xếp đổi xe qua cùng khóa Player.
- **Mong đợi** — Lượt thứ nhất miễn phí, lượt thứ hai áp giá theo config.
- **Thực tế** — Hai request đọc lượt đã dùng trước khi giữ khóa Player, rồi cùng quyết định giá miễn phí dù cứu hai xe khác nhau.
- **Đã sửa** — Đọc và ghi quota miễn phí trong đoạn giữ khóa, sau khi xác thực xe và ghi nhiên liệu. Test `city.spec.ts` kiểm giá cả hai yêu cầu.

## P2

### 5. Nạp ngay trước lần flush có thể báo đầy hoặc hiển thị lệch một đoạn nhiên liệu

- **Bằng chứng** — `apps/realtime/src/server.ts:337–395,753–762`, `apps/api/src/modules/city/vehicle.service.ts:157–177`, `packages/game-config/src/world.ts:59–68,153–158`.
- **Tái hiện** — Vừa nạp đầy, chạy đoạn ngắn dưới ngưỡng ghi DB 50 m, rồi xin nạp lại trước khi gateway ghi phần đã dùng.
- **Mong đợi** — API định giá theo số nhiên liệu tại thời điểm bắt đầu nạp.
- **Thực tế** — API đọc bản ghi gộp nên có thể nói bình đầy khi realtime đã trừ một đoạn. Khi nạp thành công đúng lúc có phần chưa flush, phần đó có thể được ghi sau lên bình mới.
- **Hướng sửa** — Nếu cần giá và bình khớp chính xác ở từng mét, đồng bộ phần đã dùng với transaction nạp trước khi chốt giá, có quy tắc tránh ghi trùng.

### 6. Mất thông báo đổi xe có thể để gateway giữ xe cũ tới lần vào phố kế tiếp

- **Bằng chứng** — `apps/api/src/modules/city/vehicle.service.ts:57–60,120–128`, `apps/realtime/src/index.ts:201–230`, `apps/realtime/src/server.ts:585–600,865–873`.
- **Tái hiện** — Ngắt Redis subscriber ngắn đúng lúc đổi xe. REST vẫn trả xe mới, socket hiện tại không nhận tín hiệu reload.
- **Mong đợi** — Gateway tự đồng bộ lại xe đã chọn sau khi subscriber khôi phục.
- **Thực tế** — Pub/sub không replay. Kết nối tiếp tục dùng xe trước đó cho đến thao tác xe kế tiếp có thông báo hoặc lần vào phố lại.
- **Hướng sửa** — Định kỳ đối chiếu revision xe theo batch hoặc dùng tín hiệu đồng bộ có thể đọc lại.

## Đã kiểm, ổn

- Mua xe khóa Player, kiểm cấp và sở hữu, trừ Xu/Kim cương cùng transaction. Chọn xe kiểm sở hữu, xe mới giao đầy bình. Xe cạn chỉ có thể cứu hộ theo chính sách, giá lượt trả phí lấy từ config.
- Hai xe điện mới có mã, model, kích thước va chạm, phân hạng và năng lượng tương ứng; dùng đúng trạm sạc. Cửa hàng xe điện hai bánh và showroom ô tô dùng `soldAt`. Showroom nối bố trí, điểm đứng xem và cầu nối chọn xe với danh mục, bảng bán vẫn liệt kê xe điện cao cấp.
- Gateway giữ trần bước, va chạm, điểm vào/ra phòng và phạm vi AOI. Test socket kiểm lên/xuống xe, nhiên liệu và góc lái. Đã đối chiếu đường đi của renderer, chưa chơi thử showroom hay đo cảm giác lái trên trình duyệt.
- Không chạy migration hoặc test PostgreSQL thật trong lượt này.
