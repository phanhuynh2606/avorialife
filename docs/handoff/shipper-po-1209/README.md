# Crab 2.0 · Quyết định PO ngày 09/12/2026

## Luật cập nhật Cẩm Nang 27

- Khi chở khách Crab, đi theo chỉ đường đến vòng xanh sát lề phía điểm đến, dừng xe rồi làm bước trả khách. Khi gọi tài xế NPC đến một địa điểm trên bản đồ, xe trả bạn ở lề phía lối vào. Nếu lối vào chỉ dành cho người đi bộ, đi bộ tiếp từ đường xe tới cửa.

- Khách NPC giữ nón hoặc mũ của mẫu nhân vật khi ngồi sau xe và khi xuống xe nhận hàng.
- Trong cửa sổ sau hạn giao, máy chủ xác nhận xe đã dừng ở điểm giao rồi ghi `CUSTOMER_REFUSED`. Đơn không có giá hàng kết thúc với trạng thái `FAILED` và nhận 0 Xu. Đơn có giá hàng chuyển sang `RETURNING`, rồi kết thúc với cùng lý do. `goodsXu` là giá nông sản đã có trong túi và chỉ được thanh toán khi giao xong. Khi khách từ chối, nông sản vẫn nằm trong túi.
- Hạn cứng sau khi lấy hàng bằng hạn giao cộng thời lượng từ lúc nhận đơn đến hạn giao. Đến hạn cứng, API hoặc realtime tự xử lý từ chối, kể cả khi tài xế rời game. Việc tự kết thúc và trả hàng do khách từ chối đều miễn phạt chờ. Đơn chưa lấy hàng hết hạn theo đồng hồ cũ. Đơn `RETURNING` có thời gian trả bằng thời lượng báo giá ban đầu và kết thúc với `CUSTOMER_REFUSED` nếu cũng hết hạn.
- PO quyết định gỡ trần Xu Crab mỗi ngày vào 09/12/2026. Người chơi có thể tiếp tục chạy Crab và nhận cước theo số đơn giao thành công. Hệ số cước giảm dần (`fareTiers`) làm mới lúc 00:00 giờ Việt Nam.

## Cấu hình và số liệu

[Bảng mô phỏng Crab và nông trại](../shipper-economy-sim.md) dùng cước giảm dần. API và realtime tự bỏ qua trường trần cũ khi đọc cấu hình Shipper đã lưu. Bản phát hành cấu hình tiếp theo dùng schema mới.

## Ảnh duyệt

- [NPC ngồi sau xe](npc-passenger.png)
- [Thông báo khách từ chối ở 375 px](customer-refused-375.png)

Ảnh dùng dữ liệu kiểm thử trên trình duyệt local. Tình huống máy chủ được kiểm thử riêng trên PostgreSQL.

## Kiểm tra giao trễ và nón NPC trước khi gỡ trần

- `pnpm --filter './packages/**' run build` và typecheck API, realtime, web, Admin và game-client đều qua. `pnpm --filter @avoria/api --filter @avoria/realtime --filter @avoria/web run build` cũng qua, với cảnh báo `metadataBase` trên web.
- `pnpm exec vitest run shipper --maxWorkers=2 --testTimeout=20000 --hookTimeout=30000` chạy 108 bài kiểm thử qua, với `RUN_DB_TESTS=1` và `RUN_SHIPPER_DB_TESTS=1` trên bộ dữ liệu PostgreSQL tạm. Bản sửa sau review kiểm tra cả board, thao tác kế tiếp và realtime khi đơn đang chở tới hạn cứng.
- `pnpm economy:sim --shipper` dựng lại bảng. `pnpm --filter ./tools/economy-sim exec vitest run test --testTimeout=60000` chạy 15 bài kiểm thử qua.
- Viewport Crab rộng 375 px và trang không cuộn ngang. `git diff --check` qua. Các script lint của các workspace đã chạy là lệnh rỗng.
