# Vận hành thông báo trong game và Web Push

Áp dụng migration `20261130160000_notifications` trước khi chạy API và worker mới. Migration chỉ tạo ba bảng, enum và index. Foreign key tới `players` bảo đảm dữ liệu thông báo được dọn khi xoá người chơi. Không cần backfill và không có thao tác ghi lại bảng gameplay.

Nếu cần khôi phục phiên bản trước, quay lại image API, web và worker trước đó và giữ nguyên các bảng mới để bảo toàn preferences, subscription và dedupe. Migration chạy trong một transaction, nên lỗi DDL giữa chừng sẽ rollback. Dùng migration bổ sung nếu cần sửa schema sau khi đã áp dụng.

Tạo một bộ VAPID cho mỗi môi trường bằng `pnpm --filter @avoria/worker exec web-push generate-vapid-keys`. Đặt cùng `VAPID_PUBLIC_KEY` vào API và worker, chỉ đưa `VAPID_PRIVATE_KEY` và `VAPID_SUBJECT` (ví dụ `mailto:admin@example.com`) vào worker. Thiếu bộ VAPID, worker vẫn ghi in-app và bỏ qua HTTP push. Web Push cần origin HTTPS (localhost dùng được khi phát triển). Người chơi đã nhận thưởng bước tân thủ cuối có thể bật Web Push trong Cài đặt → Thông báo.

Worker quét mỗi phút. Log `WEB_PUSH` giữ lượt thử gửi theo batch trước khi gọi push service, kể cả khi một tài khoản chọn nhiều thiết bị. Một lần crash giữa commit và gửi hoặc lỗi HTTP có thể làm mất Web Push của batch đó. Feed in-app vẫn có bản ghi. Các lượt thử gửi cây tính vào trần 3 lần/ngày Việt Nam, kể cả khi push service trả lỗi. Worker ghi tổng lỗi HTTP và không ghi endpoint hay khoá subscription.

Nếu API gameplay chốt công trình trước lượt quét, API ghi cùng thông báo in-app để HUD vẫn nhận được tin. Web Push cho công trình chỉ được xử lý khi worker thấy job còn chờ chốt theo điều kiện `completed_at IS NULL`.
