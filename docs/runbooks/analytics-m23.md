# M23 · Analytics

## Triển khai và phục hồi

1. Áp dụng `20261130120000_analytics_events` bằng Prisma trước khi triển khai API, realtime và worker. Migration tạo bảng mới, hai index, partition theo tháng UTC, partition mặc định và hàm bảo trì. Không có backfill hoặc thay đổi bảng gameplay.
2. Worker chạy `ensure_analytics_partitions()` lúc 03:15 giờ Việt Nam. Tài khoản PostgreSQL của worker cần quyền sở hữu bảng và quyền tạo bảng trong schema chứa analytics để tạo, gắn và xóa partition. Job thử lại tối đa ba lần. Hàm di chuyển dữ liệu còn giữ được khỏi partition mặc định khi tạo partition bù và xóa partition khi toàn bộ khoảng ngày đã quá 13 tháng.
3. Trước khi bật lịch ở môi trường triển khai, xác nhận quy trình backup/PITR áp dụng cho bảng analytics. Tạo partition có thể tạm khóa riêng bảng analytics trong lúc gắn partition và chuyển dữ liệu mặc định. Kiểm tra log job khi có lỗi và chạy lại `SELECT ensure_analytics_partitions();` với role được phép sau khi xử lý nguyên nhân.
4. Khi rollback ứng dụng, dừng hoặc xoá lịch BullMQ `analytics-retention-daily` trước nếu cần giữ dữ liệu trong thời gian điều tra. Quay về bản API, realtime, Admin và worker trước đó. Giữ migration đã áp dụng và dữ liệu hiện có để khôi phục tiến lên. Khôi phục dữ liệu đã hết hạn từ backup nếu có nhu cầu và quyền phù hợp.

Bảng chỉ lưu ID người chơi, dữ liệu sự kiện trong allowlist và thời điểm server ghi nhận. Event ghi theo best-effort sau commit, nên gián đoạn DB hoặc process có thể tạo khoảng trống. Những báo cáo từ event bắt đầu có dữ liệu sau triển khai.

## Cách đọc số liệu

- **FTUE** dùng các quest trong `TUTORIAL_QUESTS`, hiện có 5 bước. Ghi mốc lúc nhận thưởng, lấy người nhận bước 1 trong kỳ làm mẫu số và áp dụng ngưỡng 70% cho bước cuối.
- **Retention** lấy ngày đầu tiên có `session_start` còn được lưu làm D0. Với mỗi mốc D1, D7 và D30, lấy các cohort có ngày trở lại dự kiến nằm trong số ngày đã kết thúc của kỳ báo cáo, theo giờ Việt Nam. Phiên đăng ký, đăng nhập và làm mới token cùng ngày chỉ tính một lượt.
- **Lên cấp** dùng thời gian lịch tính bằng giây từ lúc tạo người chơi. Cấp 2 tính từ lúc tạo, các cấp tiếp theo tính từ event của cấp ngay trước và chỉ lấy trung vị trên những người có đủ mốc.
- **Nhiệm vụ ngày** lấy mỗi cặp người chơi và ngày có event làm một lượt hoạt động. Lượt đạt KPI khi event `daily_claim` ghi nhận đủ 4 nhiệm vụ, hoặc người chơi nhận thưởng tổng sau khi hoàn thành cả 4.
- **Kinh tế** dùng sổ cái Xu trong 7 ngày gần nhất. Chuyển Xu giữa người chơi không làm tăng lượng Xu. Phí chợ và tiền phạt bị hủy là sink. Cược minigame lấy chênh lệch ròng theo thời điểm chốt ván.

Để kiểm tra SQL trên PostgreSQL test, áp dụng các migration vào một database trống, đặt `ANALYTICS_TEST_DATABASE_URL` trỏ vào database đó rồi chạy `pnpm --filter @avoria/api exec vitest run test/analytics-postgres.spec.ts`.
