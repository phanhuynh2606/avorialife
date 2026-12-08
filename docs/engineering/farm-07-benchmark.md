# FARM-07 · Thu, Chăm, Gieo 48 ô

Đo thời gian chạy `FarmingController.batchFarm` từ máy dev Windows. Prisma đếm câu lệnh PostgreSQL trong lúc xử lý. Bài đo dùng thật các bước ghi ô, vật phẩm, XP, nhiệm vụ và sự kiện. Cache cấu hình và biên nhận Idempotency-Key dùng bộ nhớ để phép đo tập trung vào API và PostgreSQL. Thời gian bên dưới chưa gồm HTTP, xác thực JWT và kết nối Redis.

| Thao tác       | Dev từ xa trước (ms và truy vấn) | Dev từ xa sau (ms và truy vấn) | PostgreSQL cục bộ sau (ms) |
| -------------- | -------------------------------: | -----------------------------: | -------------------------: |
| Gieo           |                   48.875 · 1.262 |      907 / 999 / 1.228 · 14–19 |            174 / 449 / 529 |
| Chăm (bắt sâu) |                   47.770 · 1.066 |        462 / 566 / 678 · 11–12 |            177 / 510 / 552 |
| Thu            |                  117.294 · 1.556 |    948 / 1.183 / 1.452 · 22–25 |            475 / 564 / 930 |

Trước sửa, lượt đo dev đầu tiên hoàn tất cả ba thao tác và lần lặp sau chạm timeout 300 giây của Vitest. Sau sửa, cả ba lượt đều xử lý đủ 48 ô. Cả ba thao tác đạt dưới 1 giây trên DB cục bộ. Từ máy dev tới DB từ xa, Chăm đạt cả ba lượt, Gieo đạt hai lượt và Thu đạt một lượt.

Mỗi ô trước đây đọc lại người chơi, nhà, ô đất, túi và mở giao dịch riêng. Lô giờ khóa người chơi và ô đất, dùng chung dữ liệu đã đọc để áp dụng luật hiện tại theo thứ tự ô, rồi ghi toàn bộ ô đã xử lý bằng một câu lệnh trong một transaction. Tiến độ nhiệm vụ được cộng theo cấp và loại nông sản. Phần đã làm vẫn được ghi khi lô dừng vì thiếu tài nguyên. Lỗi ghi DB hoàn tác cả lô.

Chạy lại bằng `pnpm --filter @avoria/api exec vitest run test/farm-batch-postgres.spec.ts --disableConsoleIntercept --maxWorkers=1` với `FARM07_DATABASE_URL` trỏ vào schema thử nghiệm đã chạy migrations, tách khỏi dữ liệu người chơi. Bài kiểm tra tạo người chơi riêng cho từng lượt và kiểm tra số ô, năng lượng, tồn kho, sổ sưu tập, retry và trường hợp gieo hết hạt giữa lô.
