# Crab 2.0 · Quyết định PO ngày 09/12/2026

## Luật cập nhật Cẩm Nang 27

- Khách NPC giữ nón hoặc mũ của mẫu nhân vật khi ngồi sau xe và khi xuống xe nhận hàng.
- Trong cửa sổ sau hạn giao, máy chủ xác nhận xe đã dừng ở điểm giao rồi ghi `CUSTOMER_REFUSED`. Đơn không có giá hàng kết thúc với trạng thái `FAILED` và nhận 0 Xu. Đơn có giá hàng chuyển sang `RETURNING`, rồi kết thúc với cùng lý do. `goodsXu` là giá nông sản đã có trong túi và chỉ được thanh toán khi giao xong. Khi khách từ chối, nông sản vẫn nằm trong túi.
- Hạn cứng sau khi lấy hàng bằng hạn giao cộng thời lượng từ lúc nhận đơn đến hạn giao. Đến hạn cứng, API hoặc realtime tự xử lý từ chối, kể cả khi tài xế rời game. Việc tự kết thúc và trả hàng do khách từ chối đều miễn phạt chờ. Đơn chưa lấy hàng hết hạn theo đồng hồ cũ. Đơn `RETURNING` có thời gian trả bằng thời lượng báo giá ban đầu và kết thúc với `CUSTOMER_REFUSED` nếu cũng hết hạn.
- Trần Xu Crab theo cấp nhân vật tính cước sau phí, boa, thưởng và bồi hoàn. Giá hàng từ vườn được tính riêng. Đơn chạm trần chỉ trả phần còn thiếu, theo thứ tự cước sau phí, boa rồi thưởng. Sau khi chạm trần, các chuyến giao thành công vẫn tính XP, sao, bậc, BXH và Độ thân. Trần và cước giảm dần làm mới lúc 00:00 giờ Việt Nam.

## Cấu hình và số liệu

| Cấp nhân vật | Trần Xu/ngày | Mốc nông trại 8 giờ thấp hơn giữa trời khô và mưa |
| --- | ---: | ---: |
| 1–9 (mẫu cấp 5) | 3.600 | 3.695 |
| 10–17 (mẫu cấp 10) | 5.000 | 5.040 |
| 18–29 (mẫu cấp 18) | 14.000 | 14.011 |
| 30 trở lên (mẫu cấp 30) | 16.400 | 16.440 |

Mỗi trần được làm tròn xuống từ mức thấp hơn ở hai kịch bản nông trại cùng cấp đại diện. Trần áp vào tiền từ Crab sau phí dịch vụ, trước chi nhiên liệu và đồ ăn. Mô phỏng 8 giờ tiếp tục chạy đủ số đơn sau khi chạm trần và tính cả các chi phí đó. Tỷ lệ Crab/nông trại cao nhất ở các cấp được mô phỏng giảm từ 1,18× xuống 0,92×. [Bảng mô phỏng trước và sau trần](../shipper-economy-sim.md)

Admin chỉnh `shipper.dailyXuCaps` trong nhóm kinh tế của Nghề Shipper. Schema cấp mặc định cho phiên bản đã Published chưa có trường này. Khi cần chỉnh số, lưu nháp và phát hành qua Admin theo ADR-026. Không có migration mới.

## Ảnh duyệt

- [NPC ngồi sau xe](npc-passenger.png)
- [Thông báo khách từ chối ở 375 px](customer-refused-375.png)
- [Crab hiện Xu hôm nay, trần và trạng thái đã đạt ở 375 px](daily-xu-375.png)

Ảnh dùng dữ liệu kiểm thử trên trình duyệt local. Tình huống máy chủ được kiểm thử riêng trên PostgreSQL.

## Kiểm tra

- `pnpm --filter './packages/**' run build` và typecheck API, realtime, web, Admin và game-client đều qua. `pnpm --filter @avoria/api --filter @avoria/realtime --filter @avoria/web run build` cũng qua, với cảnh báo `metadataBase` trên web.
- `pnpm exec vitest run shipper --maxWorkers=2 --testTimeout=20000 --hookTimeout=30000` chạy 108 bài kiểm thử qua, với `RUN_DB_TESTS=1` và `RUN_SHIPPER_DB_TESTS=1` trên bộ dữ liệu PostgreSQL tạm. Bản sửa sau review kiểm tra cả board, thao tác kế tiếp và realtime khi đơn đang chở tới hạn cứng.
- `pnpm economy:sim --shipper` dựng lại bảng. `pnpm --filter ./tools/economy-sim exec vitest run test --testTimeout=60000` chạy 15 bài kiểm thử qua.
- Viewport Crab rộng 375 px và trang không cuộn ngang. `git diff --check` qua. Các script lint của các workspace đã chạy là lệnh rỗng.
