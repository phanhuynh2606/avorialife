# S2-12 · Kiểm thử Shipper 2.0

Repo chưa có cấu hình hay bộ test Playwright. Dùng checklist này trên điện thoại thật ở môi trường thử nghiệm. Ghi thiết bị, OS, trình duyệt, phiên bản game và kết quả từng mục. Đính kèm ảnh hoặc video nếu bước nào lỗi.

## Luồng trên điện thoại

- [ ] Mở Crab bằng tài khoản đủ cấp, có xe đạp và đủ Xu, chưa đăng ký nghề. Dẫn đường tới Văn phòng Phường, xác nhận cam kết và đăng ký. Ví chỉ trừ một lần theo phí hiển thị.
- [ ] Đến tiệm Chú Bảy lấy đồ nghề. Lên xe, đi theo hướng dẫn tới cọc tiêu. Chạy qua vòng xanh thì bước tập không hoàn tất. Quay lại, dừng đến khi vòng đầy và kiểm tra Crab đã cho bật ca.
- [ ] Bật ca khi đang ngồi trên xe đạp. Giao M1 với các bước kiểm bao, đổi bao lỗi và buộc hàng. Giao M2 với các bước chờ món, chọn túi, đóng gói, gọi khách và nhập mã. Kiểm tra điểm giao tận cửa yêu cầu đỗ xe và xuống xe.
- [ ] Giao M3 đủ chuỗi sao theo Crab. Giao đơn M4 trong ca rồi kết ca có lãi. Kiểm tra danh hiệu, thùng cam, báo cáo ca và mở đơn thường.
- [ ] Bật ca mới, nhận lời mời hoặc lấy đơn trên bảng. Kiểm tra điều hướng, nhận và giao từng điểm, biên nhận Xu/XP/sao, tiến độ mốc XP và báo cáo kết ca. Tải ảnh báo cáo và mở ảnh trên thiết bị.
- [ ] Khi có điều kiện, lặp lại với Hạng Máy và bằng A1. Kiểm tra bước đưa và thu mũ khi chở khách. Đối chiếu điều kiện xe, bằng và phí với bảng nghề trong cẩm nang.
- [ ] Trên màn hình dọc khoảng 375 px, mở Crab và kiểm tra nút nhận đơn, chỉ dẫn đến điểm giao, trạng thái dừng và nút kết ca đều đọc và chạm được. Mở `/huong-dan`, chạm liên kết từ mục Crab để mở bảng nghề và bảng Xe cộ. Cuộn ngang bên trong bảng khi cần.

## Kiểm thử tự động

Chỉ dùng PostgreSQL cục bộ dành riêng cho QA. Đặt `DATABASE_URL` trong phiên shell trước khi chạy Prisma. Bật `RUN_DB_TESTS=1` cho luồng HTTP và `RUN_SHIPPER_DB_TESTS=1` cho các bộ DB Shipper đã có. Ledger giữ dữ liệu của lượt chạy, nên dùng DB bỏ đi.

- `pnpm --filter @avoria/database exec prisma migrate deploy`
- `pnpm --filter @avoria/database prisma:generate`
- `pnpm --filter "./packages/**" run build`
- `pnpm exec vitest run shipper config-editorial apps/api/test/license.db.spec.ts`

Luồng HTTP gọi NestJS và dùng PostgreSQL thật. Fixture Redis cung cấp presence, mẫu xe dừng và phiên đăng nhập. Test hiện có bao phủ lướt qua điểm dừng, xác nhận sai vị trí, trả thưởng một lần khi giao đồng thời và hủy trong lịch bảo trì. Luồng HTTP còn kiểm tra thứ tự giao nhận và khóa khi hai mã đơn khác nhau được nhận đồng thời.

## Nội dung chờ đồng bộ Notion 27

Bổ sung mục Nghề Shipper Crab theo `/huong-dan#shipper`: đăng ký ở Văn phòng Phường, lấy đồ nghề và chạy thử ở Chú Bảy, bật ca tập sự, giao M1–M4 rồi kết ca có lãi để mở đơn thường. Ghi cách dừng ở vòng xanh, giao tận cửa, xử lý tình huống và nâng hạng theo bằng A1/B. Giải thích cước theo quãng đường, bậc cước và mốc XP ngoài nhập môn, cách sai mã hoặc từ chối tình huống ảnh hưởng điểm lịch sự. Dùng bảng từ bản Published cho cước từng loại đơn, bậc cước, mốc XP, trọng số sao, phí thi và tốc độ từng xe.
